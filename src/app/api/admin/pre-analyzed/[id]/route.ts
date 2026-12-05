import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminServiceClient, requireAdminUser } from "@/lib/supabase/admin";

const PatchSchema = z.object({
  is_published: z.boolean().optional(),
  title: z.string().min(2).max(200).optional(),
  description: z.string().max(500).nullable().optional(),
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
    const parsed = PatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
    }

    const adminClient = createAdminServiceClient();
    const updateData: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.is_published === true) {
      updateData.published_at = new Date().toISOString();
    }

    const { data, error } = await adminClient
      .from("pre_analyzed_papers")
      .update(updateData)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ item: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update entry." },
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
      .from("pre_analyzed_papers")
      .select("pdf_storage_path")
      .eq("id", id)
      .maybeSingle();

    if (existing?.pdf_storage_path) {
      await adminClient.storage
        .from("study-materials")
        .remove([existing.pdf_storage_path]);
    }

    await adminClient.from("pre_analyzed_papers").delete().eq("id", id);

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete entry." },
      { status: 500 }
    );
  }
}
