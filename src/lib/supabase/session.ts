import { isSupabaseConfigured } from "@/config/env";
import { createClient } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/supabase/admin";
import type { AppUserSummary } from "@/components/AppShell";

export interface StudyTaskSummary {
  id: string;
  task_date: string;
  module: number;
  topic: string;
  task_type: "study" | "practice" | "revision";
  estimated_minutes: number;
  notes_hint: string | null;
  is_completed: boolean;
}

export async function getAppShellContext(): Promise<{
  user: AppUserSummary | null;
  isAdmin: boolean;
  onboardingCompleted: boolean;
  examDate: string | null;
  todayTask: StudyTaskSummary | null;
  missedTaskCount: number;
  recentAnalyses: Array<{ id: string; title: string | null }>;
  recentChats: Array<{ id: string; title: string | null }>;
  supabaseReady: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return {
      user: null,
      isAdmin: false,
      onboardingCompleted: true,
      examDate: null,
      todayTask: null,
      missedTaskCount: 0,
      recentAnalyses: [],
      recentChats: [],
      supabaseReady: false,
    };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        user: null,
        isAdmin: false,
        onboardingCompleted: true,
        examDate: null,
        todayTask: null,
        missedTaskCount: 0,
        recentAnalyses: [],
        recentChats: [],
        supabaseReady: true,
      };
    }

    const todayIso = new Date().toISOString().slice(0, 10);

    const [{ data: profile }, { data: analyses }, { data: chats }, { data: tasks }] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("display_name, avatar_url, email, onboarding_completed, exam_date")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("pyq_analyses")
          .select("id, title")
          .eq("user_id", user.id)
          .eq("status", "completed")
          .order("created_at", { ascending: false })
          .limit(3),
        supabase
          .from("chat_sessions")
          .select("id, title")
          .eq("user_id", user.id)
          .order("updated_at", { ascending: false })
          .limit(5),
        supabase
          .from("study_tasks")
          .select("id, task_date, module, topic, task_type, estimated_minutes, notes_hint, is_completed")
          .eq("user_id", user.id)
          .order("task_date", { ascending: true }),
      ]);

    const taskList = (tasks ?? []) as StudyTaskSummary[];
    const missedTaskCount = taskList.filter(
      (t) => !t.is_completed && t.task_date < todayIso
    ).length;
    const todayTask =
      taskList.find((t) => !t.is_completed && t.task_date === todayIso) ??
      taskList.find((t) => !t.is_completed && t.task_date >= todayIso) ??
      taskList.find((t) => !t.is_completed) ??
      null;

    const displayName =
      profile?.display_name ||
      (user.user_metadata?.full_name as string | undefined) ||
      user.email?.split("@")[0] ||
      "Student";

    return {
      user: {
        id: user.id,
        email: profile?.email ?? user.email ?? null,
        displayName,
        avatarUrl:
          profile?.avatar_url ??
          (user.user_metadata?.avatar_url as string | undefined) ??
          null,
      },
      isAdmin: isAdminEmail(user.email),
      onboardingCompleted: profile?.onboarding_completed ?? false,
      examDate: profile?.exam_date ?? null,
      todayTask,
      missedTaskCount,
      recentAnalyses: analyses ?? [],
      recentChats: chats ?? [],
      supabaseReady: true,
    };
  } catch {
    return {
      user: null,
      isAdmin: false,
      onboardingCompleted: true,
      examDate: null,
      todayTask: null,
      missedTaskCount: 0,
      recentAnalyses: [],
      recentChats: [],
      supabaseReady: false,
    };
  }
}
