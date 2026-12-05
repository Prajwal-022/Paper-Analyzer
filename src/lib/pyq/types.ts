import type { ModuleNumber } from "@/config/subject";

export type PaperType = "SEE" | "make-up" | "model" | "other";

export type PaperStatus =
  | "queued"
  | "extracting"
  | "ready_for_review"
  | "confirmed"
  | "failed"
  | "quota_paused"
  | "excluded";

export interface RawExtractedQuestion {
  q_no: number;
  sub_part: string | null;
  text_verbatim: string;
  marks: number;
  level: string | null;
  co: string | null;
  page: number;
  has_figure: boolean;
}

export interface RawPaperExtraction {
  course_code: string;
  exam_session: string;
  paper_type: PaperType;
  questions: RawExtractedQuestion[];
}

export interface ValidatedQuestion {
  id?: string;
  q_no: number;
  sub_part: string | null;
  text_verbatim: string;
  marks: number;
  module: ModuleNumber;
  ai_classified: boolean;
  level: string | null;
  co: string | null;
  page: number;
  has_figure: boolean;
  text_match_score: number | null;
  is_flagged: boolean;
  flag_reason: string | null;
  is_verified: boolean;
}

export interface PyqPaperRecord {
  id: string;
  user_id: string;
  file_name: string;
  file_size: number;
  file_hash: string;
  storage_path: string;
  status: PaperStatus;
  error_message: string | null;
  course_code: string | null;
  exam_session: string | null;
  paper_type: PaperType | null;
  is_scanned: boolean;
  is_bcs515b: boolean;
  validation_warnings: string[];
  page_count: number;
  confirmed_at: string | null;
  created_at: string;
}

export interface PyqQuestionRecord extends ValidatedQuestion {
  id: string;
  paper_id: string;
  user_id: string;
  embedding?: number[] | null;
}

export type PairRelationLabel = "SAME" | "RELATED" | "DIFFERENT";

export interface CandidatePair {
  pairId: string;
  module: ModuleNumber;
  qAId: string;
  qBId: string;
  qAText: string;
  qBText: string;
  similarity: number;
}

export interface PairLabel {
  pairId: string;
  label: PairRelationLabel;
}

export interface AskedInEntry {
  paperId: string;
  fileName: string;
  session: string;
  paperType: PaperType;
  qNo: number;
  subPart: string | null;
  marks: number;
  isModel: boolean;
}

export interface OtherWordingEntry {
  questionId: string;
  textVerbatim: string;
  session: string;
  qLabel: string;
  marks: number;
  isModel: boolean;
}

export interface SeeAlsoRef {
  groupId: string;
  textVerbatim: string;
  qLabel: string;
  examCount: number;
}

export interface RankedQuestionGroup {
  groupId: string;
  rank: number;
  module: ModuleNumber;
  primaryText: string;
  primaryQuestionId: string;
  examCount: number;
  modelCount: number;
  totalMarks: number;
  mostRecentScore: number;
  aiClassifiedAny: boolean;
  hasFigureAny: boolean;
  askedIn: AskedInEntry[];
  otherWordings: OtherWordingEntry[];
  seeAlso: SeeAlsoRef[];
}

export interface ModuleAnalysisResult {
  module: ModuleNumber;
  title: string;
  groups: RankedQuestionGroup[];
}

export interface DedupNotice {
  excludedPaperId: string;
  excludedFileName: string;
  keptPaperId: string;
  keptFileName: string;
  reason: string;
}

export interface PyqAnalysisOutput {
  examPaperCount: number;
  modelPaperCount: number;
  selectedModules: ModuleNumber[];
  dedupNotices: DedupNotice[];
  modules: ModuleAnalysisResult[];
  generatedAt: string;
}
