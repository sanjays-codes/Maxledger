import { describe, expect, it } from "vitest";
import { countUpValue, COUNT_FIRST_MS, COUNT_UPDATE_MS, EXIT_MS, FLIP_MS } from "./motionTimings";

describe("countUpValue", () => {
  it("starts at the start value and ends exactly on the target", () => {
    expect(countUpValue(0, 123456, 0)).toBe(0);
    expect(countUpValue(0, 123456.78, 1)).toBe(123456.78);
    expect(countUpValue(500, 120, 1)).toBe(120);
  });

  it("never passes the target on the way up", () => {
    for (let t = 0; t < 1; t += 0.05) {
      const value = countUpValue(0, 1000, t);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1000);
    }
  });

  it("never passes the target on the way down, and handles negatives", () => {
    for (let t = 0; t < 1; t += 0.05) {
      const down = countUpValue(1000, -250, t);
      expect(down).toBeLessThanOrEqual(1000);
      expect(down).toBeGreaterThanOrEqual(-250);
    }
  });

  it("only moves one way", () => {
    let last = -Infinity;
    for (let t = 0; t <= 1; t += 0.05) {
      const value = countUpValue(0, 5000, t);
      expect(value).toBeGreaterThanOrEqual(last);
      last = value;
    }
  });

  it("treats t below 0 as the start", () => {
    expect(countUpValue(10, 90, -1)).toBe(10);
  });
});

describe("timings", () => {
  it("stay inside the 120 to 320 ms rule for updates and reorders", () => {
    expect(COUNT_UPDATE_MS).toBeLessThanOrEqual(320);
    expect(FLIP_MS).toBeGreaterThanOrEqual(120);
    expect(FLIP_MS).toBeLessThanOrEqual(320);
    expect(COUNT_FIRST_MS).toBeGreaterThan(COUNT_UPDATE_MS);
  });
});

describe("exit timing", () => {
  it("closes faster than rows slide", () => {
    expect(EXIT_MS).toBeLessThan(FLIP_MS);
  });
});
