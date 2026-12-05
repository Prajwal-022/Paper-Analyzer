import { getModuleSpec, type ModuleNumber } from "@/config/subject";
import type {
  AskedInEntry,
  CandidatePair,
  DedupNotice,
  ModuleAnalysisResult,
  OtherWordingEntry,
  PairLabel,
  PaperType,
  PyqAnalysisOutput,
  PyqPaperRecord,
  PyqQuestionRecord,
  RankedQuestionGroup,
  SeeAlsoRef,
} from "@/lib/pyq/types";

export interface PaperWithQuestions {
  paper: PyqPaperRecord;
  questions: PyqQuestionRecord[];
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function normalizeQuestionTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 2)
  );
}

export function jaccardSimilarity(a: string, b: string): number {
  const setA = normalizeQuestionTokens(a);
  const setB = normalizeQuestionTokens(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

/**
 * Parses session strings like "Dec 2024 / Jan 2025", "Jun/Jul 2024", "Model Paper 1 2024"
 * into a comparable YYYYMM integer so "most recent" ranking is deterministic.
 */
export function parseExamSessionRecency(session: string | null | undefined): number {
  if (!session) return 0;
  const lower = session.toLowerCase();
  const years = [...lower.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
  const maxYear = years.length > 0 ? Math.max(...years) : 0;

  let maxMonth = 0;
  for (const [name, num] of Object.entries(MONTH_MAP)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) {
      // If string spans Dec 2024 / Jan 2025, Jan 2025 is month 1 of 2025
      if (num > maxMonth) maxMonth = num;
    }
  }

  // Handle "Dec 2024/Jan 2025" cleanly where maxYear is 2025 and Jan is present
  if (years.length > 1 && /\bjan(?:uary)?\b/.test(lower)) {
    return maxYear * 100 + 1;
  }

  return maxYear * 100 + (maxMonth || 1);
}

function normalizeSessionKey(session: string | null | undefined): string {
  if (!session) return "";
  return session
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function questionSetSimilarity(
  qsA: PyqQuestionRecord[],
  qsB: PyqQuestionRecord[]
): number {
  if (qsA.length === 0 || qsB.length === 0) return 0;
  let matched = 0;
  for (const a of qsA) {
    const best = Math.max(
      ...qsB.map((b) => jaccardSimilarity(a.text_verbatim, b.text_verbatim))
    );
    if (best >= 0.75) matched++;
  }
  return matched / Math.max(qsA.length, qsB.length);
}

/**
 * Step 7: Detect the same paper uploaded twice (same hash, same session+type,
 * or nearly identical questions) and count it once.
 */
export function deduplicatePapers(items: PaperWithQuestions[]): {
  uniquePapers: PaperWithQuestions[];
  dedupNotices: DedupNotice[];
} {
  const uniquePapers: PaperWithQuestions[] = [];
  const dedupNotices: DedupNotice[] = [];

  for (const candidate of items) {
    const { paper, questions } = candidate;
    let duplicateOf: PaperWithQuestions | null = null;
    let reason = "";

    for (const existing of uniquePapers) {
      if (paper.file_hash && paper.file_hash === existing.paper.file_hash) {
        duplicateOf = existing;
        reason = "Identical PDF file (matching SHA-256 hash)";
        break;
      }

      const normSessionA = normalizeSessionKey(paper.exam_session);
      const normSessionB = normalizeSessionKey(existing.paper.exam_session);
      if (
        normSessionA &&
        normSessionA !== "unknown" &&
        normSessionA === normSessionB &&
        paper.paper_type &&
        paper.paper_type === existing.paper.paper_type
      ) {
        duplicateOf = existing;
        reason = `Same exam session (${paper.exam_session}) and paper type (${paper.paper_type})`;
        break;
      }

      const sim = questionSetSimilarity(questions, existing.questions);
      if (sim >= 0.85) {
        duplicateOf = existing;
        reason = `Nearly identical questions (${Math.round(sim * 100)}% overlap)`;
        break;
      }
    }

    if (duplicateOf) {
      dedupNotices.push({
        excludedPaperId: paper.id,
        excludedFileName: paper.file_name,
        keptPaperId: duplicateOf.paper.id,
        keptFileName: duplicateOf.paper.file_name,
        reason,
      });
    } else {
      uniquePapers.push(candidate);
    }
  }

  return { uniquePapers, dedupNotices };
}

/**
 * Shortlists candidate pairs within each selected module using embeddings
 * (falling back to lexical Jaccard if embeddings are absent).
 */
export function shortlistCandidatePairs(
  papers: PaperWithQuestions[],
  selectedModules: ModuleNumber[],
  similarityThreshold = 0.72,
  maxPairsTotal = 120
): CandidatePair[] {
  const pairs: CandidatePair[] = [];

  for (const mod of selectedModules) {
    const modQuestions = papers.flatMap((p) =>
      p.questions.filter((q) => q.module === mod)
    );

    const modPairs: CandidatePair[] = [];
    for (let i = 0; i < modQuestions.length; i++) {
      for (let j = i + 1; j < modQuestions.length; j++) {
        const a = modQuestions[i];
        const b = modQuestions[j];
        // Don't compare questions from the exact same paper
        if (a.paper_id === b.paper_id) continue;

        let sim = 0;
        if (a.embedding?.length && b.embedding?.length) {
          sim = cosineSimilarity(a.embedding, b.embedding);
        } else {
          sim = jaccardSimilarity(a.text_verbatim, b.text_verbatim);
        }

        // Exact normalized text match or above threshold
        const exactNorm =
          a.text_verbatim.trim().toLowerCase() ===
          b.text_verbatim.trim().toLowerCase();
        if (exactNorm) sim = 1;

        if (sim >= similarityThreshold) {
          modPairs.push({
            pairId: `m${mod}_${a.id}_${b.id}`,
            module: mod,
            qAId: a.id,
            qBId: b.id,
            qAText: a.text_verbatim,
            qBText: b.text_verbatim,
            similarity: Number(sim.toFixed(4)),
          });
        }
      }
    }

    modPairs.sort((x, y) => y.similarity - x.similarity);
    const perModCap = Math.max(15, Math.floor(maxPairsTotal / selectedModules.length));
    pairs.push(...modPairs.slice(0, perModCap));
  }

  return pairs.slice(0, maxPairsTotal);
}

class UnionFind {
  private parent: Map<string, string> = new Map();

  constructor(ids: string[]) {
    for (const id of ids) this.parent.set(id, id);
  }

  find(x: string): string {
    const p = this.parent.get(x);
    if (!p || p === x) return x;
    const root = this.find(p);
    this.parent.set(x, root);
    return root;
  }

  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
}

export function formatQLabel(qNo: number, subPart: string | null): string {
  return `Q${qNo}${subPart ? subPart : ""}`;
}

/**
 * Step 8, 9, 10: Merge ONLY "SAME" pairs via Union-Find, attach "RELATED" as see-also,
 * count unique exam papers (excluding model papers), rank in code, and format output.
 */
export function buildModuleGroupsAndRank(
  uniquePapers: PaperWithQuestions[],
  selectedModules: ModuleNumber[],
  candidatePairs: CandidatePair[],
  pairLabels: PairLabel[],
  dedupNotices: DedupNotice[]
): PyqAnalysisOutput {
  const paperMap = new Map<string, PyqPaperRecord>();
  for (const p of uniquePapers) {
    paperMap.set(p.paper.id, p.paper);
  }

  const examPaperCount = uniquePapers.filter(
    (p) => p.paper.paper_type !== "model"
  ).length;
  const modelPaperCount = uniquePapers.filter(
    (p) => p.paper.paper_type === "model"
  ).length;

  const labelByPairId = new Map<string, PairLabel["label"]>();
  for (const pl of pairLabels) {
    labelByPairId.set(pl.pairId, pl.label);
  }

  const moduleResults: ModuleAnalysisResult[] = [];

  for (const mod of selectedModules) {
    const modQuestions = uniquePapers.flatMap((p) =>
      p.questions.filter((q) => q.module === mod)
    );
    const questionIds = modQuestions.map((q) => q.id);
    const uf = new UnionFind(questionIds);

    const modCandidatePairs = candidatePairs.filter((p) => p.module === mod);

    // 1. Merge ONLY SAME pairs
    for (const pair of modCandidatePairs) {
      const label = labelByPairId.get(pair.pairId);
      if (label === "SAME") {
        uf.union(pair.qAId, pair.qBId);
      }
    }

    // 2. Collect components
    const components = new Map<string, PyqQuestionRecord[]>();
    for (const q of modQuestions) {
      const root = uf.find(q.id);
      const list = components.get(root) ?? [];
      list.push(q);
      components.set(root, list);
    }

    // 3. Build unranked group records
    const questionToGroupId = new Map<string, string>();
    const rawGroups: RankedQuestionGroup[] = [];

    for (const [rootId, members] of components.entries()) {
      const groupId = `m${mod}-${rootId}`;
      for (const m of members) {
        questionToGroupId.set(m.id, groupId);
      }

      // Sort members by recency DESC, then exam papers before model papers
      const sortedMembers = [...members].sort((a, b) => {
        const paperA = paperMap.get(a.paper_id);
        const paperB = paperMap.get(b.paper_id);
        const recA = parseExamSessionRecency(paperA?.exam_session);
        const recB = parseExamSessionRecency(paperB?.exam_session);
        if (recB !== recA) return recB - recA;
        const isModelA = paperA?.paper_type === "model" ? 1 : 0;
        const isModelB = paperB?.paper_type === "model" ? 1 : 0;
        return isModelA - isModelB;
      });

      const primary = sortedMembers[0];
      const examPaperIds = new Set<string>();
      const modelPaperIds = new Set<string>();
      let totalMarks = 0;
      let mostRecentScore = 0;

      const askedIn: AskedInEntry[] = [];
      const otherWordings: OtherWordingEntry[] = [];
      const seenWordings = new Set<string>([
        primary.text_verbatim.trim().toLowerCase(),
      ]);

      for (const m of sortedMembers) {
        const paper = paperMap.get(m.paper_id);
        const paperType: PaperType = paper?.paper_type ?? "SEE";
        const isModel = paperType === "model";
        if (isModel) {
          modelPaperIds.add(m.paper_id);
        } else {
          examPaperIds.add(m.paper_id);
        }
        totalMarks += m.marks || 0;
        const rec = parseExamSessionRecency(paper?.exam_session);
        if (rec > mostRecentScore) mostRecentScore = rec;

        askedIn.push({
          paperId: m.paper_id,
          fileName: paper?.file_name ?? "Question Paper",
          session: paper?.exam_session || paper?.file_name || "Unknown session",
          paperType,
          qNo: m.q_no,
          subPart: m.sub_part,
          marks: m.marks,
          isModel,
        });

        const normText = m.text_verbatim.trim().toLowerCase();
        if (m.id !== primary.id && !seenWordings.has(normText)) {
          seenWordings.add(normText);
          otherWordings.push({
            questionId: m.id,
            textVerbatim: m.text_verbatim,
            session: paper?.exam_session || paper?.file_name || "Unknown session",
            qLabel: formatQLabel(m.q_no, m.sub_part),
            marks: m.marks,
            isModel,
          });
        }
      }

      rawGroups.push({
        groupId,
        rank: 0,
        module: mod,
        primaryText: primary.text_verbatim,
        primaryQuestionId: primary.id,
        examCount: examPaperIds.size,
        modelCount: modelPaperIds.size,
        totalMarks,
        mostRecentScore,
        aiClassifiedAny: sortedMembers.some((m) => m.ai_classified),
        hasFigureAny: sortedMembers.some((m) => m.has_figure),
        askedIn,
        otherWordings,
        seeAlso: [],
      });
    }

    // 4. Rank strictly in code: examCount DESC -> totalMarks DESC -> mostRecentScore DESC -> modelCount DESC
    rawGroups.sort((a, b) => {
      if (b.examCount !== a.examCount) return b.examCount - a.examCount;
      if (b.totalMarks !== a.totalMarks) return b.totalMarks - a.totalMarks;
      if (b.mostRecentScore !== a.mostRecentScore) {
        return b.mostRecentScore - a.mostRecentScore;
      }
      return b.modelCount - a.modelCount;
    });

    const groupById = new Map<string, RankedQuestionGroup>();
    rawGroups.forEach((g, idx) => {
      g.rank = idx + 1;
      groupById.set(g.groupId, g);
    });

    // 5. Attach RELATED links as "See also" (never merged)
    for (const pair of modCandidatePairs) {
      const label = labelByPairId.get(pair.pairId);
      if (label !== "RELATED") continue;
      const gAId = questionToGroupId.get(pair.qAId);
      const gBId = questionToGroupId.get(pair.qBId);
      if (!gAId || !gBId || gAId === gBId) continue;

      const gA = groupById.get(gAId);
      const gB = groupById.get(gBId);
      if (!gA || !gB) continue;

      if (!gA.seeAlso.some((s) => s.groupId === gB.groupId)) {
        const ref: SeeAlsoRef = {
          groupId: gB.groupId,
          textVerbatim: gB.primaryText,
          qLabel: gB.askedIn[0]
            ? formatQLabel(gB.askedIn[0].qNo, gB.askedIn[0].subPart)
            : "",
          examCount: gB.examCount,
        };
        gA.seeAlso.push(ref);
      }
      if (!gB.seeAlso.some((s) => s.groupId === gA.groupId)) {
        const ref: SeeAlsoRef = {
          groupId: gA.groupId,
          textVerbatim: gA.primaryText,
          qLabel: gA.askedIn[0]
            ? formatQLabel(gA.askedIn[0].qNo, gA.askedIn[0].subPart)
            : "",
          examCount: gA.examCount,
        };
        gB.seeAlso.push(ref);
      }
    }

    const spec = getModuleSpec(mod);
    moduleResults.push({
      module: mod,
      title: spec?.title ?? `Module ${mod}`,
      groups: rawGroups,
    });
  }

  return {
    examPaperCount,
    modelPaperCount,
    selectedModules,
    dedupNotices,
    modules: moduleResults,
    generatedAt: new Date().toISOString(),
  };
}
