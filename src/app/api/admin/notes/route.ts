import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createAdminServiceClient,
  getStudyMaterialPublicUrl,
  requireAdminUser,
} from "@/lib/supabase/admin";

const CreateNoteSchema = z.object({
  module: z.number().int().min(1).max(5),
  topic: z.string().max(200).optional(),
  title: z.string().min(2).max(200),
  source: z.string().min(1).max(200),
  credit: z.string().min(1).max(200),
  storagePath: z.string().min(1),
  fileName: z.string().min(1),
  fileSize: z.number().int().positive(),
  pageCount: z.number().int().min(0).default(0),
});

export async function GET() {
  try {
    const auth = await requireAdminUser();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const adminClient = createAdminServiceClient();
    const { data, error } = await adminClient
      .from("module_notes")
      .select("*")
      .order("module", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      notes: (data ?? []).map((n) => ({
        ...n,
        pdfUrl: getStudyMaterialPublicUrl(n.storage_path),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load notes." },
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
    const parsed = CreateNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Title, module, source, credit, and PDF are all required.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const adminClient = createAdminServiceClient();
    const { data, error } = await adminClient
      .from("module_notes")
      .insert({
        module: parsed.data.module,
        topic: parsed.data.topic?.trim() || null,
        title: parsed.data.title.trim(),
        source: parsed.data.source.trim(),
        credit: parsed.data.credit.trim(),
        storage_path: parsed.data.storagePath,
        file_name: parsed.data.fileName,
        file_size: parsed.data.fileSize,
        page_count: parsed.data.pageCount,
        uploaded_by: auth.user.id,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        note: {
          ...data,
          pdfUrl: getStudyMaterialPublicUrl(data.storage_path),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save note." },
      { status: 500 }
    );
  }
}
