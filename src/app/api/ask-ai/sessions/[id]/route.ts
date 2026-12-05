import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const [{ data: session }, { data: messages, error }] = await Promise.all([
      supabase
        .from("chat_sessions")
        .select("*")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("chat_messages")
        .select("*")
        .eq("session_id", id)
        .eq("user_id", user.id)
        .order("created_at", { ascending: true }),
    ]);

    if (!session) {
      return NextResponse.json({ error: "Chat session not found." }, { status: 404 });
    }
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ session, messages: messages ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load chat." },
      { status: 500 }
    );
  }
}
