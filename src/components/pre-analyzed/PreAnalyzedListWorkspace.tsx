"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Clock,
  Download,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
} from "lucide-react";
import type { ModuleNumber } from "@/config/subject";
import type { PyqAnalysisOutput } from "@/lib/pyq/types";
import { exportCombinedOrSelectedPdf } from "@/lib/pyq/pdfExport";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface PreAnalyzedListItem {
  id: string;
  title: string;
  description: string | null;
  source_type: "pipeline" | "admin_pdf";
  source_label: string | null;
  selected_modules: ModuleNumber[];
  exam_paper_count: number;
  model_paper_count: number;
  pdf_file_name: string | null;
  pdfUrl: string | null;
  published_at: string | null;
  created_at: string;
}

export function PreAnalyzedListWorkspace() {
  const [items, setItems] = useState<PreAnalyzedListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [moduleFilter, setModuleFilter] = useState<"all" | ModuleNumber>("all");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch("/api/pre-analyzed")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load analyses.");
        if (active) setItems(data.items ?? []);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error
              ? err.message
              : "Could not load pre-analyzed papers."
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredItems = useMemo(() => {
    if (moduleFilter === "all") return items;
    return items.filter((item) => item.selected_modules.includes(moduleFilter));
  }, [items, moduleFilter]);

  const handleDownload = async (item: PreAnalyzedListItem) => {
    if (item.source_type === "admin_pdf" && item.pdfUrl) {
      window.open(item.pdfUrl, "_blank", "noopener,noreferrer");
      return;
    }

    setDownloadingId(item.id);
    try {
      const res = await fetch(`/api/pre-analyzed/${item.id}`);
      const data = await res.json();
      if (res.ok && data.item?.results) {
        const output = data.item.results as PyqAnalysisOutput;
        const targetModules =
          moduleFilter === "all"
            ? output.selectedModules
            : output.selectedModules.filter((m) => m === moduleFilter);
        exportCombinedOrSelectedPdf(
          output,
          targetModules.length > 0 ? targetModules : output.selectedModules
        );
      }
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="max-w-[760px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Pre-analyzed Papers
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Published VTU BCS515B Artificial Intelligence question paper analyses.
          Open any analysis instantly with no AI wait time.
        </p>
      </header>

      {/* Module Filter Bar */}
      <div
        role="tablist"
        aria-label="Filter analyses by module"
        className="flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={moduleFilter === "all"}
          onClick={() => setModuleFilter("all")}
          className={cn(
            "min-h-[44px] px-4 rounded-xl border text-sm font-medium transition-colors cursor-pointer",
            moduleFilter === "all"
              ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
              : "bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-color)] hover:bg-[var(--bg-sidebar)]"
          )}
        >
          All
        </button>
        {([1, 2, 3, 4, 5] as ModuleNumber[]).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={moduleFilter === m}
            onClick={() => setModuleFilter(m)}
            className={cn(
              "min-h-[44px] px-4 rounded-xl border text-sm font-medium transition-colors cursor-pointer",
              moduleFilter === m
                ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                : "bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-color)] hover:bg-[var(--bg-sidebar)]"
            )}
          >
            Module {m}
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <Card>
          <CardContent className="p-6 flex items-center gap-2.5 text-sm text-[var(--text-secondary)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading published analyses...</span>
          </CardContent>
        </Card>
      ) : error ? (
        <Card>
          <CardContent className="p-6 text-sm text-[var(--danger-text)]">
            {error}
          </CardContent>
        </Card>
      ) : filteredItems.length === 0 ? (
        <div className="bg-[var(--bg-sidebar)] border border-[var(--border-color)] rounded-xl p-8 text-center flex flex-col items-center gap-2">
          <FolderOpen className="w-7 h-7 text-[var(--text-muted)]" />
          <p className="text-base font-semibold">
            {items.length === 0
              ? "No pre-analyzed papers published yet"
              : `No analyses found for Module ${moduleFilter}`}
          </p>
          <p className="text-sm text-[var(--text-secondary)]">
            {items.length === 0
              ? "Check back soon or upload your own papers in PYQ Analyzer."
              : "Try selecting All or another module filter above."}
          </p>
        </div>
      ) : (
        <section aria-label="Published analyses" className="flex flex-col gap-3">
          {filteredItems.map((item) => {
            const totalPapers =
              item.exam_paper_count + item.model_paper_count;
            const dateStr = new Date(
              item.published_at || item.created_at
            ).toLocaleDateString();

            return (
              <article
                key={item.id}
                className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--bg-sidebar)]/50 transition-colors"
              >
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold">{item.title}</h2>
                    {item.source_type === "admin_pdf" && (
                      <Badge variant="subtle">
                        {item.source_label || "uploaded by admin"}
                      </Badge>
                    )}
                  </div>
                  {item.description && (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {item.description}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
                    {totalPapers > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" />
                        {item.exam_paper_count} exam · {item.model_paper_count}{" "}
                        model
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      Published {dateStr}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5" />
                      {item.selected_modules.length === 5
                        ? "All Modules"
                        : `Modules ${item.selected_modules.join(", ")}`}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href={`/pre-analyzed/${item.id}${
                      moduleFilter !== "all" ? `?module=${moduleFilter}` : ""
                    }`}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-sm font-medium inline-flex items-center justify-center hover:bg-[var(--btn-primary-hover)]"
                  >
                    Open
                  </Link>
                  <Button
                    variant="outline"
                    disabled={downloadingId === item.id}
                    onClick={() => handleDownload(item)}
                  >
                    {downloadingId === item.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>Download</span>
                  </Button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
