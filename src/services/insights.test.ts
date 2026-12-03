import { describe, expect, it } from "vitest";
import {
  bestIncomeMonth,
  categoryIncreases,
  dayKeyOf,
  forecastMonthEnd,
  incomeBySource,
  incomeCategoryChanges,
  incomeSummary,
  monthlyTrend,
  monthOverMonth,
  monthsBetween,
  previousMonthKey
} from "./insights";

const income = (date: string, amount: number, category = "Salary") => ({
  type: "income" as const,
  amount,
  category,
  date
});

const expense = (date: string, amount: number, category = "Food") => ({
  type: "expense" as const,
  amount,
  category,
  date
});

describe("previousMonthKey", () => {
  it("steps back one month", () => {
    expect(previousMonthKey("2026-11")).toBe("2026-10");
  });

  it("crosses a year boundary", () => {
    expect(previousMonthKey("2026-01")).toBe("2025-12");
  });
});

describe("monthOverMonth", () => {
  it("compares each figure with the month before", () => {
    const result = monthOverMonth(
      [
        income("2026-10-05", 1000),
        expense("2026-10-10", 400),
        income("2026-11-05", 1200),
        expense("2026-11-10", 600)
      ],
      "2026-11"
    );

    expect(result.income.change).toBe(200);
    expect(result.income.percent).toBe(20);
    expect(result.expenses.change).toBe(200);
    expect(result.expenses.percent).toBe(50);
    expect(result.savings.current).toBe(600);
    expect(result.savings.previous).toBe(600);
    expect(result.savings.change).toBe(0);
  });

  it("has no percent when last month was empty", () => {
    const result = monthOverMonth([expense("2026-11-10", 300)], "2026-11");

    expect(result.expenses.change).toBe(300);
    expect(result.expenses.percent).toBeNull();
  });

  it("reports a fall as a negative change", () => {
    const result = monthOverMonth(
      [expense("2026-10-10", 1000), expense("2026-11-10", 750)],
      "2026-11"
    );

    expect(result.expenses.change).toBe(-250);
    expect(result.expenses.percent).toBe(-25);
  });

  it("says there is no data when both months are empty", () => {
    expect(monthOverMonth([expense("2026-05-01", 10)], "2026-11").hasData).toBe(false);
  });

  it("keeps paise exact", () => {
    const result = monthOverMonth(
      [expense("2026-10-01", 0.1), expense("2026-11-01", 0.2), expense("2026-11-02", 0.1)],
      "2026-11"
    );

    expect(result.expenses.current).toBe(0.3);
    expect(result.expenses.change).toBe(0.2);
  });
});

describe("categoryIncreases", () => {
  const rows = [
    expense("2026-10-02", 500, "Food"),
    expense("2026-11-02", 900, "Food"),
    expense("2026-10-03", 300, "Travel"),
    expense("2026-11-03", 250, "Travel"),
    expense("2026-11-04", 700, "Rent"),
    expense("2026-10-05", 100, "Fuel"),
    expense("2026-11-05", 150, "Fuel"),
    income("2026-11-06", 9999, "Food")
  ];

  it("lists only categories that went up, biggest rise first", () => {
    const result = categoryIncreases(rows, "2026-11");

    expect(result.map(item => item.category)).toEqual(["Rent", "Food", "Fuel"]);
    expect(result[1].change).toBe(400);
    expect(result[1].percent).toBe(80);
  });

  it("marks a brand new category with no percent", () => {
    expect(categoryIncreases(rows, "2026-11")[0].percent).toBeNull();
  });

  it("respects the limit", () => {
    expect(categoryIncreases(rows, "2026-11", 1)).toHaveLength(1);
  });

  it("ignores income and returns nothing when nothing rose", () => {
    expect(categoryIncreases([income("2026-11-01", 500)], "2026-11")).toEqual([]);
  });
});

describe("forecastMonthEnd", () => {
  // 10 Nov 2026: 10 days gone, 20 left.
  const today = new Date(2026, 10, 10);

  it("projects the rest of the month at the current pace", () => {
    const result = forecastMonthEnd(
      [income("2026-11-01", 10000), expense("2026-11-04", 1000), expense("2026-11-09", 1000)],
      today
    );

    expect(result.balanceNow).toBe(8000);
    expect(result.spentSoFar).toBe(2000);
    expect(result.dailySpend).toBe(200);
    expect(result.daysLeft).toBe(20);
    expect(result.projectedExpenses).toBe(4000);
    expect(result.projectedEndBalance).toBe(4000);
    expect(result.early).toBe(false);
  });

  it("counts balance from earlier months but pace only from this month", () => {
    const result = forecastMonthEnd(
      [income("2026-09-01", 5000), expense("2026-10-15", 2000), expense("2026-11-02", 100)],
      today
    );

    expect(result.balanceNow).toBe(2900);
    expect(result.spentSoFar).toBe(100);
    expect(result.projectedExpenses).toBe(200);
    expect(result.projectedEndBalance).toBe(2700);
  });

  it("ignores transactions dated after today", () => {
    const result = forecastMonthEnd(
      [income("2026-11-01", 1000), expense("2026-11-20", 999)],
      today
    );

    expect(result.balanceNow).toBe(1000);
    expect(result.spentSoFar).toBe(0);
    expect(result.projectedEndBalance).toBe(1000);
  });

  it("can forecast a negative balance", () => {
    const result = forecastMonthEnd([expense("2026-11-05", 1000)], today);

    expect(result.projectedEndBalance).toBe(-3000);
  });

  it("flags the first days of the month as early", () => {
    expect(forecastMonthEnd([], new Date(2026, 10, 2)).early).toBe(true);
  });

  it("has nothing left to project on the last day", () => {
    const result = forecastMonthEnd([expense("2026-11-05", 600)], new Date(2026, 10, 30));

    expect(result.daysLeft).toBe(0);
    expect(result.projectedExpenses).toBe(0);
    expect(result.projectedEndBalance).toBe(-600);
  });

  it("handles a leap-year February", () => {
    const result = forecastMonthEnd([], new Date(2028, 1, 10));

    expect(result.daysLeft).toBe(19);
  });
});

describe("dayKeyOf", () => {
  it("pads month and day", () => {
    expect(dayKeyOf(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("same-days comparison for a running month", () => {
  const rows = [
    expense("2026-11-02", 100),
    expense("2026-11-20", 900),
    expense("2026-12-01", 150),
    expense("2026-12-03", 50)
  ];

  it("does not compare 3 days of December with all of November", () => {
    const full = monthOverMonth(rows, "2026-12");
    const sameDays = monthOverMonth(rows, "2026-12", 3);

    expect(full.expenses.previous).toBe(1000);
    expect(sameDays.expenses.previous).toBe(100);
    expect(sameDays.expenses.current).toBe(200);
    expect(sameDays.expenses.change).toBe(100);
  });

  it("applies the same cut to category increases", () => {
    const result = categoryIncreases(rows, "2026-12", 3, 3);

    expect(result[0].change).toBe(100);
  });
});

describe("monthlyTrend", () => {
  it("ends at the chosen month, not at today", () => {
    const trend = monthlyTrend([income("2026-11-05", 10)], "2026-11", 3);

    expect(trend.map(point => point.month)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(trend[2].income).toBe(10);
  });

  it("adds money exactly", () => {
    const trend = monthlyTrend(
      [expense("2026-11-01", 0.1), expense("2026-11-02", 0.2)],
      "2026-11",
      1
    );

    expect(trend[0].expenses).toBe(0.3);
  });
});

describe("monthsBetween", () => {
  it("lists every month a range touches", () => {
    expect(monthsBetween("2026-10-15", "2026-12-02")).toEqual(["2026-10", "2026-11", "2026-12"]);
  });

  it("keeps only the latest months past the cap", () => {
    expect(monthsBetween("2026-01-01", "2026-12-31", 2)).toEqual(["2026-11", "2026-12"]);
  });

  it("returns nothing for a missing date", () => {
    expect(monthsBetween("", "2026-12-31")).toEqual([]);
  });
});

describe("incomeSummary", () => {
  it("counts, averages and finds the largest income", () => {
    const result = incomeSummary([
      { ...income("2026-11-02", 1000), title: "Gig A" },
      { ...income("2026-11-09", 3000), title: "Gig B" },
      expense("2026-11-10", 500)
    ]);

    expect(result.total).toBe(4000);
    expect(result.count).toBe(2);
    expect(result.average).toBe(2000);
    expect(result.largest).toEqual({ title: "Gig B", amount: 3000, date: "2026-11-09" });
  });

  it("is empty when there is no income", () => {
    expect(incomeSummary([expense("2026-11-02", 50)])).toEqual({
      total: 0,
      count: 0,
      average: 0,
      largest: null
    });
  });

  it("falls back to the category when a row has no title", () => {
    expect(incomeSummary([income("2026-11-02", 10, "Tips")]).largest?.title).toBe("Tips");
  });
});

describe("incomeBySource", () => {
  it("groups income by category with shares, biggest first", () => {
    const result = incomeBySource([
      income("2026-11-01", 300, "Events"),
      income("2026-11-02", 100, "Tips"),
      income("2026-11-03", 100, "Events"),
      expense("2026-11-04", 999, "Events")
    ]);

    expect(result.map(item => item.category)).toEqual(["Events", "Tips"]);
    expect(result[0]).toMatchObject({ total: 400, count: 2, share: 80 });
    expect(result[1]).toMatchObject({ total: 100, count: 1, share: 20 });
  });

  it("returns nothing without income", () => {
    expect(incomeBySource([expense("2026-11-04", 5)])).toEqual([]);
  });
});

describe("incomeCategoryChanges", () => {
  const rows = [
    income("2026-10-05", 1000, "Events"),
    income("2026-10-06", 500, "Tips"),
    income("2026-11-05", 1500, "Events"),
    income("2026-11-06", 200, "Sales")
  ];

  it("lists rises, new sources and falls, biggest move first", () => {
    const result = incomeCategoryChanges(rows, "2026-11");

    expect(result.map(item => [item.category, item.change])).toEqual([
      ["Events", 500],
      ["Tips", -500],
      ["Sales", 200]
    ]);
    expect(result[2].percent).toBeNull();
  });

  it("respects the limit", () => {
    expect(incomeCategoryChanges(rows, "2026-11", 1)).toHaveLength(1);
  });

  it("cuts both months at the same day for a running month", () => {
    const result = incomeCategoryChanges(rows, "2026-11", 3, 5);

    expect(result.map(item => item.category)).toEqual(["Events"]);
  });
});

describe("bestIncomeMonth", () => {
  it("picks the month with the most income", () => {
    const best = bestIncomeMonth([
      { month: "2026-01", income: 10, expenses: 0 },
      { month: "2026-02", income: 90, expenses: 0 },
      { month: "2026-03", income: 40, expenses: 0 }
    ]);

    expect(best?.month).toBe("2026-02");
  });

  it("is null when no month has income", () => {
    expect(bestIncomeMonth([{ month: "2026-01", income: 0, expenses: 5 }])).toBeNull();
  });
});
