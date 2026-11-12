import { describe, expect, it } from "vitest";
import {
  computePeriodRange,
  eventsInRange,
  type PeriodValues
} from "./periodRange";

const values: PeriodValues = {
  day: "2026-03-15",
  month: "2026-03",
  year: "2026",
  from: "2026-03-01",
  to: "2026-03-20"
};

const events = [
  { id: "a", eventAttendedDate: "2026-02-28" },
  { id: "b", eventAttendedDate: "2026-03-01" },
  { id: "c", eventAttendedDate: "2026-03-15" },
  { id: "d", eventAttendedDate: "2026-03-31" },
  { id: "e", eventAttendedDate: "2026-04-01" },
  { id: "f", eventAttendedDate: "2025-12-31" },
  { id: "g", eventAttendedDate: "" }
];

const ids = (list: { id: string }[]) => list.map(item => item.id);

describe("computePeriodRange", () => {
  it("picks a single day", () => {
    const range = computePeriodRange("daily", values);

    expect(range).toMatchObject({
      from: "2026-03-15",
      to: "2026-03-15",
      invalid: false
    });
    expect(ids(eventsInRange(events, range))).toEqual(["c"]);
  });

  it("picks a whole month including its last day", () => {
    const range = computePeriodRange("monthly", values);

    expect(range.invalid).toBe(false);
    expect(range.label).toContain("2026");
    expect(ids(eventsInRange(events, range))).toEqual(["b", "c", "d"]);
  });

  it("picks a whole year", () => {
    const range = computePeriodRange("yearly", values);

    expect(range.label).toBe("2026");
    expect(ids(eventsInRange(events, range))).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("picks a custom range, ends included", () => {
    const range = computePeriodRange("custom", values);

    expect(range.invalid).toBe(false);
    expect(ids(eventsInRange(events, range))).toEqual(["b", "c"]);
  });

  it("marks empty or backwards input invalid and matches nothing", () => {
    const empty = computePeriodRange("daily", { ...values, day: "" });
    const backwards = computePeriodRange("custom", {
      ...values,
      from: "2026-03-20",
      to: "2026-03-01"
    });
    const noMonth = computePeriodRange("monthly", { ...values, month: "" });

    for (const range of [empty, backwards, noMonth]) {
      expect(range.invalid).toBe(true);
      expect(eventsInRange(events, range)).toEqual([]);
    }
  });
});
