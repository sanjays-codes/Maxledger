import { describe, expect, it } from "vitest";
import {
  EMPTY_PROGRESS,
  completionPercent,
  countDone,
  markViewed,
  mergeProgress,
  sanitizeProgress,
  setCompleted
} from "./helpProgressMath";

const IDS = ["a", "b", "c", "d"];

describe("sanitizeProgress", () => {
  it("returns empty progress for anything that is not an object", () => {
    expect(sanitizeProgress(null, IDS)).toEqual(EMPTY_PROGRESS);
    expect(sanitizeProgress("text", IDS)).toEqual(EMPTY_PROGRESS);
    expect(sanitizeProgress(5, IDS)).toEqual(EMPTY_PROGRESS);
  });

  it("drops unknown ids, duplicates and wrong types", () => {
    const result = sanitizeProgress(
      { completed: ["a", "a", "zzz", 7], current: "b", recent: ["c", "gone"] },
      IDS
    );

    expect(result).toEqual({ completed: ["a"], current: "b", recent: ["c"] });
  });

  it("does not keep a finished tutorial as the current one", () => {
    expect(sanitizeProgress({ completed: ["a"], current: "a" }, IDS).current).toBeNull();
  });

  it("keeps at most three recent tutorials", () => {
    expect(sanitizeProgress({ recent: IDS }, IDS).recent).toHaveLength(3);
  });
});

describe("markViewed", () => {
  it("sets the current tutorial and puts it first in recent", () => {
    const first = markViewed(EMPTY_PROGRESS, "a");
    const second = markViewed(first, "b");

    expect(second.current).toBe("b");
    expect(second.recent).toEqual(["b", "a"]);
  });

  it("does not repeat a tutorial in recent", () => {
    const result = markViewed(markViewed(markViewed(EMPTY_PROGRESS, "a"), "b"), "a");

    expect(result.recent).toEqual(["a", "b"]);
  });

  it("does not make a finished tutorial current again", () => {
    const done = setCompleted(EMPTY_PROGRESS, "a", true);

    expect(markViewed(done, "a").current).toBeNull();
  });
});

describe("setCompleted", () => {
  it("completes a tutorial once and clears it as current", () => {
    const viewed = markViewed(EMPTY_PROGRESS, "a");
    const done = setCompleted(setCompleted(viewed, "a", true), "a", true);

    expect(done.completed).toEqual(["a"]);
    expect(done.current).toBeNull();
  });

  it("can undo a completion", () => {
    const done = setCompleted(EMPTY_PROGRESS, "a", true);

    expect(setCompleted(done, "a", false).completed).toEqual([]);
  });

  it("does not change the input", () => {
    const input = { completed: ["a"], current: null, recent: [] };

    setCompleted(input, "b", true);

    expect(input.completed).toEqual(["a"]);
  });
});

describe("completionPercent and countDone", () => {
  it("rounds to a whole number between 0 and 100", () => {
    expect(completionPercent(EMPTY_PROGRESS, 4)).toBe(0);
    expect(completionPercent({ ...EMPTY_PROGRESS, completed: ["a"] }, 3)).toBe(33);
    expect(completionPercent({ ...EMPTY_PROGRESS, completed: IDS }, 4)).toBe(100);
  });

  it("is zero when there are no tutorials", () => {
    expect(completionPercent(EMPTY_PROGRESS, 0)).toBe(0);
  });

  it("counts finished tutorials inside a group", () => {
    expect(countDone({ ...EMPTY_PROGRESS, completed: ["a", "c"] }, ["a", "b"])).toBe(1);
  });
});

describe("mergeProgress", () => {
  it("keeps both saved and live completions", () => {
    const loaded = { completed: ["a"], current: "b", recent: ["a"] };
    const live = { completed: ["c"], current: null, recent: ["c"] };
    const merged = mergeProgress(loaded, live);

    expect(merged.completed).toEqual(["a", "c"]);
    expect(merged.current).toBe("b");
    expect(merged.recent).toEqual(["c", "a"]);
  });
});
