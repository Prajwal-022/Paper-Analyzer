import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getDailyUsage } from "@/lib/supabase/quota";
import { MAX_PDF_SIZE_BYTES } from "@/lib/pyq/validation";

const RegisterPaperSchema = z.object({
  fileName: z.string().min(1).max(255),
  fileSize: z.number().int().positive().max(MAX_PDF_SIZE_BYTES),
  fileHash: z.string().regex(/^[a-f0-9]{64}$/),
  storagePath: z.string().min(1),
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

    const [papersRes, analysesRes, usage] = await Promise.all([
      supabase
        .from("pyq_papers")
        .select(
          "id, user_id, file_name, file_size, file_hash, storage_path, status, error_message, course_code, exam_session, paper_type, is_scanned, is_bcs515b, validation_warnings, page_count, confirmed_at, created_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("pyq_analyses")
        .select(
          "id, title, paper_ids, selected_modules, status, exam_paper_count, model_paper_count, dedup_notices, error_message, created_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
      getDailyUsage(supabase, user.id),
    ]);

    if (papersRes.error) {
      return NextResponse.json(
        { error: papersRes.error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      papers: papersRes.data ?? [],
      analyses: analysesRes.data ?? [],
      usage,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load papers." },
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
    const parsed = RegisterPaperSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid PDF upload metadata.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { fileName, fileSize, fileHash, storagePath } = parsed.data;

    // Ensure storagePath is scoped under the authenticated user's folder
    if (!storagePath.startsWith(`${user.id}/`)) {
      return NextResponse.json(
        { error: "Storage path must belong to the current user." },
        { status: 403 }
      );
    }

    // Check if a paper with the exact same SHA-256 hash was already processed
    const { data: existing } = await supabase
      .from("pyq_papers")
      .select("*")
      .eq("user_id", user.id)
      .eq("file_hash", fileHash)
      .maybeSingle();

    if (existing) {
      const reused =
        existing.status === "ready_for_review" ||
        existing.status === "confirmed" ||
        existing.status === "excluded";

      // If it previously failed or hit quota, queue it again for resume
      if (existing.status === "failed" || existing.status === "quota_paused") {
        const { data: updated } = await supabase
          .from("pyq_papers")
          .update({
            status: "queued",
            error_message: null,
            file_name: fileName,
          })
          .eq("id", existing.id)
          .select("*")
          .single();

        return NextResponse.json({
          paper: updated ?? existing,
          reused: false,
          resumed: true,
        });
      }

      return NextResponse.json({
        paper: existing,
        reused,
      });
    }

    const { data: created, error: insertErr } = await supabase
      .from("pyq_papers")
      .insert({
        user_id: user.id,
        file_name: fileName,
        file_size: fileSize,
        file_hash: fileHash,
        storage_path: storagePath,
        status: "queued",
      })
      .select("*")
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({ paper: created, reused: false }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to register paper." },
      { status: 500 }
    );
  }
}
