import React from "react";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { PyqUploadWorkspace } from "@/components/pyq/PyqUploadWorkspace";

export const dynamic = "force-dynamic";

export default async function PyqAnalyzerPage() {
  const { user, isAdmin, recentAnalyses, recentChats } =
    await getAppShellContext();

  return (
    <AppShell
      user={user}
      isAdmin={isAdmin}
      recentAnalyses={recentAnalyses}
      recentChats={recentChats}
    >
      <PyqUploadWorkspace userId={user?.id ?? null} />
    </AppShell>
  );
}
