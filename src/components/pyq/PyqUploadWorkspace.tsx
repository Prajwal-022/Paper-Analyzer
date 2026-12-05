"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Info,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SUBJECT_CONFIG, type ModuleNumber } from "@/config/subject";
import {
  MAX_PDF_FILES,
  MAX_PDF_SIZE_BYTES,
  parseModuleSelectionInput,
} from "@/lib/pyq/validation";
import type { PyqPaperRecord } from "@/lib/pyq/types";
import {
  cn,
  computeSha256Hex,
  formatBytes,
  isPdfMagicBytes,
} from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

interface AnalysisSummary {
  id: string;
  title: string | null;
  selected_modules: number[];
  status: string;
  exam_paper_count: number;
  model_paper_count: number;
  created_at: string;
}

interface UsageSummary {
  papers_extracted: number;
  analyses_run: number;
  limits: {
    papers_extracted: number;
    analyses_run: number;
  };
}

interface PyqUploadWorkspaceProps {
  userId: string | null;
}

export function PyqUploadWorkspace({ userId }: PyqUploadWorkspaceProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [papers, setPapers] = useState<PyqPaperRecord[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisSummary[]>([]);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [uploadingCount, setUploadingCount] = useState(0);
  const [queueRunning, setQueueRunning] = useState(false);
  const [queueProgress, setQueueProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const [quotaBanner, setQuotaBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const [selectedPaperIds, setSelectedPaperIds] = useState<Set<string>>(
    new Set()
  );
  const [selectedModules, setSelectedModules] = useState<ModuleNumber[]>([
    1, 2, 3, 4, 5,
  ]);
  const [moduleTextInput, setModuleTextInput] = useState("");
  const [moduleParseNote, setModuleParseNote] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fetchState = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    setLoadError(null);
    try {
      const res = await fetch("/api/pyq/papers");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load uploaded papers.");
      }
      const loadedPapers: PyqPaperRecord[] = data.papers ?? [];
      setPapers(loadedPapers);
      setAnalyses(data.analyses ?? []);
      setUsage(data.usage ?? null);

      // Auto-select confirmed BCS515B papers on initial load
      setSelectedPaperIds((prev) => {
        if (prev.size > 0) return prev;
        return new Set(
          loadedPapers
            .filter((p) => p.is_bcs515b && p.status === "confirmed")
            .map((p) => p.id)
        );
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not load your papers."
      );
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  const runExtractionQueue = useCallback(
    async (paperQueue: PyqPaperRecord[]) => {
      if (paperQueue.length === 0) return;
      setQueueRunning(true);
      setQuotaBanner(null);
      setActionError(null);

      for (let i = 0; i < paperQueue.length; i++) {
        const target = paperQueue[i];
        setQueueProgress({
          current: i + 1,
          total: paperQueue.length,
          fileName: target.file_name,
        });

        setPapers((prev) =>
          prev.map((p) =>
            p.id === target.id ? { ...p, status: "extracting" } : p
          )
        );

        try {
          const res = await fetch("/api/pyq/extract", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ paperId: target.id }),
          });
          const data = await res.json();

          if (res.status === 429 || data.quotaExhausted) {
            setQuotaBanner(
              data.error ||
                "Daily quota reached. Your completed papers are saved and you can resume remaining papers later."
            );
            setPapers((prev) =>
              prev.map((p) =>
                p.id === target.id
                  ? {
                      ...p,
                      status: "quota_paused",
                      error_message: data.error ?? "Quota paused",
                    }
                  : p
              )
            );
            break;
          }

          if (!res.ok) {
            setPapers((prev) =>
              prev.map((p) =>
                p.id === target.id
                  ? {
                      ...p,
                      status: "failed",
                      error_message: data.error || "Extraction failed",
                    }
                  : p
              )
            );
            continue;
          }

          if (data.paper) {
            setPapers((prev) =>
              prev.map((p) => (p.id === data.paper.id ? data.paper : p))
            );
          }
        } catch (err) {
          setPapers((prev) =>
            prev.map((p) =>
              p.id === target.id
                ? {
                    ...p,
                    status: "failed",
                    error_message:
                      err instanceof Error ? err.message : "Network error",
                  }
                : p
            )
          );
        }
      }

      setQueueProgress(null);
      setQueueRunning(false);
      await fetchState();
    },
    [fetchState]
  );

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || !userId) return;
    setActionError(null);
    setQuotaBanner(null);

    const files = Array.from(fileList);
    if (files.length > MAX_PDF_FILES) {
      setActionError(`Please upload at most ${MAX_PDF_FILES} PDFs at a time.`);
      return;
    }

    const supabase = createClient();
    const toExtract: PyqPaperRecord[] = [];
    setUploadingCount(files.length);

    try {
      for (const file of files) {
        if (
          file.type !== "application/pdf" &&
          !file.name.toLowerCase().endsWith(".pdf")
        ) {
          setActionError(`"${file.name}" is not a PDF file.`);
          continue;
        }
        if (file.size > MAX_PDF_SIZE_BYTES) {
          setActionError(
            `"${file.name}" is ${formatBytes(file.size)}, which exceeds the 20 MB limit.`
          );
          continue;
        }

        const arrayBuffer = await file.arrayBuffer();
        if (!isPdfMagicBytes(arrayBuffer)) {
          setActionError(
            `"${file.name}" does not appear to be a valid PDF document.`
          );
          continue;
        }

        const fileHash = await computeSha256Hex(arrayBuffer);
        const storagePath = `${userId}/${fileHash}.pdf`;

        // Upload straight from browser to Supabase Storage (never via server route)
        const { error: uploadErr } = await supabase.storage
          .from("pyq-pdfs")
          .upload(storagePath, file, {
            contentType: "application/pdf",
            upsert: true,
          });

        if (uploadErr) {
          setActionError(
            `Storage upload failed for "${file.name}": ${uploadErr.message}`
          );
          continue;
        }

        // Register paper or reuse stored results if hash already processed
        const regRes = await fetch("/api/pyq/papers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: file.name,
            fileSize: file.size,
            fileHash,
            storagePath,
          }),
        });

        const regData = await regRes.json();
        if (!regRes.ok) {
          setActionError(regData.error || `Failed to register "${file.name}".`);
          continue;
        }

        const registeredPaper: PyqPaperRecord = regData.paper;
        setPapers((prev) => {
          const exists = prev.some((p) => p.id === registeredPaper.id);
          if (exists) {
            return prev.map((p) =>
              p.id === registeredPaper.id ? registeredPaper : p
            );
          }
          return [registeredPaper, ...prev];
        });

        if (!regData.reused) {
          toExtract.push(registeredPaper);
        }
      }
    } finally {
      setUploadingCount(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }

    if (toExtract.length > 0) {
      await runExtractionQueue(toExtract);
    }
  };

  const handleRetryPaper = async (paper: PyqPaperRecord) => {
    await runExtractionQueue([paper]);
  };

  const handleResumePaused = async () => {
    const paused = papers.filter(
      (p) => p.status === "queued" || p.status === "quota_paused"
    );
    await runExtractionQueue(paused);
  };

  const handleDeletePaper = async (paperId: string) => {
    setActionError(null);
    const res = await fetch(`/api/pyq/papers/${paperId}`, { method: "DELETE" });
    if (res.ok) {
      setPapers((prev) => prev.filter((p) => p.id !== paperId));
      setSelectedPaperIds((prev) => {
        const next = new Set(prev);
        next.delete(paperId);
        return next;
      });
    }
  };

  const toggleModule = (mod: ModuleNumber) => {
    setModuleTextInput("");
    setModuleParseNote(null);
    setSelectedModules((prev) => {
      if (prev.includes(mod)) {
        return prev.filter((m) => m !== mod);
      }
      return [...prev, mod].sort((a, b) => a - b);
    });
  };

  const toggleAllModules = (checked: boolean) => {
    setModuleTextInput("");
    setModuleParseNote(null);
    setSelectedModules(checked ? [1, 2, 3, 4, 5] : []);
  };

  const handleModuleTextChange = (val: string) => {
    setModuleTextInput(val);
    if (!val.trim()) {
      setModuleParseNote(null);
      return;
    }
    const parsed = parseModuleSelectionInput(val);
    if (parsed.length > 0) {
      setSelectedModules(parsed);
      setModuleParseNote(
        `Selected: ${parsed.map((m) => `Module ${m}`).join(", ")}`
      );
    } else {
      setModuleParseNote("Type module numbers like 'only modules 3 and 4' or 'M1, M2'");
    }
  };

  const togglePaperSelection = (paperId: string) => {
    setSelectedPaperIds((prev) => {
      const next = new Set(prev);
      if (next.has(paperId)) next.delete(paperId);
      else next.add(paperId);
      return next;
    });
  };

  const confirmedValidPapers = useMemo(
    () => papers.filter((p) => p.is_bcs515b && p.status === "confirmed"),
    [papers]
  );

  const readyForReviewCount = useMemo(
    () => papers.filter((p) => p.is_bcs515b && p.status === "ready_for_review").length,
    [papers]
  );

  const pausedOrQueuedCount = useMemo(
    () =>
      papers.filter((p) => p.status === "queued" || p.status === "quota_paused")
        .length,
    [papers]
  );

  const handleAnalyze = async () => {
    setActionError(null);
    setQuotaBanner(null);

    const chosenIds = Array.from(selectedPaperIds).filter((id) =>
      confirmedValidPapers.some((p) => p.id === id)
    );

    if (chosenIds.length === 0) {
      setActionError(
        "Please review and confirm at least one BCS515B paper, then select it below before analyzing."
      );
      return;
    }
    if (selectedModules.length === 0) {
      setActionError("Please select at least one module (M1–M5).");
      return;
    }

    setAnalyzing(true);
    try {
      const res = await fetch("/api/pyq/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paperIds: chosenIds,
          selectedModules,
        }),
      });

      const data = await res.json();
      if (res.status === 429 || data.quotaExhausted) {
        setQuotaBanner(
          data.error ||
            "Daily quota reached while grouping questions. Your papers and embeddings are saved so you can resume later."
        );
        return;
      }
      if (!res.ok) {
        setActionError(data.error || "Analysis failed.");
        return;
      }

      if (data.analysis?.id) {
        router.push(`/pyq-analyzer/results/${data.analysis.id}`);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Network error while analyzing."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  if (!userId) {
    return (
      <div className="max-w-[760px] mx-auto px-4 md:px-6 py-10">
        <Card>
          <CardContent className="p-6 md:p-8 flex flex-col gap-4 items-start">
            <h1 className="text-2xl font-semibold tracking-tight">
              PYQ Analyzer
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Sign in with Google to upload VTU BCS515B question paper PDFs,
              verify extracted questions, group repeated topics, and export
              study PDFs.
            </p>
            <Link
              href="/login"
              className="min-h-[44px] px-5 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-sm font-medium inline-flex items-center"
            >
              Sign in with Google
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-[760px] mx-auto px-4 md:px-6 py-6 md:py-8 flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">PYQ Analyzer</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Upload 1–10 VTU BCS515B question paper PDFs (up to 20 MB each). Every
          question is extracted verbatim from your PDFs and verified before
          ranking.
        </p>
      </div>

      {/* Quota / Progress Banner */}
      {quotaBanner && (
        <div className="rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-[var(--warning-text)]">
            <Info className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{quotaBanner}</span>
          </div>
          {pausedOrQueuedCount > 0 && !queueRunning && (
            <Button size="sm" variant="outline" onClick={handleResumePaused}>
              <Play className="w-3.5 h-3.5" />
              <span>Resume</span>
            </Button>
          )}
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-current/20 bg-[var(--danger-bg)] px-4 py-3 flex items-start gap-2.5 text-sm text-[var(--danger-text)]">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {readyForReviewCount > 0 && (
        <div className="rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 text-sm text-[var(--warning-text)]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {readyForReviewCount} paper{readyForReviewCount === 1 ? "" : "s"}{" "}
              ready for side-by-side review before analysis.
            </span>
          </div>
          <Link
            href={`/pyq-analyzer/review/${papers.find((p) => p.is_bcs515b && p.status === "ready_for_review")?.id}`}
            className="text-xs font-semibold underline text-[var(--warning-text)]"
          >
            Review now →
          </Link>
        </div>
      )}

      {/* Drop Zone */}
      <label
        htmlFor="pyq-pdf-upload"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "cursor-pointer rounded-xl border border-dashed p-8 flex flex-col items-center justify-center text-center gap-3 transition-colors",
          isDragging
            ? "border-[var(--btn-primary)] bg-[var(--bg-subtle)]"
            : "border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-sidebar)]"
        )}
      >
        <div className="w-12 h-12 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-secondary)]">
          {uploadingCount > 0 ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : (
            <Upload className="w-6 h-6" />
          )}
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-base font-semibold">
            {uploadingCount > 0
              ? `Uploading ${uploadingCount} PDF${uploadingCount === 1 ? "" : "s"} directly to storage...`
              : "Drop VTU question paper PDFs here or browse"}
          </span>
          <span className="text-xs text-[var(--text-muted)]">
            1–10 PDF files, up to 20 MB each · SHA-256 cached automatically
          </span>
        </div>
        <input
          ref={fileInputRef}
          id="pyq-pdf-upload"
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="sr-only"
          disabled={uploadingCount > 0 || queueRunning}
          onChange={(e) => handleFiles(e.target.files)}
        />
      </label>

      {/* Active Queue Progress */}
      {queueProgress && (
        <Card>
          <CardContent className="p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">
                Reading paper {queueProgress.current} of {queueProgress.total}:{" "}
                {queueProgress.fileName}
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                {Math.round((queueProgress.current / queueProgress.total) * 100)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-[var(--bg-subtle)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--btn-primary)] transition-all duration-300"
                style={{
                  width: `${(queueProgress.current / queueProgress.total) * 100}%`,
                }}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Uploaded Papers List */}
      <section aria-label="Uploaded Question Papers" className="flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-sm font-semibold">
            Your Question Papers ({papers.length})
          </h2>
          {usage && (
            <span className="text-xs text-[var(--text-muted)]">
              Daily extraction quota: {usage.papers_extracted}/
              {usage.limits.papers_extracted} papers
            </span>
          )}
        </div>

        {loading ? (
          <Card>
            <CardContent className="p-6 flex items-center gap-3 text-sm text-[var(--text-secondary)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading your uploaded question papers...</span>
            </CardContent>
          </Card>
        ) : loadError ? (
          <Card>
            <CardContent className="p-6 flex items-center justify-between gap-3 text-sm text-[var(--danger-text)]">
              <span>{loadError}</span>
              <Button size="sm" variant="outline" onClick={fetchState}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : papers.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-center text-sm text-[var(--text-secondary)]">
              No question papers uploaded yet. Drop 1–10 BCS515B PDFs above to
              get started.
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-2.5">
            {papers.map((paper) => {
              const isConfirmedValid =
                paper.is_bcs515b && paper.status === "confirmed";
              const isChecked = selectedPaperIds.has(paper.id);

              return (
                <div
                  key={paper.id}
                  className={cn(
                    "rounded-xl border p-4 flex flex-col gap-2.5 bg-[var(--bg-card)]",
                    !paper.is_bcs515b
                      ? "border-[var(--warning-border)] bg-[var(--warning-bg)]"
                      : "border-[var(--border-color)]"
                  )}
                >
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      {isConfirmedValid && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => togglePaperSelection(paper.id)}
                          aria-label={`Include ${paper.file_name} in analysis`}
                          className="w-4 h-4 rounded accent-[var(--btn-primary)] cursor-pointer shrink-0"
                        />
                      )}
                      <div className="w-10 h-10 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-color)] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5 text-[var(--text-secondary)]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">
                          {paper.file_name}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-2">
                          <span>{formatBytes(paper.file_size)}</span>
                          {paper.course_code && (
                            <span>· {paper.course_code}</span>
                          )}
                          {paper.exam_session && (
                            <span>· {paper.exam_session}</span>
                          )}
                          {paper.paper_type && (
                            <span>· {paper.paper_type}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {paper.status === "confirmed" && paper.is_bcs515b && (
                        <Badge variant="default">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Confirmed</span>
                        </Badge>
                      )}
                      {paper.status === "ready_for_review" && (
                        <Badge variant="warning">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Needs review</span>
                        </Badge>
                      )}
                      {paper.status === "extracting" && (
                        <Badge variant="subtle">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Reading...</span>
                        </Badge>
                      )}
                      {paper.status === "queued" && (
                        <Badge variant="subtle">Queued</Badge>
                      )}
                      {paper.status === "quota_paused" && (
                        <Badge variant="warning">Paused (quota)</Badge>
                      )}
                      {paper.status === "excluded" && (
                        <Badge variant="warning">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Excluded (not BCS515B)</span>
                        </Badge>
                      )}
                      {paper.status === "failed" && (
                        <Badge variant="danger">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Failed</span>
                        </Badge>
                      )}

                      {(paper.status === "ready_for_review" ||
                        paper.status === "confirmed" ||
                        paper.status === "excluded") && (
                        <Link
                          href={`/pyq-analyzer/review/${paper.id}`}
                          className="min-h-[36px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-medium inline-flex items-center"
                        >
                          {paper.status === "confirmed" ? "Edit" : "Review"}
                        </Link>
                      )}

                      {(paper.status === "failed" ||
                        paper.status === "queued" ||
                        paper.status === "quota_paused") && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={queueRunning}
                          onClick={() => handleRetryPaper(paper)}
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>
                            {paper.status === "failed" ? "Retry" : "Run"}
                          </span>
                        </Button>
                      )}

                      <button
                        type="button"
                        aria-label={`Delete ${paper.file_name}`}
                        onClick={() => handleDeletePaper(paper.id)}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {paper.error_message && (
                    <p className="text-xs text-[var(--warning-text)] pl-1">
                      {paper.error_message}
                    </p>
                  )}
                  {paper.is_scanned && (
                    <p className="text-xs text-[var(--warning-text)] pl-1">
                      Scanned PDF detected — all extracted rows are flagged for
                      manual check on the Review screen.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Module Scope Selection */}
      <Card>
        <CardContent className="p-5 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Module Scope</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Pick modules by checkbox or type e.g. &ldquo;only modules 3 and
                4&rdquo;.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer min-h-[40px] px-3 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-sm font-medium">
              <input
                type="checkbox"
                checked={selectedModules.length === 5}
                onChange={(e) => toggleAllModules(e.target.checked)}
                className="w-4 h-4 accent-[var(--btn-primary)]"
              />
              <span>All modules</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {SUBJECT_CONFIG.modules.map((mod) => {
              const checked = selectedModules.includes(mod.id);
              return (
                <label
                  key={mod.id}
                  className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-sidebar)]/60 hover:bg-[var(--bg-subtle)] flex items-center gap-2.5 cursor-pointer text-sm"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleModule(mod.id)}
                    className="w-4 h-4 accent-[var(--btn-primary)]"
                  />
                  <span className="truncate">
                    Module {mod.id}: {mod.shortTitle}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex flex-col gap-1.5">
            <input
              type="text"
              value={moduleTextInput}
              onChange={(e) => handleModuleTextChange(e.target.value)}
              placeholder='Or type modules (e.g. "only modules 3 and 4", "M1-M3")'
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--btn-primary)]"
            />
            {moduleParseNote && (
              <span className="text-xs text-[var(--text-secondary)]">
                {moduleParseNote}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Analyze Action */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <span className="text-xs text-[var(--text-muted)]">
          {selectedPaperIds.size} confirmed paper
          {selectedPaperIds.size === 1 ? "" : "s"} selected ·{" "}
          {selectedModules.length} module
          {selectedModules.length === 1 ? "" : "s"}
        </span>
        <Button
          onClick={handleAnalyze}
          disabled={
            analyzing ||
            queueRunning ||
            confirmedValidPapers.length === 0 ||
            selectedModules.length === 0
          }
        >
          {analyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Grouping &amp; ranking...</span>
            </>
          ) : (
            <>
              <span>Analyze</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </Button>
      </div>

      {/* Previous Analyses */}
      {analyses.length > 0 && (
        <section className="flex flex-col gap-3 pt-4 border-t border-[var(--border-color)]">
          <h2 className="text-sm font-semibold">Saved Analyses</h2>
          <div className="flex flex-col gap-2">
            {analyses.map((a) => (
              <Link
                key={a.id}
                href={`/pyq-analyzer/results/${a.id}`}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-sidebar)] p-4 flex items-center justify-between gap-4 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">
                    {a.title || "PYQ Analysis"}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Based on {a.exam_paper_count} exam paper
                    {a.exam_paper_count === 1 ? "" : "s"} and{" "}
                    {a.model_paper_count} model paper
                    {a.model_paper_count === 1 ? "" : "s"} · Modules{" "}
                    {a.selected_modules.join(", ")}
                  </div>
                </div>
                <Badge variant="subtle">{a.status}</Badge>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
