import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/config/env";
import { createClient } from "@/lib/supabase/server";
import { getStudyMaterialPublicUrl } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  try {
    const { id } = await context.params;
    const supabase = await createClient();

    const [{ data: item, error }, { data: videos }] = await Promise.all([
      supabase
        .from("pre_analyzed_papers")
        .select("*")
        .eq("id", id)
        .eq("is_published", true)
        .maybeSingle(),
      supabase
        .from("youtube_videos")
        .select("*")
        .order("created_at", { ascending: false }),
    ]);

    if (error || !item) {
      return NextResponse.json(
        { error: "Published analysis not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      item: {
        ...item,
        pdfUrl: item.pdf_storage_path
          ? getStudyMaterialPublicUrl(item.pdf_storage_path)
          : null,
      },
      videos: videos ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load pre-analyzed paper.",
      },
      { status: 500 }
    );
  }
}
