import { SUBJECT_CONFIG, type GradeBand } from "@/config/subject";

export interface PlannerSubjectInput {
  id: string;
  name: string;
  code?: string;
  credits: number;
  cie: number; // out of 50
  isAi?: boolean;
}

export interface EarlierSemesterInput {
  id: string;
  label: string;
  credits: number;
  sgpa: number;
}

export interface SubjectGradeResult {
  id: string;
  name: string;
  code?: string;
  credits: number;
  cie: number;
  isAi: boolean;
  eligibleToPass: boolean;
  targetGrade: GradeBand["grade"];
  targetGradePoints: number;
  minTotalRequired: number;
  seeNeeded50: number | null;
  seeNeeded100: number | null;
  reachable: boolean;
  statusMessage: string;
}

export interface TargetSolverOutput {
  targetMode: "sgpa" | "cgpa";
  targetValue: number;
  achievedSgpa: number;
  achievedCgpa: number;
  achievedPercentage: number;
  targetReached: boolean;
  bestPossibleSgpa: number;
  bestPossibleCgpa: number;
  totalCurrentCredits: number;
  totalAllCredits: number;
  subjects: SubjectGradeResult[];
  summaryMessage: string;
}

const PASSING_BANDS_ASC: GradeBand[] = [...SUBJECT_CONFIG.gradePoints]
  .filter((b) => b.grade !== "F")
  .sort((a, b) => a.points - b.points); // P(4) -> O(10)

const FAIL_BAND: GradeBand = SUBJECT_CONFIG.gradePoints.find(
  (b) => b.grade === "F"
)!;

export function computeSgpa(
  items: Array<{ credits: number; gradePoints: number }>
): number {
  const totalCredits = items.reduce((s, i) => s + Math.max(0, i.credits), 0);
  if (totalCredits === 0) return 0;
  const weighted = items.reduce(
    (s, i) => s + Math.max(0, i.credits) * i.gradePoints,
    0
  );
  return Number((weighted / totalCredits).toFixed(2));
}

export function computeCgpa(
  earlier: EarlierSemesterInput[],
  current: Array<{ credits: number; gradePoints: number }>
): number {
  const earlierCredits = earlier.reduce((s, e) => s + Math.max(0, e.credits), 0);
  const earlierWeighted = earlier.reduce(
    (s, e) => s + Math.max(0, e.credits) * Math.max(0, Math.min(10, e.sgpa)),
    0
  );
  const currentCredits = current.reduce(
    (s, c) => s + Math.max(0, c.credits),
    0
  );
  const currentWeighted = current.reduce(
    (s, c) => s + Math.max(0, c.credits) * c.gradePoints,
    0
  );
  const totalCredits = earlierCredits + currentCredits;
  if (totalCredits === 0) return 0;
  return Number(
    ((earlierWeighted + currentWeighted) / totalCredits).toFixed(2)
  );
}

export function computePercentageFromCgpa(cgpa: number): number {
  return Number((cgpa * 10).toFixed(1));
}

export function getSeeRequirementForBand(
  cie: number,
  band: GradeBand
): {
  eligibleToPass: boolean;
  reachable: boolean;
  seeNeeded50: number | null;
  seeNeeded100: number | null;
  statusMessage: string;
} {
  const clampedCie = Math.max(0, Math.min(50, cie));

  if (clampedCie < SUBJECT_CONFIG.marks.passCriteria.cieMin) {
    return {
      eligibleToPass: false,
      reachable: false,
      seeNeeded50: null,
      seeNeeded100: null,
      statusMessage: `CIE ${clampedCie}/50 is under 20 — not eligible to pass under VTU rules.`,
    };
  }

  if (band.grade === "F") {
    return {
      eligibleToPass: true,
      reachable: true,
      seeNeeded50: 0,
      seeNeeded100: 0,
      statusMessage: "Below passing marks.",
    };
  }

  const seeNeeded50 = Math.max(
    SUBJECT_CONFIG.marks.passCriteria.seeScaledMin,
    band.minTotal - clampedCie
  );
  const seeNeeded100 = seeNeeded50 * 2;

  if (seeNeeded50 > SUBJECT_CONFIG.marks.seeScaledMax) {
    return {
      eligibleToPass: true,
      reachable: false,
      seeNeeded50,
      seeNeeded100,
      statusMessage: `Needs ${seeNeeded50}/50 (${seeNeeded100}/100) in SEE — not reachable.`,
    };
  }

  return {
    eligibleToPass: true,
    reachable: true,
    seeNeeded50,
    seeNeeded100,
    statusMessage: `Needs ${seeNeeded50}/50 (~${seeNeeded100}/100) in SEE.`,
  };
}

function getFeasibleBandsForSubject(cie: number): GradeBand[] {
  if (cie < SUBJECT_CONFIG.marks.passCriteria.cieMin) {
    return [FAIL_BAND];
  }
  const reachable = PASSING_BANDS_ASC.filter(
    (b) => getSeeRequirementForBand(cie, b).reachable
  );
  return reachable.length > 0 ? reachable : [FAIL_BAND];
}

/**
 * Finds a feasible combination of subject grades to reach target SGPA or CGPA.
 * Starts from each subject's minimum passing grade and upgrades subjects with
 * the lowest SEE effort first until the target is met or the max possible is reached.
 */
export function solveTargetGrades(params: {
  subjects: PlannerSubjectInput[];
  earlierSemesters: EarlierSemesterInput[];
  targetMode: "sgpa" | "cgpa";
  targetValue: number;
}): TargetSolverOutput {
  const { subjects, earlierSemesters, targetMode } = params;
  const targetValue = Math.max(0, Math.min(10, params.targetValue));

  if (subjects.length === 0) {
    const baseCgpa = computeCgpa(earlierSemesters, []);
    return {
      targetMode,
      targetValue,
      achievedSgpa: 0,
      achievedCgpa: baseCgpa,
      achievedPercentage: computePercentageFromCgpa(baseCgpa),
      targetReached: false,
      bestPossibleSgpa: 0,
      bestPossibleCgpa: baseCgpa,
      totalCurrentCredits: 0,
      totalAllCredits: earlierSemesters.reduce((s, e) => s + e.credits, 0),
      subjects: [],
      summaryMessage: "Add at least one subject to plan your grades.",
    };
  }

  const feasiblePerSub = subjects.map((s) => getFeasibleBandsForSubject(s.cie));
  // Indices into feasiblePerSub[i], starting at lowest feasible (P=4 or F=0)
  const chosenIdx = subjects.map(() => 0);

  // Max achievable values
  const maxItems = subjects.map((s, i) => ({
    credits: s.credits,
    gradePoints: feasiblePerSub[i][feasiblePerSub[i].length - 1].points,
  }));
  const bestPossibleSgpa = computeSgpa(maxItems);
  const bestPossibleCgpa = computeCgpa(earlierSemesters, maxItems);

  const evaluateCurrent = () => {
    const items = subjects.map((s, i) => ({
      credits: s.credits,
      gradePoints: feasiblePerSub[i][chosenIdx[i]].points,
    }));
    const sgpa = computeSgpa(items);
    const cgpa = computeCgpa(earlierSemesters, items);
    const metric = targetMode === "sgpa" ? sgpa : cgpa;
    return { sgpa, cgpa, metric };
  };

  // Greedily upgrade subjects one grade step at a time, preferring subjects
  // with lower required SEE marks (easier to achieve) and meaningful credit impact
  while (evaluateCurrent().metric < targetValue) {
    let bestUpgradeSub = -1;
    let bestCostScore = Number.POSITIVE_INFINITY;

    for (let i = 0; i < subjects.length; i++) {
      const nextIdx = chosenIdx[i] + 1;
      if (nextIdx >= feasiblePerSub[i].length) continue;

      const nextBand = feasiblePerSub[i][nextIdx];
      const req = getSeeRequirementForBand(subjects[i].cie, nextBand);
      if (!req.reachable || req.seeNeeded50 === null) continue;

      // Prefer upgrades that require less SEE out of 50, slightly favoring higher-credit subjects
      const costScore = req.seeNeeded50 - subjects[i].credits * 1.2;
      if (costScore < bestCostScore) {
        bestCostScore = costScore;
        bestUpgradeSub = i;
      }
    }

    if (bestUpgradeSub === -1) break; // Reached maximum feasible grades
    chosenIdx[bestUpgradeSub]++;
  }

  const finalEval = evaluateCurrent();
  const targetReached = finalEval.metric >= targetValue;

  const subjectResults: SubjectGradeResult[] = subjects.map((s, i) => {
    const band = feasiblePerSub[i][chosenIdx[i]];
    const req = getSeeRequirementForBand(s.cie, band);
    return {
      id: s.id,
      name: s.name,
      code: s.code,
      credits: s.credits,
      cie: s.cie,
      isAi: Boolean(s.isAi || s.code?.toUpperCase() === "BCS515B"),
      eligibleToPass: req.eligibleToPass,
      targetGrade: band.grade,
      targetGradePoints: band.points,
      minTotalRequired: band.minTotal,
      seeNeeded50: req.seeNeeded50,
      seeNeeded100: req.seeNeeded100,
      reachable: req.reachable,
      statusMessage: req.statusMessage,
    };
  });

  const totalCurrentCredits = subjects.reduce((s, x) => s + x.credits, 0);
  const totalAllCredits =
    totalCurrentCredits +
    earlierSemesters.reduce((s, e) => s + e.credits, 0);

  const summaryMessage = targetReached
    ? `Target ${targetMode.toUpperCase()} ${targetValue.toFixed(2)} is reachable with SGPA ${finalEval.sgpa.toFixed(2)} (CGPA ${finalEval.cgpa.toFixed(2)}, ${computePercentageFromCgpa(finalEval.cgpa)}%).`
    : `Target ${targetMode.toUpperCase()} ${targetValue.toFixed(2)} is not reachable with current CIE marks. Best possible is SGPA ${bestPossibleSgpa.toFixed(2)} (CGPA ${bestPossibleCgpa.toFixed(2)}, ${computePercentageFromCgpa(bestPossibleCgpa)}%).`;

  return {
    targetMode,
    targetValue,
    achievedSgpa: finalEval.sgpa,
    achievedCgpa: finalEval.cgpa,
    achievedPercentage: computePercentageFromCgpa(finalEval.cgpa),
    targetReached,
    bestPossibleSgpa,
    bestPossibleCgpa,
    totalCurrentCredits,
    totalAllCredits,
    subjects: subjectResults,
    summaryMessage,
  };
}
