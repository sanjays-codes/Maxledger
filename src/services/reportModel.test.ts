import { describe, expect, it } from "vitest";
import { buildLedgerModel, monthLabel } from "./reportModel";
import { calculateTotals } from "./totals";

const tx = (id: string, type: "income" | "expense", amount: number, category: string, date: string) => ({
  id, title: id, type, amount, category, date
});

describe("buildLedgerModel", () => {
  it("handles an empty list", () => {
    const m = buildLedgerModel([]);
    expect(m.count).toBe(0);
    expect(m.net).toBe(0);
    expect(m.average).toBe(0);
    expect(m.highest).toBeNull();
    expect(m.months).toEqual([]);
  });

  it("reconciles with calculateTotals and avoids float drift", () => {
    const list = [
      tx("a", "income", 0.1, "Pay", "2026-01-05"),
      tx("b", "income", 0.2, "Pay", "2026-01-06"),
      tx("c", "expense", 50.25, "Food", "2026-02-01"),
      tx("d", "expense", 10, "Fuel", "2026-02-02")
    ];
    const m = buildLedgerModel(list);
    const t = calculateTotals(list);
    expect(m.income.total).toBe(t.income);
    expect(m.income.total).toBe(0.3);
    expect(m.expense.total).toBe(t.expenses);
    expect(m.net).toBe(t.savings);
    expect(m.count).toBe(4);
    expect(m.highest?.id).toBe("c");
    expect(m.expense.average).toBe(30.13);
    expect(m.expenseCategories[0]).toMatchObject({ category: "Food", count: 1 });
    expect(m.expenseCategories.reduce((s, r) => s + r.share, 0)).toBeCloseTo(100);
  });

  it("removes duplicate ids and counts positive / negative months", () => {
    const m = buildLedgerModel([
      tx("a", "income", 100, "Pay", "2026-01-05"),
      tx("a", "income", 100, "Pay", "2026-01-05"),
      tx("b", "expense", 300, "Rent", "2026-02-05")
    ]);
    expect(m.count).toBe(2);
    expect(m.positiveMonths).toBe(1);
    expect(m.negativeMonths).toBe(1);
  });

  it("handles income-only and expense-only data", () => {
    expect(buildLedgerModel([tx("a", "income", 5, "x", "2026-01-01")]).expense.count).toBe(0);
    const e = buildLedgerModel([tx("a", "expense", 5, "x", "2026-01-01")]);
    expect(e.savingsRate).toBe(0);
    expect(e.income.highest).toBeNull();
  });

  it("formats month labels", () => {
    expect(monthLabel("2026-03")).toBe("Mar 2026");
  });
});

import { buildTrend } from "./reportModel";

describe("buildTrend", () => {
  const t = (id: string, type: "income" | "expense", amount: number, date: string) => ({
    id, title: id, type, amount, category: "c", date
  });

  it("returns null with a single period", () => {
    expect(buildTrend([t("a", "income", 5, "2026-03-01")])).toBeNull();
    expect(buildTrend([])).toBeNull();
  });

  it("uses months when the data spans two or more months", () => {
    const trend = buildTrend([t("a", "income", 100, "2026-01-30"), t("b", "expense", 40, "2026-02-02")]);
    expect(trend?.granularity).toBe("month");
    expect(trend?.points.map(p => p.net)).toEqual([100, -40]);
  });

  it("uses weeks inside one month, days inside one week", () => {
    const weeks = buildTrend([t("a", "income", 1, "2026-03-02"), t("b", "income", 2, "2026-03-12")]);
    expect(weeks?.granularity).toBe("week");
    const days = buildTrend([t("a", "income", 1, "2026-03-02"), t("b", "expense", 2, "2026-03-04")]);
    expect(days?.granularity).toBe("day");
  });

  it("keeps only the latest 12 periods and says so", () => {
    const list = Array.from({ length: 14 }, (_, i) =>
      t(String(i), "income", 1, `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-05`)
    );
    const trend = buildTrend(list);
    expect(trend?.points).toHaveLength(12);
    expect(trend?.truncated).toBe(true);
  });
});
