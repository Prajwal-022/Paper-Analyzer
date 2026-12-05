import { NextResponse } from "next/server";
import { createAdminServiceClient, requireAdminUser } from "@/lib/supabase/admin";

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
      .from("module_notes")
      .select("storage_path")
      .eq("id", id)
      .maybeSingle();

    if (existing?.storage_path) {
      await adminClient.storage
        .from("study-materials")
        .remove([existing.storage_path]);
    }

    await adminClient.from("module_notes").delete().eq("id", id);

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete note." },
      { status: 500 }
    );
  }
}
