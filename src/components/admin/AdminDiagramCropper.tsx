"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crop,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { SUBJECT_CONFIG, type ModuleNumber } from "@/config/subject";
import { createClient } from "@/lib/supabase/client";
import { loadPdfFromUrl } from "@/lib/pyq/pdfClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

export interface AdminNoteOption {
  id: string;
  module: number;
  topic: string | null;
  title: string;
  pdfUrl: string;
}

export interface AdminDiagramRow {
  id: string;
  note_id: string | null;
  module: number;
  topic: string;
  page: number;
  caption: string;
  imageUrl: string;
  is_approved: boolean;
  created_at: string;
}

interface AdminDiagramCropperProps {
  notes: AdminNoteOption[];
  diagrams: AdminDiagramRow[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export function AdminDiagramCropper({
  notes,
  diagrams,
  onRefresh,
  onError,
  onSuccess,
}: AdminDiagramCropperProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState(notes[0]?.id ?? "");
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [loadingPdf, setLoadingPdf] = useState(false);

  // Crop region in percentage (0-100)
  const [cropX, setCropX] = useState(10);
  const [cropY, setCropY] = useState(15);
  const [cropW, setCropW] = useState(80);
  const [cropH, setCropH] = useState(45);

  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(
    null
  );

  const [moduleNo, setModuleNo] = useState<ModuleNumber>(
    (notes[0]?.module as ModuleNumber) || 1
  );
  const [topic, setTopic] = useState(notes[0]?.topic || "");
  const [caption, setCaption] = useState("");
  const [approved, setApproved] = useState(true);
  const [saving, setSaving] = useState(false);

  const activeNote = notes.find((n) => n.id === selectedNoteId) ?? notes[0];

  useEffect(() => {
    if (!selectedNoteId && notes.length > 0) {
      setSelectedNoteId(notes[0].id);
      setModuleNo(notes[0].module as ModuleNumber);
      setTopic(notes[0].topic || "");
    }
  }, [notes, selectedNoteId]);

  useEffect(() => {
    if (!activeNote?.pdfUrl) return;
    let cancelled = false;
    setLoadingPdf(true);

    loadPdfFromUrl(activeNote.pdfUrl)
      .then((doc) => {
        if (cancelled) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPageNum(1);
      })
      .catch((err) => {
        if (!cancelled)
          onError(err instanceof Error ? err.message : "Failed to open PDF.");
      })
      .finally(() => {
        if (!cancelled) setLoadingPdf(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeNote?.pdfUrl, onError]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;

    pdfDoc.getPage(pageNum).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      task = page.render({ canvasContext: ctx, viewport, canvas });
      task.promise.catch(() => {});
    });

    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdfDoc, pageNum]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(
      0,
      Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const yPct = Math.max(
      0,
      Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)
    );
    setDragStart({ x: xPct, y: yPct });
    setCropX(Math.round(xPct));
    setCropY(Math.round(yPct));
    setCropW(5);
    setCropH(5);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(
      0,
      Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const yPct = Math.max(
      0,
      Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)
    );
    const left = Math.min(dragStart.x, xPct);
    const top = Math.min(dragStart.y, yPct);
    const width = Math.max(4, Math.abs(xPct - dragStart.x));
    const height = Math.max(4, Math.abs(yPct - dragStart.y));
    setCropX(Math.round(left));
    setCropY(Math.round(top));
    setCropW(Math.round(Math.min(100 - left, width)));
    setCropH(Math.round(Math.min(100 - top, height)));
  };

  const handlePointerUp = () => {
    setDragStart(null);
  };

  const handleSaveDiagram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canvasRef.current || !caption.trim() || !topic.trim()) {
      onError("Topic, caption, and a rendered PDF page are required.");
      return;
    }

    setSaving(true);
    try {
      const src = canvasRef.current;
      const sx = Math.floor((cropX / 100) * src.width);
      const sy = Math.floor((cropY / 100) * src.height);
      const sw = Math.max(20, Math.floor((cropW / 100) * src.width));
      const sh = Math.max(20, Math.floor((cropH / 100) * src.height));

      const outCanvas = document.createElement("canvas");
      outCanvas.width = sw;
      outCanvas.height = sh;
      const outCtx = outCanvas.getContext("2d");
      if (!outCtx) throw new Error("Canvas context unavailable.");
      outCtx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);

      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob((b) => resolve(b), "image/png")
      );
      if (!blob) throw new Error("Could not encode cropped figure.");

      const fileName = `m${moduleNo}_p${pageNum}_${Date.now()}.png`;
      const signRes = await fetch("/api/admin/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder: "note-figures",
          fileName,
          fileSize: blob.size,
        }),
      });
      const signData = await signRes.json();
      if (!signRes.ok) {
        throw new Error(signData.error || "Failed to prepare figure upload.");
      }

      const supabase = createClient();
      const { error: uploadErr } = await supabase.storage
        .from("study-materials")
        .uploadToSignedUrl(signData.storagePath, signData.token, blob, {
          contentType: "image/png",
        });

      if (uploadErr) throw new Error(uploadErr.message);

      const res = await fetch("/api/admin/diagrams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          noteId: activeNote?.id ?? null,
          module: moduleNo,
          topic,
          page: pageNum,
          caption,
          storagePath: signData.storagePath,
          isApproved: approved,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save diagram.");

      onSuccess(`Saved diagram "${data.diagram.caption}".`);
      setCaption("");
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to save diagram.");
    } finally {
      setSaving(false);
    }
  };

  const toggleApproval = async (d: AdminDiagramRow) => {
    const res = await fetch(`/api/admin/diagrams/${d.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_approved: !d.is_approved }),
    });
    if (res.ok) await onRefresh();
  };

  const deleteDiagram = async (id: string) => {
    const res = await fetch(`/api/admin/diagrams/${id}`, { method: "DELETE" });
    if (res.ok) await onRefresh();
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent className="p-5 flex flex-col gap-4">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Crop className="w-4 h-4" />
              <span>Crop &amp; Approve Figures from Module Notes</span>
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Drag over the PDF page below to select a figure, add a caption,
              and approve it. Ask AI shows ONLY approved figures.
            </p>
          </div>

          {notes.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              Upload at least one Module Notes PDF first to extract and approve
              diagrams.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <select
                  value={selectedNoteId}
                  onChange={(e) => {
                    setSelectedNoteId(e.target.value);
                    const n = notes.find((x) => x.id === e.target.value);
                    if (n) {
                      setModuleNo(n.module as ModuleNumber);
                      setTopic(n.topic || "");
                    }
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm flex-1 min-w-[200px]"
                >
                  {notes.map((n) => (
                    <option key={n.id} value={n.id}>
                      Module {n.module}: {n.title}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pageNum <= 1}
                    onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <span className="text-xs font-medium px-2">
                    Page {pageNum} / {numPages}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pageNum >= numPages}
                    onClick={() =>
                      setPageNum((p) => Math.min(numPages, p + 1))
                    }
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {/* Interactive Canvas + Drag Crop Overlay */}
              <div className="border border-[var(--border-color)] rounded-xl bg-[var(--bg-sidebar)] p-4 flex justify-center overflow-auto">
                {loadingPdf ? (
                  <div className="py-12 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Rendering note page...</span>
                  </div>
                ) : (
                  <div
                    className="relative inline-block select-none cursor-crosshair touch-none"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                  >
                    <canvas
                      ref={canvasRef}
                      className="block max-w-full h-auto bg-white rounded-md"
                    />
                    <div
                      className="absolute border-2 border-[var(--warning-text)] bg-[var(--warning-bg)] pointer-events-none"
                      style={{
                        left: `${cropX}%`,
                        top: `${cropY}%`,
                        width: `${cropW}%`,
                        height: `${cropH}%`,
                      }}
                    />
                  </div>
                )}
              </div>

              <form onSubmit={handleSaveDiagram} className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={moduleNo}
                    onChange={(e) =>
                      setModuleNo(Number(e.target.value) as ModuleNumber)
                    }
                    className="min-h-[40px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                  >
                    {SUBJECT_CONFIG.modules.map((m) => (
                      <option key={m.id} value={m.id}>
                        Module {m.id}: {m.shortTitle}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Topic (e.g. Simple Reflex Agent)"
                    className="min-h-[40px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                  />
                </div>

                <input
                  type="text"
                  required
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Figure caption (e.g. Fig 2.9: Simple Reflex Agent Architecture)"
                  className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                />

                <div className="flex items-center justify-between flex-wrap gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={approved}
                      onChange={(e) => setApproved(e.target.checked)}
                      className="w-4 h-4 accent-[var(--btn-primary)]"
                    />
                    <span>Approve immediately for Ask AI answers</span>
                  </label>
                  <Button type="submit" disabled={saving || loadingPdf}>
                    {saving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving figure...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Save Cropped Figure</span>
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </>
          )}
        </CardContent>
      </Card>

      {/* Saved Diagrams List */}
      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">
          Saved Diagrams ({diagrams.length})
        </h2>
        {diagrams.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-sm text-[var(--text-secondary)] text-center">
              No figures cropped yet.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {diagrams.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3 flex flex-col gap-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={d.imageUrl}
                  alt={d.caption}
                  className="w-full h-44 object-contain rounded-lg bg-white border border-[var(--border-color)]"
                />
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge variant="default">Module {d.module}</Badge>
                    <Badge variant="subtle">p.{d.page}</Badge>
                    <Badge variant={d.is_approved ? "default" : "warning"}>
                      {d.is_approved ? "Approved" : "Pending"}
                    </Badge>
                  </div>
                  <div className="text-xs font-semibold mt-1">{d.caption}</div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Topic: {d.topic}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-color)]">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toggleApproval(d)}
                  >
                    {d.is_approved ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Unapprove</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </>
                    )}
                  </Button>
                  <button
                    type="button"
                    onClick={() => deleteDiagram(d.id)}
                    aria-label={`Delete ${d.caption}`}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
