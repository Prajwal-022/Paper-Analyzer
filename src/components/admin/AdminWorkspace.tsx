"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Crop,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import { SUBJECT_CONFIG, type ModuleNumber } from "@/config/subject";
import { createClient } from "@/lib/supabase/client";
import { formatBytes, isPdfMagicBytes } from "@/lib/utils";
import { extractYouTubeVideoId } from "@/lib/youtube";
import { extractPageLinesFromPdf, loadPdfFromUrl } from "@/lib/pyq/pdfClient";
import { splitPagesIntoHeadingChunks } from "@/lib/notes/chunking";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  AdminDiagramCropper,
  type AdminDiagramRow,
} from "@/components/admin/AdminDiagramCropper";

interface PreAnalyzedRow {
  id: string;
  title: string;
  description: string | null;
  source_type: "pipeline" | "admin_pdf";
  source_label: string | null;
  selected_modules: number[];
  exam_paper_count: number;
  model_paper_count: number;
  pdf_file_name: string | null;
  pdfUrl: string | null;
  is_published: boolean;
  created_at: string;
}

interface CompletedAnalysisOption {
  id: string;
  title: string | null;
  selected_modules: number[];
  exam_paper_count: number;
  model_paper_count: number;
  created_at: string;
}

interface ModuleNoteRow {
  id: string;
  module: number;
  topic: string | null;
  title: string;
  source: string;
  credit: string;
  file_name: string;
  file_size: number;
  pdfUrl: string;
  created_at: string;
}

interface YoutubeVideoRow {
  id: string;
  module: number;
  topic: string;
  title: string;
  youtube_url: string;
  youtube_video_id: string;
  channel_name: string | null;
  duration_label: string | null;
  repeated_question_text: string | null;
  created_at: string;
}

type AdminTab = "papers" | "notes" | "diagrams" | "videos";

export function AdminWorkspace() {
  const [activeTab, setActiveTab] = useState<AdminTab>("papers");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [preAnalyzed, setPreAnalyzed] = useState<PreAnalyzedRow[]>([]);
  const [completedAnalyses, setCompletedAnalyses] = useState<
    CompletedAnalysisOption[]
  >([]);
  const [notes, setNotes] = useState<ModuleNoteRow[]>([]);
  const [videos, setVideos] = useState<YoutubeVideoRow[]>([]);
  const [diagrams, setDiagrams] = useState<AdminDiagramRow[]>([]);
  const [indexingNoteId, setIndexingNoteId] = useState<string | null>(null);

  // Form: Publish Pipeline Analysis
  const [selectedAnalysisId, setSelectedAnalysisId] = useState("");
  const [pipelineTitle, setPipelineTitle] = useState("");
  const [pipelineDesc, setPipelineDesc] = useState("");
  const [publishingPipeline, setPublishingPipeline] = useState(false);

  // Form: Upload Ready-Made Analysis PDF
  const [pdfTitle, setPdfTitle] = useState("");
  const [pdfDesc, setPdfDesc] = useState("");
  const [pdfModules, setPdfModules] = useState<ModuleNumber[]>([1, 2, 3, 4, 5]);
  const [pdfExamCount, setPdfExamCount] = useState(0);
  const [pdfModelCount, setPdfModelCount] = useState(0);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [uploadingAnalysisPdf, setUploadingAnalysisPdf] = useState(false);

  // Form: Upload Module Note PDF
  const [noteModule, setNoteModule] = useState<ModuleNumber>(1);
  const [noteTopic, setNoteTopic] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteSource, setNoteSource] = useState("");
  const [noteCredit, setNoteCredit] = useState("");
  const [noteFile, setNoteFile] = useState<File | null>(null);
  const [uploadingNote, setUploadingNote] = useState(false);

  // Form: Add YouTube Video
  const [vidModule, setVidModule] = useState<ModuleNumber>(1);
  const [vidTopic, setVidTopic] = useState("");
  const [vidTitle, setVidTitle] = useState("");
  const [vidUrl, setVidUrl] = useState("");
  const [vidChannel, setVidChannel] = useState("");
  const [vidDuration, setVidDuration] = useState("");
  const [vidQuestionText, setVidQuestionText] = useState("");
  const [addingVideo, setAddingVideo] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [papersRes, notesRes, videosRes, diagramsRes] = await Promise.all([
        fetch("/api/admin/pre-analyzed"),
        fetch("/api/admin/notes"),
        fetch("/api/admin/videos"),
        fetch("/api/admin/diagrams"),
      ]);

      const [papersData, notesData, videosData, diagramsData] =
        await Promise.all([
          papersRes.json(),
          notesRes.json(),
          videosRes.json(),
          diagramsRes.json(),
        ]);

      if (!papersRes.ok) throw new Error(papersData.error || "Failed to load papers.");
      if (!notesRes.ok) throw new Error(notesData.error || "Failed to load notes.");
      if (!videosRes.ok) throw new Error(videosData.error || "Failed to load videos.");
      if (!diagramsRes.ok)
        throw new Error(diagramsData.error || "Failed to load diagrams.");

      setPreAnalyzed(papersData.preAnalyzed ?? []);
      const completed = papersData.completedAnalyses ?? [];
      setCompletedAnalyses(completed);
      if (completed.length > 0 && !selectedAnalysisId) {
        setSelectedAnalysisId(completed[0].id);
        setPipelineTitle(completed[0].title || "VTU BCS515B PYQ Analysis");
      }
      setNotes(notesData.notes ?? []);
      setVideos(videosData.videos ?? []);
      setDiagrams(diagramsData.diagrams ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin console.");
    } finally {
      setLoading(false);
    }
  }, [selectedAnalysisId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const uploadPdfViaSignedUrl = async (
    file: File,
    folder: "analysis-pdfs" | "module-notes"
  ) => {
    if (file.size > 26214400) {
      throw new Error("PDF exceeds the 25 MB limit.");
    }
    const buf = await file.arrayBuffer();
    if (!isPdfMagicBytes(buf)) {
      throw new Error("Selected file is not a valid PDF.");
    }

    const signRes = await fetch("/api/admin/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder,
        fileName: file.name,
        fileSize: file.size,
      }),
    });
    const signData = await signRes.json();
    if (!signRes.ok) {
      throw new Error(signData.error || "Could not prepare upload URL.");
    }

    const supabase = createClient();
    const { error: uploadErr } = await supabase.storage
      .from("study-materials")
      .uploadToSignedUrl(signData.storagePath, signData.token, file, {
        contentType: "application/pdf",
      });

    if (uploadErr) {
      throw new Error(uploadErr.message);
    }

    return {
      storagePath: signData.storagePath as string,
      fileName: file.name,
      fileSize: file.size,
    };
  };

  const handlePublishPipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!selectedAnalysisId || !pipelineTitle.trim()) {
      setError("Choose a completed analysis and enter a title.");
      return;
    }

    setPublishingPipeline(true);
    try {
      const res = await fetch("/api/admin/pre-analyzed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: "pipeline",
          analysisId: selectedAnalysisId,
          title: pipelineTitle,
          description: pipelineDesc,
          publish: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to publish analysis.");
      setSuccessMsg(`Published "${data.item.title}" to Pre-analyzed Papers.`);
      setPipelineDesc("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish.");
    } finally {
      setPublishingPipeline(false);
    }
  };

  const handleUploadAdminPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!pdfFile || !pdfTitle.trim() || pdfModules.length === 0) {
      setError("Title, at least one module, and a PDF file are required.");
      return;
    }

    setUploadingAnalysisPdf(true);
    try {
      const uploaded = await uploadPdfViaSignedUrl(pdfFile, "analysis-pdfs");
      const res = await fetch("/api/admin/pre-analyzed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: "admin_pdf",
          title: pdfTitle,
          description: pdfDesc,
          selectedModules: pdfModules,
          storagePath: uploaded.storagePath,
          fileName: uploaded.fileName,
          fileSize: uploaded.fileSize,
          examPaperCount: pdfExamCount,
          modelPaperCount: pdfModelCount,
          publish: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to publish PDF.");

      setSuccessMsg(
        `Published "${data.item.title}" (labeled "uploaded by admin").`
      );
      setPdfTitle("");
      setPdfDesc("");
      setPdfFile(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload analysis PDF.");
    } finally {
      setUploadingAnalysisPdf(false);
    }
  };

  const togglePublishStatus = async (item: PreAnalyzedRow) => {
    setError(null);
    const res = await fetch(`/api/admin/pre-analyzed/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_published: !item.is_published }),
    });
    if (res.ok) await loadAll();
  };

  const deletePreAnalyzed = async (id: string) => {
    setError(null);
    const res = await fetch(`/api/admin/pre-analyzed/${id}`, {
      method: "DELETE",
    });
    if (res.ok) await loadAll();
  };

  const indexNoteChunks = async (note: {
    id: string;
    module: number;
    topic: string | null;
    title: string;
    pdfUrl: string;
  }) => {
    setIndexingNoteId(note.id);
    setError(null);
    try {
      const pdfDoc = await loadPdfFromUrl(note.pdfUrl);
      const pageLines = await extractPageLinesFromPdf(pdfDoc);
      const chunks = splitPagesIntoHeadingChunks(
        pageLines,
        note.module as ModuleNumber,
        note.topic
      );
      if (chunks.length === 0) {
        throw new Error(
          "No selectable text headings found in this PDF. Scanned notes cannot be text-indexed directly."
        );
      }

      const res = await fetch(`/api/admin/notes/${note.id}/index`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chunks }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Indexing failed.");

      setSuccessMsg(
        `Indexed ${data.indexedCount} heading chunks from "${note.title}" for Ask AI.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not index note chunks for Ask AI."
      );
    } finally {
      setIndexingNoteId(null);
    }
  };

  const handleUploadNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (
      !noteFile ||
      !noteTitle.trim() ||
      !noteSource.trim() ||
      !noteCredit.trim()
    ) {
      setError("Module, title, source, credit, and PDF file are all required.");
      return;
    }

    setUploadingNote(true);
    try {
      const uploaded = await uploadPdfViaSignedUrl(noteFile, "module-notes");
      const res = await fetch("/api/admin/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module: noteModule,
          topic: noteTopic,
          title: noteTitle,
          source: noteSource,
          credit: noteCredit,
          storagePath: uploaded.storagePath,
          fileName: uploaded.fileName,
          fileSize: uploaded.fileSize,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save note.");

      setSuccessMsg(`Uploaded notes "${data.note.title}" for Module ${noteModule}.`);
      setNoteTitle("");
      setNoteTopic("");
      setNoteSource("");
      setNoteCredit("");
      setNoteFile(null);
      await loadAll();
      // Automatically index headings for Ask AI retrieval
      await indexNoteChunks(data.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload notes.");
    } finally {
      setUploadingNote(false);
    }
  };

  const deleteNote = async (id: string) => {
    const res = await fetch(`/api/admin/notes/${id}`, { method: "DELETE" });
    if (res.ok) await loadAll();
  };

  const handleAddVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!vidTopic.trim() || !vidTitle.trim() || !vidUrl.trim()) {
      setError("Module, topic, video title, and YouTube URL are required.");
      return;
    }
    if (!extractYouTubeVideoId(vidUrl)) {
      setError("Please enter a valid YouTube video link.");
      return;
    }

    setAddingVideo(true);
    try {
      const res = await fetch("/api/admin/videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module: vidModule,
          topic: vidTopic,
          title: vidTitle,
          youtubeUrl: vidUrl,
          channelName: vidChannel,
          durationLabel: vidDuration,
          repeatedQuestionText: vidQuestionText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add video.");

      setSuccessMsg(`Added YouTube video "${data.video.title}".`);
      setVidTopic("");
      setVidTitle("");
      setVidUrl("");
      setVidChannel("");
      setVidDuration("");
      setVidQuestionText("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add video.");
    } finally {
      setAddingVideo(false);
    }
  };

  const deleteVideo = async (id: string) => {
    const res = await fetch(`/api/admin/videos/${id}`, { method: "DELETE" });
    if (res.ok) await loadAll();
  };

  const activeVidModuleSpec = SUBJECT_CONFIG.modules.find(
    (m) => m.id === vidModule
  );

  return (
    <div className="max-w-[880px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Admin Content Console
          </h1>
          <Badge variant="default">Admin</Badge>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">
          Publish verified BCS515B pre-analyzed papers, upload module notes with
          source &amp; credit, and attach curated YouTube links.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-current/20 bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger-text)]">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-sidebar)] px-4 py-3 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--border-color)] overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab("papers")}
          className={`min-h-[44px] px-4 rounded-t-xl text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "papers"
              ? "bg-[var(--bg-sidebar)] text-[var(--text-primary)] font-semibold border-b-2 border-[var(--btn-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Pre-analyzed Papers ({preAnalyzed.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("notes")}
          className={`min-h-[44px] px-4 rounded-t-xl text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "notes"
              ? "bg-[var(--bg-sidebar)] text-[var(--text-primary)] font-semibold border-b-2 border-[var(--btn-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Notes PDFs ({notes.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("diagrams")}
          className={`min-h-[44px] px-4 rounded-t-xl text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "diagrams"
              ? "bg-[var(--bg-sidebar)] text-[var(--text-primary)] font-semibold border-b-2 border-[var(--btn-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Crop className="w-4 h-4" />
          <span>Diagrams ({diagrams.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("videos")}
          className={`min-h-[44px] px-4 rounded-t-xl text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "videos"
              ? "bg-[var(--bg-sidebar)] text-[var(--text-primary)] font-semibold border-b-2 border-[var(--btn-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Video className="w-4 h-4" />
          <span>YouTube Videos ({videos.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)] py-8">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading admin content...</span>
        </div>
      ) : (
        <>
          {/* TAB 1: PRE-ANALYZED PAPERS */}
          {activeTab === "papers" && (
            <div className="flex flex-col gap-6">
              {/* Option A: Publish from Pipeline */}
              <Card>
                <CardContent className="p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h2 className="text-base font-semibold">
                        1. Publish from PYQ Analyzer Pipeline
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Upload, review, and run papers in PYQ Analyzer, then
                        publish the verified result here for instant student
                        access.
                      </p>
                    </div>
                    <Link
                      href="/pyq-analyzer"
                      className="min-h-[36px] px-3 rounded-xl border border-[var(--border-color)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)]"
                    >
                      <span>Open PYQ Analyzer</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {completedAnalyses.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      No completed pipeline analyses yet. Run an analysis in PYQ
                      Analyzer first, or upload a ready-made PDF below.
                    </p>
                  ) : (
                    <form
                      onSubmit={handlePublishPipeline}
                      className="flex flex-col gap-3"
                    >
                      <select
                        value={selectedAnalysisId}
                        onChange={(e) => {
                          setSelectedAnalysisId(e.target.value);
                          const match = completedAnalyses.find(
                            (a) => a.id === e.target.value
                          );
                          if (match?.title) setPipelineTitle(match.title);
                        }}
                        className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                      >
                        {completedAnalyses.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.title || "PYQ Analysis"} ({a.exam_paper_count}{" "}
                            exam, {a.model_paper_count} model · Modules{" "}
                            {a.selected_modules.join(", ")})
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        required
                        value={pipelineTitle}
                        onChange={(e) => setPipelineTitle(e.target.value)}
                        placeholder="Student-facing title (e.g. VTU BCS515B 2022–2025 Complete PYQ Analysis)"
                        className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                      />
                      <input
                        type="text"
                        value={pipelineDesc}
                        onChange={(e) => setPipelineDesc(e.target.value)}
                        placeholder="Short description (optional)"
                        className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                      />
                      <div className="flex justify-end">
                        <Button type="submit" disabled={publishingPipeline}>
                          {publishingPipeline ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Publishing...</span>
                            </>
                          ) : (
                            <span>Publish to Students</span>
                          )}
                        </Button>
                      </div>
                    </form>
                  )}
                </CardContent>
              </Card>

              {/* Option B: Upload Ready-Made Analysis PDF */}
              <Card>
                <CardContent className="p-5 flex flex-col gap-4">
                  <div>
                    <h2 className="text-base font-semibold">
                      2. Upload Ready-Made Analysis PDF
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Upload a pre-compiled analysis PDF directly. It will be
                      labeled &ldquo;uploaded by admin&rdquo; for students.
                    </p>
                  </div>

                  <form
                    onSubmit={handleUploadAdminPdf}
                    className="flex flex-col gap-3"
                  >
                    <input
                      type="text"
                      required
                      value={pdfTitle}
                      onChange={(e) => setPdfTitle(e.target.value)}
                      placeholder="Title (e.g. BCS515B Module 1–5 Question Bank PDF)"
                      className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                    />
                    <input
                      type="text"
                      value={pdfDesc}
                      onChange={(e) => setPdfDesc(e.target.value)}
                      placeholder="Description (optional)"
                      className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-[var(--text-muted)] mr-1">
                        Modules covered:
                      </span>
                      {([1, 2, 3, 4, 5] as ModuleNumber[]).map((m) => (
                        <label
                          key={m}
                          className="min-h-[36px] px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-sidebar)] flex items-center gap-1.5 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={pdfModules.includes(m)}
                            onChange={() =>
                              setPdfModules((prev) =>
                                prev.includes(m)
                                  ? prev.filter((x) => x !== m)
                                  : [...prev, m].sort((a, b) => a - b)
                              )
                            }
                            className="accent-[var(--btn-primary)]"
                          />
                          <span>M{m}</span>
                        </label>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="text-[var(--text-muted)]">
                          Exam papers covered
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={pdfExamCount}
                          onChange={(e) =>
                            setPdfExamCount(Number(e.target.value) || 0)
                          }
                          className="min-h-[40px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="text-[var(--text-muted)]">
                          Model papers covered
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={pdfModelCount}
                          onChange={(e) =>
                            setPdfModelCount(Number(e.target.value) || 0)
                          }
                          className="min-h-[40px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                        />
                      </label>
                    </div>

                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      required
                      onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                      className="text-sm file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border file:border-[var(--border-color)] file:bg-[var(--bg-sidebar)] file:text-xs file:font-medium cursor-pointer"
                    />

                    <div className="flex justify-end">
                      <Button type="submit" disabled={uploadingAnalysisPdf}>
                        {uploadingAnalysisPdf ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Uploading &amp; publishing...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-4 h-4" />
                            <span>Upload &amp; Publish PDF</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              {/* Existing Pre-analyzed Papers */}
              <div className="flex flex-col gap-2.5">
                <h2 className="text-sm font-semibold">
                  Published &amp; Draft Pre-analyzed Papers ({preAnalyzed.length})
                </h2>
                {preAnalyzed.length === 0 ? (
                  <Card>
                    <CardContent className="p-6 text-sm text-[var(--text-secondary)] text-center">
                      No pre-analyzed papers published yet.
                    </CardContent>
                  </Card>
                ) : (
                  preAnalyzed.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 flex items-center justify-between gap-4 flex-wrap"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold">
                            {item.title}
                          </span>
                          {item.source_label && (
                            <Badge variant="subtle">{item.source_label}</Badge>
                          )}
                          <Badge
                            variant={item.is_published ? "default" : "warning"}
                          >
                            {item.is_published ? "Published" : "Draft"}
                          </Badge>
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-1">
                          Modules {item.selected_modules.join(", ")} ·{" "}
                          {item.exam_paper_count} exam, {item.model_paper_count}{" "}
                          model
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => togglePublishStatus(item)}
                        >
                          {item.is_published ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Unpublish</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>Publish</span>
                            </>
                          )}
                        </Button>
                        <button
                          type="button"
                          onClick={() => deletePreAnalyzed(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 2: MODULE NOTES */}
          {activeTab === "notes" && (
            <div className="flex flex-col gap-6">
              <Card>
                <CardContent className="p-5 flex flex-col gap-4">
                  <h2 className="text-base font-semibold">
                    Upload Module Notes PDF
                  </h2>
                  <form onSubmit={handleUploadNote} className="flex flex-col gap-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="text-[var(--text-muted)] font-medium">
                          Module
                        </span>
                        <select
                          value={noteModule}
                          onChange={(e) =>
                            setNoteModule(Number(e.target.value) as ModuleNumber)
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                        >
                          {SUBJECT_CONFIG.modules.map((m) => (
                            <option key={m.id} value={m.id}>
                              Module {m.id}: {m.shortTitle}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="text-[var(--text-muted)] font-medium">
                          Topic (optional)
                        </span>
                        <input
                          type="text"
                          value={noteTopic}
                          onChange={(e) => setNoteTopic(e.target.value)}
                          placeholder="e.g. A* Search & Heuristics"
                          className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                        />
                      </label>
                    </div>

                    <input
                      type="text"
                      required
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="Notes Title (e.g. Module 2 Complete Lecture Notes)"
                      className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={noteSource}
                        onChange={(e) => setNoteSource(e.target.value)}
                        placeholder="Source (e.g. VTU Official Notes / Russell & Norvig)"
                        className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                      />
                      <input
                        type="text"
                        required
                        value={noteCredit}
                        onChange={(e) => setNoteCredit(e.target.value)}
                        placeholder="Credit (e.g. Prof. ABC, Dept. of CSE)"
                        className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                      />
                    </div>

                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      required
                      onChange={(e) => setNoteFile(e.target.files?.[0] ?? null)}
                      className="text-sm file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border file:border-[var(--border-color)] file:bg-[var(--bg-sidebar)] file:text-xs file:font-medium cursor-pointer"
                    />

                    <div className="flex justify-end">
                      <Button type="submit" disabled={uploadingNote}>
                        {uploadingNote ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Uploading...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-4 h-4" />
                            <span>Upload Notes PDF</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              <div className="flex flex-col gap-2.5">
                <h2 className="text-sm font-semibold">
                  Uploaded Module Notes ({notes.length})
                </h2>
                {notes.length === 0 ? (
                  <Card>
                    <CardContent className="p-6 text-sm text-[var(--text-secondary)] text-center">
                      No module notes uploaded yet.
                    </CardContent>
                  </Card>
                ) : (
                  notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 flex items-center justify-between gap-4 flex-wrap"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="default">Module {n.module}</Badge>
                          <span className="text-sm font-semibold">
                            {n.title}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] mt-1">
                          Source: {n.source} · Credit: {n.credit} ·{" "}
                          {formatBytes(n.file_size)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={indexingNoteId === n.id}
                          onClick={() => indexNoteChunks(n)}
                        >
                          {indexingNoteId === n.id ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Indexing...</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Index for Ask AI</span>
                            </>
                          )}
                        </Button>
                        <button
                          type="button"
                          onClick={() => deleteNote(n.id)}
                          aria-label={`Delete ${n.title}`}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 3: DIAGRAMS */}
          {activeTab === "diagrams" && (
            <AdminDiagramCropper
              notes={notes}
              diagrams={diagrams}
              onRefresh={loadAll}
              onError={setError}
              onSuccess={setSuccessMsg}
            />
          )}

          {/* TAB 3: CURATED YOUTUBE VIDEOS */}
          {activeTab === "videos" && (
            <div className="flex flex-col gap-6">
              <Card>
                <CardContent className="p-5 flex flex-col gap-4">
                  <div>
                    <h2 className="text-base font-semibold">
                      Add Curated YouTube Link
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Tag by module, topic, and optionally a repeated PYQ so
                      the video appears right beside that topic or question.
                    </p>
                  </div>

                  <form onSubmit={handleAddVideo} className="flex flex-col gap-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="text-[var(--text-muted)] font-medium">
                          Module
                        </span>
                        <select
                          value={vidModule}
                          onChange={(e) =>
                            setVidModule(Number(e.target.value) as ModuleNumber)
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                        >
                          {SUBJECT_CONFIG.modules.map((m) => (
                            <option key={m.id} value={m.id}>
                              Module {m.id}: {m.shortTitle}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 text-xs">
                        <span className="text-[var(--text-muted)] font-medium">
                          Topic
                        </span>
                        <input
                          type="text"
                          required
                          list="module-topics-list"
                          value={vidTopic}
                          onChange={(e) => setVidTopic(e.target.value)}
                          placeholder="Pick or type a syllabus topic"
                          className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                        />
                        <datalist id="module-topics-list">
                          {activeVidModuleSpec?.topics.map((t) => (
                            <option key={t} value={t} />
                          ))}
                        </datalist>
                      </label>
                    </div>

                    <input
                      type="text"
                      required
                      value={vidTitle}
                      onChange={(e) => setVidTitle(e.target.value)}
                      placeholder="Video Title (e.g. A* Search Algorithm Worked Example)"
                      className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                    />

                    <input
                      type="url"
                      required
                      value={vidUrl}
                      onChange={(e) => setVidUrl(e.target.value)}
                      placeholder="YouTube URL (e.g. https://www.youtube.com/watch?v=...)"
                      className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={vidChannel}
                        onChange={(e) => setVidChannel(e.target.value)}
                        placeholder="Channel name (optional)"
                        className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                      />
                      <input
                        type="text"
                        value={vidDuration}
                        onChange={(e) => setVidDuration(e.target.value)}
                        placeholder="Duration e.g. 14:20 (optional)"
                        className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                      />
                    </div>

                    <input
                      type="text"
                      value={vidQuestionText}
                      onChange={(e) => setVidQuestionText(e.target.value)}
                      placeholder="Optional: repeated question text to match beside PYQ results"
                      className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                    />

                    <div className="flex justify-end">
                      <Button type="submit" disabled={addingVideo}>
                        {addingVideo ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Adding...</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-4 h-4" />
                            <span>Add YouTube Link</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              <div className="flex flex-col gap-2.5">
                <h2 className="text-sm font-semibold">
                  Curated Videos ({videos.length})
                </h2>
                {videos.length === 0 ? (
                  <Card>
                    <CardContent className="p-6 text-sm text-[var(--text-secondary)] text-center">
                      No YouTube links added yet.
                    </CardContent>
                  </Card>
                ) : (
                  videos.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 flex items-center justify-between gap-4 flex-wrap"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="default">Module {v.module}</Badge>
                          <Badge variant="subtle">{v.topic}</Badge>
                          <span className="text-sm font-semibold">
                            {v.title}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-1 truncate">
                          {v.youtube_url}
                          {v.repeated_question_text &&
                            ` · Linked PYQ: "${v.repeated_question_text}"`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteVideo(v.id)}
                        aria-label={`Delete ${v.title}`}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
