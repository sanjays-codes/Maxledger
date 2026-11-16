import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  afterGenerating,
  dueOccurrences,
  firstDueDate,
  monthlyEquivalent,
  nextOccurrenceAfter,
  occurrenceDate,
  resumeSchedule
} from "./recurrence";
import type { RecurrenceFrequency, RecurrenceUnit } from "../types";

const make = (
  frequency: RecurrenceFrequency,
  startDate: string,
  extra: { interval?: number; intervalUnit?: RecurrenceUnit; endDate?: string } = {}
) => ({ frequency, startDate, ...extra });

const series = (shape: ReturnType<typeof make>, count: number) =>
  Array.from({ length: count }, (_, i) => occurrenceDate(shape, i));

describe("date helpers", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("adds months and clamps to the month end", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-15", 2)).toBe("2027-02-15");
  });
});

describe("frequencies", () => {
  it("daily", () => {
    expect(series(make("daily", "2026-02-27"), 3)).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
  });

  it("weekly", () => {
    expect(series(make("weekly", "2026-12-28"), 3)).toEqual(["2026-12-28", "2027-01-04", "2027-01-11"]);
  });

  it("monthly keeps the 31st where it exists", () => {
    expect(series(make("monthly", "2026-01-31"), 5)).toEqual([
      "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"
    ]);
  });

  it("monthly on the 29th, 30th in leap and normal years", () => {
    expect(series(make("monthly", "2028-01-29"), 3)).toEqual(["2028-01-29", "2028-02-29", "2028-03-29"]);
    expect(series(make("monthly", "2027-01-30"), 3)).toEqual(["2027-01-30", "2027-02-28", "2027-03-30"]);
  });

  it("quarterly", () => {
    expect(series(make("quarterly", "2026-11-30"), 4)).toEqual([
      "2026-11-30", "2027-02-28", "2027-05-30", "2027-08-30"
    ]);
  });

  it("half-yearly", () => {
    expect(series(make("half_yearly", "2026-08-31"), 3)).toEqual(["2026-08-31", "2027-02-28", "2027-08-31"]);
  });

  it("yearly, including 29 Feb", () => {
    expect(series(make("yearly", "2024-02-29"), 5)).toEqual([
      "2024-02-29", "2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"
    ]);
  });

  it("custom intervals in every unit", () => {
    expect(series(make("custom", "2026-01-01", { interval: 45, intervalUnit: "days" }), 3)).toEqual([
      "2026-01-01", "2026-02-15", "2026-04-01"
    ]);
    expect(series(make("custom", "2026-01-01", { interval: 2, intervalUnit: "weeks" }), 3)).toEqual([
      "2026-01-01", "2026-01-15", "2026-01-29"
    ]);
    expect(series(make("custom", "2026-01-31", { interval: 2, intervalUnit: "months" }), 3)).toEqual([
      "2026-01-31", "2026-03-31", "2026-05-31"
    ]);
    expect(series(make("custom", "2026-03-10", { interval: 2, intervalUnit: "years" }), 2)).toEqual([
      "2026-03-10", "2028-03-10"
    ]);
  });
});

describe("next occurrence", () => {
  it("finds the next date strictly after a date", () => {
    const monthly = make("monthly", "2026-01-31");

    expect(nextOccurrenceAfter(monthly, "2026-01-31")).toBe("2026-02-28");
    expect(nextOccurrenceAfter(monthly, "2026-02-28")).toBe("2026-03-31");
    expect(nextOccurrenceAfter(monthly, "2025-06-01")).toBe("2026-01-31");
    expect(nextOccurrenceAfter(monthly, "2026-02-10")).toBe("2026-02-28");
  });

  it("is correct a long way from the start", () => {
    expect(nextOccurrenceAfter(make("daily", "2000-01-01"), "2026-11-14")).toBe("2026-11-15");
    expect(nextOccurrenceAfter(make("monthly", "2000-01-31"), "2026-11-14")).toBe("2026-11-30");
  });

  it("stops at the end date", () => {
    const entry = make("monthly", "2026-01-15", { endDate: "2026-03-15" });

    expect(nextOccurrenceAfter(entry, "2026-02-15")).toBe("2026-03-15");
    expect(nextOccurrenceAfter(entry, "2026-03-15")).toBeNull();
  });

  it("start date after end date is never due", () => {
    expect(firstDueDate(make("daily", "2026-05-01", { endDate: "2026-04-01" }))).toBeNull();
    expect(firstDueDate(make("daily", "2026-05-01"))).toBe("2026-05-01");
  });
});

describe("due occurrences", () => {
  const entry = {
    ...make("monthly", "2026-01-31"),
    status: "active" as const,
    nextDueDate: "2026-01-31"
  };

  it("lists every missed date up to today, oldest first", () => {
    expect(dueOccurrences(entry, "2026-04-15")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
  });

  it("returns nothing when the next date is in the future", () => {
    expect(dueOccurrences({ ...entry, nextDueDate: "2026-05-31" }, "2026-04-15")).toEqual([]);
  });

  it("includes today", () => {
    expect(dueOccurrences(entry, "2026-01-31")).toEqual(["2026-01-31"]);
  });

  it("paused and completed entries are never due", () => {
    expect(dueOccurrences({ ...entry, status: "paused" }, "2030-01-01")).toEqual([]);
    expect(dueOccurrences({ ...entry, status: "completed", nextDueDate: "" }, "2030-01-01")).toEqual([]);
  });

  it("respects the end date and the catch-up limit", () => {
    expect(dueOccurrences({ ...entry, endDate: "2026-02-28" }, "2030-01-01")).toEqual([
      "2026-01-31", "2026-02-28"
    ]);
    expect(dueOccurrences({ ...make("daily", "2020-01-01"), status: "active", nextDueDate: "2020-01-01" }, "2026-11-14")).toHaveLength(366);
  });
});

describe("schedule updates", () => {
  const entry = { ...make("monthly", "2026-01-31", { endDate: "2026-03-31" }), status: "active" as const };

  it("moves on after an occurrence is created", () => {
    expect(afterGenerating(entry, "2026-01-31")).toEqual({
      nextDueDate: "2026-02-28",
      status: "active",
      lastGeneratedDate: "2026-01-31"
    });
  });

  it("completes the entry after the last occurrence", () => {
    expect(afterGenerating(entry, "2026-03-31")).toEqual({
      nextDueDate: "",
      status: "completed",
      lastGeneratedDate: "2026-03-31"
    });
  });

  it("never moves the last generated date backwards", () => {
    expect(afterGenerating({ ...entry, lastGeneratedDate: "2026-03-31" }, "2026-02-28").lastGeneratedDate).toBe(
      "2026-03-31"
    );
  });

  it("resume skips missed dates and never repeats a created one", () => {
    const paused = make("monthly", "2026-01-31");

    expect(resumeSchedule({ ...paused, lastGeneratedDate: "2026-01-31" }, "2026-06-10")).toEqual({
      nextDueDate: "2026-06-30",
      status: "active"
    });
    expect(resumeSchedule({ ...paused, lastGeneratedDate: "2026-06-30" }, "2026-06-10")).toEqual({
      nextDueDate: "2026-07-31",
      status: "active"
    });
  });

  it("resume completes an entry whose end date has passed", () => {
    expect(resumeSchedule({ ...make("monthly", "2026-01-31", { endDate: "2026-03-31" }) }, "2026-06-10")).toEqual({
      nextDueDate: "",
      status: "completed"
    });
  });
});

describe("monthly equivalent", () => {
  const worth = (amount: number, shape: ReturnType<typeof make>) =>
    monthlyEquivalent({ ...shape, amount });

  it("spreads each frequency over a month", () => {
    expect(worth(1000, make("monthly", "2026-01-01"))).toBe(1000);
    expect(worth(3000, make("quarterly", "2026-01-01"))).toBe(1000);
    expect(worth(6000, make("half_yearly", "2026-01-01"))).toBe(1000);
    expect(worth(12000, make("yearly", "2026-01-01"))).toBe(1000);
    expect(worth(700, make("weekly", "2026-01-01"))).toBe(3043.75);
    expect(worth(100, make("daily", "2026-01-01"))).toBe(3043.75);
  });

  it("handles custom intervals", () => {
    expect(worth(4500, make("custom", "2026-01-01", { interval: 45, intervalUnit: "days" }))).toBe(3043.75);
    expect(worth(2000, make("custom", "2026-01-01", { interval: 2, intervalUnit: "months" }))).toBe(1000);
    expect(worth(24000, make("custom", "2026-01-01", { interval: 2, intervalUnit: "years" }))).toBe(1000);
  });
});
