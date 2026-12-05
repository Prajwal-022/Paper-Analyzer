"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileDown,
  Loader2,
  Play,
  X,
} from "lucide-react";
import type { ModuleNumber } from "@/config/subject";
import type { PyqAnalysisOutput } from "@/lib/pyq/types";
import { formatQLabel } from "@/lib/pyq/analysis";
import {
  exportCombinedOrSelectedPdf,
  exportOnePdfPerModule,
} from "@/lib/pyq/pdfExport";
import {
  findMatchingVideosForQuestion,
  type VideoMatchCandidate,
} from "@/lib/youtube";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PdfCanvasViewer } from "@/components/PdfCanvasViewer";

interface PreAnalyzedDetailItem {
  id: string;
  title: string;
  description: string | null;
  source_type: "pipeline" | "admin_pdf";
  source_label: string | null;
  selected_modules: ModuleNumber[];
  exam_paper_count: number;
  model_paper_count: number;
  results: PyqAnalysisOutput | null;
  pdf_file_name: string | null;
  pdfUrl: string | null;
}

interface PreAnalyzedDetailWorkspaceProps {
  id: string;
  initialModule?: number;
}

export function PreAnalyzedDetailWorkspace({
  id,
  initialModule,
}: PreAnalyzedDetailWorkspaceProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [item, setItem] = useState<PreAnalyzedDetailItem | null>(null);
  const [videos, setVideos] = useState<VideoMatchCandidate[]>([]);
  const [activeModule, setActiveModule] = useState<ModuleNumber>(1);
  const [expandedWordings, setExpandedWordings] = useState<Set<string>>(
    new Set()
  );
  const [playingVideo, setPlayingVideo] = useState<VideoMatchCandidate | null>(
    null
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/pre-analyzed/${id}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Not found.");
        if (!active) return;

        const rec: PreAnalyzedDetailItem = data.item;
        setItem(rec);
        setVideos(data.videos ?? []);

        const avail = rec.results?.selectedModules ?? rec.selected_modules ?? [1];
        if (
          initialModule &&
          avail.includes(initialModule as ModuleNumber)
        ) {
          setActiveModule(initialModule as ModuleNumber);
        } else if (avail.length > 0) {
          setActiveModule(avail[0]);
        }
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : "Failed to load paper.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, initialModule]);

  const toggleWordings = (groupId: string) => {
    setExpandedWordings((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  if (loading) {
    return (
      <div className="max-w-[760px] mx-auto px-4 md:px-6 py-12 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading pre-analyzed paper...</span>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="max-w-[760px] mx-auto px-4 md:px-6 py-10 flex flex-col gap-4">
        <div className="rounded-xl border border-current/20 bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-text)]">
          {error || "Pre-analyzed paper not found."}
        </div>
        <Link
          href="/pre-analyzed"
          className="text-sm font-medium underline w-fit"
        >
          ← Back to Pre-analyzed Papers
        </Link>
      </div>
    );
  }

  // Case A: Admin-uploaded ready-made analysis PDF
  if (item.source_type === "admin_pdf" && item.pdfUrl) {
    return (
      <div className="max-w-[820px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/pre-analyzed"
            className="min-h-[36px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Pre-analyzed Papers</span>
          </Link>
          <Badge variant="default">
            {item.source_label || "uploaded by admin"}
          </Badge>
        </div>

        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {item.title}
          </h1>
          {item.description && (
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              {item.description}
            </p>
          )}
        </div>

        <PdfCanvasViewer
          url={item.pdfUrl}
          title={item.pdf_file_name || item.title}
          subtitle={`Modules ${item.selected_modules.join(", ")} · ${item.source_label || "uploaded by admin"}`}
          fileName={item.pdf_file_name || `${item.title}.pdf`}
        />
      </div>
    );
  }

  // Case B: Pipeline-generated structured analysis
  const output = item.results;
  if (!output) {
    return (
      <div className="max-w-[760px] mx-auto px-4 md:px-6 py-10">
        <Card>
          <CardContent className="p-6 text-sm text-[var(--text-secondary)]">
            Analysis data is unavailable for this item.
          </CardContent>
        </Card>
      </div>
    );
  }

  const activeModResult =
    output.modules.find((m) => m.module === activeModule) ?? output.modules[0];

  return (
    <div className="max-w-[760px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/pre-analyzed"
            className="min-h-[36px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Pre-analyzed Papers</span>
          </Link>
          <Badge variant="default">Published</Badge>
        </div>

        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {item.title}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Based on {output.examPaperCount} exam paper
            {output.examPaperCount === 1 ? "" : "s"} and{" "}
            {output.modelPaperCount} model paper
            {output.modelPaperCount === 1 ? "" : "s"}
          </p>
        </div>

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
            onClick={() =>
              exportOnePdfPerModule(output, output.selectedModules)
            }
          >
            <span>1 PDF per module</span>
          </Button>
        </div>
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

      {/* Ranked Questions */}
      {activeModResult && (
        <section className="flex flex-col gap-4">
          <div className="text-sm font-medium text-[var(--text-secondary)]">
            {activeModResult.title}
          </div>

          {activeModResult.groups.map((group) => {
            const isExpanded = expandedWordings.has(group.groupId);
            const matchedVideos = findMatchingVideosForQuestion(
              videos,
              activeModResult.module,
              group.groupId,
              group.primaryText
            );

            return (
              <article
                key={group.groupId}
                className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 flex flex-col gap-3.5"
              >
                <div className="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-xs font-semibold shrink-0">
                      #{group.rank}
                    </span>
                    <h2 className="text-base font-medium leading-relaxed">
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

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[var(--text-muted)] mr-1">
                    Asked in:
                  </span>
                  {group.askedIn.map((entry, idx) => (
                    <span
                      key={`${entry.paperId}-${idx}`}
                      className="px-2.5 py-1 rounded-full bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-xs"
                    >
                      {entry.session} · {formatQLabel(entry.qNo, entry.subPart)}{" "}
                      · {entry.marks}M{entry.isModel ? " (Model)" : ""}
                    </span>
                  ))}
                  <span className="text-xs text-[var(--text-muted)] ml-auto">
                    Total: {group.totalMarks} marks
                  </span>
                </div>

                {/* Matching Admin-Curated Videos */}
                {matchedVideos.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      Watch walkthrough:
                    </span>
                    {matchedVideos.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setPlayingVideo(v)}
                        className="min-h-[34px] px-3 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{v.title}</span>
                      </button>
                    ))}
                  </div>
                )}

                {(group.otherWordings.length > 0 ||
                  group.seeAlso.length > 0) && (
                  <div className="pt-3 border-t border-[var(--border-color)] flex flex-col gap-3">
                    {group.otherWordings.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleWordings(group.groupId)}
                          className="min-h-[36px] px-2.5 -ml-2.5 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-sidebar)] inline-flex items-center gap-1.5 w-fit cursor-pointer"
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
                        {isExpanded && (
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
                      </>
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
          })}
        </section>
      )}

      {/* Video Player Modal */}
      {playingVideo && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl max-w-2xl w-full overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold truncate">
                  {playingVideo.title}
                </h3>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  Module {playingVideo.module} · {playingVideo.topic}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <a
                  href={playingVideo.youtube_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)]"
                >
                  <span>YouTube</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  aria-label="Close video"
                  onClick={() => setPlayingVideo(null)}
                  className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="aspect-video bg-black">
              <iframe
                title={playingVideo.title}
                src={`https://www.youtube-nocookie.com/embed/${playingVideo.youtube_video_id}`}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
