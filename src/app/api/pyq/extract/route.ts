import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { checkUserQuota, incrementUserQuota } from "@/lib/supabase/quota";
import {
  extractQuestionsFromPdf,
  QuotaExhaustedError,
} from "@/lib/ai/gemini";
import {
  MAX_PDF_SIZE_BYTES,
  validateExtractedPaper,
} from "@/lib/pyq/validation";
import { isPdfMagicBytes } from "@/lib/utils";

const ExtractRequestSchema = z.object({
  paperId: z.string().uuid(),
});

export async function POST(request: Request) {
  let paperIdForError: string | null = null;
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
    const parsed = ExtractRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid paper ID." }, { status: 400 });
    }

    const { paperId } = parsed.data;
    paperIdForError = paperId;

    const { data: paper, error: paperErr } = await supabase
      .from("pyq_papers")
      .select("*")
      .eq("id", paperId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (paperErr || !paper) {
      return NextResponse.json({ error: "Paper not found." }, { status: 404 });
    }

    // Reuse cached results if already processed (never re-run finished papers)
    if (
      paper.status === "ready_for_review" ||
      paper.status === "confirmed" ||
      paper.status === "excluded"
    ) {
      const { data: existingQuestions } = await supabase
        .from("pyq_questions")
        .select("*")
        .eq("paper_id", paper.id)
        .eq("user_id", user.id)
        .order("q_no", { ascending: true });

      return NextResponse.json({
        paper,
        questions: existingQuestions ?? [],
        reused: true,
      });
    }

    // Check per-user daily quota
    const quota = await checkUserQuota(supabase, user.id, "papers_extracted");
    if (!quota.allowed) {
      await supabase
        .from("pyq_papers")
        .update({
          status: "quota_paused",
          error_message: `Daily paper reading limit reached (${quota.used}/${quota.limit}). Your progress is saved — resume tomorrow.`,
        })
        .eq("id", paper.id)
        .eq("user_id", user.id);

      return NextResponse.json(
        {
          quotaExhausted: true,
          error: `Daily limit reached (${quota.used}/${quota.limit} papers). Progress saved so you can resume without redoing finished papers.`,
        },
        { status: 429 }
      );
    }

    // Mark extracting
    await supabase
      .from("pyq_papers")
      .update({ status: "extracting", error_message: null })
      .eq("id", paper.id)
      .eq("user_id", user.id);

    // Download PDF from Supabase Storage (never uploaded through server route)
    const { data: fileBlob, error: downloadErr } = await supabase.storage
      .from("pyq-pdfs")
      .download(paper.storage_path);

    if (downloadErr || !fileBlob) {
      throw new Error(
        downloadErr?.message || "Could not download PDF from Supabase Storage."
      );
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_PDF_SIZE_BYTES) {
      throw new Error("PDF exceeds the 20 MB maximum file size.");
    }
    if (!isPdfMagicBytes(arrayBuffer)) {
      throw new Error("Uploaded file does not appear to be a valid PDF.");
    }

    const pdfBuffer = Buffer.from(arrayBuffer);

    // One Gemini call per paper, PDF attached, strict JSON schema
    const rawExtraction = await extractQuestionsFromPdf(
      pdfBuffer,
      paper.file_name
    );

    // Validate in code (BCS515B check, Q1-Q10 check, 20-mark sum, module mapping)
    const validated = validateExtractedPaper(rawExtraction);

    // Replace existing question rows cleanly
    await supabase
      .from("pyq_questions")
      .delete()
      .eq("paper_id", paper.id)
      .eq("user_id", user.id);

    let insertedQuestions: unknown[] = [];
    if (validated.questions.length > 0) {
      const rows = validated.questions.map((q) => ({
        paper_id: paper.id,
        user_id: user.id,
        q_no: q.q_no,
        sub_part: q.sub_part,
        text_verbatim: q.text_verbatim,
        marks: q.marks,
        module: q.module,
        ai_classified: q.ai_classified,
        level: q.level,
        co: q.co,
        page: q.page,
        has_figure: q.has_figure,
        text_match_score: q.text_match_score,
        is_flagged: q.is_flagged,
        flag_reason: q.flag_reason,
        is_verified: q.is_verified,
      }));

      const { data: inserted, error: qInsertErr } = await supabase
        .from("pyq_questions")
        .insert(rows)
        .select("*");

      if (qInsertErr) {
        throw new Error(qInsertErr.message);
      }
      insertedQuestions = inserted ?? [];
    }

    const nextStatus = validated.isBcs515b ? "ready_for_review" : "excluded";

    const { data: updatedPaper, error: updErr } = await supabase
      .from("pyq_papers")
      .update({
        status: nextStatus,
        course_code: rawExtraction.course_code || null,
        exam_session: rawExtraction.exam_session || null,
        paper_type: rawExtraction.paper_type,
        is_bcs515b: validated.isBcs515b,
        validation_warnings: validated.warnings,
        raw_extraction: rawExtraction,
        error_message: validated.isBcs515b
          ? null
          : validated.warnings[0] ?? "Non-BCS515B paper excluded.",
      })
      .eq("id", paper.id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updErr) {
      throw new Error(updErr.message);
    }

    await incrementUserQuota(supabase, user.id, "papers_extracted");

    return NextResponse.json({
      paper: updatedPaper,
      questions: insertedQuestions,
      reused: false,
    });
  } catch (err) {
    const supabase = await createClient().catch(() => null);

    if (err instanceof QuotaExhaustedError) {
      if (supabase && paperIdForError && userIdForError) {
        await supabase
          .from("pyq_papers")
          .update({
            status: "quota_paused",
            error_message: err.message,
          })
          .eq("id", paperIdForError)
          .eq("user_id", userIdForError);
      }
      return NextResponse.json(
        { quotaExhausted: true, error: err.message },
        { status: 429 }
      );
    }

    const message =
      err instanceof Error ? err.message : "Failed to extract questions from PDF.";

    if (supabase && paperIdForError && userIdForError) {
      await supabase
        .from("pyq_papers")
        .update({
          status: "failed",
          error_message: message,
        })
        .eq("id", paperIdForError)
        .eq("user_id", userIdForError);
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
