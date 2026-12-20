"use client";

import { useState } from "react";
import { DEFAULT_PAGE } from "@/lib/builder/presets";
import { SAMPLE_CONTENT } from "@/lib/builder/sample-content";
import type { Page } from "@/lib/builder/schema";
import { BackendError, type BuilderBackend } from "./backend";
import { BuilderApp, type BuilderInitial } from "./builder-app";

function createDevBackend(): BuilderBackend {
  let rev = 0;
  const versions: { id: string; page: Page; createdAt: string }[] = [];
  return {
    agentUrl: "/api/builder-dev/agent",
    async saveDraft(page, baseRev) {
      await new Promise((r) => setTimeout(r, 150));
      if (baseRev !== rev) throw new BackendError("This page was changed elsewhere.", 409);
      rev += 1;
      return { rev, page };
    },
    async publish() {
      versions.unshift({ id: `v${versions.length + 1}`, page: DEFAULT_PAGE, createdAt: new Date().toISOString() });
      return { username: "ada" };
    },
    async listVersions() {
      return versions.map((v) => ({ id: v.id, source: "publish", label: null, createdAt: v.createdAt }));
    },
    async restoreVersion() {
      rev += 1;
      return { page: DEFAULT_PAGE, rev };
    },
  };
}

const INITIAL: BuilderInitial = {
  portfolioId: "dev",
  username: "ada",
  page: DEFAULT_PAGE,
  rev: 0,
  content: SAMPLE_CONTENT,
  fromLegacy: false,
  isPublished: false,
  hasPublished: false,
};

/** DEV ONLY: the real builder UI against an in-memory backend and the scripted agent. */
export function DevHarness() {
  const [backend] = useState(createDevBackend);
  return <BuilderApp initial={INITIAL} backend={backend} previewUrl="/builder-dev/preview" settingsHref="/" />;
}
