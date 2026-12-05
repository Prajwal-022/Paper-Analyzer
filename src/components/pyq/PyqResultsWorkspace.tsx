"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  FileDown,
  Info,
  Loader2,
} from "lucide-react";
import type { ModuleNumber } from "@/config/subject";
import type { PyqAnalysisOutput } from "@/lib/pyq/types";
import { formatQLabel } from "@/lib/pyq/analysis";
import {
  exportCombinedOrSelectedPdf,
  exportOnePdfPerModule,
} from "@/lib/pyq/pdfExport";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

interface AnalysisRecord {
  id: string;
  title: string | null;
  status: string;
  exam_paper_count: number;
  model_paper_count: number;
  selected_modules: ModuleNumber[];
  results: PyqAnalysisOutput | null;
  error_message: string | null;
  created_at: string;
}

interface PyqResultsWorkspaceProps {
  analysisId: string;
}

export function PyqResultsWorkspace({ analysisId }: PyqResultsWorkspaceProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisRecord | null>(null);
  const [activeModule, setActiveModule] = useState<ModuleNumber>(1);
  const [expandedWordings, setExpandedWordings] = useState<Set<string>>(
    new Set()
  );
  const [showCustomExport, setShowCustomExport] = useState(false);
  const [exportModules, setExportModules] = useState<ModuleNumber[]>([]);

  const loadAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/pyq/analyses/${analysisId}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load analysis results.");
      }
      const rec: AnalysisRecord = data.analysis;
      setAnalysis(rec);
      const mods = (rec.results?.selectedModules ??
        rec.selected_modules ?? [1]) as ModuleNumber[];
      if (mods.length > 0) {
        setActiveModule(mods[0]);
        setExportModules(mods);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load analysis."
      );
    } finally {
      setLoading(false);
    }
  }, [analysisId]);

  useEffect(() => {
    loadAnalysis();
  }, [loadAnalysis]);

  const toggleWordings = (groupId: string) => {
    setExpandedWordings((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const toggleExportModule = (mod: ModuleNumber) => {
    setExportModules((prev) =>
      prev.includes(mod)
        ? prev.filter((m) => m !== mod)
        : [...prev, mod].sort((a, b) => a - b)
    );
  };

  if (loading) {
    return (
      <div className="max-w-[760px] mx-auto px-4 md:px-6 py-12 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading PYQ analysis results...</span>
      </div>
    );
  }

  if (error || !analysis) {
    return (
      <div className="max-w-[760px] mx-auto px-4 md:px-6 py-10 flex flex-col gap-4">
        <div className="rounded-xl border border-current/20 bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-text)]">
          {error || "Analysis not found."}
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

  if (analysis.status !== "completed" || !analysis.results) {
    return (
      <div className="max-w-[760px] mx-auto px-4 md:px-6 py-10 flex flex-col gap-4">
        <Card>
          <CardContent className="p-6 flex flex-col gap-3">
            <h1 className="text-lg font-semibold">
              Analysis is {analysis.status.replace("_", " ")}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              {analysis.error_message ||
                "This analysis has not completed yet. Partial results are never shown as complete."}
            </p>
            <div>
              <Link
                href="/pyq-analyzer"
                className="min-h-[44px] px-4 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-sm font-medium inline-flex items-center"
              >
                Return to PYQ Analyzer
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const output = analysis.results;
  const activeModResult =
    output.modules.find((m) => m.module === activeModule) ?? output.modules[0];

  return (
    <div className="max-w-[760px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      {/* Header */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Link
            href="/pyq-analyzer"
            className="min-h-[36px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>PYQ Analyzer</span>
          </Link>
          <Badge variant="default">Results</Badge>
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Based on {output.examPaperCount} exam paper
            {output.examPaperCount === 1 ? "" : "s"} and{" "}
            {output.modelPaperCount} model paper
            {output.modelPaperCount === 1 ? "" : "s"}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Verbatim questions from your uploaded VTU BCS515B PDFs, ranked by
            number of exam papers, total marks, and recency.
          </p>
        </div>

        {/* Deduplication Notices */}
        {output.dedupNotices.length > 0 && (
          <div className="rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3.5 text-xs text-[var(--warning-text)] flex flex-col gap-1">
            <div className="font-semibold flex items-center gap-1.5">
              <Info className="w-4 h-4 shrink-0" />
              <span>Duplicate papers detected and counted once:</span>
            </div>
            {output.dedupNotices.map((n, i) => (
              <div key={i}>
                &ldquo;{n.excludedFileName}&rdquo; matched &ldquo;
                {n.keptFileName}&rdquo; ({n.reason}).
              </div>
            ))}
          </div>
        )}

        {/* Export Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            onClick={() =>
              exportCombinedOrSelectedPdf(output, output.selectedModules)
            }
          >
            <Download className="w-4 h-4" />
            <span>Download combined PDF</span>
          </Button>
          {activeModResult && (
            <Button
              variant="outline"
              onClick={() =>
                exportCombinedOrSelectedPdf(output, [activeModResult.module])
              }
            >
              <FileDown className="w-4 h-4" />
              <span>Download Module {activeModResult.module} PDF</span>
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => setShowCustomExport((prev) => !prev)}
          >
            <span>Selected modules / per-module</span>
          </Button>
        </div>

        {showCustomExport && (
          <Card>
            <CardContent className="p-4 flex flex-col gap-3">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Choose modules to export:
              </div>
              <div className="flex flex-wrap gap-2">
                {output.modules.map((m) => (
                  <label
                    key={m.module}
                    className="min-h-[36px] px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-sidebar)] flex items-center gap-2 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={exportModules.includes(m.module)}
                      onChange={() => toggleExportModule(m.module)}
                      className="accent-[var(--btn-primary)]"
                    />
                    <span>Module {m.module}</span>
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={exportModules.length === 0}
                  onClick={() =>
                    exportCombinedOrSelectedPdf(output, exportModules)
                  }
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export selected as 1 PDF</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={exportModules.length === 0}
                  onClick={() => exportOnePdfPerModule(output, exportModules)}
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Export 1 PDF per module ({exportModules.length})</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </section>

      {/* Module Tabs */}
      <div
        role="tablist"
        aria-label="Module filter"
        className="flex items-center gap-2 overflow-x-auto border-b border-[var(--border-color)]"
      >
        {output.modules.map((modResult) => {
          const isSelected = modResult.module === activeModResult?.module;
          return (
            <button
              key={modResult.module}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveModule(modResult.module)}
              className={cn(
                "min-h-[44px] px-4 rounded-t-xl text-sm whitespace-nowrap transition-colors cursor-pointer",
                isSelected
                  ? "bg-[var(--bg-sidebar)] text-[var(--text-primary)] font-semibold border-b-2 border-[var(--btn-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-sidebar)]/50 font-medium"
              )}
            >
              Module {modResult.module} ({modResult.groups.length})
            </button>
          );
        })}
      </div>

      {/* Ranked Questions for Active Module */}
      {activeModResult && (
        <section
          aria-label={`Ranked questions for Module ${activeModResult.module}`}
          className="flex flex-col gap-4"
        >
          <div className="text-sm font-medium text-[var(--text-secondary)]">
            {activeModResult.title}
          </div>

          {activeModResult.groups.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-[var(--text-secondary)]">
                No questions found for Module {activeModResult.module} in the
                selected papers.
              </CardContent>
            </Card>
          ) : (
            activeModResult.groups.map((group) => {
              const isExpanded = expandedWordings.has(group.groupId);
              return (
                <article
                  key={group.groupId}
                  className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 flex flex-col gap-3.5"
                >
                  {/* Top row: Rank + Verbatim question + Repeat count badge */}
                  <div className="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-xs font-semibold shrink-0">
                        #{group.rank}
                      </span>
                      <h2 className="text-base font-medium leading-relaxed text-[var(--text-primary)]">
                        {group.primaryText}
                      </h2>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {group.examCount > 0 ? (
                        <Badge variant="default">
                          Asked in {group.examCount} exam paper
                          {group.examCount === 1 ? "" : "s"}
                        </Badge>
                      ) : (
                        <Badge variant="subtle">Model paper only</Badge>
                      )}
                      {group.modelCount > 0 && group.examCount > 0 && (
                        <Badge variant="subtle">
                          +{group.modelCount} model paper
                          {group.modelCount === 1 ? "" : "s"}
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Metadata & Asked-in badges */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-[var(--text-muted)] mr-1">
                      Asked in:
                    </span>
                    {group.askedIn.map((entry, idx) => (
                      <span
                        key={`${entry.paperId}-${idx}`}
                        className="px-2.5 py-1 rounded-full bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-primary)]"
                      >
                        {entry.session} · {formatQLabel(entry.qNo, entry.subPart)}{" "}
                        · {entry.marks}M{entry.isModel ? " (Model)" : ""}
                      </span>
                    ))}
                    <span className="text-xs text-[var(--text-muted)] ml-auto">
                      Total: {group.totalMarks} marks
                    </span>
                    {group.aiClassifiedAny && (
                      <Badge variant="subtle">AI-classified</Badge>
                    )}
                  </div>

                  {/* Other wordings & See also */}
                  {(group.otherWordings.length > 0 ||
                    group.seeAlso.length > 0) && (
                    <div className="pt-3 border-t border-[var(--border-color)] flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {group.otherWordings.length > 0 ? (
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleWordings(group.groupId)}
                            className="min-h-[36px] px-2.5 -ml-2.5 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-sidebar)] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                            <span>
                              Other wordings ({group.otherWordings.length})
                            </span>
                          </button>
                        ) : (
                          <span />
                        )}
                      </div>

                      {isExpanded && group.otherWordings.length > 0 && (
                        <div className="bg-[var(--bg-sidebar)] rounded-xl p-3.5 border border-[var(--border-color)] flex flex-col gap-2">
                          {group.otherWordings.map((ow) => (
                            <div
                              key={ow.questionId}
                              className="text-xs text-[var(--text-secondary)]"
                            >
                              <span className="font-semibold text-[var(--text-primary)]">
                                {ow.session} ({ow.qLabel}, {ow.marks}M
                                {ow.isModel ? ", Model" : ""}):
                              </span>{" "}
                              &ldquo;{ow.textVerbatim}&rdquo;
                            </div>
                          ))}
                        </div>
                      )}

                      {group.seeAlso.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <span className="text-xs font-medium text-[var(--text-muted)]">
                            See also (related, not merged):
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {group.seeAlso.map((rel) => (
                              <span
                                key={rel.groupId}
                                className="px-2.5 py-1 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)]"
                              >
                                {rel.textVerbatim.slice(0, 110)}
                                {rel.textVerbatim.length > 110 ? "..." : ""}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}

      {/* Disclaimer */}
      <p className="text-xs text-[var(--text-muted)] text-center pt-2">
        All questions are copied verbatim from your uploaded PDFs. Historical
        appearance frequency helps prioritize revision and never guarantees what
        will appear in an upcoming exam.
      </p>
    </div>
  );
}
