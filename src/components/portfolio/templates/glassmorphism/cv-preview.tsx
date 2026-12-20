"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** Opens the CV in a viewer on the page. Only PDFs can be shown inline; Word files fall back to a download. */
export function CvPreview({ url, accentColor }: { url: string; accentColor: string }) {
  const [open, setOpen] = useState(false);
  const isPdf = /\.pdf($|\?)/i.test(url);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-3 px-6 py-3 rounded-full font-semibold text-white/80 border border-white/20 hover:border-white/40 hover:text-white transition-all"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        Preview CV
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex h-[90vh] max-w-[min(95vw,960px)] flex-col gap-3 p-4 sm:max-w-[min(95vw,960px)]">
          <DialogTitle>CV</DialogTitle>
          <DialogDescription className="sr-only">Preview of the CV</DialogDescription>
          {isPdf ? (
            <iframe src={url} title="CV preview" className="w-full flex-1 rounded-md border bg-white" />
          ) : (
            <p className="text-sm text-muted-foreground">This CV is a Word document, which can&apos;t be previewed in the browser.</p>
          )}
          <div className="flex justify-end">
            <a
              href={url}
              download
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full px-4 py-2 text-sm font-semibold text-white"
              style={{ background: accentColor }}
            >
              Download
            </a>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
