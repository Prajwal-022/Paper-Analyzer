export interface IcsTaskInput {
  id: string;
  task_date: string; // YYYY-MM-DD
  module: number;
  topic: string;
  task_type: "study" | "practice" | "revision";
  estimated_minutes: number;
  notes_hint?: string | null;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function preferredTimeToHourMinute(preferredTime?: string | null): {
  hour: number;
  minute: number;
} {
  const lower = (preferredTime || "").toLowerCase();
  if (lower.includes("morning")) return { hour: 8, minute: 30 };
  if (lower.includes("afternoon")) return { hour: 14, minute: 30 };
  if (lower.includes("night") || lower.includes("late"))
    return { hour: 21, minute: 0 };
  return { hour: 18, minute: 30 }; // default Evening
}

function formatLocalDateTime(
  isoDate: string,
  hour: number,
  minute: number
): string {
  const [y, m, d] = isoDate.split("-");
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return `${y}${m}${d}T${hh}${mm}00`;
}

function addMinutesToDateTime(
  isoDate: string,
  hour: number,
  minute: number,
  addMins: number
): string {
  const totalMins = hour * 60 + minute + addMins;
  const endHour = Math.min(23, Math.floor(totalMins / 60));
  const endMin = totalMins >= 24 * 60 ? 59 : totalMins % 60;
  return formatLocalDateTime(isoDate, endHour, endMin);
}

function formatUtcStamp(): string {
  return new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
}

function buildStudyEventLines(
  task: IcsTaskInput,
  preferredTime?: string | null,
  dtStamp = formatUtcStamp()
): string[] {
  const { hour, minute } = preferredTimeToHourMinute(preferredTime);
  const dtStart = formatLocalDateTime(task.task_date, hour, minute);
  const dtEnd = addMinutesToDateTime(
    task.task_date,
    hour,
    minute,
    Math.max(15, task.estimated_minutes || 45)
  );
  const summary = `BCS515B Study: Module ${task.module} — ${task.topic}`;
  const desc =
    task.notes_hint ||
    `VTU BCS515B ${task.task_type} session (${task.estimated_minutes} mins).`;

  return [
    "BEGIN:VEVENT",
    `UID:bcs515b-task-${task.id}@studycoach`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(desc)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(`Starts in 15 mins: ${summary}`)}`,
    "END:VALARM",
    "END:VEVENT",
  ];
}

function buildExamEventLines(
  examDate: string,
  dtStamp = formatUtcStamp()
): string[] {
  const dtStart = formatLocalDateTime(examDate, 9, 30);
  const dtEnd = formatLocalDateTime(examDate, 12, 30);

  return [
    "BEGIN:VEVENT",
    `UID:bcs515b-exam-${examDate}@studycoach`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    "SUMMARY:VTU BCS515B Artificial Intelligence Exam (SEE)",
    "DESCRIPTION:3 hours · 100 marks (answer 1 full 20-mark question from each of Modules 1-5).",
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    "DESCRIPTION:BCS515B AI Exam is tomorrow at 9:30 AM",
    "END:VALARM",
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    "DESCRIPTION:BCS515B AI Exam starts in 2 hours",
    "END:VALARM",
    "END:VEVENT",
  ];
}

export function buildStudyTaskIcs(
  task: IcsTaskInput,
  preferredTime?: string | null
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BCS515B Study Coach//VTU AI Exam Prep//EN",
    "CALSCALE:GREGORIAN",
    ...buildStudyEventLines(task, preferredTime),
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}

export function buildExamIcs(examDate: string): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BCS515B Study Coach//VTU AI Exam Prep//EN",
    "CALSCALE:GREGORIAN",
    ...buildExamEventLines(examDate),
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}

export function buildFullPlanIcs(params: {
  tasks: IcsTaskInput[];
  examDate?: string | null;
  preferredTime?: string | null;
}): string {
  const dtStamp = formatUtcStamp();
  const events: string[] = [];

  for (const task of params.tasks) {
    events.push(...buildStudyEventLines(task, params.preferredTime, dtStamp));
  }
  if (params.examDate) {
    events.push(...buildExamEventLines(params.examDate, dtStamp));
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BCS515B Study Coach//VTU AI Exam Prep//EN",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}

export function downloadIcsFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
