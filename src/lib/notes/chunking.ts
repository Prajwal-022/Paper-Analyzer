import { getModuleSpec, type ModuleNumber } from "@/config/subject";

export interface NoteChunkDraft {
  module: ModuleNumber;
  topic: string;
  heading: string;
  page: number;
  content: string;
}

function looksLikeHeading(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > 95) return false;
  if (/[.,;!?]$/.test(trimmed) && !/^\d+(\.\d+)*\s+/.test(trimmed)) return false;

  // Numbered headings like "2.1 Informed Search", "1.2.3 PEAS", "Module 2"
  if (/^(?:module\s*\d+|\d+(?:\.\d+){0,3})[\s:.-]+[A-Za-z]/i.test(trimmed)) {
    return true;
  }

  // ALL CAPS headings (at least 2 letters, no lowercase)
  if (/^[A-Z0-9\s:&/()-]{4,}$/.test(trimmed) && /[A-Z]{2}/.test(trimmed)) {
    return true;
  }

  // Title-cased short standalone line (<= 8 words)
  const words = trimmed.split(/\s+/);
  if (words.length >= 2 && words.length <= 8) {
    const capWords = words.filter((w) => /^[A-Z]/.test(w)).length;
    if (capWords / words.length >= 0.75) return true;
  }

  return false;
}

export function inferTopicForChunk(
  moduleNo: ModuleNumber,
  heading: string,
  content: string,
  fallbackTopic?: string | null
): string {
  const spec = getModuleSpec(moduleNo);
  const combined = `${heading} ${content}`.toLowerCase();
  if (spec) {
    let bestTopic = "";
    let bestHits = 0;
    for (const topic of spec.topics) {
      const words = topic
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4);
      const hits = words.filter((w) => combined.includes(w)).length;
      if (hits > bestHits) {
        bestHits = hits;
        bestTopic = topic;
      }
    }
    if (bestHits > 0 && bestTopic) return bestTopic;
  }
  if (fallbackTopic && fallbackTopic.trim()) return fallbackTopic.trim();
  return heading || spec?.shortTitle || `Module ${moduleNo}`;
}

/**
 * Splits extracted PDF page lines into heading-based chunks while preserving
 * module, inferred topic, and 1-based page number.
 * Long sections (> ~1400 chars) are split cleanly on paragraph/sentence boundaries.
 */
export function splitPagesIntoHeadingChunks(
  pages: Array<{ page: number; lines: string[] }>,
  moduleNo: ModuleNumber,
  fallbackTopic?: string | null
): NoteChunkDraft[] {
  const rawChunks: NoteChunkDraft[] = [];
  let currentHeading = fallbackTopic?.trim() || `Module ${moduleNo} Overview`;
  let currentPage = pages[0]?.page ?? 1;
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (body.length < 30) {
      buffer = [];
      return;
    }

    const maxLen = 1400;
    if (body.length <= maxLen) {
      rawChunks.push({
        module: moduleNo,
        topic: inferTopicForChunk(moduleNo, currentHeading, body, fallbackTopic),
        heading: currentHeading,
        page: currentPage,
        content: body,
      });
    } else {
      // Sub-split long sections cleanly without losing heading/page metadata
      let start = 0;
      let part = 1;
      while (start < body.length) {
        let end = Math.min(body.length, start + maxLen);
        if (end < body.length) {
          const lastBreak = Math.max(
            body.lastIndexOf("\n", end),
            body.lastIndexOf(". ", end)
          );
          if (lastBreak > start + 400) end = lastBreak + 1;
        }
        const slice = body.slice(start, end).trim();
        if (slice.length >= 30) {
          const partHeading =
            part === 1 ? currentHeading : `${currentHeading} (cont.)`;
          rawChunks.push({
            module: moduleNo,
            topic: inferTopicForChunk(
              moduleNo,
              currentHeading,
              slice,
              fallbackTopic
            ),
            heading: partHeading,
            page: currentPage,
            content: slice,
          });
        }
        start = end;
        part++;
      }
    }
    buffer = [];
  };

  for (const pageObj of pages) {
    for (const rawLine of pageObj.lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (looksLikeHeading(line)) {
        flush();
        currentHeading = line;
        currentPage = pageObj.page;
      } else {
        if (buffer.length === 0) currentPage = pageObj.page;
        buffer.push(line);
      }
    }
  }
  flush();

  return rawChunks;
}
