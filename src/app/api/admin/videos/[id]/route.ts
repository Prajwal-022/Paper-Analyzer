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
    await adminClient.from("youtube_videos").delete().eq("id", id);

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete video." },
      { status: 500 }
    );
  }
}
