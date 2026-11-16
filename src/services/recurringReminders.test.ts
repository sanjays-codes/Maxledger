import { describe, expect, it } from "vitest";
import { buildRecurringReminderPlan, RECURRING_DIGEST_ID } from "./recurringReminders";
import { MAX_REMINDERS } from "./reminderPlan";
import type { RecurringEntry } from "../types";

const entry = (over: Partial<RecurringEntry> = {}): RecurringEntry => ({
  id: "r1",
  name: "Rent",
  type: "expense",
  amount: 12000,
  category: "Rent",
  frequency: "monthly",
  startDate: "2026-11-20",
  mode: "manual",
  status: "active",
  nextDueDate: "2026-11-20",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

// 16 Nov 2026, 8:00 in the phone's own time zone.
const NOW = new Date(2026, 10, 16, 8, 0, 0, 0);
const at = (plan: { at: Date }[], index: number) => plan[index].at.getTime();
const day = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h, 0, 0, 0).getTime();

describe("upcoming, due and waiting reminders", () => {
  const plan = buildRecurringReminderPlan([entry()], { now: NOW, daysBefore: 1 });

  it("plans coming up, due (three occurrences) and waiting, soonest first", () => {
    expect(plan).toHaveLength(5);
    expect(at(plan, 0)).toBe(day(2026, 11, 19));
    expect(plan[0].title).toBe("Coming up");
    expect(at(plan, 1)).toBe(day(2026, 11, 20));
    expect(at(plan, 2)).toBe(day(2026, 11, 21));
    expect(plan[2].kind).toBe("overdue");
    expect(at(plan, 3)).toBe(day(2026, 12, 20));
    expect(at(plan, 4)).toBe(day(2027, 1, 20));
  });

  it("uses unique ids", () => {
    expect(new Set(plan.map(item => item.id)).size).toBe(plan.length);
  });

  it("can send the coming up reminder 3 days before, or not at all", () => {
    const three = buildRecurringReminderPlan([entry()], { now: NOW, daysBefore: 3 });
    const none = buildRecurringReminderPlan([entry()], { now: NOW, daysBefore: 0 });

    expect(at(three, 0)).toBe(day(2026, 11, 17));
    expect(three[0].body.includes("in 3 days")).toBe(true);
    expect(none).toHaveLength(4);
    expect(none.some(item => item.title === "Coming up")).toBe(false);
  });

  it("says that automatic entries are added when the app is opened", () => {
    const auto = buildRecurringReminderPlan([entry({ mode: "automatic" })], { now: NOW, daysBefore: 0 });

    expect(auto[0].body.includes("added when you open")).toBe(true);
    expect(plan[1].body.includes("Open MaxLedger to add it")).toBe(true);
  });

  it("shows income and expense signs and amounts", () => {
    const income = buildRecurringReminderPlan([entry({ type: "income", amount: 5000 })], { now: NOW });

    expect(income[0].body.includes("+₹5,000")).toBe(true);
    expect(plan[0].body.includes("-₹12,000")).toBe(true);
  });
});

describe("what is not reminded", () => {
  it("ignores paused, completed and invalid entries", () => {
    const plan = buildRecurringReminderPlan(
      [
        entry({ id: "a", status: "paused" }),
        entry({ id: "b", status: "completed", nextDueDate: "" }),
        entry({ id: "c", nextDueDate: "not-a-date" })
      ],
      { now: NOW }
    );

    expect(plan).toEqual([]);
  });

  it("does not plan a due reminder for a time that has passed", () => {
    const late = new Date(2026, 10, 20, 10, 0, 0, 0);
    const plan = buildRecurringReminderPlan([entry()], { now: late, daysBefore: 1 });

    expect(plan.some(item => at([item], 0) === day(2026, 11, 20))).toBe(false);
    expect(plan.some(item => at([item], 0) === day(2026, 11, 21))).toBe(true);
  });

  it("stops after the end date", () => {
    const plan = buildRecurringReminderPlan([entry({ endDate: "2026-11-30" })], { now: NOW, daysBefore: 0 });

    expect(plan).toHaveLength(2); // due on the 20th, waiting on the 21st
  });
});

describe("past due digest", () => {
  const late = entry({ nextDueDate: "2026-11-10" });

  it("groups past due entries into one reminder at the next reminder hour", () => {
    const plan = buildRecurringReminderPlan([late, entry({ id: "r2", name: "Gym", nextDueDate: "2026-11-12" })], {
      now: NOW,
      daysBefore: 0
    });
    const digest = plan.filter(item => item.kind === "digest");

    expect(digest).toHaveLength(1);
    expect(digest[0].id).toBe(RECURRING_DIGEST_ID);
    expect(digest[0].title).toBe("2 recurring entries are waiting");
    expect(digest[0].at.getTime()).toBe(day(2026, 11, 16));
  });

  it("a single past due entry uses the singular wording", () => {
    const digest = buildRecurringReminderPlan([late], { now: NOW }).filter(item => item.kind === "digest");

    expect(digest[0].title).toBe("1 recurring entry is waiting");
  });

  it("moves the digest to tomorrow once today's hour has passed", () => {
    const evening = new Date(2026, 10, 16, 20, 0, 0, 0);
    const digest = buildRecurringReminderPlan([late], { now: evening }).filter(item => item.kind === "digest");

    expect(digest[0].at.getTime()).toBe(day(2026, 11, 17));
  });
});

describe("limits", () => {
  it("keeps every id unique across many entries", () => {
    const many = Array.from({ length: 100 }, (_, i) => entry({ id: `e${i}` }));
    const plan = buildRecurringReminderPlan(many, { now: NOW });

    expect(new Set(plan.map(item => item.id)).size).toBe(plan.length);
    expect(MAX_REMINDERS).toBe(50);
  });
});
