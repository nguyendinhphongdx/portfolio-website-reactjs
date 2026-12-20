import { notFound } from "next/navigation";

// SPIKE ONLY: not available in production builds.
export default function SpikeLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
