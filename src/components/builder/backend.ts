import type { Page } from "@/lib/builder/schema";

export interface VersionInfo {
  id: string;
  source: string;
  label: string | null;
  createdAt: string;
}

export class BackendError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

/** Everything the builder needs from the outside world, so it can run against a fake in dev. */
export interface BuilderBackend {
  saveDraft(page: Page, baseRev: number): Promise<{ rev: number; page: Page }>;
  publish(): Promise<{ username: string | null }>;
  listVersions(): Promise<VersionInfo[]>;
  restoreVersion(id: string): Promise<{ page: Page; rev: number }>;
  agentUrl: string;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new BackendError("Network error. Check your connection.", 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new BackendError(
      typeof body?.error === "string" ? body.error : `Request failed (${res.status})`,
      res.status
    );
  }
  return body as T;
}

const json = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(data),
});

export const apiBackend: BuilderBackend = {
  agentUrl: "/api/builder/agent",
  saveDraft: (page, baseRev) => call("/api/builder/draft", json("PUT", { page, baseRev })),
  publish: () => call("/api/builder/publish", { method: "POST" }),
  listVersions: () => call("/api/builder/versions"),
  restoreVersion: (id) => call("/api/builder/versions", json("POST", { id })),
};
