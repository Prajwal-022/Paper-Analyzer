import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminServiceClient, requireAdminUser } from "@/lib/supabase/admin";

const PatchDiagramSchema = z.object({
  is_approved: z.boolean().optional(),
  caption: z.string().min(2).max(300).optional(),
  topic: z.string().min(1).max(200).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminUser();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const body = await request.json();
    const parsed = PatchDiagramSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
    }

    const adminClient = createAdminServiceClient();
    const { data, error } = await adminClient
      .from("note_diagrams")
      .update(parsed.data)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ diagram: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update diagram." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminUser();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const adminClient = createAdminServiceClient();
    const { data: existing } = await adminClient
      .from("note_diagrams")
      .select("image_storage_path")
      .eq("id", id)
      .maybeSingle();

    if (existing?.image_storage_path) {
      await adminClient.storage
        .from("study-materials")
        .remove([existing.image_storage_path]);
    }

    await adminClient.from("note_diagrams").delete().eq("id", id);

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete diagram." },
      { status: 500 }
    );
  }
}
