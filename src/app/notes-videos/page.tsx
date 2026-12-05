import React from "react";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { NotesVideosWorkspace } from "@/components/notes/NotesVideosWorkspace";

export const dynamic = "force-dynamic";

export default async function NotesVideosPage() {
  const { user, isAdmin, recentAnalyses, recentChats } =
    await getAppShellContext();

  return (
    <AppShell
      user={user}
      isAdmin={isAdmin}
      recentAnalyses={recentAnalyses}
      recentChats={recentChats}
    >
      <NotesVideosWorkspace />
    </AppShell>
  );
}
