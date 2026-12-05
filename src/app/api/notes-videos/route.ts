import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/config/env";
import { createClient } from "@/lib/supabase/server";
import { getStudyMaterialPublicUrl } from "@/lib/supabase/admin";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ notes: [], videos: [] });
  }

  try {
    const supabase = await createClient();
    const [{ data: notes, error: notesErr }, { data: videos, error: vidErr }] =
      await Promise.all([
        supabase
          .from("module_notes")
          .select("*")
          .order("module", { ascending: true })
          .order("created_at", { ascending: false }),
        supabase
          .from("youtube_videos")
          .select("*")
          .order("module", { ascending: true })
          .order("created_at", { ascending: false }),
      ]);

    if (notesErr) {
      return NextResponse.json({ error: notesErr.message }, { status: 500 });
    }
    if (vidErr) {
      return NextResponse.json({ error: vidErr.message }, { status: 500 });
    }

    return NextResponse.json({
      notes: (notes ?? []).map((n) => ({
        ...n,
        pdfUrl: getStudyMaterialPublicUrl(n.storage_path),
      })),
      videos: videos ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load notes and videos.",
      },
      { status: 500 }
    );
  }
}
