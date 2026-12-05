import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { checkUserQuota, incrementUserQuota } from "@/lib/supabase/quota";
import {
  embedTexts,
  labelCandidatePairsBatch,
  QuotaExhaustedError,
} from "@/lib/ai/gemini";
import {
  buildModuleGroupsAndRank,
  deduplicatePapers,
  shortlistCandidatePairs,
  type PaperWithQuestions,
} from "@/lib/pyq/analysis";
import type { ModuleNumber } from "@/config/subject";
import type { PyqPaperRecord, PyqQuestionRecord } from "@/lib/pyq/types";

const AnalyzeRequestSchema = z.object({
  paperIds: z.array(z.string().uuid()).min(1).max(10),
  selectedModules: z
    .array(z.number().int().min(1).max(5))
    .min(1)
    .max(5),
  title: z.string().max(160).optional(),
  analysisId: z.string().uuid().optional(),
});

function parsePgVector(raw: unknown): number[] | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    return raw.map((v) => Number(v));
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((v) => Number(v));
    } catch {
      return null;
    }
  }
  return null;
}

export async function POST(request: Request) {
  let analysisRecordId: string | null = null;
  let userIdForError: string | null = null;

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }
    userIdForError = user.id;

    const body = await request.json();
    const parsed = AnalyzeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please choose 1–10 papers and at least 1 module." },
        { status: 400 }
      );
    }

    const selectedModules = Array.from(
      new Set(parsed.data.selectedModules)
    ).sort((a, b) => a - b) as ModuleNumber[];

    // Check daily analysis quota
    const quota = await checkUserQuota(supabase, user.id, "analyses_run");
    if (!quota.allowed) {
      return NextResponse.json(
        {
          quotaExhausted: true,
          error: `Daily analysis limit reached (${quota.used}/${quota.limit}). Your extracted papers and progress are saved.`,
        },
        { status: 429 }
      );
    }

    // Load papers owned by user
    const { data: papers, error: papersErr } = await supabase
      .from("pyq_papers")
      .select("*")
      .in("id", parsed.data.paperIds)
      .eq("user_id", user.id);

    if (papersErr) {
      return NextResponse.json({ error: papersErr.message }, { status: 500 });
    }

    // Filter out non-BCS515B and unconfirmed papers
    const validPapers = (papers ?? []).filter(
      (p) => p.is_bcs515b && p.status === "confirmed"
    ) as PyqPaperRecord[];

    if (validPapers.length === 0) {
      return NextResponse.json(
        {
          error:
            "No confirmed BCS515B papers found. Please review and confirm at least one BCS515B paper before analyzing.",
        },
        { status: 400 }
      );
    }

    // Create or reuse analysis row so quota errors pause cleanly
    if (parsed.data.analysisId) {
      analysisRecordId = parsed.data.analysisId;
      await supabase
        .from("pyq_analyses")
        .update({
          status: "grouping",
          error_message: null,
          paper_ids: validPapers.map((p) => p.id),
          selected_modules: selectedModules,
        })
        .eq("id", analysisRecordId)
        .eq("user_id", user.id);
    } else {
      const { data: createdAnalysis, error: createErr } = await supabase
        .from("pyq_analyses")
        .insert({
          user_id: user.id,
          title:
            parsed.data.title ||
            `BCS515B Analysis (${validPapers.length} paper${validPapers.length === 1 ? "" : "s"})`,
          paper_ids: validPapers.map((p) => p.id),
          selected_modules: selectedModules,
          status: "grouping",
        })
        .select("id")
        .single();

      if (createErr || !createdAnalysis) {
        throw new Error(createErr?.message || "Could not create analysis record.");
      }
      analysisRecordId = createdAnalysis.id;
    }

    // Load questions for valid papers
    const { data: allQuestions, error: qErr } = await supabase
      .from("pyq_questions")
      .select("*")
      .in(
        "paper_id",
        validPapers.map((p) => p.id)
      )
      .eq("user_id", user.id);

    if (qErr) {
      throw new Error(qErr.message);
    }

    const questionsByPaper = new Map<string, PyqQuestionRecord[]>();
    for (const row of allQuestions ?? []) {
      const q: PyqQuestionRecord = {
        ...row,
        embedding: parsePgVector(row.embedding),
      };
      const list = questionsByPaper.get(q.paper_id) ?? [];
      list.push(q);
      questionsByPaper.set(q.paper_id, list);
    }

    const papersWithQuestions: PaperWithQuestions[] = validPapers.map((paper) => ({
      paper,
      questions: questionsByPaper.get(paper.id) ?? [],
    }));

    // Step 7: Deduplicate same paper uploaded twice
    const { uniquePapers, dedupNotices } = deduplicatePapers(papersWithQuestions);

    // Step 8a: Generate 768-dim embeddings for selected-module questions that lack cached embeddings
    const questionsNeedingEmbedding = uniquePapers.flatMap((p) =>
      p.questions.filter(
        (q) =>
          selectedModules.includes(q.module) &&
          (!q.embedding || q.embedding.length === 0)
      )
    );

    if (questionsNeedingEmbedding.length > 0) {
      const vectors = await embedTexts(
        questionsNeedingEmbedding.map((q) => q.text_verbatim)
      );
      for (let i = 0; i < questionsNeedingEmbedding.length; i++) {
        const vec = vectors[i];
        if (vec && vec.length > 0) {
          questionsNeedingEmbedding[i].embedding = vec;
          await supabase
            .from("pyq_questions")
            .update({ embedding: JSON.stringify(vec) })
            .eq("id", questionsNeedingEmbedding[i].id)
            .eq("user_id", user.id);
        }
      }
    }

    // Step 8b: Shortlist candidate pairs & make ONE gemini-3.8-flash call per analysis
    const candidatePairs = shortlistCandidatePairs(uniquePapers, selectedModules);
    const pairLabels =
      candidatePairs.length > 0
        ? await labelCandidatePairsBatch(candidatePairs)
        : [];

    // Step 9 & 10: Count and rank strictly in code
    const output = buildModuleGroupsAndRank(
      uniquePapers,
      selectedModules,
      candidatePairs,
      pairLabels,
      dedupNotices
    );

    const { data: savedAnalysis, error: saveErr } = await supabase
      .from("pyq_analyses")
      .update({
        status: "completed",
        exam_paper_count: output.examPaperCount,
        model_paper_count: output.modelPaperCount,
        dedup_notices: output.dedupNotices,
        results: output,
        error_message: null,
      })
      .eq("id", analysisRecordId)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (saveErr) {
      throw new Error(saveErr.message);
    }

    await incrementUserQuota(supabase, user.id, "analyses_run");

    return NextResponse.json({ analysis: savedAnalysis });
  } catch (err) {
    const supabase = await createClient().catch(() => null);

    if (err instanceof QuotaExhaustedError) {
      if (supabase && analysisRecordId && userIdForError) {
        await supabase
          .from("pyq_analyses")
          .update({
            status: "quota_paused",
            error_message: err.message,
          })
          .eq("id", analysisRecordId)
          .eq("user_id", userIdForError);
      }
      return NextResponse.json(
        {
          quotaExhausted: true,
          analysisId: analysisRecordId,
          error: err.message,
        },
        { status: 429 }
      );
    }

    const message =
      err instanceof Error ? err.message : "Failed to complete PYQ analysis.";

    if (supabase && analysisRecordId && userIdForError) {
      await supabase
        .from("pyq_analyses")
        .update({
          status: "failed",
          error_message: message,
        })
        .eq("id", analysisRecordId)
        .eq("user_id", userIdForError);
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
