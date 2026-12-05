"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  GraduationCap,
  Loader2,
} from "lucide-react";
import { SUBJECT_CONFIG, type ModuleNumber } from "@/config/subject";
import { addDaysIso } from "@/lib/planner/studyPlan";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface OnboardingWorkspaceProps {
  initialName: string;
}

const TOTAL_STEPS = 10;

export function OnboardingWorkspace({ initialName }: OnboardingWorkspaceProps) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loadingExisting, setLoadingExisting] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 10 Onboarding Answers
  const [displayName, setDisplayName] = useState(initialName);
  const [examDate, setExamDate] = useState("");
  const [confidence, setConfidence] = useState<Record<number, number>>({
    1: 3,
    2: 3,
    3: 3,
    4: 3,
    5: 3,
  });
  const [hardestTopics, setHardestTopics] = useState<string[]>([]);
  const [goal, setGoal] = useState("Grade A (70-79)");
  const [cieMarks, setCieMarks] = useState<number | "">(38);
  const [studyHours, setStudyHours] = useState<number>(2);
  const [preferredTime, setPreferredTime] = useState("Evening");
  const [learningStyle, setLearningStyle] = useState<
    "notes" | "videos" | "questions" | "mixed"
  >("notes");
  const [attemptType, setAttemptType] = useState("First attempt");
  const [biggestWorry, setBiggestWorry] = useState(
    "Remembering algorithms & proofs in the exam"
  );

  useEffect(() => {
    fetch("/api/onboarding")
      .then((res) => res.json())
      .then((data) => {
        const p = data?.profile;
        if (!p) return;
        if (p.display_name) setDisplayName(p.display_name);
        if (p.exam_date) setExamDate(p.exam_date);
        if (p.confidence) setConfidence(p.confidence);
        if (Array.isArray(p.hardest_topics)) setHardestTopics(p.hardest_topics);
        if (p.goal) setGoal(p.goal);
        if (typeof p.cie_marks === "number") setCieMarks(p.cie_marks);
        if (p.study_hours_per_day) setStudyHours(Number(p.study_hours_per_day));
        if (p.preferred_time) setPreferredTime(p.preferred_time);
        if (p.learning_style) setLearningStyle(p.learning_style);
        if (p.attempt_type) setAttemptType(p.attempt_type);
        if (p.biggest_worry) setBiggestWorry(p.biggest_worry);
      })
      .catch(() => {})
      .finally(() => setLoadingExisting(false));
  }, []);

  const todayIso = new Date().toISOString().slice(0, 10);

  const toggleHardTopic = (topic: string) => {
    setHardestTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const handleFinish = async (skipAll = false) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          skipAll
            ? { skip: true }
            : {
                displayName,
                examDate: examDate || null,
                confidence: {
                  "1": confidence[1] ?? 3,
                  "2": confidence[2] ?? 3,
                  "3": confidence[3] ?? 3,
                  "4": confidence[4] ?? 3,
                  "5": confidence[5] ?? 3,
                },
                hardestTopics,
                goal,
                cieMarks: cieMarks === "" ? null : Number(cieMarks),
                studyHoursPerDay: studyHours,
                preferredTime,
                learningStyle,
                attemptType,
                biggestWorry,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save onboarding.");
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
      setSubmitting(false);
    }
  };

  const nextStep = () => {
    if (step < TOTAL_STEPS) {
      setStep((s) => s + 1);
    } else {
      handleFinish(false);
    }
  };

  if (loadingExisting) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-6 text-sm text-[var(--text-secondary)] gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading study coach setup...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col items-center px-4 py-6 md:py-10">
      <main className="w-full max-w-2xl flex flex-col flex-1 justify-between gap-8">
        {/* Progress Header */}
        <header className="w-full flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 -ml-3 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <span className="text-xs font-medium text-[var(--text-muted)]">
              Question {step} of {TOTAL_STEPS}
            </span>

            <button
              type="button"
              onClick={() => handleFinish(true)}
              disabled={submitting}
              className="inline-flex items-center justify-center min-h-[44px] px-3 -mr-3 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Skip setup
            </button>
          </div>

          <div className="w-full h-1.5 bg-[var(--bg-subtle)] rounded-full overflow-hidden">
            <div
              className="h-full bg-[var(--btn-primary)] rounded-full transition-all duration-300"
              style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
            />
          </div>
        </header>

        {/* Conversational Question Bubble */}
        <section className="w-full flex flex-col gap-6 my-auto">
          {error && (
            <div className="rounded-xl border border-current/20 bg-[var(--danger-bg)] p-3.5 text-sm text-[var(--danger-text)]">
              {error}
            </div>
          )}

          {/* Coach Avatar + Bubble */}
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="flex-1 rounded-2xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] p-5 flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                BCS515B Study Coach
              </span>

              {step === 1 && (
                <>
                  <h1 className="text-xl font-semibold">
                    What should I call you?
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Used only for your personal greeting on the dashboard (never
                    sent to any AI API).
                  </p>
                </>
              )}
              {step === 2 && (
                <>
                  <h1 className="text-xl font-semibold">
                    When is your AI (BCS515B) exam?
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    We will build a day-by-day plan with revision days at the
                    end.
                  </p>
                </>
              )}
              {step === 3 && (
                <>
                  <h1 className="text-xl font-semibold">
                    Rate your confidence in each module (1–5)
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    1 = Just starting, 5 = Exam ready. Weak modules get scheduled
                    first.
                  </p>
                </>
              )}
              {step === 4 && (
                <>
                  <h1 className="text-xl font-semibold">
                    Which topics are hardest for you?
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Tap any topics you want extra focus on first.
                  </p>
                </>
              )}
              {step === 5 && (
                <>
                  <h1 className="text-xl font-semibold">
                    What is your goal for BCS515B?
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Pass safely, hit a target grade, or push for an O grade.
                  </p>
                </>
              )}
              {step === 6 && (
                <>
                  <h1 className="text-xl font-semibold">
                    What are your CIE marks out of 50?
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Pre-fills your Target Planner. Minimum 20/50 is required to
                    be eligible to pass.
                  </p>
                </>
              )}
              {step === 7 && (
                <>
                  <h1 className="text-xl font-semibold">
                    How many hours per day can you study, and when?
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Sizes each daily task realistically to fit your schedule.
                  </p>
                </>
              )}
              {step === 8 && (
                <>
                  <h1 className="text-xl font-semibold">
                    How do you learn best?
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Tailors the daily task hints across notes, videos, and PYQs.
                  </p>
                </>
              )}
              {step === 9 && (
                <>
                  <h1 className="text-xl font-semibold">
                    Is this your first attempt or a backlog?
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Helps adjust pacing without judgment.
                  </p>
                </>
              )}
              {step === 10 && (
                <>
                  <h1 className="text-xl font-semibold">
                    What worries you most about this exam?
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Pick one or type your own, then we will generate your
                    day-by-day plan.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Interactive Step Inputs */}
          <Card>
            <CardContent className="p-5 flex flex-col gap-4">
              {step === 1 && (
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your first name or nickname"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                />
              )}

              {step === 2 && (
                <div className="flex flex-col gap-3">
                  <input
                    type="date"
                    value={examDate}
                    min={todayIso}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    {[7, 14, 21, 30].map((d) => {
                      const target = addDaysIso(todayIso, d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setExamDate(target)}
                          className={cn(
                            "min-h-[40px] px-3.5 rounded-xl border text-xs font-medium cursor-pointer",
                            examDate === target
                              ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                              : "bg-[var(--bg-sidebar)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                          )}
                        >
                          In {d} days ({target})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="flex flex-col gap-3">
                  {SUBJECT_CONFIG.modules.map((mod) => (
                    <div
                      key={mod.id}
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-sidebar)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs text-[var(--text-muted)]">
                          Module {mod.id}
                        </div>
                        <div className="text-sm font-semibold truncate">
                          {mod.shortTitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-1 shrink-0">
                        {[1, 2, 3, 4, 5].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() =>
                              setConfidence((prev) => ({
                                ...prev,
                                [mod.id as ModuleNumber]: val,
                              }))
                            }
                            className={cn(
                              "min-w-[40px] min-h-[40px] rounded-lg text-sm font-medium cursor-pointer transition-colors",
                              confidence[mod.id] === val
                                ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)]"
                                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                            )}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {step === 4 && (
                <div className="flex flex-wrap gap-2">
                  {SUBJECT_CONFIG.modules.flatMap((m) =>
                    m.topics.map((topic) => {
                      const active = hardestTopics.includes(topic);
                      return (
                        <button
                          key={`${m.id}-${topic}`}
                          type="button"
                          onClick={() => toggleHardTopic(topic)}
                          className={cn(
                            "min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium text-left inline-flex items-center gap-1.5 cursor-pointer",
                            active
                              ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                              : "bg-[var(--bg-sidebar)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                          )}
                        >
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                          <span>
                            M{m.id}: {topic}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {step === 5 && (
                <div className="flex flex-wrap gap-2.5">
                  {[
                    "Pass comfortably (40+)",
                    "Grade B+ (60-69)",
                    "Grade A (70-79)",
                    "Grade A+ (80-89)",
                    "Top Score / O Grade (90+)",
                  ].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setGoal(opt)}
                      className={cn(
                        "min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer",
                        goal === opt
                          ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                          : "bg-[var(--bg-sidebar)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                      )}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              {step === 6 && (
                <div className="flex flex-col gap-3">
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={cieMarks}
                    onChange={(e) =>
                      setCieMarks(
                        e.target.value === ""
                          ? ""
                          : Math.max(0, Math.min(50, Number(e.target.value)))
                      )
                    }
                    placeholder="Enter CIE marks (0-50)"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    {[24, 30, 36, 42, 46].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCieMarks(preset)}
                        className={cn(
                          "min-h-[40px] px-3.5 rounded-xl border text-xs font-medium cursor-pointer",
                          cieMarks === preset
                            ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                            : "bg-[var(--bg-sidebar)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                        )}
                      >
                        {preset} / 50
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {step === 7 && (
                <div className="flex flex-col gap-4">
                  <div>
                    <div className="text-xs font-medium text-[var(--text-muted)] mb-2">
                      Study hours per day
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {[1, 2, 3, 4].map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setStudyHours(h)}
                          className={cn(
                            "min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer",
                            studyHours === h
                              ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                              : "bg-[var(--bg-sidebar)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                          )}
                        >
                          {h} hr{h > 1 ? "s" : ""}/day
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-[var(--text-muted)] mb-2">
                      Preferred study time
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {["Morning", "Afternoon", "Evening", "Late night"].map(
                        (t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setPreferredTime(t)}
                            className={cn(
                              "min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer",
                              preferredTime === t
                                ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                                : "bg-[var(--bg-sidebar)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                            )}
                          >
                            {t}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              )}

              {step === 8 && (
                <div className="flex flex-wrap gap-2.5">
                  {(
                    [
                      { id: "notes", label: "Reading Notes" },
                      { id: "videos", label: "Watching Videos" },
                      { id: "questions", label: "Solving Questions (PYQs)" },
                      { id: "mixed", label: "Mix of all three" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLearningStyle(opt.id)}
                      className={cn(
                        "min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer",
                        learningStyle === opt.id
                          ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                          : "bg-[var(--bg-sidebar)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {step === 9 && (
                <div className="flex flex-wrap gap-2.5">
                  {["First attempt", "Backlog / Supplementary"].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setAttemptType(opt)}
                      className={cn(
                        "min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer",
                        attemptType === opt
                          ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                          : "bg-[var(--bg-sidebar)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                      )}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              {step === 10 && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-2">
                    {[
                      "Remembering algorithms & proofs in the exam",
                      "First-order logic, unification & resolution",
                      "Running out of time to cover all 5 modules",
                      "Writing structured 8–10 mark VTU answers",
                    ].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setBiggestWorry(opt)}
                        className={cn(
                          "min-h-[40px] px-3.5 rounded-xl border text-xs font-medium text-left cursor-pointer",
                          biggestWorry === opt
                            ? "bg-[var(--btn-primary)] text-[var(--btn-primary-text)] border-[var(--btn-primary)]"
                            : "bg-[var(--bg-sidebar)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                        )}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={biggestWorry}
                    onChange={(e) => setBiggestWorry(e.target.value)}
                    placeholder="Or type what worries you most..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Footer Controls */}
        <footer className="w-full flex items-center justify-between gap-4 pt-3 border-t border-[var(--border-color)]">
          <button
            type="button"
            onClick={nextStep}
            disabled={submitting}
            className="text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {step < TOTAL_STEPS ? "Skip this question" : ""}
          </button>

          <Button onClick={nextStep} disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Building your study plan...</span>
              </>
            ) : (
              <>
                <span>
                  {step < TOTAL_STEPS ? "Continue" : "Build my study plan"}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </Button>
        </footer>
      </main>
    </div>
  );
}
