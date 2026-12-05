import React from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { HomeWorkspace } from "@/components/HomeWorkspace";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string; new?: string }>;
}) {
  const sp = await searchParams;
  const {
    user,
    isAdmin,
    onboardingCompleted,
    examDate,
    todayTask,
    missedTaskCount,
    recentAnalyses,
    recentChats,
    supabaseReady,
  } = await getAppShellContext();

  if (user && !onboardingCompleted && !sp.session) {
    redirect("/onboarding");
  }

  return (
    <AppShell
      user={user}
      isAdmin={isAdmin}
      recentAnalyses={recentAnalyses}
      recentChats={recentChats}
    >
      <HomeWorkspace
        user={user}
        supabaseReady={supabaseReady}
        examDate={examDate}
        initialTodayTask={todayTask}
        initialMissedCount={missedTaskCount}
        initialSessionId={sp.session}
        isNewChat={sp.new === "1"}
      />
    </AppShell>
  );
}
