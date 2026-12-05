import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminServiceClient, requireAdminUser } from "@/lib/supabase/admin";
import { extractYouTubeVideoId } from "@/lib/youtube";

const CreateVideoSchema = z.object({
  module: z.number().int().min(1).max(5),
  topic: z.string().min(2).max(200),
  title: z.string().min(2).max(200),
  youtubeUrl: z.string().url(),
  channelName: z.string().max(120).optional(),
  durationLabel: z.string().max(30).optional(),
  repeatedQuestionText: z.string().max(500).optional(),
  repeatedQuestionGroupId: z.string().max(120).optional(),
});

export async function GET() {
  try {
    const auth = await requireAdminUser();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const adminClient = createAdminServiceClient();
    const { data, error } = await adminClient
      .from("youtube_videos")
      .select("*")
      .order("module", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ videos: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load videos." },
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
    const parsed = CreateVideoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Module, topic, title, and a valid YouTube URL are required.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const videoId = extractYouTubeVideoId(parsed.data.youtubeUrl);
    if (!videoId) {
      return NextResponse.json(
        {
          error:
            "Please provide a valid YouTube link (youtube.com/watch?v=... or youtu.be/...).",
        },
        { status: 400 }
      );
    }

    const adminClient = createAdminServiceClient();
    const { data, error } = await adminClient
      .from("youtube_videos")
      .insert({
        module: parsed.data.module,
        topic: parsed.data.topic.trim(),
        title: parsed.data.title.trim(),
        youtube_url: parsed.data.youtubeUrl.trim(),
        youtube_video_id: videoId,
        channel_name: parsed.data.channelName?.trim() || null,
        duration_label: parsed.data.durationLabel?.trim() || null,
        repeated_question_text:
          parsed.data.repeatedQuestionText?.trim() || null,
        repeated_question_group_id:
          parsed.data.repeatedQuestionGroupId?.trim() || null,
        added_by: auth.user.id,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ video: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add video." },
      { status: 500 }
    );
  }
}
