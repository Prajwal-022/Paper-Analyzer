import React from "react";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { PreAnalyzedDetailWorkspace } from "@/components/pre-analyzed/PreAnalyzedDetailWorkspace";

export const dynamic = "force-dynamic";

export default async function PreAnalyzedDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ module?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const initialModule = sp.module ? Number(sp.module) : undefined;
  const { user, isAdmin, recentAnalyses, recentChats } =
    await getAppShellContext();

  return (
    <AppShell
      user={user}
      isAdmin={isAdmin}
      recentAnalyses={recentAnalyses}
      recentChats={recentChats}
    >
      <PreAnalyzedDetailWorkspace id={id} initialModule={initialModule} />
    </AppShell>
  );
}
