import { describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES, parseUserContent } from "./images";
import { runBuilderAgent, toModelMessages } from "./run";
import { scriptedModel } from "./testing";
import { DEFAULT_PAGE } from "../presets";
import type { PageContent } from "../schema";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
const part = (buf: Buffer, mimeType = "image/png") => ({ type: "image", source: { type: "data", value: buf.toString("base64"), mimeType } });

describe("chat images", () => {
  it("accepts valid images and trusts the bytes over the claimed type", () => {
    const r = parseUserContent([{ type: "text", text: "make it like this" }, part(jpg, "image/png")]);
    expect(r.rejected).toEqual([]);
    expect(r.text).toBe("make it like this");
    expect(r.images[0].mime).toBe("image/jpeg");
  });

  it("rejects non-images, links, oversize and too many", () => {
    const bad = (p: unknown) => parseUserContent([p]).rejected.length;
    expect(bad(part(Buffer.from("<svg onload=alert(1)>")))).toBe(1); // wrong signature
    expect(bad({ type: "image", source: { type: "url", value: "https://x/y.png" } })).toBe(1);
    expect(bad(part(Buffer.concat([png, Buffer.alloc(MAX_IMAGE_BYTES)])))).toBe(1);
    expect(parseUserContent([part(png), part(png), part(png), part(png)]).rejected).toHaveLength(1);
  });

  it("sends images only with the latest user message", () => {
    const msgs = [
      { id: "1", role: "user", content: [{ type: "text", text: "first" }, part(png)] },
      { id: "2", role: "assistant", content: "ok" },
      { id: "3", role: "user", content: [{ type: "text", text: "second" }, part(jpg)] },
    ];
    const out = toModelMessages(msgs);
    expect(out[0].content).toBe("first"); // earlier image dropped
    const last = out[2].content as { type: string }[];
    expect(last.map((p) => p.type)).toEqual(["text", "image"]);
  });

  it("fails the run with a clear message instead of sending a bad image to the model", async () => {
    const events: { type: string; message?: string }[] = [];
    const model = scriptedModel([{ text: "hi" }]);
    for await (const e of runBuilderAgent({
      input: { threadId: "t", runId: "r", state: { page: DEFAULT_PAGE }, messages: [{ id: "1", role: "user", content: [{ type: "text", text: "x" }, part(Buffer.from("not an image at all"))] }] },
      model,
      content: {} as PageContent,
    })) events.push(e as never);
    expect(events.at(-1)?.type).toBe("RUN_ERROR");
    expect(events.at(-1)?.message).toMatch(/PNG, JPEG/);
    expect(model.streamCalls()).toBe(0);
  });
});
