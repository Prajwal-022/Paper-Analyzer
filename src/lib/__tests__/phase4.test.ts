import { describe, expect, it } from "vitest";
import { SUBJECT_CONFIG } from "@/config/subject";
import { generateStudyPlan, replanMissedTasks } from "@/lib/planner/studyPlan";
import {
  computeCgpa,
  computePercentageFromCgpa,
  computeSgpa,
  getSeeRequirementForBand,
  solveTargetGrades,
} from "@/lib/planner/targetCalc";
import { buildBcs515bRoadmap } from "@/lib/planner/aiRoadmap";

describe("Day-by-Day Study Plan & Re-planning", () => {
  it("puts weak/hardest topics first and revision days at the end", () => {
    const plan = generateStudyPlan({
      startDate: "2026-12-01",
      examDate: "2026-12-10", // 9 days
      confidence: { 1: 5, 2: 4, 3: 4, 4: 1, 5: 3 },
      hardestTopics: ["Unification"],
      studyHoursPerDay: 2,
      learningStyle: "notes",
    });

    expect(plan.length).toBeGreaterThan(0);
    // First task must come from weakest module (Module 4) or hardest topic
    expect(plan[0].module).toBe(4);
    expect(plan[0].task_type).toBe("study");

    // Last days must be revision
    const lastTask = plan[plan.length - 1];
    expect(lastTask.task_type).toBe("revision");
  });

  it("re-plans missed incomplete tasks onto today..examDate while preserving completed ones", () => {
    const initial = [
      {
        id: "t1",
        task_date: "2026-12-01",
        module: 1 as const,
        topic: "PEAS",
        task_type: "study" as const,
        estimated_minutes: 45,
        notes_hint: "",
        is_completed: true,
      },
      {
        id: "t2",
        task_date: "2026-12-02",
        module: 4 as const,
        topic: "Unification",
        task_type: "study" as const,
        estimated_minutes: 45,
        notes_hint: "",
        is_completed: false,
      },
      {
        id: "t3",
        task_date: "2026-12-04",
        module: 5 as const,
        topic: "Planning Graphs",
        task_type: "revision" as const,
        estimated_minutes: 60,
        notes_hint: "",
        is_completed: false,
      },
    ];

    const replanned = replanMissedTasks(initial, "2026-12-05", "2026-12-09");
    const t1 = replanned.find((t) => t.id === "t1");
    const t2 = replanned.find((t) => t.id === "t2");
    const t3 = replanned.find((t) => t.id === "t3");
    expect(t1?.task_date).toBe("2026-12-01");
    expect((t2?.task_date ?? "") >= "2026-12-05").toBe(true);
    expect((t3?.task_date ?? "") >= "2026-12-05").toBe(true);
  });
});

describe("SGPA / CGPA & BCS515B Target Planner Math", () => {
  it("computes SGPA, CGPA, and percentage accurately", () => {
    const sgpa = computeSgpa([
      { credits: 3, gradePoints: 9 },
      { credits: 4, gradePoints: 8 },
      { credits: 3, gradePoints: 10 },
    ]);
    // (27 + 32 + 30) / 10 = 8.9
    expect(sgpa).toBe(8.9);

    const cgpa = computeCgpa(
      [{ id: "s4", label: "Sem 4", credits: 20, sgpa: 8.0 }],
      [
        { credits: 3, gradePoints: 9 },
        { credits: 4, gradePoints: 8 },
        { credits: 3, gradePoints: 10 },
      ]
    );
    // (160 + 89) / 30 = 8.3
    expect(cgpa).toBe(8.3);
    expect(computePercentageFromCgpa(cgpa)).toBe(83);
  });

  it("enforces VTU CIE >= 20, SEE >= 18, and max 50/50 SEE reachability", () => {
    const oBand = SUBJECT_CONFIG.gradePoints.find((g) => g.grade === "O")!;
    const pBand = SUBJECT_CONFIG.gradePoints.find((g) => g.grade === "P")!;

    // CIE < 20 -> not eligible to pass
    const failCie = getSeeRequirementForBand(18, pBand);
    expect(failCie.eligibleToPass).toBe(false);
    expect(failCie.reachable).toBe(false);

    // CIE 35 -> O (90+) requires 55/50 -> unreachable
    const unreachableO = getSeeRequirementForBand(35, oBand);
    expect(unreachableO.eligibleToPass).toBe(true);
    expect(unreachableO.reachable).toBe(false);
    expect(unreachableO.seeNeeded50).toBe(55);

    // CIE 35 -> P (40+) requires max(18, 5) = 18/50 (~36/100)
    const minPassP = getSeeRequirementForBand(35, pBand);
    expect(minPassP.reachable).toBe(true);
    expect(minPassP.seeNeeded50).toBe(18);
    expect(minPassP.seeNeeded100).toBe(36);
  });

  it("finds a feasible grade combination or reports best possible when unreachable", () => {
    const reachable = solveTargetGrades({
      subjects: [
        { id: "ai", code: "BCS515B", name: "AI", credits: 3, cie: 42, isAi: true },
        { id: "se", code: "BCS501", name: "SE", credits: 4, cie: 40 },
        { id: "cn", code: "BCS502", name: "CN", credits: 4, cie: 38 },
      ],
      earlierSemesters: [],
      targetMode: "sgpa",
      targetValue: 8.5,
    });
    expect(reachable.targetReached).toBe(true);
    expect(reachable.achievedSgpa).toBeGreaterThanOrEqual(8.5);

    const impossible = solveTargetGrades({
      subjects: [
        { id: "ai", code: "BCS515B", name: "AI", credits: 3, cie: 22, isAi: true },
        { id: "se", code: "BCS501", name: "SE", credits: 4, cie: 15 }, // ineligible!
      ],
      earlierSemesters: [],
      targetMode: "sgpa",
      targetValue: 9.0,
    });
    expect(impossible.targetReached).toBe(false);
    expect(impossible.bestPossibleSgpa).toBeLessThan(9.0);
    expect(impossible.subjects[1].eligibleToPass).toBe(false);
  });

  it("builds a 5-module AI roadmap that never skips a module", () => {
    const roadmap = buildBcs515bRoadmap({
      confidence: { 1: 5, 2: 2, 3: 3, 4: 1, 5: 4 },
      publishedResults: [],
      notes: [],
      videos: [],
    });
    expect(roadmap).toHaveLength(5);
    expect(roadmap.find((m) => m.module === 4)?.priority).toBe("High");
    expect(roadmap.find((m) => m.module === 1)?.priority).toBe("Foundation");
  });
});
