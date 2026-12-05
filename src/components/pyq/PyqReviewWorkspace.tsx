"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Plus,
  Save,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ModuleNumber } from "@/config/subject";
import type {
  PaperType,
  PyqPaperRecord,
  ValidatedQuestion,
} from "@/lib/pyq/types";
import {
  isBcs515bPaper,
  verifyQuestionsAgainstTextLayer,
} from "@/lib/pyq/validation";
import {
  extractPageTextsFromPdf,
  loadPdfFromUrl,
} from "@/lib/pyq/pdfClient";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface PyqReviewWorkspaceProps {
  paperId: string;
}

export function PyqReviewWorkspace({ paperId }: PyqReviewWorkspaceProps) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [paper, setPaper] = useState<PyqPaperRecord | null>(null);
  const [courseCode, setCourseCode] = useState("");
  const [examSession, setExamSession] = useState("");
  const [paperType, setPaperType] = useState<PaperType>("SEE");
  const [isScanned, setIsScanned] = useState(false);
  const [questions, setQuestions] = useState<ValidatedQuestion[]>([]);

  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [zoom, setZoom] = useState(1.1);
  const [pdfLoading, setPdfLoading] = useState(false);

  const loadPaper = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/pyq/papers/${paperId}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load paper.");
      }

      const loadedPaper: PyqPaperRecord = data.paper;
      const loadedQuestions: ValidatedQuestion[] = data.questions ?? [];

      setPaper(loadedPaper);
      setCourseCode(loadedPaper.course_code ?? "");
      setExamSession(loadedPaper.exam_session ?? "");
      setPaperType((loadedPaper.paper_type as PaperType) ?? "SEE");
      setIsScanned(loadedPaper.is_scanned);
      setQuestions(loadedQuestions);
      setPdfUrl(data.pdfUrl ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load paper for review."
      );
    } finally {
      setLoading(false);
    }
  }, [paperId]);

  useEffect(() => {
    loadPaper();
  }, [loadPaper]);

  // Load PDF document & run pdf.js text-layer verification once if not yet checked
  useEffect(() => {
    if (!pdfUrl) return;
    let cancelled = false;
    setPdfLoading(true);

    loadPdfFromUrl(pdfUrl)
      .then(async (doc) => {
        if (cancelled) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setCurrentPage(1);

        // Run Step 5 pdf.js text-layer verification if any row has null text_match_score
        const needsTextCheck = questions.some(
          (q) => q.text_match_score === null
        );
        if (needsTextCheck && questions.length > 0) {
          const pageTexts = await extractPageTextsFromPdf(doc);
          if (cancelled) return;
          const verified = verifyQuestionsAgainstTextLayer(
            questions,
            pageTexts
          );
          setIsScanned(verified.isScanned);
          setQuestions(verified.questions);

          // Persist text-layer check results quietly
          await fetch(`/api/pyq/papers/${paperId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              is_scanned: verified.isScanned,
              page_count: doc.numPages,
              questions: verified.questions,
            }),
          });
        }
      })
      .catch((err) => {
        console.error("PDF preview error:", err);
      })
      .finally(() => {
        if (!cancelled) setPdfLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfUrl, paperId]);

  // Render active page onto canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    pdfDoc.getPage(currentPage).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const viewport = page.getViewport({ scale: zoom });
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      canvas.height = viewport.height;
      canvas.width = viewport.width;

      renderTask = page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      });
      renderTask.promise.catch(() => {
        // Ignore cancelled renders when changing pages rapidly
      });
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, currentPage, zoom]);

  const updateQuestion = (
    idx: number,
    patch: Partial<ValidatedQuestion>
  ) => {
    setQuestions((prev) =>
      prev.map((q, i) => (i === idx ? { ...q, ...patch } : q))
    );
  };

  const resolveFlag = (idx: number) => {
    updateQuestion(idx, {
      is_flagged: false,
      flag_reason: null,
      is_verified: true,
    });
  };

  const addQuestionRow = () => {
    const nextQNo =
      questions.length > 0
        ? Math.min(10, Math.max(...questions.map((q) => q.q_no)) + 1)
        : 1;
    setQuestions((prev) => [
      ...prev,
      {
        q_no: nextQNo,
        sub_part: "a",
        text_verbatim: "",
        marks: 6,
        module: (Math.ceil(Math.max(1, nextQNo) / 2) as ModuleNumber) || 1,
        ai_classified: false,
        level: null,
        co: null,
        page: currentPage,
        has_figure: false,
        text_match_score: 1,
        is_flagged: false,
        flag_reason: null,
        is_verified: true,
      },
    ]);
  };

  const deleteRow = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (confirmPaper: boolean) => {
    setSaving(true);
    setSaveMessage(null);
    setError(null);

    try {
      const cleaned = questions.filter((q) => q.text_verbatim.trim().length > 0);
      const res = await fetch(`/api/pyq/papers/${paperId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course_code: courseCode,
          exam_session: examSession,
          paper_type: paperType,
          is_scanned: isScanned,
          page_count: numPages,
          questions: cleaned,
          confirm: confirmPaper,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save changes.");
      }

      setPaper(data.paper);
      setQuestions(data.questions ?? cleaned);

      if (confirmPaper) {
        router.push("/pyq-analyzer");
        router.refresh();
      } else {
        setSaveMessage("Draft saved.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save review.");
    } finally {
      setSaving(false);
    }
  };

  const flaggedCount = useMemo(
    () => questions.filter((q) => q.is_flagged && !q.is_verified).length,
    [questions]
  );

  const totalMarksShown = useMemo(
    () => questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0),
    [questions]
  );

  const isValidBcs515b = isBcs515bPaper(courseCode);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full p-8 text-sm text-[var(--text-secondary)] gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading extracted questions and PDF preview...</span>
      </div>
    );
  }

  if (error && !paper) {
    return (
      <div className="max-w-xl mx-auto p-8 flex flex-col gap-4">
        <div className="rounded-xl border border-current/20 bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-text)]">
          {error}
        </div>
        <Link
          href="/pyq-analyzer"
          className="text-sm font-medium underline w-fit"
        >
          ← Back to PYQ Analyzer
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Sub-header */}
      <div className="px-4 md:px-6 py-3 bg-[var(--bg-canvas)] border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/pyq-analyzer"
            className="min-h-[40px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] text-sm font-medium flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Upload</span>
          </Link>
          <div className="min-w-0">
            <h1 className="text-base font-semibold truncate">
              Review Extracted Questions
            </h1>
            <p className="text-xs text-[var(--text-secondary)] truncate">
              {paper?.file_name} · {questions.length} questions ·{" "}
              {flaggedCount} flagged for review
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isScanned && (
            <Badge variant="warning">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Scanned PDF</span>
            </Badge>
          )}
          {flaggedCount > 0 ? (
            <Badge variant="warning">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {flaggedCount} item{flaggedCount === 1 ? "" : "s"} need
                verification
              </span>
            </Badge>
          ) : (
            <Badge variant="default">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>All items verified</span>
            </Badge>
          )}
        </div>
      </div>

      {/* Warning Banners */}
      {(!isValidBcs515b || (paper?.validation_warnings?.length ?? 0) > 0 || error) && (
        <div className="px-4 md:px-6 py-2.5 bg-[var(--warning-bg)] border-b border-[var(--warning-border)] text-xs text-[var(--warning-text)] flex flex-col gap-1 shrink-0">
          {!isValidBcs515b && (
            <div className="font-semibold">
              Warning: Course code &ldquo;{courseCode || "unknown"}&rdquo; is not
              BCS515B. This paper is excluded from analysis unless corrected.
            </div>
          )}
          {paper?.validation_warnings?.map((w, i) => (
            <div key={i}>{w}</div>
          ))}
          {error && <div className="text-[var(--danger-text)]">{error}</div>}
        </div>
      )}

      {/* Split-View Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Pane: PDF Viewer */}
        <section className="lg:w-[44%] h-72 lg:h-full border-b lg:border-b-0 lg:border-r border-[var(--border-color)] bg-[var(--bg-sidebar)] flex flex-col min-h-0">
          <div className="px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-canvas)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[var(--text-secondary)]" />
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-medium">
                Page {currentPage} of {numPages}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= numPages}
                onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs text-[var(--text-muted)] w-10 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4 flex justify-center items-start">
            {pdfLoading ? (
              <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)] py-12">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Rendering PDF page...</span>
              </div>
            ) : pdfDoc ? (
              <canvas
                ref={canvasRef}
                className="border border-[var(--border-color)] rounded-lg bg-white max-w-full h-auto"
              />
            ) : (
              <div className="text-sm text-[var(--text-secondary)] py-12">
                PDF preview unavailable.
              </div>
            )}
          </div>
        </section>

        {/* Right Pane: Metadata + Editable Table */}
        <section className="flex-1 flex flex-col min-h-0 bg-[var(--bg-card)]">
          {/* Paper Metadata Strip */}
          <div className="px-4 md:px-6 py-3 border-b border-[var(--border-color)] bg-[var(--bg-canvas)] grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                Course Code
              </span>
              <input
                type="text"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                Exam Session
              </span>
              <input
                type="text"
                value={examSession}
                onChange={(e) => setExamSession(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                Paper Type
              </span>
              <select
                value={paperType}
                onChange={(e) => setPaperType(e.target.value as PaperType)}
                className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] text-sm"
              >
                <option value="SEE">SEE</option>
                <option value="make-up">Make-up</option>
                <option value="model">Model</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>

          {/* Table Header Bar */}
          <div className="px-4 md:px-6 py-2.5 border-b border-[var(--border-color)] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Extracted Questions</span>
              <span className="text-xs text-[var(--text-muted)] hidden sm:inline">
                Click any cell to edit · Click page # to jump PDF
              </span>
            </div>
            <Button size="sm" variant="outline" onClick={addQuestionRow}>
              <Plus className="w-3.5 h-3.5" />
              <span>Add row</span>
            </Button>
          </div>

          {/* Editable Table */}
          <div className="flex-1 overflow-auto p-4 md:p-6">
            {questions.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-color)] p-8 text-center text-sm text-[var(--text-secondary)]">
                No questions extracted. Click &ldquo;Add row&rdquo; to enter
                questions manually.
              </div>
            ) : (
              <div className="border border-[var(--border-color)] rounded-xl overflow-hidden bg-[var(--bg-card)]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[var(--bg-sidebar)] border-b border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)]">
                      <th className="py-2.5 px-3 w-20">Q no</th>
                      <th className="py-2.5 px-3 w-16">Sub</th>
                      <th className="py-2.5 px-3">Question (verbatim)</th>
                      <th className="py-2.5 px-3 w-20">Marks</th>
                      <th className="py-2.5 px-3 w-32">Module</th>
                      <th className="py-2.5 px-3 w-16">Page</th>
                      <th className="py-2.5 px-3 w-12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)] text-sm">
                    {questions.map((q, idx) => (
                      <tr
                        key={q.id ?? `row-${idx}`}
                        className={cn(
                          "align-top transition-colors",
                          q.is_flagged && !q.is_verified
                            ? "bg-[var(--warning-bg)]"
                            : "hover:bg-[var(--bg-sidebar)]/50"
                        )}
                      >
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={q.q_no}
                            onChange={(e) =>
                              updateQuestion(idx, {
                                q_no: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full min-h-[38px] px-2 rounded-lg border border-transparent hover:border-[var(--border-color)] focus:border-[var(--btn-primary)] focus:outline-none bg-transparent font-medium"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            maxLength={3}
                            value={q.sub_part ?? ""}
                            placeholder="-"
                            onChange={(e) =>
                              updateQuestion(idx, {
                                sub_part: e.target.value.trim() || null,
                              })
                            }
                            className="w-full min-h-[38px] px-2 rounded-lg border border-transparent hover:border-[var(--border-color)] focus:border-[var(--btn-primary)] focus:outline-none bg-transparent"
                          />
                        </td>
                        <td className="p-2">
                          <textarea
                            rows={3}
                            value={q.text_verbatim}
                            onChange={(e) =>
                              updateQuestion(idx, {
                                text_verbatim: e.target.value,
                              })
                            }
                            className={cn(
                              "w-full p-2 rounded-lg border focus:outline-none bg-[var(--bg-canvas)] text-sm resize-y",
                              q.is_flagged && !q.is_verified
                                ? "border-[var(--warning-border)]"
                                : "border-[var(--border-color)]"
                            )}
                          />
                          {q.is_flagged && !q.is_verified && q.flag_reason && (
                            <div className="mt-1.5 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--warning-border)] text-xs text-[var(--warning-text)]">
                              <div className="flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>{q.flag_reason}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => resolveFlag(idx)}
                                className="px-2 py-1 rounded-md font-semibold hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
                              >
                                Mark verified
                              </button>
                            </div>
                          )}
                          {q.ai_classified && (
                            <div className="mt-1">
                              <Badge variant="subtle">AI-classified</Badge>
                            </div>
                          )}
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={q.marks}
                            onChange={(e) =>
                              updateQuestion(idx, {
                                marks: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full min-h-[38px] px-2 rounded-lg border border-transparent hover:border-[var(--border-color)] focus:border-[var(--btn-primary)] focus:outline-none bg-transparent"
                          />
                        </td>
                        <td className="p-2">
                          <select
                            value={q.module}
                            onChange={(e) =>
                              updateQuestion(idx, {
                                module: Number(e.target.value) as ModuleNumber,
                              })
                            }
                            className="w-full min-h-[38px] px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] text-xs"
                          >
                            <option value={1}>Module 1</option>
                            <option value={2}>Module 2</option>
                            <option value={3}>Module 3</option>
                            <option value={4}>Module 4</option>
                            <option value={5}>Module 5</option>
                          </select>
                        </td>
                        <td className="p-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCurrentPage(
                                Math.max(1, Math.min(numPages, q.page || 1))
                              )
                            }
                            title="Jump PDF to this page"
                            className="w-full min-h-[38px] px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-medium cursor-pointer"
                          >
                            p.{q.page || 1}
                          </button>
                        </td>
                        <td className="p-2">
                          <button
                            type="button"
                            aria-label="Remove row"
                            onClick={() => deleteRow(idx)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Bottom Action Bar */}
          <div className="px-4 md:px-6 py-3 border-t border-[var(--border-color)] bg-[var(--bg-canvas)] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-[var(--text-secondary)] flex items-center gap-3">
              <span>Total: {totalMarksShown} marks shown</span>
              {saveMessage && (
                <span className="inline-flex items-center gap-1 text-[var(--text-primary)] font-medium">
                  <Check className="w-3.5 h-3.5" />
                  {saveMessage}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => handleSave(false)}
              >
                <Save className="w-4 h-4" />
                <span>Save draft</span>
              </Button>
              <Button
                disabled={saving || !isValidBcs515b}
                onClick={() => handleSave(true)}
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <span>Confirm and save</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </Button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
