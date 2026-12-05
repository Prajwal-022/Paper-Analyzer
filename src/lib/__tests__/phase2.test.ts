import { describe, expect, it } from "vitest";
import {
  extractYouTubeVideoId,
  findMatchingVideosForQuestion,
  type VideoMatchCandidate,
} from "@/lib/youtube";

describe("YouTube URL Parsing & Question Matching", () => {
  it("extracts valid 11-char video IDs from YouTube URLs and rejects invalid URLs", () => {
    expect(
      extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    ).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?t=42")).toBe(
      "dQw4w9WgXcQ"
    );
    expect(
      extractYouTubeVideoId("https://www.youtube.com/embed/dQw4w9WgXcQ")
    ).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://vimeo.com/123456")).toBeNull();
    expect(extractYouTubeVideoId("not-a-url")).toBeNull();
  });

  it("matches curated videos by repeated question or topic within the same module", () => {
    const videos: VideoMatchCandidate[] = [
      {
        id: "v1",
        module: 3,
        topic: "A* Search Algorithm",
        title: "A* Worked Example",
        youtube_url: "https://youtu.be/dQw4w9WgXcQ",
        youtube_video_id: "dQw4w9WgXcQ",
        channel_name: "AI Prep",
        duration_label: "12:00",
        repeated_question_text: "Explain A* search algorithm with an example",
        repeated_question_group_id: null,
      },
      {
        id: "v2",
        module: 1,
        topic: "PEAS Description",
        title: "PEAS Automated Taxi",
        youtube_url: "https://youtu.be/dQw4w9WgXcQ",
        youtube_video_id: "dQw4w9WgXcQ",
        channel_name: "AI Prep",
        duration_label: "08:30",
        repeated_question_text: null,
        repeated_question_group_id: null,
      },
    ];

    const matchedM3 = findMatchingVideosForQuestion(
      videos,
      3,
      "m3-q1",
      "Describe A* search algorithm with an example."
    );
    expect(matchedM3).toHaveLength(1);
    expect(matchedM3[0].id).toBe("v1");

    const unmatchedM2 = findMatchingVideosForQuestion(
      videos,
      2,
      "m2-q1",
      "Explain Breadth-First Search."
    );
    expect(unmatchedM2).toHaveLength(0);
  });
});
