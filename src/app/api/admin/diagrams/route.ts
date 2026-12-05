import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createAdminServiceClient,
  getStudyMaterialPublicUrl,
  requireAdminUser,
} from "@/lib/supabase/admin";

const CreateDiagramSchema = z.object({
  noteId: z.string().uuid().nullable().optional(),
  module: z.number().int().min(1).max(5),
  topic: z.string().min(1).max(200),
  page: z.number().int().min(1).default(1),
  caption: z.string().min(2).max(300),
  storagePath: z.string().min(1),
  isApproved: z.boolean().default(true),
});

export async function GET() {
  try {
    const auth = await requireAdminUser();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const adminClient = createAdminServiceClient();
    const { data, error } = await adminClient
      .from("note_diagrams")
      .select("*")
      .order("module", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      diagrams: (data ?? []).map((d) => ({
        ...d,
        imageUrl: getStudyMaterialPublicUrl(d.image_storage_path),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load diagrams." },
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
    const parsed = CreateDiagramSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Module, topic, caption, and cropped image are required." },
        { status: 400 }
      );
    }

    const adminClient = createAdminServiceClient();
    const { data, error } = await adminClient
      .from("note_diagrams")
      .insert({
        note_id: parsed.data.noteId ?? null,
        module: parsed.data.module,
        topic: parsed.data.topic.trim(),
        page: parsed.data.page,
        caption: parsed.data.caption.trim(),
        image_storage_path: parsed.data.storagePath,
        is_approved: parsed.data.isApproved,
        created_by: auth.user.id,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        diagram: {
          ...data,
          imageUrl: getStudyMaterialPublicUrl(data.image_storage_path),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save diagram." },
      { status: 500 }
    );
  }
}
