import { SUBJECT_CONFIG, type ModuleNumber } from "@/config/subject";
import type { PyqAnalysisOutput, RankedQuestionGroup } from "@/lib/pyq/types";

export interface RoadmapModuleItem {
  module: ModuleNumber;
  title: string;
  shortTitle: string;
  priority: "High" | "Medium" | "Foundation";
  confidence: number;
  repeatedQuestionCount: number;
  topQuestions: Array<{
    text: string;
    examCount: number;
    totalMarks: number;
  }>;
  notes: Array<{
    id: string;
    title: string;
    source: string;
    pdfUrl: string;
  }>;
  videos: Array<{
    id: string;
    title: string;
    topic: string;
    youtube_url: string;
  }>;
}

export function extractModuleFrequencies(
  publishedResults: PyqAnalysisOutput[]
): Record<number, number> {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const res of publishedResults) {
    for (const mod of res.modules ?? []) {
      const repeats = (mod.groups ?? []).reduce(
        (sum, g) => sum + (g.examCount >= 2 ? g.examCount : 0),
        0
      );
      counts[mod.module] = (counts[mod.module] ?? 0) + repeats;
    }
  }
  return counts;
}

export function buildBcs515bRoadmap(params: {
  confidence: Record<number, number>;
  publishedResults: PyqAnalysisOutput[];
  notes: Array<{
    id: string;
    module: number;
    title: string;
    source: string;
    pdfUrl: string;
  }>;
  videos: Array<{
    id: string;
    module: number;
    title: string;
    topic: string;
    youtube_url: string;
  }>;
}): RoadmapModuleItem[] {
  const { confidence, publishedResults, notes, videos } = params;

  return SUBJECT_CONFIG.modules.map((mod) => {
    const conf = Math.max(1, Math.min(5, confidence[mod.id] ?? 3));

    // Aggregate top repeated questions across published analyses for this module
    const groupMap = new Map<string, RankedQuestionGroup>();
    for (const analysis of publishedResults) {
      const modRes = analysis.modules?.find((m) => m.module === mod.id);
      for (const g of modRes?.groups ?? []) {
        const key = g.primaryText.trim().toLowerCase();
        const existing = groupMap.get(key);
        if (!existing || g.examCount > existing.examCount) {
          groupMap.set(key, g);
        }
      }
    }

    const sortedGroups = Array.from(groupMap.values()).sort((a, b) => {
      if (b.examCount !== a.examCount) return b.examCount - a.examCount;
      return b.totalMarks - a.totalMarks;
    });

    const repeatedCount = sortedGroups.filter((g) => g.examCount >= 2).length;
    const priorityScore = (6 - conf) * 2 + repeatedCount;
    const priority: RoadmapModuleItem["priority"] =
      conf <= 2 || priorityScore >= 8
        ? "High"
        : conf === 3 || repeatedCount >= 2
          ? "Medium"
          : "Foundation";

    return {
      module: mod.id,
      title: mod.title,
      shortTitle: mod.shortTitle,
      priority,
      confidence: conf,
      repeatedQuestionCount: repeatedCount,
      topQuestions: sortedGroups.slice(0, 3).map((g) => ({
        text: g.primaryText,
        examCount: g.examCount,
        totalMarks: g.totalMarks,
      })),
      notes: notes.filter((n) => n.module === mod.id),
      videos: videos.filter((v) => v.module === mod.id),
    };
  });
}
