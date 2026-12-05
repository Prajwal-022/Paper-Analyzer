"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  Calendar,
  CalendarPlus,
  Clock,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { diffDaysIso } from "@/lib/planner/studyPlan";
import {
  buildExamIcs,
  buildFullPlanIcs,
  buildStudyTaskIcs,
  downloadIcsFile,
} from "@/lib/reminders/ics";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

interface StudyTaskRow {
  id: string;
  task_date: string;
  module: number;
  topic: string;
  task_type: "study" | "practice" | "revision";
  estimated_minutes: number;
  notes_hint: string | null;
  is_completed: boolean;
}

interface RemindersWorkspaceProps {
  signedIn: boolean;
}

export function RemindersWorkspace({ signedIn }: RemindersWorkspaceProps) {
  const [loading, setLoading] = useState(signedIn);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<StudyTaskRow[]>([]);
  const [examDate, setExamDate] = useState<string | null>(null);
  const [preferredTime, setPreferredTime] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifPermission("unsupported");
    } else {
      setNotifPermission(Notification.permission);
    }
  }, []);

  const loadTasks = useCallback(async () => {
    if (!signedIn) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/onboarding");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load reminders.");
      setTasks(data.tasks ?? []);
      setExamDate(data.profile?.exam_date ?? null);
      setPreferredTime(data.profile?.preferred_time ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tasks.");
    } finally {
      setLoading(false);
    }
  }, [signedIn]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const daysToExam = examDate ? diffDaysIso(todayIso, examDate) : null;

  const todayTasks = useMemo(
    () => tasks.filter((t) => t.task_date === todayIso),
    [tasks, todayIso]
  );

  const missedTasks = useMemo(
    () => tasks.filter((t) => !t.is_completed && t.task_date < todayIso),
    [tasks, todayIso]
  );

  const upcomingGroups = useMemo(() => {
    const future = tasks.filter((t) => t.task_date > todayIso);
    const map = new Map<string, StudyTaskRow[]>();
    for (const t of future) {
      const list = map.get(t.task_date) ?? [];
      list.push(t);
      map.set(t.task_date, list);
    }
    return Array.from(map.entries()).slice(0, 8);
  }, [tasks, todayIso]);

  const handleToggleTask = async (task: StudyTaskRow) => {
    setUpdating(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: task.id,
          isCompleted: !task.is_completed,
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.tasks)) {
        setTasks(data.tasks);
      }
    } finally {
      setUpdating(false);
    }
  };

  const handleReplan = async () => {
    setUpdating(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replan: true }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.tasks)) {
        setTasks(data.tasks);
      }
    } finally {
      setUpdating(false);
    }
  };

  const handleRequestNotificationPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifPermission("unsupported");
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === "granted") {
      new Notification("BCS515B Study Coach", {
        body:
          todayTasks.length > 0
            ? `Today's focus: Module ${todayTasks[0].module} — ${todayTasks[0].topic}`
            : "Browser study reminders are enabled.",
      });
      setNotifStatusMsg("Notifications enabled. A test reminder was shown.");
    } else if (perm === "denied") {
      setNotifStatusMsg(
        "Notifications were blocked in your browser settings. You can still use Add to Calendar (.ics) below."
      );
    }
  };

  const handleSendReminderNow = () => {
    if (notifPermission !== "granted") return;
    const next = todayTasks.find((t) => !t.is_completed) ?? tasks.find((t) => !t.is_completed);
    new Notification("BCS515B Study Coach Reminder", {
      body: next
        ? `Module ${next.module}: ${next.topic} (${next.estimated_minutes} mins)`
        : "All scheduled tasks are complete!",
    });
  };

  const completedTodayCount = todayTasks.filter((t) => t.is_completed).length;
  const pendingTasks = tasks.filter((t) => !t.is_completed);

  if (!signedIn) {
    return (
      <div className="max-w-[760px] mx-auto px-4 md:px-6 py-10">
        <Card>
          <CardContent className="p-6 flex flex-col gap-4 items-start">
            <h1 className="text-2xl font-semibold tracking-tight">Reminders</h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Sign in with Google to view your daily study checklist, exam
              countdown, browser reminders, and calendar (.ics) exports.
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
    <div className="max-w-[760px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      {/* Header & Countdown */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reminders</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Steady daily pacing and calendar exports for your BCS515B exam.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 self-start sm:self-auto px-3.5 py-2 rounded-full bg-[var(--bg-chip)] border border-[var(--border-color)] text-sm font-medium">
          <Calendar className="w-4 h-4" />
          <span>
            {daysToExam !== null
              ? daysToExam > 0
                ? `${daysToExam} day${daysToExam === 1 ? "" : "s"} to VTU BCS515B`
                : daysToExam === 0
                  ? "Exam is today"
                  : "Exam date passed"
              : "Exam date not set"}
          </span>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-current/20 bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-text)]">
          {error}
        </div>
      )}

      {/* Browser Notifications Card */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5 text-[var(--text-secondary)]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">Browser study reminders</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {notifPermission === "granted"
                  ? "Notifications are enabled in this browser. For alerts when the site is closed, export to your calendar (.ics)."
                  : notifPermission === "denied"
                    ? "Browser notifications are blocked. Use Add to Calendar (.ics) so reminders fire even when closed."
                    : notifPermission === "unsupported"
                      ? "Browser notifications are unavailable here. Use Add to Calendar (.ics) below."
                      : "Enable gentle study reminders in your browser, or export .ics files to your phone/calendar."}
              </p>
              {notifStatusMsg && (
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  {notifStatusMsg}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {notifPermission === "granted" ? (
              <Button
                size="sm"
                variant="outline"
                onClick={handleSendReminderNow}
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Send test</span>
              </Button>
            ) : (
              notifPermission !== "unsupported" && (
                <Button
                  size="sm"
                  onClick={handleRequestNotificationPermission}
                >
                  Enable Notifications
                </Button>
              )
            )}
          </div>
        </CardContent>
      </Card>

      {/* Calendar Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-sidebar)] p-4">
        <div className="text-xs text-[var(--text-secondary)]">
          <strong className="text-[var(--text-primary)]">
            Reminders when site is closed:
          </strong>{" "}
          Download <code>.ics</code> events for Google Calendar, Apple Calendar,
          or Outlook.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {examDate && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                downloadIcsFile(
                  "BCS515B_Exam_Date.ics",
                  buildExamIcs(examDate)
                )
              }
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Add Exam to Calendar</span>
            </Button>
          )}
          {pendingTasks.length > 0 && (
            <Button
              size="sm"
              onClick={() =>
                downloadIcsFile(
                  "BCS515B_Study_Plan.ics",
                  buildFullPlanIcs({
                    tasks: pendingTasks,
                    examDate,
                    preferredTime,
                  })
                )
              }
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Add Full Study Plan (.ics)</span>
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <Card>
          <CardContent className="p-6 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading your study schedule...</span>
          </CardContent>
        </Card>
      ) : tasks.length === 0 ? (
        <Card>
          <CardContent className="p-6 flex flex-col gap-3 items-start">
            <h2 className="text-base font-semibold">No study tasks yet</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Complete the quick Study Coach onboarding to generate a
              day-by-day BCS515B plan with your exam date.
            </p>
            <Link
              href="/onboarding"
              className="min-h-[44px] px-4 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-sm font-medium inline-flex items-center"
            >
              Set up study plan
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Missed Tasks Banner */}
          {missedTasks.length > 0 && (
            <div className="rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-4 flex items-center justify-between gap-3 flex-wrap">
              <div className="text-xs text-[var(--warning-text)]">
                <strong>
                  {missedTasks.length} missed task
                  {missedTasks.length === 1 ? "" : "s"}
                </strong>{" "}
                from earlier days. Re-plan to spread them cleanly across your
                remaining days.
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={updating}
                onClick={handleReplan}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-plan missed tasks</span>
              </Button>
            </div>
          )}

          {/* Today's Checklist */}
          <Card className="overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-sidebar)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">Today&apos;s list</h2>
                <Badge variant="subtle">
                  {completedTodayCount} of {todayTasks.length} done
                </Badge>
              </div>
              <span className="text-xs text-[var(--text-muted)]">
                {todayIso}
              </span>
            </div>

            {todayTasks.length === 0 ? (
              <div className="p-6 text-sm text-[var(--text-secondary)] text-center">
                No tasks scheduled specifically for today ({todayIso}). Check
                upcoming days below or update your plan in{" "}
                <Link href="/onboarding" className="underline">
                  Onboarding
                </Link>
                .
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-color)]">
                {todayTasks.map((task) => (
                  <li
                    key={task.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-sidebar)]/50 transition-colors"
                  >
                    <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={task.is_completed}
                        disabled={updating}
                        onChange={() => handleToggleTask(task)}
                        className="mt-1 w-4 h-4 accent-[var(--btn-primary)] cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <div
                          className={cn(
                            "text-sm font-medium",
                            task.is_completed &&
                              "line-through text-[var(--text-muted)]"
                          )}
                        >
                          Module {task.module}: {task.topic}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {task.task_type} · {task.estimated_minutes} mins
                          {task.notes_hint ? ` · ${task.notes_hint}` : ""}
                        </div>
                      </div>
                    </label>

                    <button
                      type="button"
                      title="Add this study session to calendar"
                      onClick={() =>
                        downloadIcsFile(
                          `BCS515B_M${task.module}_${task.task_date}.ics`,
                          buildStudyTaskIcs(task, preferredTime)
                        )
                      }
                      className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">.ics</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Upcoming Days */}
          {upcomingGroups.length > 0 && (
            <section className="flex flex-col gap-3 pb-6">
              <h2 className="text-base font-semibold">Upcoming days</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {upcomingGroups.map(([dateStr, dayTasks]) => (
                  <div
                    key={dateStr}
                    className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{dateStr}</span>
                      <Badge variant="subtle">
                        {dayTasks.length} session
                        {dayTasks.length === 1 ? "" : "s"}
                      </Badge>
                    </div>
                    <ul className="flex flex-col gap-2">
                      {dayTasks.map((t) => (
                        <li
                          key={t.id}
                          className="flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--text-primary)]">
                                M{t.module}: {t.topic}
                              </div>
                              <div className="text-[var(--text-muted)]">
                                {t.estimated_minutes} min · {t.task_type}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Add ${t.topic} to calendar`}
                            onClick={() =>
                              downloadIcsFile(
                                `BCS515B_M${t.module}_${t.task_date}.ics`,
                                buildStudyTaskIcs(t, preferredTime)
                              )
                            }
                            className="min-w-[30px] min-h-[30px] rounded-lg border border-[var(--border-color)] flex items-center justify-center hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
