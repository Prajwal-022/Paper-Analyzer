import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getStudyMaterialPublicUrl } from "@/lib/supabase/admin";
import { checkUserQuota, incrementUserQuota } from "@/lib/supabase/quota";
import { embedTexts } from "@/lib/ai/gemini";
import {
  generateAskAiReply,
  hasSyllabusOverlap,
  selectRelevantApprovedDiagrams,
  type ApprovedDiagramRef,
  type RetrievedNoteChunk,
} from "@/lib/ai/askAi";

const AskAiRequestSchema = z.object({
  sessionId: z.string().uuid().optional(),
  question: z.string().min(2).max(1500),
  mode: z.enum(["simple", "exam"]).default("simple"),
  marks: z.number().int().min(2).max(20).default(8),
  moduleFilter: z.number().int().min(1).max(5).nullable().optional(),
});

async function keywordFallbackChunks(
  supabase: Awaited<ReturnType<typeof createClient>>,
  question: string,
  moduleFilter: number | null
): Promise<RetrievedNoteChunk[]> {
  let query = supabase
    .from("note_chunks")
    .select("id, note_id, module, topic, heading, page, content")
    .limit(120);

  if (moduleFilter) {
    query = query.eq("module", moduleFilter);
  }

  const { data } = await query;
  if (!data || data.length === 0) return [];

  const qWords = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const scored = data
    .map((row) => {
      const hay = `${row.topic} ${row.heading} ${row.content}`.toLowerCase();
      let hits = 0;
      for (const w of qWords) {
        if (hay.includes(w)) hits++;
      }
      const similarity = qWords.length > 0 ? hits / qWords.length : 0;
      return {
        ...row,
        similarity,
      };
    })
    .filter((r) => r.similarity > 0)
    .sort((a, b) => b.similarity - a.similarity);

  return scored.slice(0, 4);
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json();
    const parsed = AskAiRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter a valid question (2–1500 characters)." },
        { status: 400 }
      );
    }

    const { question, mode, marks } = parsed.data;
    const moduleFilter = parsed.data.moduleFilter ?? null;

    // Enforce per-user daily chat quota
    const quota = await checkUserQuota(supabase, user.id, "chat_messages");
    if (!quota.allowed) {
      return NextResponse.json(
        {
          error: `Daily chat limit reached (${quota.used}/${quota.limit} messages). Try again tomorrow.`,
        },
        { status: 429 }
      );
    }

    // Resolve or create chat session
    let sessionId = parsed.data.sessionId;
    if (!sessionId) {
      const { data: createdSession, error: sErr } = await supabase
        .from("chat_sessions")
        .insert({
          user_id: user.id,
          title: question.slice(0, 70),
        })
        .select("id")
        .single();
      if (sErr || !createdSession) {
        return NextResponse.json(
          { error: sErr?.message || "Could not create chat session." },
          { status: 500 }
        );
      }
      sessionId = createdSession.id;
    }

    // Fetch recent messages in this session (last 6 turns)
    const { data: recentRows } = await supabase
      .from("chat_messages")
      .select("role, content")
      .eq("session_id", sessionId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(6);

    const recentMessages = (recentRows ?? []).reverse() as Array<{
      role: "user" | "assistant";
      content: string;
    }>;

    // Persist user message first
    await supabase.from("chat_messages").insert({
      session_id: sessionId,
      user_id: user.id,
      role: "user",
      content: question,
      mode,
      marks: mode === "exam" ? marks : null,
    });

    // Retrieve top 4 note chunks (vector search via gemini-embedding-2, with keyword fallback on 429/503)
    let topChunks: RetrievedNoteChunk[] = [];
    try {
      const [queryVec] = await embedTexts([question]);
      if (queryVec && queryVec.length > 0) {
        const { data: rpcChunks } = await supabase.rpc("match_note_chunks", {
          query_embedding: JSON.stringify(queryVec),
          match_count: 4,
          filter_module: moduleFilter,
        });
        topChunks = (rpcChunks ?? []) as RetrievedNoteChunk[];
      }
    } catch {
      topChunks = await keywordFallbackChunks(supabase, question, moduleFilter);
    }

    if (topChunks.length === 0) {
      topChunks = await keywordFallbackChunks(supabase, question, moduleFilter);
    }

    // Check if notes exist or if query is off-syllabus / uncovered
    const topSimilarity = topChunks[0]?.similarity ?? 0;
    const onSyllabus = hasSyllabusOverlap(question);

    let replyText = "";
    let usedBackup = false;
    let modelLabel = "";
    let citations: Array<{
      module: number;
      page: number;
      heading: string;
      topic: string;
    }> = [];
    let matchedDiagrams: ApprovedDiagramRef[] = [];

    if (topChunks.length === 0 || (topSimilarity < 0.32 && !onSyllabus)) {
      replyText = onSyllabus
        ? "This isn't covered in the uploaded BCS515B notes yet. Once your admin uploads and indexes notes for this topic, I can answer it with exact module and page citations."
        : "I can only help with topics inside the VTU BCS515B (Artificial Intelligence, 5th Sem) syllabus using your uploaded course notes. Please ask a question from Modules 1–5.";
      modelLabel = "Syllabus guard";
    } else {
      // Load ONLY approved diagrams (RLS also enforces is_approved = true)
      const { data: diagramRows } = await supabase
        .from("note_diagrams")
        .select("id, module, topic, page, caption, image_storage_path")
        .eq("is_approved", true);

      const approvedDiagrams: ApprovedDiagramRef[] = (diagramRows ?? []).map(
        (d) => ({
          id: d.id,
          module: d.module,
          topic: d.topic,
          page: d.page,
          caption: d.caption,
          imageUrl: getStudyMaterialPublicUrl(d.image_storage_path),
        })
      );

      matchedDiagrams = selectRelevantApprovedDiagrams(
        approvedDiagrams,
        topChunks,
        question,
        2
      );

      const aiResult = await generateAskAiReply({
        question,
        mode,
        marks,
        chunks: topChunks.slice(0, 4),
        diagrams: matchedDiagrams,
        recentMessages,
      });

      replyText = aiResult.reply;
      usedBackup = aiResult.usedBackup;
      modelLabel = aiResult.modelLabel;

      const seenCite = new Set<string>();
      citations = topChunks
        .slice(0, 4)
        .filter((c) => {
          const key = `${c.module}-${c.page}`;
          if (seenCite.has(key)) return false;
          seenCite.add(key);
          return true;
        })
        .map((c) => ({
          module: c.module,
          page: c.page,
          heading: c.heading,
          topic: c.topic,
        }));
    }

    // Persist assistant reply
    const { data: savedMsg } = await supabase
      .from("chat_messages")
      .insert({
        session_id: sessionId,
        user_id: user.id,
        role: "assistant",
        content: replyText,
        mode,
        marks: mode === "exam" ? marks : null,
        citations,
        diagrams: matchedDiagrams,
        used_backup: usedBackup,
        model_label: modelLabel,
      })
      .select("*")
      .single();

    await supabase
      .from("chat_sessions")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", sessionId)
      .eq("user_id", user.id);

    await incrementUserQuota(supabase, user.id, "chat_messages");

    return NextResponse.json({
      sessionId,
      message: savedMsg ?? {
        id: `${Date.now()}`,
        role: "assistant",
        content: replyText,
        mode,
        marks: mode === "exam" ? marks : null,
        citations,
        diagrams: matchedDiagrams,
        used_backup: usedBackup,
        model_label: modelLabel,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to generate Ask AI response.",
      },
      { status: 500 }
    );
  }
}
