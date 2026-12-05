import { describe, expect, it } from "vitest";
import { splitPagesIntoHeadingChunks } from "@/lib/notes/chunking";
import {
  buildAskAiSystemPrompt,
  hasSyllabusOverlap,
  selectRelevantApprovedDiagrams,
  type ApprovedDiagramRef,
  type RetrievedNoteChunk,
} from "@/lib/ai/askAi";

describe("Heading-based Note Chunking", () => {
  it("splits page lines by headings and preserves module, topic, and page", () => {
    const chunks = splitPagesIntoHeadingChunks(
      [
        {
          page: 14,
          lines: [
            "3.1 Informed Search Strategies",
            "Informed search uses problem-specific knowledge beyond the problem definition.",
            "A* search evaluates nodes by combining g(n) and h(n) where f(n) = g(n) + h(n).",
          ],
        },
        {
          page: 15,
          lines: [
            "3.2 Wumpus World",
            "The Wumpus world is a cave consisting of rooms connected by passageways.",
            "An agent perceives stench, breeze, glitter, bump, and scream.",
          ],
        },
      ],
      3
    );

    expect(chunks).toHaveLength(2);
    expect(chunks[0].module).toBe(3);
    expect(chunks[0].page).toBe(14);
    expect(chunks[0].heading).toContain("Informed Search");
    expect(chunks[1].page).toBe(15);
    expect(chunks[1].heading).toContain("Wumpus World");
  });
});

describe("Ask AI Grounding, Syllabus Guard & Approved Diagrams", () => {
  it("detects syllabus vs off-syllabus queries", () => {
    expect(hasSyllabusOverlap("Explain A* search admissibility")).toBe(true);
    expect(hasSyllabusOverlap("What is unification in FOL?")).toBe(true);
    expect(hasSyllabusOverlap("How do React Server Components work?")).toBe(
      false
    );
  });

  it("selects only relevant approved diagrams matching retrieved chunks", () => {
    const chunks: RetrievedNoteChunk[] = [
      {
        id: "c1",
        note_id: "n1",
        module: 1,
        topic: "Structure of Agents",
        heading: "Simple Reflex Agent",
        page: 8,
        content: "A simple reflex agent selects actions based on current percept.",
        similarity: 0.88,
      },
    ];

    const approved: ApprovedDiagramRef[] = [
      {
        id: "d1",
        module: 1,
        topic: "Structure of Agents",
        page: 8,
        caption: "Fig 2.9: Simple Reflex Agent",
        imageUrl: "https://example.com/d1.png",
      },
      {
        id: "d2",
        module: 5,
        topic: "Planning Graphs",
        page: 42,
        caption: "Planning Graph Mutex",
        imageUrl: "https://example.com/d2.png",
      },
    ];

    const picked = selectRelevantApprovedDiagrams(
      approved,
      chunks,
      "Explain simple reflex agent"
    );
    expect(picked).toHaveLength(1);
    expect(picked[0].id).toBe("d1");
  });

  it("builds strict grounded prompt with top 4 chunks and exam marks", () => {
    const chunks: RetrievedNoteChunk[] = [1, 2, 3, 4, 5].map((i) => ({
      id: `c${i}`,
      note_id: "n1",
      module: 3,
      topic: "Heuristic Functions",
      heading: `Heading ${i}`,
      page: 10 + i,
      content: `Content ${i}`,
      similarity: 0.9 - i * 0.05,
    }));

    const prompt = buildAskAiSystemPrompt("exam", 8, chunks, []);
    expect(prompt).toContain("Exam answer for 8 marks");
    expect(prompt).toContain("Module 3, Page 11");
    expect(prompt).toContain("Module 3, Page 14");
    expect(prompt).not.toContain("Module 3, Page 15");
    expect(prompt).toContain("NEVER draw, generate, or output ASCII art");
  });
});
