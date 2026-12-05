import React from "react";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { TargetPlannerWorkspace } from "@/components/planner/TargetPlannerWorkspace";

export const dynamic = "force-dynamic";

export default async function TargetPlannerPage() {
  const { user, isAdmin, recentAnalyses, recentChats } =
    await getAppShellContext();

  return (
    <AppShell
      user={user}
      isAdmin={isAdmin}
      recentAnalyses={recentAnalyses}
      recentChats={recentChats}
    >
      <TargetPlannerWorkspace />
    </AppShell>
  );
}
