import { describe, expect, it } from "vitest";
import type { Bucket, DayRow } from "./forecast";
import { balanceChangeRows, flowBarWidths } from "./forecastView";

const day = (date: string, balancePaise: number): DayRow =>
  ({
    date,
    inPaise: 0,
    outPaise: 0,
    balancePaise,
    balanceWithEstimatePaise: balancePaise - 100
  }) as DayRow;

const bucket = (incomePaise: number, expensePaise: number): Bucket =>
  ({
    label: "2026-12-01",
    granularity: "week",
    incomePaise,
    expensePaise,
    endBalancePaise: 0
  }) as Bucket;

describe("balanceChangeRows", () => {
  it("keeps the first day and only the days the balance moves", () => {
    const result = balanceChangeRows([
      day("2026-12-01", 1000),
      day("2026-12-02", 1000),
      day("2026-12-03", 1500),
      day("2026-12-04", 1500),
      day("2026-12-05", 900)
    ]);

    expect(result.rows.map(row => row.date)).toEqual(["2026-12-01", "2026-12-03", "2026-12-05"]);
    expect(result.hidden).toBe(0);
  });

  it("returns nothing for no rows", () => {
    expect(balanceChangeRows([])).toEqual({ rows: [], hidden: 0 });
  });

  it("cuts at the cap and reports how many were left out", () => {
    const rows = Array.from({ length: 10 }, (_, index) => day(`2026-12-${10 + index}`, index * 100));
    const result = balanceChangeRows(rows, 4);

    expect(result.rows).toHaveLength(4);
    expect(result.hidden).toBe(6);
  });
});

describe("flowBarWidths", () => {
  it("scales both bars to the largest amount", () => {
    const bars = flowBarWidths([bucket(1000, 500), bucket(250, 1000)]);

    expect(bars[0]).toEqual({ incomePct: 100, expensePct: 50 });
    expect(bars[1]).toEqual({ incomePct: 25, expensePct: 100 });
  });

  it("keeps tiny amounts visible and zero amounts empty", () => {
    const bars = flowBarWidths([bucket(100000, 1), bucket(0, 0)]);

    expect(bars[0].expensePct).toBe(3);
    expect(bars[1]).toEqual({ incomePct: 0, expensePct: 0 });
  });

  it("handles an empty list", () => {
    expect(flowBarWidths([])).toEqual([]);
  });
});
