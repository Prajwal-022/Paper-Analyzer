import React from "react";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { PreAnalyzedListWorkspace } from "@/components/pre-analyzed/PreAnalyzedListWorkspace";

export const dynamic = "force-dynamic";

export default async function PreAnalyzedPage() {
  const { user, isAdmin, recentAnalyses, recentChats } =
    await getAppShellContext();

  return (
    <AppShell
      user={user}
      isAdmin={isAdmin}
      recentAnalyses={recentAnalyses}
      recentChats={recentChats}
    >
      <PreAnalyzedListWorkspace />
    </AppShell>
  );
}
