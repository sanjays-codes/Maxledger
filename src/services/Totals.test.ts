import { describe, expect, it } from "vitest";
import { calculateTotals } from "./totals";

const income = (amount: number) => ({ type: "income" as const, amount });
const expense = (amount: number) => ({ type: "expense" as const, amount });

describe("calculateTotals", () => {
  it("returns zeros for no transactions", () => {
    expect(calculateTotals([])).toEqual({
      income: 0,
      expenses: 0,
      savings: 0,
      savingsRate: 0
    });
  });

  it("adds income and expenses separately", () => {
    const totals = calculateTotals([
      income(1000),
      income(500),
      expense(300),
      expense(200)
    ]);

    expect(totals.income).toBe(1500);
    expect(totals.expenses).toBe(500);
    expect(totals.savings).toBe(1000);
  });

  it("works out the savings rate as a percentage of income", () => {
    const totals = calculateTotals([income(2000), expense(500)]);

    expect(totals.savingsRate).toBe(75);
  });

  it("gives a savings rate of 0 when there is no income", () => {
    const totals = calculateTotals([expense(400)]);

    expect(totals.income).toBe(0);
    expect(totals.savings).toBe(-400);
    expect(totals.savingsRate).toBe(0);
  });

  it("goes negative when expenses are higher than income", () => {
    const totals = calculateTotals([income(1000), expense(1500)]);

    expect(totals.savings).toBe(-500);
    expect(totals.savingsRate).toBe(-50);
  });

  it("copes with decimal amounts", () => {
    const totals = calculateTotals([income(100.5), expense(40.25)]);

    expect(totals.savings).toBeCloseTo(60.25, 2);
  });
});
