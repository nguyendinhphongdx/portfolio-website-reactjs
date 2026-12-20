import { notFound } from "next/navigation";

// DEV ONLY harness: not available in production builds.
export default function DevLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
