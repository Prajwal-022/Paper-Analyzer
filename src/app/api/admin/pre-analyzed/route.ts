import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createAdminServiceClient,
  getStudyMaterialPublicUrl,
  requireAdminUser,
} from "@/lib/supabase/admin";

const PublishPipelineSchema = z.object({
  sourceType: z.literal("pipeline"),
  analysisId: z.string().uuid(),
  title: z.string().min(2).max(200),
  description: z.string().max(500).optional(),
  publish: z.boolean().default(true),
});

const PublishAdminPdfSchema = z.object({
  sourceType: z.literal("admin_pdf"),
  title: z.string().min(2).max(200),
  description: z.string().max(500).optional(),
  selectedModules: z.array(z.number().int().min(1).max(5)).min(1).max(5),
  storagePath: z.string().min(1),
  fileName: z.string().min(1),
  fileSize: z.number().int().positive(),
  examPaperCount: z.number().int().min(0).default(0),
  modelPaperCount: z.number().int().min(0).default(0),
  publish: z.boolean().default(true),
});

const CreatePreAnalyzedSchema = z.discriminatedUnion("sourceType", [
  PublishPipelineSchema,
  PublishAdminPdfSchema,
]);

export async function GET() {
  try {
    const auth = await requireAdminUser();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const adminClient = createAdminServiceClient();

    const [{ data: preAnalyzed, error: preErr }, { data: myAnalyses, error: aErr }] =
      await Promise.all([
        adminClient
          .from("pre_analyzed_papers")
          .select("*")
          .order("created_at", { ascending: false }),
        auth.supabase
          .from("pyq_analyses")
          .select(
            "id, title, selected_modules, status, exam_paper_count, model_paper_count, created_at"
          )
          .eq("user_id", auth.user.id)
          .eq("status", "completed")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);

    if (preErr) {
      return NextResponse.json({ error: preErr.message }, { status: 500 });
    }
    if (aErr) {
      return NextResponse.json({ error: aErr.message }, { status: 500 });
    }

    const enriched = (preAnalyzed ?? []).map((item) => ({
      ...item,
      pdfUrl: item.pdf_storage_path
        ? getStudyMaterialPublicUrl(item.pdf_storage_path)
        : null,
    }));

    return NextResponse.json({
      preAnalyzed: enriched,
      completedAnalyses: myAnalyses ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load admin data." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminUser();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const parsed = CreatePreAnalyzedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid pre-analyzed paper payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const adminClient = createAdminServiceClient();
    const nowIso = new Date().toISOString();

    if (parsed.data.sourceType === "pipeline") {
      const { analysisId, title, description, publish } = parsed.data;
      const { data: analysis, error: fetchErr } = await auth.supabase
        .from("pyq_analyses")
        .select("*")
        .eq("id", analysisId)
        .eq("user_id", auth.user.id)
        .maybeSingle();

      if (fetchErr || !analysis || analysis.status !== "completed" || !analysis.results) {
        return NextResponse.json(
          { error: "Completed PYQ analysis not found." },
          { status: 404 }
        );
      }

      const { data: inserted, error: insertErr } = await adminClient
        .from("pre_analyzed_papers")
        .insert({
          title: title.trim(),
          description: description?.trim() || null,
          source_type: "pipeline",
          source_label: null,
          selected_modules: analysis.selected_modules,
          exam_paper_count: analysis.exam_paper_count,
          model_paper_count: analysis.model_paper_count,
          paper_ids: analysis.paper_ids,
          dedup_notices: analysis.dedup_notices ?? [],
          results: analysis.results,
          is_published: publish,
          published_by: auth.user.id,
          published_at: publish ? nowIso : null,
        })
        .select("*")
        .single();

      if (insertErr) {
        return NextResponse.json({ error: insertErr.message }, { status: 500 });
      }

      return NextResponse.json({ item: inserted }, { status: 201 });
    }

    // Mode B: Ready-made analysis PDF uploaded directly by admin
    const {
      title,
      description,
      selectedModules,
      storagePath,
      fileName,
      fileSize,
      examPaperCount,
      modelPaperCount,
      publish,
    } = parsed.data;

    const { data: inserted, error: insertErr } = await adminClient
      .from("pre_analyzed_papers")
      .insert({
        title: title.trim(),
        description: description?.trim() || null,
        source_type: "admin_pdf",
        source_label: "uploaded by admin",
        selected_modules: Array.from(new Set(selectedModules)).sort((a, b) => a - b),
        exam_paper_count: examPaperCount,
        model_paper_count: modelPaperCount,
        pdf_storage_path: storagePath,
        pdf_file_name: fileName,
        pdf_file_size: fileSize,
        is_published: publish,
        published_by: auth.user.id,
        published_at: publish ? nowIso : null,
      })
      .select("*")
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        item: {
          ...inserted,
          pdfUrl: getStudyMaterialPublicUrl(storagePath),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save pre-analyzed paper." },
      { status: 500 }
    );
  }
}
