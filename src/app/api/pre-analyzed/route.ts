import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/config/env";
import { createClient } from "@/lib/supabase/server";
import { getStudyMaterialPublicUrl } from "@/lib/supabase/admin";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ items: [] });
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("pre_analyzed_papers")
      .select(
        "id, title, description, source_type, source_label, selected_modules, exam_paper_count, model_paper_count, pdf_storage_path, pdf_file_name, pdf_file_size, published_at, created_at"
      )
      .eq("is_published", true)
      .order("published_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const items = (data ?? []).map((item) => ({
      ...item,
      pdfUrl: item.pdf_storage_path
        ? getStudyMaterialPublicUrl(item.pdf_storage_path)
        : null,
    }));

    return NextResponse.json({ items });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load pre-analyzed papers.",
      },
      { status: 500 }
    );
  }
}
