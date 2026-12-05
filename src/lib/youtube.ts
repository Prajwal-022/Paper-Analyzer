/**
 * Extracts a YouTube 11-character video ID from standard YouTube URLs.
 * Supports youtube.com/watch?v=..., youtu.be/..., youtube.com/embed/..., youtube.com/shorts/...
 * Returns null for non-YouTube URLs so invalid or unverified links are rejected.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = parsed.pathname.slice(1).split("/")[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      if (parsed.pathname === "/watch") {
        const v = parsed.searchParams.get("v") ?? "";
        return /^[A-Za-z0-9_-]{11}$/.test(v) ? v : null;
      }
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live")
      ) {
        const id = parts[1];
        return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
      }
    }

    return null;
  } catch {
    return null;
  }
}

export interface VideoMatchCandidate {
  id: string;
  module: number;
  topic: string;
  title: string;
  youtube_url: string;
  youtube_video_id: string;
  channel_name: string | null;
  duration_label: string | null;
  repeated_question_text: string | null;
  repeated_question_group_id: string | null;
}

/**
 * Matches curated admin YouTube videos to a question in code (no AI).
 * Priority: exact group ID match > repeated_question_text overlap > topic keyword match within the same module.
 */
export function findMatchingVideosForQuestion(
  videos: VideoMatchCandidate[],
  moduleNo: number,
  groupId: string,
  questionText: string
): VideoMatchCandidate[] {
  const modVideos = videos.filter((v) => v.module === moduleNo);
  if (modVideos.length === 0) return [];

  const qLower = questionText.toLowerCase();
  const qWords = new Set(
    qLower.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3)
  );

  return modVideos.filter((v) => {
    if (v.repeated_question_group_id && v.repeated_question_group_id === groupId) {
      return true;
    }
    if (v.repeated_question_text) {
      const targetLower = v.repeated_question_text.toLowerCase().trim();
      if (targetLower && (qLower.includes(targetLower) || targetLower.includes(qLower))) {
        return true;
      }
      const targetWords = targetLower
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      if (targetWords.length > 0) {
        const hits = targetWords.filter((w) => qWords.has(w)).length;
        if (hits / targetWords.length >= 0.5) return true;
      }
    }
    // Also match by topic keywords if topic appears in question
    const topicWords = v.topic
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    if (topicWords.length > 0) {
      const topicHits = topicWords.filter((w) => qLower.includes(w)).length;
      if (topicHits >= Math.min(2, topicWords.length)) return true;
    }
    return false;
  });
}
