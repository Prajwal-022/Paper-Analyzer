import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBcs515bPaper } from "@/lib/pyq/validation";

const UpdateQuestionSchema = z.object({
  id: z.string().uuid().optional(),
  q_no: z.number().int().min(0).max(50),
  sub_part: z.string().nullable().default(null),
  text_verbatim: z.string().min(1),
  marks: z.number().int().min(0).max(100),
  module: z.number().int().min(1).max(5),
  ai_classified: z.boolean().default(false),
  level: z.string().nullable().default(null),
  co: z.string().nullable().default(null),
  page: z.number().int().min(1).default(1),
  has_figure: z.boolean().default(false),
  text_match_score: z.number().min(0).max(1).nullable().default(null),
  is_flagged: z.boolean().default(false),
  flag_reason: z.string().nullable().default(null),
  is_verified: z.boolean().default(false),
});

const PatchPaperSchema = z.object({
  course_code: z.string().optional(),
  exam_session: z.string().optional(),
  paper_type: z.enum(["SEE", "make-up", "model", "other"]).optional(),
  is_scanned: z.boolean().optional(),
  page_count: z.number().int().min(0).optional(),
  questions: z.array(UpdateQuestionSchema).optional(),
  confirm: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const { data: paper, error: paperErr } = await supabase
      .from("pyq_papers")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (paperErr || !paper) {
      return NextResponse.json({ error: "Paper not found." }, { status: 404 });
    }

    const { data: questions, error: qErr } = await supabase
      .from("pyq_questions")
      .select(
        "id, paper_id, user_id, q_no, sub_part, text_verbatim, marks, module, ai_classified, level, co, page, has_figure, text_match_score, is_flagged, flag_reason, is_verified"
      )
      .eq("paper_id", id)
      .eq("user_id", user.id)
      .order("q_no", { ascending: true })
      .order("sub_part", { ascending: true });

    if (qErr) {
      return NextResponse.json({ error: qErr.message }, { status: 500 });
    }

    const { data: signedData } = await supabase.storage
      .from("pyq-pdfs")
      .createSignedUrl(paper.storage_path, 3600);

    return NextResponse.json({
      paper,
      questions: questions ?? [],
      pdfUrl: signedData?.signedUrl ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load paper." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const { data: existingPaper } = await supabase
      .from("pyq_papers")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!existingPaper) {
      return NextResponse.json({ error: "Paper not found." }, { status: 404 });
    }

    const body = await request.json();
    const parsed = PatchPaperSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const payload = parsed.data;
    const nextCourseCode = payload.course_code ?? existingPaper.course_code;
    const isBcs = isBcs515bPaper(nextCourseCode);

    if (payload.questions) {
      // Preserve existing embeddings when verbatim text is unchanged
      const { data: existingQs } = await supabase
        .from("pyq_questions")
        .select("id, text_verbatim, embedding")
        .eq("paper_id", id)
        .eq("user_id", user.id);

      const embeddingByText = new Map<string, unknown>();
      for (const eq of existingQs ?? []) {
        if (eq.embedding) {
          embeddingByText.set(eq.text_verbatim.trim(), eq.embedding);
        }
      }

      await supabase
        .from("pyq_questions")
        .delete()
        .eq("paper_id", id)
        .eq("user_id", user.id);

      if (payload.questions.length > 0) {
        const rows = payload.questions.map((q) => ({
          paper_id: id,
          user_id: user.id,
          q_no: q.q_no,
          sub_part: q.sub_part,
          text_verbatim: q.text_verbatim.trim(),
          marks: q.marks,
          module: q.module,
          ai_classified: q.ai_classified,
          level: q.level,
          co: q.co,
          page: q.page,
          has_figure: q.has_figure,
          text_match_score: q.text_match_score,
          is_flagged: q.is_verified ? false : q.is_flagged,
          flag_reason: q.is_verified ? null : q.flag_reason,
          is_verified: q.is_verified,
          embedding: embeddingByText.get(q.text_verbatim.trim()) ?? null,
        }));

        const { error: insertErr } = await supabase
          .from("pyq_questions")
          .insert(rows);

        if (insertErr) {
          return NextResponse.json({ error: insertErr.message }, { status: 500 });
        }
      }
    }

    const paperUpdate: Record<string, unknown> = {
      course_code: nextCourseCode,
      exam_session: payload.exam_session ?? existingPaper.exam_session,
      paper_type: payload.paper_type ?? existingPaper.paper_type,
      is_scanned: payload.is_scanned ?? existingPaper.is_scanned,
      page_count: payload.page_count ?? existingPaper.page_count,
      is_bcs515b: isBcs,
    };

    if (!isBcs) {
      paperUpdate.status = "excluded";
    } else if (payload.confirm) {
      paperUpdate.status = "confirmed";
      paperUpdate.confirmed_at = new Date().toISOString();
    } else if (existingPaper.status === "excluded" && isBcs) {
      paperUpdate.status = "ready_for_review";
    }

    const { data: updatedPaper, error: updErr } = await supabase
      .from("pyq_papers")
      .update(paperUpdate)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    const { data: updatedQuestions } = await supabase
      .from("pyq_questions")
      .select(
        "id, paper_id, user_id, q_no, sub_part, text_verbatim, marks, module, ai_classified, level, co, page, has_figure, text_match_score, is_flagged, flag_reason, is_verified"
      )
      .eq("paper_id", id)
      .eq("user_id", user.id)
      .order("q_no", { ascending: true })
      .order("sub_part", { ascending: true });

    return NextResponse.json({
      paper: updatedPaper,
      questions: updatedQuestions ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save changes." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const { data: paper } = await supabase
      .from("pyq_papers")
      .select("id, storage_path")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!paper) {
      return NextResponse.json({ error: "Paper not found." }, { status: 404 });
    }

    await supabase.storage.from("pyq-pdfs").remove([paper.storage_path]);
    await supabase
      .from("pyq_papers")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete paper." },
      { status: 500 }
    );
  }
}
