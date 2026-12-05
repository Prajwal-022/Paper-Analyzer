"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { loadPdfFromUrl } from "@/lib/pyq/pdfClient";

interface PdfCanvasViewerProps {
  url: string;
  title: string;
  subtitle?: string;
  fileName?: string;
}

export function PdfCanvasViewer({
  url,
  title,
  subtitle,
  fileName,
}: PdfCanvasViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [zoom, setZoom] = useState(1.15);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    loadPdfFromUrl(url)
      .then((doc) => {
        if (cancelled) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setCurrentPage(1);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not load PDF.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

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
        // Cancelled on rapid page switch
      });
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, currentPage, zoom]);

  return (
    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] overflow-hidden flex flex-col">
      {/* Toolbar */}
      <div className="px-4 py-3 bg-[var(--bg-sidebar)] border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileText className="w-5 h-5 text-[var(--text-secondary)] shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{title}</div>
            {subtitle && (
              <div className="text-xs text-[var(--text-secondary)] truncate">
                {subtitle}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] px-1.5 py-0.5">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-medium px-1">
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

          <div className="flex items-center gap-0.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] px-1">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() =>
                setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))
              }
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-xs text-[var(--text-muted)] w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() =>
                setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))
              }
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          <a
            href={url}
            download={fileName || "document.pdf"}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--btn-primary-hover)]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </a>
        </div>
      </div>

      {/* Canvas */}
      <div className="p-4 md:p-6 bg-[var(--bg-canvas)] overflow-auto max-h-[70vh] flex justify-center items-start">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)] py-12">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading PDF...</span>
          </div>
        ) : error ? (
          <div className="text-sm text-[var(--danger-text)] py-8 text-center">
            {error} —{" "}
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-medium"
            >
              Open PDF directly
            </a>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="border border-[var(--border-color)] rounded-lg bg-white max-w-full h-auto"
          />
        )}
      </div>
    </div>
  );
}
