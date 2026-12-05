import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getStudyMaterialPublicUrl } from "@/lib/supabase/admin";
import { buildBcs515bRoadmap } from "@/lib/planner/aiRoadmap";
import { solveTargetGrades } from "@/lib/planner/targetCalc";
import type { PyqAnalysisOutput } from "@/lib/pyq/types";

const SubjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  code: z.string().max(30).optional(),
  credits: z.number().min(0).max(10),
  cie: z.number().min(0).max(50),
  isAi: z.boolean().optional(),
});

const EarlierSemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(60),
  credits: z.number().min(0).max(60),
  sgpa: z.number().min(0).max(10),
});

const SaveTargetSchema = z.object({
  subjects: z.array(SubjectSchema).min(1).max(15),
  earlierSemesters: z.array(EarlierSemSchema).max(12),
  targetMode: z.enum(["sgpa", "cgpa"]),
  targetValue: z.number().min(0).max(10),
});

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const [profileRes, planRes, publishedRes, notesRes, videosRes] =
      await Promise.all([
        user
          ? supabase
              .from("profiles")
              .select("cie_marks, confidence")
              .eq("id", user.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        user
          ? supabase
              .from("target_plans")
              .select("*")
              .eq("user_id", user.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        supabase
          .from("pre_analyzed_papers")
          .select("results")
          .eq("is_published", true)
          .eq("source_type", "pipeline"),
        supabase
          .from("module_notes")
          .select("id, module, title, source, storage_path"),
        supabase
          .from("youtube_videos")
          .select("id, module, title, topic, youtube_url"),
      ]);

    const profile = profileRes.data;
    const savedPlan = planRes.data;

    const defaultSubjects = [
      {
        id: "bcs515b",
        code: "BCS515B",
        name: "Artificial Intelligence",
        credits: 3,
        cie: profile?.cie_marks ?? 38,
        isAi: true,
      },
      {
        id: "sub-2",
        code: "BCS501",
        name: "Software Engineering & Project Management",
        credits: 4,
        cie: 36,
        isAi: false,
      },
      {
        id: "sub-3",
        code: "BCS502",
        name: "Computer Networks",
        credits: 4,
        cie: 35,
        isAi: false,
      },
      {
        id: "sub-4",
        code: "BCS503",
        name: "Theory of Computation",
        credits: 4,
        cie: 34,
        isAi: false,
      },
    ];

    const confidenceRaw = (profile?.confidence ?? {}) as Record<string, number>;
    const confidence: Record<number, number> = {
      1: confidenceRaw["1"] ?? 3,
      2: confidenceRaw["2"] ?? 3,
      3: confidenceRaw["3"] ?? 3,
      4: confidenceRaw["4"] ?? 3,
      5: confidenceRaw["5"] ?? 3,
    };

    const publishedOutputs = (publishedRes.data ?? [])
      .map((r) => r.results as PyqAnalysisOutput | null)
      .filter(Boolean) as PyqAnalysisOutput[];

    const notes = (notesRes.data ?? []).map((n) => ({
      id: n.id,
      module: n.module,
      title: n.title,
      source: n.source,
      pdfUrl: getStudyMaterialPublicUrl(n.storage_path),
    }));

    const roadmap = buildBcs515bRoadmap({
      confidence,
      publishedResults: publishedOutputs,
      notes,
      videos: videosRes.data ?? [],
    });

    return NextResponse.json({
      signedIn: Boolean(user),
      plan: savedPlan ?? {
        subjects: defaultSubjects,
        earlier_semesters: [],
        target_mode: "sgpa",
        target_value: 8.0,
      },
      roadmap,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load target planner.",
      },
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
      return NextResponse.json({ error: "Please sign in to save your plan." }, { status: 401 });
    }

    const body = await request.json();
    const parsed = SaveTargetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid target planner inputs.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { subjects, earlierSemesters, targetMode, targetValue } = parsed.data;
    const solution = solveTargetGrades({
      subjects,
      earlierSemesters,
      targetMode,
      targetValue,
    });

    const { data: saved, error: upsertErr } = await supabase
      .from("target_plans")
      .upsert(
        {
          user_id: user.id,
          subjects,
          earlier_semesters: earlierSemesters,
          target_mode: targetMode,
          target_value: targetValue,
        },
        { onConflict: "user_id" }
      )
      .select("*")
      .single();

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    return NextResponse.json({ plan: saved, solution });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save plan." },
      { status: 500 }
    );
  }
}
