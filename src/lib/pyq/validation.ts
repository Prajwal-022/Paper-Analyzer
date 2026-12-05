import {
  getExpectedModuleFromQNo,
  SUBJECT_CONFIG,
  type ModuleNumber,
} from "@/config/subject";
import type {
  RawPaperExtraction,
  ValidatedQuestion,
} from "@/lib/pyq/types";

export const MAX_PDF_FILES = 10;
export const MAX_PDF_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

/**
 * Parses natural-language or shorthand module selections such as:
 * "only modules 3 and 4", "M1, M2, M5", "modules 1-3", "all modules"
 */
export function parseModuleSelectionInput(input: string): ModuleNumber[] {
  const cleaned = input.trim().toLowerCase();
  if (!cleaned) return [1, 2, 3, 4, 5];

  if (/\ball\b/.test(cleaned) && !/\bexcept\b/.test(cleaned)) {
    return [1, 2, 3, 4, 5];
  }

  const selected = new Set<ModuleNumber>();

  // Handle ranges like "1-3" or "1 to 3"
  const rangeRegex = /\b([1-5])\s*(?:-|to|through)\s*([1-5])\b/g;
  let rangeMatch: RegExpExecArray | null;
  while ((rangeMatch = rangeRegex.exec(cleaned)) !== null) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    for (let m = lo; m <= hi; m++) {
      selected.add(m as ModuleNumber);
    }
  }

  // Handle individual module numbers: "m3", "mod 4", "module 3", or standalone "3 and 4"
  const singleRegex = /(?:modules?|mods?|m)?\s*([1-5])\b/g;
  let singleMatch: RegExpExecArray | null;
  while ((singleMatch = singleRegex.exec(cleaned)) !== null) {
    const num = Number(singleMatch[1]);
    if (num >= 1 && num <= 5) {
      selected.add(num as ModuleNumber);
    }
  }

  if (/\bexcept\b/.test(cleaned) && selected.size > 0) {
    const all: ModuleNumber[] = [1, 2, 3, 4, 5];
    return all.filter((m) => !selected.has(m));
  }

  if (selected.size === 0) {
    return [];
  }

  return Array.from(selected).sort((a, b) => a - b);
}

export function normalizeCourseCode(code: string | null | undefined): string {
  if (!code) return "";
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isBcs515bPaper(code: string | null | undefined): boolean {
  const norm = normalizeCourseCode(code);
  return norm === "BCS515B";
}

export function classifyQuestionModuleByTopic(text: string): {
  module: ModuleNumber;
  confidence: number;
  matchedKeywords: string[];
} {
  const lower = text.toLowerCase();
  let bestModule: ModuleNumber = 1;
  let bestScore = 0;
  let bestMatches: string[] = [];
  let secondBestScore = 0;

  for (const mod of SUBJECT_CONFIG.modules) {
    const matched: string[] = [];
    let score = 0;
    for (const kw of mod.keywords) {
      if (lower.includes(kw)) {
        matched.push(kw);
        // Longer multi-word phrases carry higher specificity
        score += kw.includes(" ") ? 2 : 1;
      }
    }
    if (score > bestScore) {
      secondBestScore = bestScore;
      bestScore = score;
      bestModule = mod.id;
      bestMatches = matched;
    } else if (score > secondBestScore) {
      secondBestScore = score;
    }
  }

  if (bestScore === 0) {
    return { module: 1, confidence: 0, matchedKeywords: [] };
  }

  const margin = bestScore - secondBestScore;
  const confidence = Math.min(1, (bestScore * 0.25) + (margin * 0.15));
  return {
    module: bestModule,
    confidence,
    matchedKeywords: bestMatches,
  };
}

export interface PaperValidationSummary {
  isBcs515b: boolean;
  warnings: string[];
  questions: ValidatedQuestion[];
}

/**
 * Validates extracted paper structure in code:
 * - Verifies course_code is BCS515B
 * - Verifies Q1-Q10 present for SEE / make-up / model
 * - Verifies each full question totals 20 marks
 * - Assigns module = ceil(q_no / 2) for SEE/make-up/model and flags topic disagreements
 * - Classifies module by topic and marks ai_classified=true for "other" papers
 */
export function validateExtractedPaper(
  extraction: RawPaperExtraction
): PaperValidationSummary {
  const warnings: string[] = [];
  const isBcs515b = isBcs515bPaper(extraction.course_code);

  if (!isBcs515b) {
    warnings.push(
      `Course code "${extraction.course_code || "unknown"}" is not BCS515B. This paper has been excluded from analysis.`
    );
  }

  const isStandardScheme =
    extraction.paper_type === "SEE" ||
    extraction.paper_type === "make-up" ||
    extraction.paper_type === "model";

  // Check Q1..Q10 completeness and 20-mark sum per full question for standard VTU papers
  const marksByQNo = new Map<number, number>();
  for (const q of extraction.questions) {
    if (q.q_no >= 1 && q.q_no <= 10) {
      marksByQNo.set(q.q_no, (marksByQNo.get(q.q_no) ?? 0) + (q.marks || 0));
    }
  }

  const badMarkQuestions = new Set<number>();
  if (isStandardScheme) {
    const missingQs: number[] = [];
    for (let qNo = 1; qNo <= 10; qNo++) {
      if (!marksByQNo.has(qNo)) {
        missingQs.push(qNo);
      } else {
        const sum = marksByQNo.get(qNo) ?? 0;
        if (sum !== SUBJECT_CONFIG.exam.marksPerFullQuestion) {
          badMarkQuestions.add(qNo);
          warnings.push(
            `Question ${qNo} sub-parts sum to ${sum} marks instead of ${SUBJECT_CONFIG.exam.marksPerFullQuestion}.`
          );
        }
      }
    }
    if (missingQs.length > 0) {
      warnings.push(
        `Missing full question numbers: ${missingQs.map((q) => `Q${q}`).join(", ")}.`
      );
    }
  }

  const validatedQuestions: ValidatedQuestion[] = extraction.questions.map((q) => {
    const flags: string[] = [];
    let moduleNo: ModuleNumber = 1;
    let aiClassified = false;

    const topicGuess = classifyQuestionModuleByTopic(q.text_verbatim);

    if (isStandardScheme) {
      const expectedModule = getExpectedModuleFromQNo(q.q_no);
      if (expectedModule) {
        moduleNo = expectedModule;
        if (
          topicGuess.confidence >= 0.5 &&
          topicGuess.module !== expectedModule &&
          topicGuess.matchedKeywords.length >= 2
        ) {
          flags.push(
            `Topic keywords (${topicGuess.matchedKeywords.slice(0, 2).join(", ")}) look like Module ${topicGuess.module}, while Q${q.q_no} maps to Module ${expectedModule}.`
          );
        }
      } else {
        moduleNo = topicGuess.module;
        aiClassified = true;
        flags.push(`Unexpected question number Q${q.q_no}; please verify module.`);
      }

      if (badMarkQuestions.has(q.q_no)) {
        flags.push(
          `Full Q${q.q_no} totals ${marksByQNo.get(q.q_no)} marks (expected 20).`
        );
      }
    } else {
      // "other" paper type: classify by topic and label AI-classified
      moduleNo = topicGuess.module;
      aiClassified = true;
      if (topicGuess.confidence < 0.35) {
        flags.push("AI-classified module with low keyword confidence — verify module.");
      }
    }

    if (q.text_verbatim.includes("[unreadable]")) {
      flags.push("Contains [unreadable] text — verify against PDF page.");
    }

    return {
      q_no: q.q_no,
      sub_part: q.sub_part || null,
      text_verbatim: q.text_verbatim.trim(),
      marks: Number.isFinite(q.marks) ? q.marks : 0,
      module: moduleNo,
      ai_classified: aiClassified,
      level: q.level || null,
      co: q.co || null,
      page: Number.isFinite(q.page) && q.page >= 1 ? q.page : 1,
      has_figure: Boolean(q.has_figure),
      text_match_score: null,
      is_flagged: flags.length > 0,
      flag_reason: flags.length > 0 ? flags.join(" ") : null,
      is_verified: false,
    };
  });

  return {
    isBcs515b,
    warnings,
    questions: validatedQuestions,
  };
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/\[unreadable\]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeTextLayerMatchScore(
  questionText: string,
  pageText: string
): number {
  const normQ = normalizeForMatch(questionText);
  const normP = normalizeForMatch(pageText);
  if (!normQ || !normP) return 0;

  if (normP.includes(normQ)) return 1;

  const qTokens = normQ.split(" ").filter((t) => t.length >= 3);
  if (qTokens.length === 0) return normP.includes(normQ) ? 1 : 0;

  let matched = 0;
  for (const token of qTokens) {
    if (normP.includes(token)) {
      matched++;
    }
  }
  return Number((matched / qTokens.length).toFixed(3));
}

export function verifyQuestionsAgainstTextLayer(
  questions: ValidatedQuestion[],
  pageTexts: string[]
): {
  isScanned: boolean;
  questions: ValidatedQuestion[];
} {
  const totalNonWhitespace = pageTexts.reduce(
    (sum, t) => sum + t.replace(/\s+/g, "").length,
    0
  );
  const avgPerPage =
    pageTexts.length > 0 ? totalNonWhitespace / pageTexts.length : 0;

  const isScanned = totalNonWhitespace < 100 || avgPerPage < 25;

  const updated = questions.map((q) => {
    if (isScanned) {
      const reasonPrefix = "Scanned PDF detected — please verify wording.";
      const combinedReason = q.flag_reason
        ? `${reasonPrefix} ${q.flag_reason}`
        : reasonPrefix;
      return {
        ...q,
        text_match_score: 0,
        is_flagged: true,
        flag_reason: combinedReason,
      };
    }

    const pageIndex = Math.max(0, Math.min(pageTexts.length - 1, (q.page || 1) - 1));
    const candidateTexts = [
      pageTexts[pageIndex] ?? "",
      pageTexts[pageIndex - 1] ?? "",
      pageTexts[pageIndex + 1] ?? "",
    ];
    const bestScore = Math.max(
      ...candidateTexts.map((pt) => computeTextLayerMatchScore(q.text_verbatim, pt))
    );

    const weakMatch = bestScore < 0.65;
    let flagReason = q.flag_reason;
    if (weakMatch) {
      const weakMsg = `Weak PDF text-layer match (${Math.round(bestScore * 100)}%) — verify wording.`;
      flagReason = flagReason ? `${weakMsg} ${flagReason}` : weakMsg;
    }

    return {
      ...q,
      text_match_score: bestScore,
      is_flagged: q.is_flagged || weakMatch,
      flag_reason: flagReason,
    };
  });

  return { isScanned, questions: updated };
}
