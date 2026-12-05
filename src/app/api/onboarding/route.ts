import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  generateStudyPlan,
  replanMissedTasks,
} from "@/lib/planner/studyPlan";
import { extractModuleFrequencies } from "@/lib/planner/aiRoadmap";
import type { ModuleNumber } from "@/config/subject";
import type { PyqAnalysisOutput } from "@/lib/pyq/types";

const SaveOnboardingSchema = z.object({
  skip: z.boolean().optional(),
  displayName: z.string().max(100).optional(),
  examDate: z.string().nullable().optional(),
  confidence: z.record(z.string(), z.number().int().min(1).max(5)).optional(),
  hardestTopics: z.array(z.string()).optional(),
  goal: z.string().max(120).optional(),
  cieMarks: z.number().int().min(0).max(50).nullable().optional(),
  studyHoursPerDay: z.number().min(0.5).max(16).optional(),
  preferredTime: z.string().max(40).optional(),
  learningStyle: z
    .enum(["notes", "videos", "questions", "mixed"])
    .optional(),
  attemptType: z.string().max(40).optional(),
  biggestWorry: z.string().max(400).optional(),
});

const PatchTaskSchema = z.object({
  taskId: z.string().uuid().optional(),
  isCompleted: z.boolean().optional(),
  replan: z.boolean().optional(),
});

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const [{ data: profile }, { data: tasks }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("study_tasks")
        .select("*")
        .eq("user_id", user.id)
        .order("task_date", { ascending: true }),
    ]);

    return NextResponse.json({ profile, tasks: tasks ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load plan." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json();
    const parsed = SaveOnboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid onboarding fields.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const confidenceMap: Record<number, number> = {
      1: d.confidence?.["1"] ?? 3,
      2: d.confidence?.["2"] ?? 3,
      3: d.confidence?.["3"] ?? 3,
      4: d.confidence?.["4"] ?? 3,
      5: d.confidence?.["5"] ?? 3,
    };

    const profilePayload: Record<string, unknown> = {
      id: user.id,
      email: user.email ?? null,
      onboarding_completed: true,
    };

    if (!d.skip) {
      if (d.displayName?.trim()) profilePayload.display_name = d.displayName.trim();
      if (d.examDate !== undefined) profilePayload.exam_date = d.examDate || null;
      profilePayload.confidence = confidenceMap;
      if (d.hardestTopics) profilePayload.hardest_topics = d.hardestTopics;
      if (d.goal !== undefined) profilePayload.goal = d.goal || null;
      if (d.cieMarks !== undefined) profilePayload.cie_marks = d.cieMarks;
      if (d.studyHoursPerDay !== undefined)
        profilePayload.study_hours_per_day = d.studyHoursPerDay;
      if (d.preferredTime !== undefined)
        profilePayload.preferred_time = d.preferredTime;
      if (d.learningStyle !== undefined)
        profilePayload.learning_style = d.learningStyle;
      if (d.attemptType !== undefined)
        profilePayload.attempt_type = d.attemptType;
      if (d.biggestWorry !== undefined)
        profilePayload.biggest_worry = d.biggestWorry;
    }

    const { data: savedProfile, error: profErr } = await supabase
      .from("profiles")
      .upsert(profilePayload, { onConflict: "id" })
      .select("*")
      .single();

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 500 });
    }

    // Build day-by-day plan in code (unless skipped with no plan request)
    if (d.skip) {
      return NextResponse.json({ profile: savedProfile, tasks: [] });
    }

    const { data: publishedRows } = await supabase
      .from("pre_analyzed_papers")
      .select("results")
      .eq("is_published", true)
      .eq("source_type", "pipeline");

    const publishedOutputs = (publishedRows ?? [])
      .map((r) => r.results as PyqAnalysisOutput | null)
      .filter(Boolean) as PyqAnalysisOutput[];

    const moduleFrequency = extractModuleFrequencies(publishedOutputs);
    const todayIso = new Date().toISOString().slice(0, 10);

    const generated = generateStudyPlan({
      startDate: todayIso,
      examDate: savedProfile.exam_date ?? null,
      confidence: confidenceMap,
      hardestTopics: d.hardestTopics ?? [],
      studyHoursPerDay: d.studyHoursPerDay ?? 2,
      learningStyle: d.learningStyle ?? "mixed",
      moduleFrequency,
    });

    await supabase.from("study_tasks").delete().eq("user_id", user.id);

    if (generated.length > 0) {
      const rows = generated.map((t) => ({
        user_id: user.id,
        ...t,
      }));
      const { error: taskErr } = await supabase
        .from("study_tasks")
        .insert(rows);
      if (taskErr) {
        return NextResponse.json({ error: taskErr.message }, { status: 500 });
      }
    }

    const { data: savedTasks } = await supabase
      .from("study_tasks")
      .select("*")
      .eq("user_id", user.id)
      .order("task_date", { ascending: true });

    return NextResponse.json({
      profile: savedProfile,
      tasks: savedTasks ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save onboarding." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json();
    const parsed = PatchTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid task update." }, { status: 400 });
    }

    if (parsed.data.taskId && parsed.data.isCompleted !== undefined) {
      await supabase
        .from("study_tasks")
        .update({
          is_completed: parsed.data.isCompleted,
          completed_at: parsed.data.isCompleted
            ? new Date().toISOString()
            : null,
        })
        .eq("id", parsed.data.taskId)
        .eq("user_id", user.id);
    }

    if (parsed.data.replan) {
      const [{ data: profile }, { data: currentTasks }] = await Promise.all([
        supabase
          .from("profiles")
          .select("exam_date")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("study_tasks")
          .select("*")
          .eq("user_id", user.id)
          .order("task_date", { ascending: true }),
      ]);

      const todayIso = new Date().toISOString().slice(0, 10);
      const replanned = replanMissedTasks(
        (currentTasks ?? []).map((t) => ({
          ...t,
          module: t.module as ModuleNumber,
          task_type: t.task_type as "study" | "practice" | "revision",
        })),
        todayIso,
        profile?.exam_date ?? null
      );

      for (const task of replanned) {
        if (!task.is_completed && task.id) {
          await supabase
            .from("study_tasks")
            .update({ task_date: task.task_date })
            .eq("id", task.id)
            .eq("user_id", user.id);
        }
      }
    }

    const { data: updatedTasks } = await supabase
      .from("study_tasks")
      .select("*")
      .eq("user_id", user.id)
      .order("task_date", { ascending: true });

    return NextResponse.json({ tasks: updatedTasks ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update tasks." },
      { status: 500 }
    );
  }
}
