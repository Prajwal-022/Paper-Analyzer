import { SUBJECT_CONFIG, type ModuleNumber } from "@/config/subject";

export interface StudyPlanInput {
  startDate: string; // YYYY-MM-DD
  examDate: string | null; // YYYY-MM-DD
  confidence: Record<number, number>; // module 1..5 -> 1..5
  hardestTopics: string[];
  studyHoursPerDay: number;
  learningStyle: "notes" | "videos" | "questions" | "mixed";
  moduleFrequency?: Record<number, number>; // repeated PYQ count per module
}

export interface GeneratedStudyTask {
  task_date: string;
  module: ModuleNumber;
  topic: string;
  task_type: "study" | "practice" | "revision";
  estimated_minutes: number;
  notes_hint: string;
  is_completed: boolean;
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIso(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split("-").map(Number);
  const [y2, m2, d2] = endIso.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

function getMethodHint(style: StudyPlanInput["learningStyle"]): string {
  switch (style) {
    case "notes":
      return "Read Module Notes PDF and highlight definitions & key points.";
    case "videos":
      return "Watch curated concept video, then summarize steps in your own words.";
    case "questions":
      return "Practice top repeated VTU PYQs for this topic with time limit.";
    default:
      return "Review Module Notes, check examples, and solve 1–2 past VTU questions.";
  }
}

/**
 * Generates a deterministic day-by-day study plan in code:
 * 1. Weak (low confidence) and frequently asked topics come FIRST.
 * 2. Revision days are reserved at the end before the exam.
 * 3. Every module 1-5 is covered (one compulsory question from each module in VTU SEE).
 */
export function generateStudyPlan(input: StudyPlanInput): GeneratedStudyTask[] {
  const start = input.startDate;
  const rawDays = input.examDate ? diffDaysIso(start, input.examDate) : 14;
  const totalDays = Math.max(2, Math.min(60, rawDays >= 1 ? rawDays : 14));

  const revisionDays =
    totalDays >= 5 ? Math.max(2, Math.floor(totalDays * 0.25)) : 1;
  const studyDays = Math.max(1, totalDays - revisionDays);

  const hardestSet = new Set(
    input.hardestTopics.map((t) => t.toLowerCase().trim())
  );
  const minutesPerDay = Math.max(
    30,
    Math.min(360, Math.round((input.studyHoursPerDay || 2) * 60))
  );
  const tasksPerDay = minutesPerDay >= 120 ? 2 : 1;
  const minsPerTask = Math.round(minutesPerDay / tasksPerDay);

  interface PrioritizedTopic {
    module: ModuleNumber;
    topic: string;
    priority: number;
  }

  const allTopics: PrioritizedTopic[] = [];
  for (const mod of SUBJECT_CONFIG.modules) {
    const conf = Math.max(1, Math.min(5, input.confidence[mod.id] ?? 3));
    const freq = input.moduleFrequency?.[mod.id] ?? 0;
    const baseModPriority = (6 - conf) * 15 + freq * 3;

    for (let idx = 0; idx < mod.topics.length; idx++) {
      const topic = mod.topics[idx];
      const isHard =
        hardestSet.has(topic.toLowerCase()) ||
        Array.from(hardestSet).some((h) =>
          topic.toLowerCase().includes(h)
        );
      allTopics.push({
        module: mod.id,
        topic,
        priority: baseModPriority + (isHard ? 25 : 0) - idx * 0.5,
      });
    }
  }

  // Sort weakest & highest-frequency topics first
  allTopics.sort((a, b) => b.priority - a.priority);

  const tasks: GeneratedStudyTask[] = [];
  const studySlots = studyDays * tasksPerDay;

  for (let slot = 0; slot < studySlots; slot++) {
    const dayIdx = Math.floor(slot / tasksPerDay);
    const dateStr = addDaysIso(start, dayIdx);
    const item = allTopics[slot % allTopics.length];
    const isRepeatPass = slot >= allTopics.length;

    tasks.push({
      task_date: dateStr,
      module: item.module,
      topic: item.topic,
      task_type: isRepeatPass ? "practice" : "study",
      estimated_minutes: minsPerTask,
      notes_hint: isRepeatPass
        ? "Solve repeated VTU PYQs and verify exam-answer structure."
        : getMethodHint(input.learningStyle),
      is_completed: false,
    });
  }

  // Sort modules weakest-first for final revision days
  const modulesWeakestFirst = [...SUBJECT_CONFIG.modules].sort((a, b) => {
    const ca = input.confidence[a.id] ?? 3;
    const cb = input.confidence[b.id] ?? 3;
    return ca - cb;
  });

  for (let r = 0; r < revisionDays; r++) {
    const dateStr = addDaysIso(start, studyDays + r);
    const mod = modulesWeakestFirst[r % modulesWeakestFirst.length];
    tasks.push({
      task_date: dateStr,
      module: mod.id,
      topic:
        r === revisionDays - 1
          ? "Full-syllabus quick revision (Modules 1–5 formulas & algorithms)"
          : `Module ${mod.id} full revision & top repeated PYQs`,
      task_type: "revision",
      estimated_minutes: minutesPerDay,
      notes_hint:
        "Review definitions, approved diagrams, and answer 1 full 20-mark question per module.",
      is_completed: false,
    });
  }

  return tasks;
}

/**
 * Re-plans incomplete tasks (including any missed tasks before today) across [today .. examDate],
 * keeping revision tasks at the end.
 */
export function replanMissedTasks<
  T extends {
    id?: string;
    task_date: string;
    module: ModuleNumber;
    topic: string;
    task_type: "study" | "practice" | "revision";
    estimated_minutes: number;
    notes_hint: string;
    is_completed: boolean;
  },
>(existingTasks: T[], todayIso: string, examDateIso: string | null): T[] {
  const completed = existingTasks.filter((t) => t.is_completed);
  const pending = existingTasks.filter((t) => !t.is_completed);

  if (pending.length === 0) return existingTasks;

  const studyPending = pending.filter((t) => t.task_type !== "revision");
  const revisionPending = pending.filter((t) => t.task_type === "revision");
  const orderedPending = [...studyPending, ...revisionPending];

  const rawRemainingDays = examDateIso
    ? diffDaysIso(todayIso, examDateIso)
    : 7;
  const availableDays = Math.max(1, Math.min(60, rawRemainingDays));

  const rescheduled = orderedPending.map((task, idx) => {
    const dayOffset = Math.min(
      availableDays - 1,
      Math.floor((idx * availableDays) / orderedPending.length)
    );
    return {
      ...task,
      task_date: addDaysIso(todayIso, dayOffset),
    };
  });

  return [...completed, ...rescheduled].sort((a, b) =>
    a.task_date.localeCompare(b.task_date)
  );
}
