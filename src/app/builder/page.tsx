import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { BuilderApp } from "@/components/builder/builder-app";
import { loadBuilderState } from "@/lib/builder/server";

export const metadata: Metadata = {
  title: "Builder",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function BuilderPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const state = await loadBuilderState(session.user.id);
  return (
    <BuilderApp
      initial={{
        portfolioId: state.portfolioId,
        username: state.username,
        page: state.page,
        rev: state.rev,
        content: state.content,
        fromLegacy: state.fromLegacy,
        isPublished: state.isPublished,
        hasPublished: state.hasPublished,
      }}
    />
  );
}
