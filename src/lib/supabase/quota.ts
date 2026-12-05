import type { SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/config/env";

export type QuotaKind = "papers_extracted" | "analyses_run" | "chat_messages";

function getLimit(kind: QuotaKind): number {
  switch (kind) {
    case "papers_extracted":
      return serverEnv.dailyPyqPaperLimit;
    case "analyses_run":
      return serverEnv.dailyPyqAnalysisLimit;
    case "chat_messages":
      return serverEnv.dailyChatLimit;
  }
}

export async function getDailyUsage(
  supabase: SupabaseClient,
  userId: string
): Promise<{
  papers_extracted: number;
  analyses_run: number;
  chat_messages: number;
  limits: {
    papers_extracted: number;
    analyses_run: number;
    chat_messages: number;
  };
}> {
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await supabase
    .from("daily_usage")
    .select("papers_extracted, analyses_run, chat_messages")
    .eq("user_id", userId)
    .eq("usage_date", today)
    .maybeSingle();

  return {
    papers_extracted: data?.papers_extracted ?? 0,
    analyses_run: data?.analyses_run ?? 0,
    chat_messages: data?.chat_messages ?? 0,
    limits: {
      papers_extracted: serverEnv.dailyPyqPaperLimit,
      analyses_run: serverEnv.dailyPyqAnalysisLimit,
      chat_messages: serverEnv.dailyChatLimit,
    },
  };
}

export async function checkUserQuota(
  supabase: SupabaseClient,
  userId: string,
  kind: QuotaKind
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const usage = await getDailyUsage(supabase, userId);
  const used = usage[kind];
  const limit = getLimit(kind);
  return { allowed: used < limit, used, limit };
}

export async function incrementUserQuota(
  supabase: SupabaseClient,
  userId: string,
  kind: QuotaKind
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const { data: existing } = await supabase
    .from("daily_usage")
    .select("id, papers_extracted, analyses_run, chat_messages")
    .eq("user_id", userId)
    .eq("usage_date", today)
    .maybeSingle();

  if (!existing) {
    await supabase.from("daily_usage").insert({
      user_id: userId,
      usage_date: today,
      papers_extracted: kind === "papers_extracted" ? 1 : 0,
      analyses_run: kind === "analyses_run" ? 1 : 0,
      chat_messages: kind === "chat_messages" ? 1 : 0,
    });
  } else {
    await supabase
      .from("daily_usage")
      .update({
        [kind]: (existing[kind] ?? 0) + 1,
      })
      .eq("id", existing.id);
  }
}
