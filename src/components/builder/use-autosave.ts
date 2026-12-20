"use client";

import { useCallback, useEffect, useRef } from "react";
import { BackendError, type BuilderBackend } from "./backend";
import { useBuilderStore } from "./store";

const DEBOUNCE_MS = 800;

/**
 * Debounced autosave. Saves are serialized (never two in flight), skipped while an
 * agent run is mid-batch, and retried automatically if the user edited during a save.
 * Returns `flush()` so Publish can make sure the latest edits are on the server first.
 */
export function useAutosave(backend: BuilderBackend) {
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const saveNow = useCallback(async (): Promise<void> => {
    if (inFlight.current) {
      await inFlight.current;
    }
    const s = useBuilderStore.getState();
    if ((s.save !== "dirty" && s.save !== "error") || s.batchBase) return;

    const sent = s.page;
    useBuilderStore.getState().setSave("saving");
    const run = (async () => {
      try {
        const res = await backend.saveDraft(sent, s.rev);
        useBuilderStore.getState().markSaved(res.rev, sent, res.page);
      } catch (e) {
        const err = e instanceof BackendError ? e : null;
        if (err?.status === 409) {
          useBuilderStore.getState().setSave("conflict", err.message);
        } else if (err?.status === 401) {
          useBuilderStore.getState().setSave("error", "You are signed out. Sign in again, then retry.");
        } else {
          useBuilderStore.getState().setSave("error", err?.message ?? "Could not save.");
        }
      }
    })();
    inFlight.current = run;
    await run;
    inFlight.current = null;
  }, [backend]);

  useEffect(() => {
    const schedule = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void saveNow().then(() => {
          // Edited while saving => dirty again => go around once more.
          if (useBuilderStore.getState().save === "dirty") schedule();
        });
      }, DEBOUNCE_MS);
    };

    const unsub = useBuilderStore.subscribe((s, prev) => {
      if (s.save === "dirty" && !s.batchBase && (prev.page !== s.page || prev.save !== "dirty" || prev.batchBase)) {
        schedule();
      }
    });
    return () => {
      unsub();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [saveNow]);

  // Warn before leaving with unsaved work.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const { save } = useBuilderStore.getState();
      if (save === "dirty" || save === "saving" || save === "error") {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  /** Cancel the debounce and save immediately. Resolves when the store is "saved" or failed. */
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    for (let i = 0; i < 3; i++) {
      await saveNow();
      if (useBuilderStore.getState().save !== "dirty") break;
    }
    return useBuilderStore.getState().save === "saved";
  }, [saveNow]);

  return { flush };
}
