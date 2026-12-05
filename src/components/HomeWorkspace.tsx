"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  GraduationCap,
  HelpCircle,
  Loader2,
  Paperclip,
  RefreshCw,
  Send,
  Target,
} from "lucide-react";
import type { AppUserSummary } from "@/components/AppShell";
import type { StudyTaskSummary } from "@/lib/supabase/session";
import { SUBJECT_CONFIG, type ModuleNumber } from "@/config/subject";
import { diffDaysIso } from "@/lib/planner/studyPlan";
import type { AskAiMode } from "@/lib/ai/askAi";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface ChatCitation {
  module: number;
  page: number;
  heading: string;
  topic: string;
}

interface ChatDiagram {
  id: string;
  module: number;
  topic: string;
  page: number;
  caption: string;
  imageUrl: string;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: AskAiMode | null;
  marks?: number | null;
  citations?: ChatCitation[];
  diagrams?: ChatDiagram[];
  used_backup?: boolean;
  model_label?: string | null;
}

interface HomeWorkspaceProps {
  user: AppUserSummary | null;
  supabaseReady: boolean;
  examDate?: string | null;
  initialTodayTask?: StudyTaskSummary | null;
  initialMissedCount?: number;
  initialSessionId?: string;
  isNewChat?: boolean;
}

const MARK_OPTIONS = [4, 6, 8, 10] as const;

export function HomeWorkspace({
  user,
  supabaseReady,
  examDate,
  initialTodayTask = null,
  initialMissedCount = 0,
  initialSessionId,
  isNewChat,
}: HomeWorkspaceProps) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [sessionId, setSessionId] = useState<string | undefined>(
    isNewChat ? undefined : initialSessionId
  );
  const [mode, setMode] = useState<AskAiMode>("simple");
  const [marks, setMarks] = useState<number>(8);
  const [moduleFilter, setModuleFilter] = useState<ModuleNumber | null>(null);

  const [todayTask, setTodayTask] = useState<StudyTaskSummary | null>(
    initialTodayTask
  );
  const [missedCount, setMissedCount] = useState<number>(initialMissedCount);
  const [updatingTask, setUpdatingTask] = useState(false);

  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loadingSession, setLoadingSession] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const firstName = user?.displayName?.split(" ")[0] || "Student";
  const todayIso = new Date().toISOString().slice(0, 10);
  const daysToExam = examDate ? diffDaysIso(todayIso, examDate) : null;

  const handleCompleteTodayTask = async () => {
    if (!todayTask) return;
    setUpdatingTask(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId: todayTask.id, isCompleted: true }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.tasks)) {
        const list = data.tasks as StudyTaskSummary[];
        const next =
          list.find((t) => !t.is_completed && t.task_date === todayIso) ??
          list.find((t) => !t.is_completed && t.task_date >= todayIso) ??
          list.find((t) => !t.is_completed) ??
          null;
        setTodayTask(next);
        setMissedCount(
          list.filter((t) => !t.is_completed && t.task_date < todayIso).length
        );
      }
    } finally {
      setUpdatingTask(false);
    }
  };

  const handleReplanMissed = async () => {
    setUpdatingTask(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replan: true }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.tasks)) {
        const list = data.tasks as StudyTaskSummary[];
        const next =
          list.find((t) => !t.is_completed && t.task_date === todayIso) ??
          list.find((t) => !t.is_completed) ??
          null;
        setTodayTask(next);
        setMissedCount(0);
      }
    } finally {
      setUpdatingTask(false);
    }
  };

  useEffect(() => {
    if (isNewChat) {
      setSessionId(undefined);
      setMessages([]);
      setError(null);
      return;
    }
    if (!initialSessionId || !user) return;

    let active = true;
    setLoadingSession(true);
    fetch(`/api/ask-ai/sessions/${initialSessionId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load chat.");
        if (active) {
          setSessionId(data.session.id);
          setMessages(data.messages ?? []);
        }
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : "Failed to load chat.");
      })
      .finally(() => {
        if (active) setLoadingSession(false);
      });

    return () => {
      active = false;
    };
  }, [initialSessionId, isNewChat, user]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    if (!user) {
      router.push("/login");
      return;
    }

    setError(null);
    const optimisticUser: ChatMessageItem = {
      id: `local-${Date.now()}`,
      role: "user",
      content: trimmed,
      mode,
      marks: mode === "exam" ? marks : null,
    };

    setMessages((prev) => [...prev, optimisticUser]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/ask-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          question: trimmed,
          mode,
          marks,
          moduleFilter,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to get answer.");
      }

      if (data.sessionId && data.sessionId !== sessionId) {
        setSessionId(data.sessionId);
        router.replace(`/?session=${data.sessionId}`);
      }

      if (data.message) {
        setMessages((prev) => [...prev, data.message]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ask AI request failed.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Ask AI Mode & Marks Control Bar */}
      <div className="border-b border-[var(--border-color)] bg-[var(--bg-canvas)] px-4 md:px-6 py-2.5 shrink-0">
        <div className="max-w-[760px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          {/* Mode Toggle */}
          <div
            role="group"
            aria-label="Answer mode"
            className="inline-flex p-1 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)]"
          >
            <button
              type="button"
              onClick={() => setMode("simple")}
              className={cn(
                "min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                mode === "simple"
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] font-semibold border border-[var(--border-color)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              Explain simply
            </button>
            <button
              type="button"
              onClick={() => setMode("exam")}
              className={cn(
                "min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                mode === "exam"
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] font-semibold border border-[var(--border-color)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              Exam answer
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Module Scope Select */}
            <select
              aria-label="Filter notes by module"
              value={moduleFilter ?? ""}
              onChange={(e) =>
                setModuleFilter(
                  e.target.value
                    ? (Number(e.target.value) as ModuleNumber)
                    : null
                )
              }
              className="min-h-[36px] px-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] text-xs font-medium"
            >
              <option value="">All modules (M1–M5)</option>
              {SUBJECT_CONFIG.modules.map((m) => (
                <option key={m.id} value={m.id}>
                  Module {m.id} only
                </option>
              ))}
            </select>

            {/* Marks Selector (Exam mode) */}
            {mode === "exam" && (
              <div
                role="group"
                aria-label="Marks selector"
                className="inline-flex items-center gap-1"
              >
                <span className="text-xs text-[var(--text-muted)] mr-1">
                  Marks:
                </span>
                {MARK_OPTIONS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setMarks(val)}
                    className={cn(
                      "min-h-[36px] min-w-[36px] px-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer",
                      marks === val
                        ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)] font-semibold"
                        : "bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-color)] hover:bg-[var(--bg-sidebar)]"
                    )}
                  >
                    {val}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Feed */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 md:px-6 py-6">
        <div className="max-w-[760px] mx-auto flex flex-col gap-6 pb-4">
          {loadingSession ? (
            <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)] py-8">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading conversation...</span>
            </div>
          ) : messages.length === 0 ? (
            <>
              {/* Greeting & Exam Badge */}
              <section className="flex flex-col items-center text-center gap-3 pt-4">
                <Badge variant="default" className="px-3.5 py-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>
                    {daysToExam !== null
                      ? daysToExam > 0
                        ? `${daysToExam} day${daysToExam === 1 ? "" : "s"} left to VTU BCS515B exam`
                        : daysToExam === 0
                          ? "VTU BCS515B exam is today"
                          : "VTU BCS515B Study Coach"
                      : `${SUBJECT_CONFIG.code} · ${SUBJECT_CONFIG.name} (Sem ${SUBJECT_CONFIG.semester}, ${SUBJECT_CONFIG.scheme} Scheme)`}
                  </span>
                </Badge>
                <h1 className="text-2xl font-semibold tracking-tight">
                  Hi, {firstName}
                </h1>
                <p className="text-sm text-[var(--text-secondary)] max-w-md">
                  Ask any BCS515B doubt below. Answers come strictly from your
                  uploaded course notes with module &amp; page citations and
                  approved figures.
                </p>

                {!supabaseReady && (
                  <div className="w-full rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 text-xs text-[var(--warning-text)] text-left">
                    Supabase environment variables are not configured yet. Add
                    your keys to <code>.env.local</code> to enable sign-in, PYQ
                    analysis, and Ask AI.
                  </div>
                )}
              </section>

              {/* Today's Focus Card */}
              <Card>
                <CardContent className="p-5 flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="subtle">Today&apos;s Focus</Badge>
                        {todayTask ? (
                          <span className="text-xs text-[var(--text-muted)]">
                            Est. {todayTask.estimated_minutes} mins ·{" "}
                            {todayTask.task_type}
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">
                            Personalized study plan
                          </span>
                        )}
                      </div>
                      {todayTask ? (
                        <>
                          <h2 className="text-base font-semibold">
                            Module {todayTask.module}: {todayTask.topic}
                          </h2>
                          <p className="text-sm text-[var(--text-secondary)]">
                            {todayTask.notes_hint}
                          </p>
                        </>
                      ) : (
                        <>
                          <h2 className="text-base font-semibold">
                            {user
                              ? "Personalize your BCS515B day-by-day study plan"
                              : "Sign in to build your BCS515B study plan"}
                          </h2>
                          <p className="text-sm text-[var(--text-secondary)]">
                            Rate your confidence in Modules 1–5 and set your exam
                            date to get daily focused tasks.
                          </p>
                        </>
                      )}
                    </div>

                    {todayTask ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={updatingTask}
                          onClick={handleCompleteTodayTask}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Mark done</span>
                        </Button>
                        <button
                          type="button"
                          onClick={() => {
                            setInput(
                              `Explain ${todayTask.topic} from Module ${todayTask.module}`
                            );
                            inputRef.current?.focus();
                          }}
                          className="min-h-[36px] px-4 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-xs font-medium inline-flex items-center cursor-pointer hover:bg-[var(--btn-primary-hover)]"
                        >
                          Start Studying
                        </button>
                      </div>
                    ) : (
                      <Link
                        href={user ? "/onboarding" : "/login"}
                        className="min-h-[44px] px-5 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 hover:bg-[var(--btn-primary-hover)] transition-colors"
                      >
                        <span>
                          {user ? "Set Up Plan" : "Sign in"}
                        </span>
                      </Link>
                    )}
                  </div>

                  {missedCount > 0 && (
                    <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between gap-2 flex-wrap text-xs">
                      <span className="text-[var(--warning-text)]">
                        You have {missedCount} missed study task
                        {missedCount === 1 ? "" : "s"} from earlier days.
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={updatingTask}
                        onClick={handleReplanMissed}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Re-plan remaining days</span>
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Four Quick-Action Chips */}
              <section
                aria-label="Quick actions"
                className="flex flex-wrap items-center justify-center gap-2.5"
              >
                <Link
                  href="/pyq-analyzer"
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-sm font-medium inline-flex items-center gap-2 hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <BarChart3 className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>Analyze papers</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setInput("Explain A* search algorithm with an example");
                    inputRef.current?.focus();
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-sm font-medium inline-flex items-center gap-2 hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>Ask a doubt</span>
                </button>
                <Link
                  href="/notes-videos"
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-sm font-medium inline-flex items-center gap-2 hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <BookOpen className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>Open notes</span>
                </Link>
                <Link
                  href="/target-planner"
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-sm font-medium inline-flex items-center gap-2 hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <Target className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>Set target</span>
                </Link>
              </section>
            </>
          ) : (
            <div className="flex flex-col gap-5">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] px-4 py-3 text-sm">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div
                    key={m.id}
                    className="flex flex-col gap-4 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] p-5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-[var(--btn-primary)] text-[var(--btn-primary-text)] flex items-center justify-center">
                          <GraduationCap className="w-4 h-4" />
                        </div>
                        <span className="text-sm font-semibold">
                          Study Coach
                        </span>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {m.mode && (
                          <Badge variant="subtle">
                            {m.mode === "exam"
                              ? `Exam answer · ${m.marks ?? 8} Marks`
                              : "Explain simply"}
                          </Badge>
                        )}
                        {m.used_backup && (
                          <Badge variant="warning">
                            Backup model (Groq)
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="text-sm leading-relaxed whitespace-pre-wrap text-[var(--text-primary)]">
                      {m.content}
                    </div>

                    {/* Approved Diagrams ONLY */}
                    {m.diagrams && m.diagrams.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        {m.diagrams.map((d) => (
                          <figure
                            key={d.id}
                            className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] p-3 flex flex-col gap-2"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={d.imageUrl}
                              alt={d.caption}
                              className="w-full max-h-56 object-contain rounded-lg bg-white"
                            />
                            <figcaption className="text-xs text-[var(--text-secondary)]">
                              <strong>{d.caption}</strong> · Approved from
                              Module {d.module}, Page {d.page}
                            </figcaption>
                          </figure>
                        ))}
                      </div>
                    )}

                    {/* Module & Page Citations */}
                    {m.citations && m.citations.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-color)]">
                        <span className="text-xs font-medium text-[var(--text-muted)]">
                          Sources:
                        </span>
                        {m.citations.map((c, idx) => (
                          <span
                            key={`${c.module}-${c.page}-${idx}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] text-xs font-medium"
                          >
                            <BookOpen className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                            <span>
                              Module {c.module}, Page {c.page}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )
              )}

              {sending && (
                <div className="rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] p-4 flex items-center gap-2.5 text-sm text-[var(--text-secondary)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    Searching uploaded BCS515B notes and drafting{" "}
                    {mode === "exam" ? `${marks}-mark exam` : "simple"} answer...
                  </span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-current/20 bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger-text)] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Chat Input Bar */}
      <div className="border-t border-[var(--border-color)] bg-[var(--bg-canvas)] px-4 md:px-6 py-3 shrink-0">
        <form
          onSubmit={handleSubmit}
          className="max-w-[760px] mx-auto bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-1.5 flex items-center gap-2 focus-within:border-[var(--btn-primary)] transition-colors"
        >
          <Link
            href="/pyq-analyzer"
            aria-label="Open PYQ Analyzer"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <Paperclip className="w-5 h-5" />
          </Link>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              user
                ? "Ask anything about BCS515B..."
                : "Sign in with Google to ask BCS515B Study Coach..."
            }
            disabled={sending}
            className="flex-1 bg-transparent border-0 focus:outline-none text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[44px] px-1"
          />
          <button
            type="submit"
            disabled={sending}
            aria-label="Send message"
            className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-sm font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[var(--btn-primary-hover)] disabled:opacity-50 cursor-pointer"
          >
            <span className="hidden sm:inline">Send</span>
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
