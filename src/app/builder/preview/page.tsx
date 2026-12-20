import type { Metadata } from "next";
import { PreviewShell } from "@/components/builder/preview-shell";

export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false },
};

// Renders only what the parent builder window posts to it; it reads no user data itself.
export default function PreviewPage() {
  return <PreviewShell />;
}
