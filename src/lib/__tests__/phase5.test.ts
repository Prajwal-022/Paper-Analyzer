import { describe, expect, it } from "vitest";
import {
  buildExamIcs,
  buildFullPlanIcs,
  buildStudyTaskIcs,
} from "@/lib/reminders/ics";

describe("ICS Calendar Export", () => {
  it("generates valid RFC 5545 VCALENDAR with VALARM for a study task", () => {
    const ics = buildStudyTaskIcs(
      {
        id: "task-1",
        task_date: "2026-12-10",
        module: 3,
        topic: "A* Search; Heuristics, Admissibility",
        task_type: "study",
        estimated_minutes: 45,
        notes_hint: "Focus on admissibility proof.",
      },
      "Morning"
    );

    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain("DTSTART:20261210T083000");
    expect(ics).toContain("DTEND:20261210T091500");
    expect(ics).toContain("SUMMARY:BCS515B Study: Module 3 — A* Search\\; Heuristics\\, Admissibility");
    expect(ics).toContain("BEGIN:VALARM");
    expect(ics).toContain("TRIGGER:-PT15M");
    expect(ics).toContain("\r\n");
  });

  it("generates exam event with 1-day and 2-hour reminders", () => {
    const ics = buildExamIcs("2026-12-20");
    expect(ics).toContain("SUMMARY:VTU BCS515B Artificial Intelligence Exam (SEE)");
    expect(ics).toContain("DTSTART:20261220T093000");
    expect(ics).toContain("DTEND:20261220T123000");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics).toContain("TRIGGER:-PT2H");
  });

  it("combines multiple study sessions and exam into one full-plan .ics file", () => {
    const ics = buildFullPlanIcs({
      tasks: [
        {
          id: "t1",
          task_date: "2026-12-10",
          module: 1,
          topic: "PEAS",
          task_type: "study",
          estimated_minutes: 30,
        },
        {
          id: "t2",
          task_date: "2026-12-11",
          module: 2,
          topic: "Uninformed Search",
          task_type: "practice",
          estimated_minutes: 60,
        },
      ],
      examDate: "2026-12-20",
      preferredTime: "Evening",
    });

    const eventCount = (ics.match(/BEGIN:VEVENT/g) ?? []).length;
    expect(eventCount).toBe(3);
  });
});
