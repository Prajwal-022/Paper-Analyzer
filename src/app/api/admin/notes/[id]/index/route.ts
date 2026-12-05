import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminServiceClient, requireAdminUser } from "@/lib/supabase/admin";
import { embedTexts, QuotaExhaustedError } from "@/lib/ai/gemini";

const ChunkSchema = z.object({
  module: z.number().int().min(1).max(5),
  topic: z.string().min(1).max(200),
  heading: z.string().min(1).max(200),
  page: z.number().int().min(1),
  content: z.string().min(10).max(5000),
});

const IndexRequestSchema = z.object({
  chunks: z.array(ChunkSchema).min(1).max(400),
});

export async function POST(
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
    const parsed = IndexRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid note chunks payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const adminClient = createAdminServiceClient();
    const { data: note } = await adminClient
      .from("module_notes")
      .select("id")
      .eq("id", id)
      .maybeSingle();

    if (!note) {
      return NextResponse.json({ error: "Module note not found." }, { status: 404 });
    }

    const textsToEmbed = parsed.data.chunks.map(
      (c) => `Module ${c.module} — ${c.topic}\n${c.heading}\n${c.content}`
    );
    const embeddings = await embedTexts(textsToEmbed);

    await adminClient.from("note_chunks").delete().eq("note_id", id);

    const rows = parsed.data.chunks.map((c, idx) => ({
      note_id: id,
      module: c.module,
      topic: c.topic,
      heading: c.heading,
      page: c.page,
      content: c.content,
      embedding: embeddings[idx]?.length ? JSON.stringify(embeddings[idx]) : null,
    }));

    const { error: insertErr } = await adminClient
      .from("note_chunks")
      .insert(rows);

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({ indexedCount: rows.length });
  } catch (err) {
    if (err instanceof QuotaExhaustedError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to index note." },
      { status: 500 }
    );
  }
}
