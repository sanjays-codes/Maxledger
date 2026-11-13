import { describe, expect, it } from "vitest";
import { fromPaise, round2, subMoney, sumMoney, toPaise } from "./money";

describe("toPaise", () => {
  it("turns rupees into whole paise", () => {
    expect(toPaise(125.5)).toBe(12550);
    expect(toPaise(0.07)).toBe(7);
    expect(toPaise(1000)).toBe(100000);
  });

  it("rounds half a paisa up, as it is written", () => {
    expect(toPaise(1.005)).toBe(101);
    expect(toPaise(2.675)).toBe(268);
  });

  it("treats values that are not finite numbers as zero", () => {
    expect(toPaise(NaN)).toBe(0);
    expect(toPaise(Infinity)).toBe(0);
    expect(toPaise(undefined)).toBe(0);
    expect(toPaise("abc")).toBe(0);
  });

  it("reads numbers typed as text", () => {
    expect(toPaise("12.34")).toBe(1234);
  });

  it("rounds negatives the same way as positives", () => {
    expect(toPaise(-1.005)).toBe(-101);
    expect(toPaise(-250.75)).toBe(-25075);
  });
});

describe("sumMoney", () => {
  it("does not drift the way plain addition does", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
  });

  it("stays exact over many small amounts", () => {
    expect(sumMoney(Array.from({ length: 1000 }, () => 0.1))).toBe(100);
  });

  it("returns 0 for an empty list", () => {
    expect(sumMoney([])).toBe(0);
  });

  it("ignores missing amounts", () => {
    expect(sumMoney([10, undefined, null, 5.5])).toBe(15.5);
  });

  it("handles large ledgers without losing paise", () => {
    expect(sumMoney([999999999.99, 0.01])).toBe(1000000000);
  });
});

describe("subMoney", () => {
  it("subtracts exactly", () => {
    expect(subMoney(0.3, 0.1)).toBe(0.2);
    expect(subMoney(1000, 999.99)).toBe(0.01);
  });

  it("can go negative", () => {
    expect(subMoney(100, 250.25)).toBe(-150.25);
  });
});

describe("round2 and fromPaise", () => {
  it("rounds to the nearest paisa", () => {
    expect(round2(10.004)).toBe(10);
    expect(round2(10.006)).toBe(10.01);
  });

  it("converts paise back to rupees", () => {
    expect(fromPaise(12550)).toBe(125.5);
  });
});
