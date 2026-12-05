import { describe, expect, it } from "vitest";
import { buildPlannerReminderPlan } from "./plannerReminders";
import type { Budget, CashDistribution, Transaction } from "../types";

const NOW = new Date(2026, 10, 16, 8, 0, 0, 0); // 16 Nov 2026, 8:00

const event = (over: Partial<CashDistribution> = {}): CashDistribution => ({
  id: "e1",
  eventName: "Wedding",
  eventAttendedDate: "2026-11-20",
  members: [],
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const budget = (over: Partial<Budget> = {}): Budget => ({
  id: "b1",
  category: "Food",
  amount: 1000,
  month: "2026-11",
  ...over
});

const spend = (amount: number, date = "2026-11-05"): Transaction => ({
  id: `t${amount}${date}`,
  title: "x",
  amount,
  category: "Food",
  type: "expense",
  date,
  createdAt: 1,
  updatedAt: 1
});

describe("planner reminders", () => {
  it("plans an event on its day and skips past events and bad dates", () => {
    const plan = buildPlannerReminderPlan(
      {
        cashDistributions: [
          event(),
          event({ id: "e2", eventAttendedDate: "2026-11-10" }),
          event({ id: "e3", eventAttendedDate: "" })
        ]
      },
      NOW
    );

    expect(plan).toHaveLength(1);
    expect(plan[0].at.getTime()).toBe(new Date(2026, 10, 20, 9).getTime());
    expect(plan[0].body).toContain("Wedding");
  });

  it("skips an event today once the reminder hour has passed", () => {
    const plan = buildPlannerReminderPlan(
      { cashDistributions: [event({ eventAttendedDate: "2026-11-16" })] },
      new Date(2026, 10, 16, 10)
    );

    expect(plan).toHaveLength(0);
  });

  it("plans a budget reminder two days before month end with real spending", () => {
    const plan = buildPlannerReminderPlan(
      { budgets: [budget()], transactions: [spend(250.5), spend(100, "2026-10-05")] },
      NOW
    );

    expect(plan).toHaveLength(1);
    expect(plan[0].at.getTime()).toBe(new Date(2026, 10, 28, 9).getTime());
    expect(plan[0].body).toContain("25%");
  });

  it("skips ended budgets, zero limits and bad months", () => {
    const plan = buildPlannerReminderPlan(
      {
        budgets: [
          budget({ month: "2026-10" }),
          budget({ id: "b2", amount: 0 }),
          budget({ id: "b3", month: "bad" })
        ]
      },
      NOW
    );

    expect(plan).toHaveLength(0);
  });

  it("returns nothing with no data", () => {
    expect(buildPlannerReminderPlan({}, NOW)).toEqual([]);
  });
});
