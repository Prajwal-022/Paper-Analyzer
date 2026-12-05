"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  Play,
  Video,
  X,
} from "lucide-react";
import { SUBJECT_CONFIG, type ModuleNumber } from "@/config/subject";
import { cn, formatBytes } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PdfCanvasViewer } from "@/components/PdfCanvasViewer";

interface NoteItem {
  id: string;
  module: ModuleNumber;
  topic: string | null;
  title: string;
  source: string;
  credit: string;
  file_name: string;
  file_size: number;
  pdfUrl: string;
}

interface VideoItem {
  id: string;
  module: ModuleNumber;
  topic: string;
  title: string;
  youtube_url: string;
  youtube_video_id: string;
  channel_name: string | null;
  duration_label: string | null;
  repeated_question_text: string | null;
}

export function NotesVideosWorkspace() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);

  const [expandedModule, setExpandedModule] = useState<ModuleNumber>(1);
  const [selectedModule, setSelectedModule] = useState<ModuleNumber>(1);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [playingVideo, setPlayingVideo] = useState<VideoItem | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch("/api/notes-videos")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load materials.");
        if (!active) return;
        setNotes(data.notes ?? []);
        setVideos(data.videos ?? []);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error
              ? err.message
              : "Could not load Notes & Videos."
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const moduleNotes = useMemo(
    () => notes.filter((n) => n.module === selectedModule),
    [notes, selectedModule]
  );

  const activeNote = useMemo(() => {
    if (moduleNotes.length === 0) return null;
    return (
      moduleNotes.find((n) => n.id === activeNoteId) ?? moduleNotes[0]
    );
  }, [moduleNotes, activeNoteId]);

  const moduleVideos = useMemo(() => {
    const inMod = videos.filter((v) => v.module === selectedModule);
    if (!selectedTopic) return inMod;
    const topicLower = selectedTopic.toLowerCase();
    const matched = inMod.filter(
      (v) =>
        v.topic.toLowerCase().includes(topicLower) ||
        topicLower.includes(v.topic.toLowerCase())
    );
    return matched.length > 0 ? matched : inMod;
  }, [videos, selectedModule, selectedTopic]);

  const activeModuleSpec = SUBJECT_CONFIG.modules.find(
    (m) => m.id === selectedModule
  );

  const handleSelectModule = (mod: ModuleNumber) => {
    setSelectedModule(mod);
    setExpandedModule((prev) => (prev === mod ? mod : mod));
    setSelectedTopic(null);
    setActiveNoteId(null);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Notes &amp; Videos
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Admin-uploaded VTU BCS515B module notes with source &amp; credit,
            paired with curated YouTube explanations.
          </p>
        </div>
        <Badge variant="default" className="w-fit">
          Module {selectedModule}: {activeModuleSpec?.shortTitle}
        </Badge>
      </div>

      {loading ? (
        <Card>
          <CardContent className="p-6 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading module notes and videos...</span>
          </CardContent>
        </Card>
      ) : error ? (
        <Card>
          <CardContent className="p-6 text-sm text-[var(--danger-text)]">
            {error}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Column: Modules 1-5 Accordion */}
          <section
            aria-label="Syllabus Modules"
            className="xl:col-span-4 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-semibold">Syllabus Modules</h2>
              <span className="text-xs text-[var(--text-muted)]">
                5 Modules
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {SUBJECT_CONFIG.modules.map((mod) => {
                const isExpanded = expandedModule === mod.id;
                const isCurrent = selectedModule === mod.id;
                const modNotesCount = notes.filter(
                  (n) => n.module === mod.id
                ).length;
                const modVidCount = videos.filter(
                  (v) => v.module === mod.id
                ).length;

                return (
                  <div
                    key={mod.id}
                    className={cn(
                      "border border-[var(--border-color)] rounded-xl overflow-hidden",
                      isCurrent ? "bg-[var(--bg-sidebar)]" : "bg-[var(--bg-canvas)]"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectModule(mod.id)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-medium text-[var(--text-muted)]">
                          Module {mod.id} · {modNotesCount} PDF · {modVidCount}{" "}
                          video{modVidCount === 1 ? "" : "s"}
                        </div>
                        <div className="text-sm font-semibold truncate">
                          {mod.shortTitle}
                        </div>
                      </div>
                      <ChevronDown
                        className={cn(
                          "w-4 h-4 text-[var(--text-secondary)] shrink-0 transition-transform",
                          isExpanded && "rotate-180"
                        )}
                      />
                    </button>

                    {isExpanded && (
                      <div className="px-2 pb-2 pt-2 border-t border-[var(--border-color)] bg-[var(--bg-card)] flex flex-col gap-1">
                        {mod.topics.map((topic) => {
                          const topicActive =
                            isCurrent && selectedTopic === topic;
                          return (
                            <button
                              key={topic}
                              type="button"
                              onClick={() => {
                                setSelectedModule(mod.id);
                                setSelectedTopic(
                                  topicActive ? null : topic
                                );
                              }}
                              className={cn(
                                "w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer",
                                topicActive
                                  ? "bg-[var(--bg-chip)] text-[var(--text-primary)] font-semibold"
                                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-sidebar)]"
                              )}
                            >
                              <span className="line-clamp-2">{topic}</span>
                              {topicActive && (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Right Column: Notes PDF Viewer + Curated Videos */}
          <div className="xl:col-span-8 flex flex-col gap-6">
            {/* Module Notes Section */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <BookOpen className="w-4 h-4" />
                  <span>Module {selectedModule} Notes</span>
                </h2>
                {moduleNotes.length > 0 && (
                  <span className="text-xs text-[var(--text-muted)]">
                    {moduleNotes.length} PDF
                    {moduleNotes.length === 1 ? "" : "s"} available
                  </span>
                )}
              </div>

              {moduleNotes.length === 0 ? (
                <Card>
                  <CardContent className="p-6 text-center text-sm text-[var(--text-secondary)]">
                    No notes PDFs have been uploaded for Module {selectedModule}{" "}
                    yet.
                  </CardContent>
                </Card>
              ) : (
                <>
                  {moduleNotes.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                      {moduleNotes.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => setActiveNoteId(n.id)}
                          className={cn(
                            "min-h-[38px] px-3.5 rounded-xl border text-xs font-medium cursor-pointer",
                            activeNote?.id === n.id
                              ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                              : "bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-color)] hover:bg-[var(--bg-sidebar)]"
                          )}
                        >
                          {n.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {activeNote && (
                    <div className="flex flex-col gap-3">
                      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-sidebar)] px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-xs">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-sm text-[var(--text-primary)]">
                            {activeNote.title}
                          </span>
                          <span className="text-[var(--text-secondary)]">
                            Source: <strong>{activeNote.source}</strong> ·
                            Credit: <strong>{activeNote.credit}</strong> ·{" "}
                            {formatBytes(activeNote.file_size)}
                          </span>
                        </div>
                        <a
                          href={activeNote.pdfUrl}
                          download={activeNote.file_name}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PDF</span>
                        </a>
                      </div>

                      <PdfCanvasViewer
                        url={activeNote.pdfUrl}
                        title={activeNote.title}
                        subtitle={`Source: ${activeNote.source} · Credit: ${activeNote.credit}`}
                        fileName={activeNote.file_name}
                      />
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Curated YouTube Videos Section */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Video className="w-4 h-4" />
                  <span>
                    Concept Videos
                    {selectedTopic ? ` — ${selectedTopic}` : ""}
                  </span>
                </h2>
                {selectedTopic && (
                  <button
                    type="button"
                    onClick={() => setSelectedTopic(null)}
                    className="text-xs underline text-[var(--text-secondary)] cursor-pointer"
                  >
                    Show all Module {selectedModule} videos
                  </button>
                )}
              </div>

              {moduleVideos.length === 0 ? (
                <Card>
                  <CardContent className="p-6 text-center text-sm text-[var(--text-secondary)]">
                    No curated YouTube videos added for Module {selectedModule}{" "}
                    yet.
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {moduleVideos.map((v) => (
                    <article
                      key={v.id}
                      className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col justify-between gap-4"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="subtle">{v.topic}</Badge>
                          {v.duration_label && (
                            <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {v.duration_label}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold">{v.title}</h3>
                        {v.channel_name && (
                          <p className="text-xs text-[var(--text-muted)]">
                            {v.channel_name}
                          </p>
                        )}
                        {v.repeated_question_text && (
                          <p className="text-xs text-[var(--text-secondary)] rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-color)] p-2">
                            <strong>PYQ match:</strong> {v.repeated_question_text}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          className="flex-1"
                          onClick={() => setPlayingVideo(v)}
                        >
                          <Play className="w-4 h-4" />
                          <span>Play</span>
                        </Button>
                        <a
                          href={v.youtube_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${v.title} on YouTube`}
                          className="min-w-[44px] min-h-[44px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] flex items-center justify-center"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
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
              <button
                type="button"
                aria-label="Close video"
                onClick={() => setPlayingVideo(null)}
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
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
