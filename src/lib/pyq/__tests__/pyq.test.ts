import { describe, expect, it } from "vitest";
import { getExpectedModuleFromQNo } from "@/config/subject";
import {
  parseModuleSelectionInput,
  validateExtractedPaper,
  verifyQuestionsAgainstTextLayer,
} from "@/lib/pyq/validation";
import {
  buildModuleGroupsAndRank,
  deduplicatePapers,
  parseExamSessionRecency,
  type PaperWithQuestions,
} from "@/lib/pyq/analysis";
import type {
  CandidatePair,
  PairLabel,
  PyqPaperRecord,
  PyqQuestionRecord,
} from "@/lib/pyq/types";

function makePaper(overrides: Partial<PyqPaperRecord> = {}): PyqPaperRecord {
  return {
    id: overrides.id ?? "p1",
    user_id: "u1",
    file_name: overrides.file_name ?? "BCS515B_Dec2024.pdf",
    file_size: 102400,
    file_hash: overrides.file_hash ?? "hash-1",
    storage_path: "u1/hash-1.pdf",
    status: "confirmed",
    error_message: null,
    course_code: "BCS515B",
    exam_session: "Dec 2024/Jan 2025",
    paper_type: "SEE",
    is_scanned: false,
    is_bcs515b: true,
    validation_warnings: [],
    page_count: 2,
    confirmed_at: "2025-02-01T00:00:00Z",
    created_at: "2025-02-01T00:00:00Z",
    ...overrides,
  };
}

function makeQuestion(
  overrides: Partial<PyqQuestionRecord> = {}
): PyqQuestionRecord {
  return {
    id: overrides.id ?? "q1",
    paper_id: overrides.paper_id ?? "p1",
    user_id: "u1",
    q_no: 1,
    sub_part: "a",
    text_verbatim: "Explain PEAS description for an Automated Taxi Driver.",
    marks: 10,
    module: 1,
    ai_classified: false,
    level: "L2",
    co: "CO1",
    page: 1,
    has_figure: false,
    text_match_score: 1,
    is_flagged: false,
    flag_reason: null,
    is_verified: true,
    ...overrides,
  };
}

describe("Subject & Module Selection", () => {
  it("maps VTU SEE Q1-Q10 to Modules 1-5 via ceil(q_no / 2)", () => {
    expect(getExpectedModuleFromQNo(1)).toBe(1);
    expect(getExpectedModuleFromQNo(2)).toBe(1);
    expect(getExpectedModuleFromQNo(3)).toBe(2);
    expect(getExpectedModuleFromQNo(6)).toBe(3);
    expect(getExpectedModuleFromQNo(7)).toBe(4);
    expect(getExpectedModuleFromQNo(10)).toBe(5);
  });

  it("parses natural language module filters", () => {
    expect(parseModuleSelectionInput("only modules 3 and 4")).toEqual([3, 4]);
    expect(parseModuleSelectionInput("M1, M2, M5")).toEqual([1, 2, 5]);
    expect(parseModuleSelectionInput("modules 2-4")).toEqual([2, 3, 4]);
    expect(parseModuleSelectionInput("all modules")).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("Paper Validation & Text-Layer Verification", () => {
  it("excludes non-BCS515B papers with a warning", () => {
    const res = validateExtractedPaper({
      course_code: "BCS501",
      exam_session: "Dec 2024",
      paper_type: "SEE",
      questions: [
        {
          q_no: 1,
          sub_part: "a",
          text_verbatim: "Explain software engineering lifecycle.",
          marks: 10,
          level: "L2",
          co: "CO1",
          page: 1,
          has_figure: false,
        },
      ],
    });
    expect(res.isBcs515b).toBe(false);
    expect(res.warnings[0]).toContain("not BCS515B");
  });

  it("flags full questions not totaling 20 marks and missing Q numbers", () => {
    const res = validateExtractedPaper({
      course_code: "BCS515B",
      exam_session: "Jun/Jul 2024",
      paper_type: "SEE",
      questions: [
        {
          q_no: 1,
          sub_part: "a",
          text_verbatim: "Define intelligent agent and rationality.",
          marks: 8,
          level: "L1",
          co: "CO1",
          page: 1,
          has_figure: false,
        },
        {
          q_no: 1,
          sub_part: "b",
          text_verbatim: "Explain PEAS description for a medical diagnosis system.",
          marks: 8,
          level: "L2",
          co: "CO1",
          page: 1,
          has_figure: false,
        },
      ],
    });
    expect(res.isBcs515b).toBe(true);
    expect(res.warnings.some((w) => w.includes("sum to 16 marks"))).toBe(true);
    expect(res.warnings.some((w) => w.includes("Missing full question numbers"))).toBe(
      true
    );
    expect(res.questions[0].is_flagged).toBe(true);
  });

  it("labels 'other' papers as AI-classified by topic", () => {
    const res = validateExtractedPaper({
      course_code: "BCS515B",
      exam_session: "Internal Test 1",
      paper_type: "other",
      questions: [
        {
          q_no: 1,
          sub_part: null,
          text_verbatim:
            "Explain A* search algorithm and prove admissibility of heuristic functions.",
          marks: 10,
          level: "L3",
          co: "CO3",
          page: 1,
          has_figure: false,
        },
      ],
    });
    expect(res.questions[0].ai_classified).toBe(true);
    expect(res.questions[0].module).toBe(3);
  });

  it("flags all rows on scanned PDFs and checks weak matches on text PDFs", () => {
    const baseQ = validateExtractedPaper({
      course_code: "BCS515B",
      exam_session: "Dec 2024",
      paper_type: "SEE",
      questions: [
        {
          q_no: 1,
          sub_part: "a",
          text_verbatim: "Explain PEAS description for an Automated Taxi Driver.",
          marks: 10,
          level: "L2",
          co: "CO1",
          page: 1,
          has_figure: false,
        },
        {
          q_no: 1,
          sub_part: "b",
          text_verbatim: "Describe completely unrelated hallucinated text xyz.",
          marks: 10,
          level: "L2",
          co: "CO1",
          page: 1,
          has_figure: false,
        },
      ],
    }).questions;

    const scannedCheck = verifyQuestionsAgainstTextLayer(baseQ, ["   ", ""]);
    expect(scannedCheck.isScanned).toBe(true);
    expect(scannedCheck.questions.every((q) => q.is_flagged)).toBe(true);

    const textCheck = verifyQuestionsAgainstTextLayer(baseQ, [
      "VTU BCS515B Examination. 1. a. Explain PEAS description for an Automated Taxi Driver. (10 Marks) b. Discuss structure of agents.",
    ]);
    expect(textCheck.isScanned).toBe(false);
    expect(textCheck.questions[0].text_match_score).toBe(1);
    expect(textCheck.questions[1].is_flagged).toBe(true);
  });
});

describe("Deduplication, Grouping & Deterministic Ranking", () => {
  it("counts a paper uploaded twice only once", () => {
    const p1: PaperWithQuestions = {
      paper: makePaper({
        id: "p1",
        file_name: "paperA.pdf",
        file_hash: "h1",
        exam_session: "Dec 2024/Jan 2025",
        paper_type: "SEE",
      }),
      questions: [makeQuestion({ id: "q1", paper_id: "p1" })],
    };
    const p2SameSession: PaperWithQuestions = {
      paper: makePaper({
        id: "p2",
        file_name: "paperA_rescan.pdf",
        file_hash: "h2",
        exam_session: "Dec 2024/Jan 2025",
        paper_type: "SEE",
      }),
      questions: [makeQuestion({ id: "q2", paper_id: "p2" })],
    };

    const { uniquePapers, dedupNotices } = deduplicatePapers([p1, p2SameSession]);
    expect(uniquePapers).toHaveLength(1);
    expect(dedupNotices).toHaveLength(1);
    expect(dedupNotices[0].excludedPaperId).toBe("p2");
  });

  it("merges only SAME pairs, keeps RELATED as see-also, and excludes model papers from exam repeat count", () => {
    const exam1 = makePaper({
      id: "e1",
      file_name: "Dec2023.pdf",
      file_hash: "he1",
      exam_session: "Dec 2023",
      paper_type: "SEE",
    });
    const exam2 = makePaper({
      id: "e2",
      file_name: "Dec2024.pdf",
      file_hash: "he2",
      exam_session: "Dec 2024/Jan 2025",
      paper_type: "SEE",
    });
    const model1 = makePaper({
      id: "m1",
      file_name: "Model1.pdf",
      file_hash: "hm1",
      exam_session: "Model Paper 1 2024",
      paper_type: "model",
    });

    const qE1Astar = makeQuestion({
      id: "qe1",
      paper_id: "e1",
      q_no: 5,
      sub_part: "a",
      module: 3,
      marks: 8,
      text_verbatim: "Explain A* search algorithm.",
    });
    const qE2Astar = makeQuestion({
      id: "qe2",
      paper_id: "e2",
      q_no: 5,
      sub_part: "a",
      module: 3,
      marks: 10,
      text_verbatim: "Describe A* search with a neat example.",
    });
    const qM1Astar = makeQuestion({
      id: "qm1",
      paper_id: "m1",
      q_no: 5,
      sub_part: "a",
      module: 3,
      marks: 8,
      text_verbatim: "Explain A* search algorithm and its properties.",
    });
    const qE1Heuristic = makeQuestion({
      id: "qh1",
      paper_id: "e1",
      q_no: 6,
      sub_part: "b",
      module: 3,
      marks: 6,
      text_verbatim: "Define admissible heuristic and consistent heuristic.",
    });

    const papers: PaperWithQuestions[] = [
      { paper: exam1, questions: [qE1Astar, qE1Heuristic] },
      { paper: exam2, questions: [qE2Astar] },
      { paper: model1, questions: [qM1Astar] },
    ];

    const pairs: CandidatePair[] = [
      {
        pairId: "pair1",
        module: 3,
        qAId: "qe1",
        qBId: "qe2",
        qAText: qE1Astar.text_verbatim,
        qBText: qE2Astar.text_verbatim,
        similarity: 0.91,
      },
      {
        pairId: "pair2",
        module: 3,
        qAId: "qe2",
        qBId: "qm1",
        qAText: qE2Astar.text_verbatim,
        qBText: qM1Astar.text_verbatim,
        similarity: 0.89,
      },
      {
        pairId: "pair3",
        module: 3,
        qAId: "qe1",
        qBId: "qh1",
        qAText: qE1Astar.text_verbatim,
        qBText: qE1Heuristic.text_verbatim,
        similarity: 0.76,
      },
    ];

    const labels: PairLabel[] = [
      { pairId: "pair1", label: "SAME" },
      { pairId: "pair2", label: "SAME" },
      { pairId: "pair3", label: "RELATED" },
    ];

    const result = buildModuleGroupsAndRank(papers, [3], pairs, labels, []);

    expect(result.examPaperCount).toBe(2);
    expect(result.modelPaperCount).toBe(1);

    const mod3 = result.modules[0];
    expect(mod3.groups).toHaveLength(2);

    // Group #1: A* merged from 2 exam papers + 1 model paper => examCount MUST be 2, modelCount = 1
    const topGroup = mod3.groups[0];
    expect(topGroup.rank).toBe(1);
    expect(topGroup.examCount).toBe(2);
    expect(topGroup.modelCount).toBe(1);
    expect(topGroup.totalMarks).toBe(26);
    // Latest wording from Dec 2024/Jan 2025
    expect(topGroup.primaryText).toBe("Describe A* search with a neat example.");
    expect(topGroup.otherWordings).toHaveLength(2);
    // RELATED heuristic question is attached as seeAlso, NOT merged
    expect(topGroup.seeAlso).toHaveLength(1);
    expect(topGroup.seeAlso[0].textVerbatim).toContain("admissible heuristic");
  });

  it("parses VTU session recency deterministically", () => {
    expect(parseExamSessionRecency("Dec 2024/Jan 2025")).toBeGreaterThan(
      parseExamSessionRecency("Jun/Jul 2024")
    );
    expect(parseExamSessionRecency("Jun/Jul 2024")).toBeGreaterThan(
      parseExamSessionRecency("Dec 2023")
    );
  });
});
