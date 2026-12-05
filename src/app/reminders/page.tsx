import React from "react";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { RemindersWorkspace } from "@/components/reminders/RemindersWorkspace";

export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  const { user, isAdmin, recentAnalyses, recentChats } =
    await getAppShellContext();

  return (
    <AppShell
      user={user}
      isAdmin={isAdmin}
      recentAnalyses={recentAnalyses}
      recentChats={recentChats}
    >
      <RemindersWorkspace signedIn={Boolean(user)} />
    </AppShell>
  );
}

