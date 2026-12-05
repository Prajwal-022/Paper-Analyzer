"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  Save,
  Trash2,
  Video,
} from "lucide-react";
import {
  solveTargetGrades,
  type EarlierSemesterInput,
  type PlannerSubjectInput,
} from "@/lib/planner/targetCalc";
import type { RoadmapModuleItem } from "@/lib/planner/aiRoadmap";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

export function TargetPlannerWorkspace() {
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [subjects, setSubjects] = useState<PlannerSubjectInput[]>([]);
  const [earlierSemesters, setEarlierSemesters] = useState<
    EarlierSemesterInput[]
  >([]);
  const [targetMode, setTargetMode] = useState<"sgpa" | "cgpa">("sgpa");
  const [targetValue, setTargetValue] = useState<number>(8.0);
  const [roadmap, setRoadmap] = useState<RoadmapModuleItem[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch("/api/target-planner")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load planner.");
        if (!active) return;

        setSignedIn(Boolean(data.signedIn));
        setSubjects(data.plan?.subjects ?? []);
        setEarlierSemesters(data.plan?.earlier_semesters ?? []);
        setTargetMode(data.plan?.target_mode ?? "sgpa");
        setTargetValue(Number(data.plan?.target_value ?? 8.0));
        setRoadmap(data.roadmap ?? []);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : "Could not load Target Planner."
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const solution = useMemo(
    () =>
      solveTargetGrades({
        subjects,
        earlierSemesters,
        targetMode,
        targetValue,
      }),
    [subjects, earlierSemesters, targetMode, targetValue]
  );

  const updateSubject = (id: string, patch: Partial<PlannerSubjectInput>) => {
    setSaveMessage(null);
    setSubjects((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
  };

  const addSubject = () => {
    setSaveMessage(null);
    setSubjects((prev) => [
      ...prev,
      {
        id: `sub-${Date.now()}`,
        code: "",
        name: "New Subject",
        credits: 3,
        cie: 35,
        isAi: false,
      },
    ]);
  };

  const removeSubject = (id: string) => {
    setSaveMessage(null);
    setSubjects((prev) => prev.filter((s) => s.id !== id));
  };

  const addEarlierSemester = () => {
    setSaveMessage(null);
    setEarlierSemesters((prev) => [
      ...prev,
      {
        id: `sem-${Date.now()}`,
        label: `Semester ${prev.length + 1}`,
        credits: 20,
        sgpa: 8.0,
      },
    ]);
  };

  const updateEarlierSemester = (
    id: string,
    patch: Partial<EarlierSemesterInput>
  ) => {
    setSaveMessage(null);
    setEarlierSemesters((prev) =>
      prev.map((e) => (e.id === id ? { ...e, ...patch } : e))
    );
  };

  const removeEarlierSemester = (id: string) => {
    setSaveMessage(null);
    setEarlierSemesters((prev) => prev.filter((e) => e.id !== id));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/target-planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjects,
          earlierSemesters,
          targetMode,
          targetValue,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save plan.");
      setSaveMessage("Target plan saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save plan.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 md:px-6 py-12 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading Target Planner...</span>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      {/* Page Header & Target Control */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <Badge variant="default" className="mb-2">
            VTU 5th Semester · 2022 Scheme
          </Badge>
          <h1 className="text-2xl font-semibold tracking-tight">
            Target Planner (SGPA / CGPA)
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Adjust CIE marks (out of 50) and credits to find a grade combination
            that reaches your target SGPA or CGPA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-3 shrink-0">
          <div className="inline-flex p-1 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)]">
            <button
              type="button"
              onClick={() => setTargetMode("sgpa")}
              className={cn(
                "min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer",
                targetMode === "sgpa"
                  ? "bg-[var(--bg-card)] font-semibold border border-[var(--border-color)]"
                  : "text-[var(--text-secondary)]"
              )}
            >
              Target SGPA
            </button>
            <button
              type="button"
              onClick={() => setTargetMode("cgpa")}
              className={cn(
                "min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer",
                targetMode === "cgpa"
                  ? "bg-[var(--bg-card)] font-semibold border border-[var(--border-color)]"
                  : "text-[var(--text-secondary)]"
              )}
            >
              Target CGPA
            </button>
          </div>

          <input
            type="number"
            min={0}
            max={10}
            step={0.1}
            aria-label="Target SGPA or CGPA"
            value={targetValue}
            onChange={(e) =>
              setTargetValue(
                Math.max(0, Math.min(10, parseFloat(e.target.value) || 0))
              )
            }
            className="w-24 min-h-[44px] px-3 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-lg font-semibold text-center"
          />

          {signedIn && (
            <Button onClick={handleSave} disabled={saving}>
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>Save</span>
            </Button>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-current/20 bg-[var(--danger-bg)] p-3.5 text-sm text-[var(--danger-text)]">
          {error}
        </div>
      )}

      {saveMessage && (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-sidebar)] p-3 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{saveMessage}</span>
        </div>
      )}

      {/* Summary Metrics + Reachability Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--text-muted)]">
              Projected SGPA ({solution.totalCurrentCredits} credits)
            </div>
            <div className="text-2xl font-semibold mt-1">
              {solution.achievedSgpa.toFixed(2)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--text-muted)]">
              Projected CGPA ({solution.totalAllCredits} total credits)
            </div>
            <div className="text-2xl font-semibold mt-1">
              {solution.achievedCgpa.toFixed(2)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--text-muted)]">
              Equivalent Percentage (CGPA × 10)
            </div>
            <div className="text-2xl font-semibold mt-1">
              {solution.achievedPercentage.toFixed(1)}%
            </div>
          </CardContent>
        </Card>
      </div>

      <div
        className={cn(
          "rounded-xl border px-4 py-3 text-sm flex items-start gap-2.5",
          solution.targetReached
            ? "border-[var(--border-color)] bg-[var(--bg-sidebar)] text-[var(--text-primary)]"
            : "border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]"
        )}
      >
        {solution.targetReached ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <span>{solution.summaryMessage}</span>
      </div>

      {/* Semester Subject Breakdown */}
      <Card className="overflow-hidden">
        <div className="px-4 md:px-6 py-4 border-b border-[var(--border-color)] bg-[var(--bg-sidebar)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              This Semester&apos;s Subjects
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              VTU Pass rule: CIE ≥ 20/50, SEE ≥ 18/50 (~36/100), Total ≥ 40/100.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={addSubject}>
            <Plus className="w-3.5 h-3.5" />
            <span>Add subject</span>
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-color)] bg-[var(--bg-sidebar)]/50 text-xs font-medium text-[var(--text-secondary)]">
                <th className="py-3 px-4">Subject</th>
                <th className="py-3 px-3 w-24 text-center">Credits</th>
                <th className="py-3 px-3 w-28 text-center">CIE (0–50)</th>
                <th className="py-3 px-3 w-28 text-center">Target Grade</th>
                <th className="py-3 px-4 text-right">SEE Needed</th>
                <th className="py-3 px-2 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)] text-sm">
              {solution.subjects.map((res, idx) => {
                const raw = subjects[idx];
                if (!raw) return null;
                return (
                  <tr
                    key={res.id}
                    className={cn(
                      res.isAi ? "bg-[var(--bg-sidebar)]/40" : ""
                    )}
                  >
                    <td className="p-3">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={raw.code ?? ""}
                            placeholder="Code"
                            onChange={(e) =>
                              updateSubject(raw.id, { code: e.target.value })
                            }
                            className="w-24 min-h-[34px] px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] text-xs font-semibold"
                          />
                          <input
                            type="text"
                            value={raw.name}
                            onChange={(e) =>
                              updateSubject(raw.id, { name: e.target.value })
                            }
                            className="flex-1 min-w-[160px] min-h-[34px] px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                          />
                        </div>
                        {!res.eligibleToPass && (
                          <span className="text-xs text-[var(--warning-text)]">
                            {res.statusMessage}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={raw.credits}
                        onChange={(e) =>
                          updateSubject(raw.id, {
                            credits: Math.max(
                              0,
                              Math.min(10, Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className="w-16 min-h-[38px] px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] text-center"
                      />
                    </td>
                    <td className="p-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={raw.cie}
                        onChange={(e) =>
                          updateSubject(raw.id, {
                            cie: Math.max(
                              0,
                              Math.min(50, Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className="w-20 min-h-[38px] px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] text-center"
                      />
                    </td>
                    <td className="p-3 text-center">
                      <Badge
                        variant={res.eligibleToPass ? "default" : "warning"}
                      >
                        {res.targetGrade} ({res.targetGradePoints})
                      </Badge>
                    </td>
                    <td className="p-3 text-right">
                      {!res.eligibleToPass ? (
                        <span className="text-xs font-medium text-[var(--warning-text)]">
                          Not eligible (CIE &lt; 20)
                        </span>
                      ) : res.seeNeeded50 !== null ? (
                        <div className="flex flex-col items-end">
                          <span className="font-semibold">
                            {res.seeNeeded50} / 50
                          </span>
                          <span className="text-xs text-[var(--text-muted)]">
                            ~{res.seeNeeded100} / 100 paper
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                    <td className="p-2 text-center">
                      {!res.isAi && (
                        <button
                          type="button"
                          onClick={() => removeSubject(raw.id)}
                          aria-label={`Remove ${raw.name}`}
                          className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--danger-text)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Earlier Semesters (for CGPA) */}
      <Card>
        <CardContent className="p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-base font-semibold">
                Earlier Semesters (for CGPA)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Add your completed semesters&apos; SGPA and credits to compute
                cumulative CGPA and percentage.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={addEarlierSemester}>
              <Plus className="w-3.5 h-3.5" />
              <span>Add semester</span>
            </Button>
          </div>

          {earlierSemesters.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No earlier semesters added yet (CGPA currently equals this
              semester&apos;s SGPA).
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {earlierSemesters.map((sem) => (
                <div
                  key={sem.id}
                  className="grid grid-cols-12 gap-2 items-center"
                >
                  <input
                    type="text"
                    value={sem.label}
                    onChange={(e) =>
                      updateEarlierSemester(sem.id, { label: e.target.value })
                    }
                    className="col-span-5 min-h-[38px] px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                  />
                  <label className="col-span-3 flex items-center gap-1.5 text-xs">
                    <span className="text-[var(--text-muted)]">Credits</span>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={sem.credits}
                      onChange={(e) =>
                        updateEarlierSemester(sem.id, {
                          credits: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full min-h-[38px] px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                    />
                  </label>
                  <label className="col-span-3 flex items-center gap-1.5 text-xs">
                    <span className="text-[var(--text-muted)]">SGPA</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.01}
                      value={sem.sgpa}
                      onChange={(e) =>
                        updateEarlierSemester(sem.id, {
                          sgpa: Math.max(
                            0,
                            Math.min(10, parseFloat(e.target.value) || 0)
                          ),
                        })
                      }
                      className="w-full min-h-[38px] px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-canvas)] text-sm"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => removeEarlierSemester(sem.id)}
                    aria-label={`Remove ${sem.label}`}
                    className="col-span-1 min-h-[38px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--danger-text)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* BCS515B AI Roadmap by Module */}
      <section className="flex flex-col gap-4 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">
              BCS515B AI Roadmap (All 5 Modules)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              One full 20-mark question is compulsory from every module (Q1–Q2 =
              M1 … Q9–Q10 = M5) — never skip a module.
            </p>
          </div>
          <Badge variant="default">Modules 1–5</Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {roadmap.map((mod) => (
            <article
              key={mod.module}
              className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Module {mod.module} · Confidence {mod.confidence}/5
                  </span>
                  <Badge
                    variant={
                      mod.priority === "High"
                        ? "warning"
                        : mod.priority === "Medium"
                          ? "default"
                          : "subtle"
                    }
                  >
                    {mod.priority} Priority
                  </Badge>
                </div>

                <h3 className="text-base font-semibold">{mod.shortTitle}</h3>

                {mod.topQuestions.length > 0 ? (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      Top repeated PYQs:
                    </span>
                    <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                      {mod.topQuestions.map((q, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="font-semibold text-[var(--text-primary)] shrink-0">
                            {q.examCount}×
                          </span>
                          <span className="line-clamp-2">{q.text}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    No published pre-analyzed questions yet for Module{" "}
                    {mod.module}.
                  </p>
                )}

                {mod.videos.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {mod.videos.slice(0, 2).map((v) => (
                      <a
                        key={v.id}
                        href={v.youtube_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-color)] text-xs inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)]"
                      >
                        <Video className="w-3 h-3" />
                        <span className="truncate max-w-[180px]">
                          {v.title}
                        </span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[var(--border-color)] flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-muted)] inline-flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5" />
                  {mod.notes.length} note PDF{mod.notes.length === 1 ? "" : "s"}
                </span>
                <Link
                  href="/notes-videos"
                  className="font-medium inline-flex items-center gap-1 hover:underline"
                >
                  <span>Open Notes &amp; Videos</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
