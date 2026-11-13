import { describe, expect, it } from "vitest";
import type { CashDistribution } from "../types";
import {
  categoryOptions,
  CUSTOM_OPTION,
  MAX_CATEGORY_LENGTH,
  PRESET_CATEGORIES,
  resolveCategory
} from "./eventCategories";

const event = (category?: string): CashDistribution => ({
  id: Math.random().toString(),
  eventName: "E",
  eventAttendedDate: "2026-01-01",
  category,
  members: [],
  createdAt: 1,
  updatedAt: 1
});

describe("categoryOptions", () => {
  it("lists presets then unique custom categories", () => {
    const options = categoryOptions([
      event("Gala"),
      event("gala"),
      event("wedding"),
      event("Auction"),
      event()
    ]);

    expect(options).toEqual([...PRESET_CATEGORIES, "Auction", "Gala"]);
  });
});

describe("resolveCategory", () => {
  const known = categoryOptions([event("Gala")]);

  it("returns undefined for no selection or a blank custom name", () => {
    expect(resolveCategory("", "", known)).toBeUndefined();
    expect(resolveCategory(CUSTOM_OPTION, "   ", known)).toBeUndefined();
  });

  it("keeps a preset as chosen", () => {
    expect(resolveCategory("Wedding", "ignored", known)).toBe("Wedding");
  });

  it("stores a new custom name, tidying spaces", () => {
    expect(resolveCategory(CUSTOM_OPTION, "  Product   launch ", known)).toBe(
      "Product launch"
    );
  });

  it("reuses the known spelling regardless of case", () => {
    expect(resolveCategory(CUSTOM_OPTION, "gala", known)).toBe("Gala");
    expect(resolveCategory(CUSTOM_OPTION, "WEDDING", known)).toBe("Wedding");
  });

  it("caps the length", () => {
    const long = "x".repeat(MAX_CATEGORY_LENGTH + 20);
    expect(resolveCategory(CUSTOM_OPTION, long, known)).toHaveLength(
      MAX_CATEGORY_LENGTH
    );
  });
});

import {
  categoryNames,
  clearCategoryOnEvents,
  countEventsByCategory,
  ensureEventCategories,
  matchesCategoryFilter,
  NO_CATEGORY,
  renameCategoryOnEvents,
  stableCategoryId,
} from "./eventCategories";

const ev = (id: string, category?: string) =>
  ({ id, eventName: id, category, members: [], updatedAt: 1 }) as never;

describe("saved category list", () => {
  it("seeds the starter categories and the ones events use", () => {
    const list = ensureEventCategories({ cashDistributions: [ev("a", "Birthday")] });
    expect(list.map(c => c.name)).toEqual([
      "Wedding", "Corporate", "Party", "Concert", "Festival", "Birthday",
    ]);
  });

  it("does not bring back a deleted category", () => {
    const list = ensureEventCategories({
      eventCategories: [],
      deletedTransactionIds: [stableCategoryId("Wedding")],
      cashDistributions: [],
    });
    expect(list).toEqual([]);
  });

  it("gives the same id for the same name", () => {
    expect(stableCategoryId("Night Club")).toBe(stableCategoryId(" night  club "));
  });

  it("renames, clears, counts and filters", () => {
    const events = [ev("a", "Party"), ev("b", "party"), ev("c")];
    expect(countEventsByCategory(events).get("party")).toBe(2);
    expect(renameCategoryOnEvents(events, "Party", "Gala", 5)[1].category).toBe("Gala");
    expect(clearCategoryOnEvents(events, "Party", 5)[0].category).toBeUndefined();
    expect(matchesCategoryFilter(events[2], NO_CATEGORY)).toBe(true);
    expect(matchesCategoryFilter(events[0], "PARTY")).toBe(true);
    expect(matchesCategoryFilter(events[0], "all")).toBe(true);
  });

  it("sorts category names A to Z", () => {
    const names = categoryNames([
      { id: "1", name: "Wedding", createdAt: 0, updatedAt: 0 },
      { id: "2", name: "Auction", createdAt: 0, updatedAt: 0 },
      { id: "3", name: "Party", createdAt: 0, updatedAt: 0 },
    ]);
    expect(names).toEqual(["Auction", "Party", "Wedding"]);
  });

  it("falls back to a stable hash id when the name has no letters or digits", () => {
    const id = stableCategoryId("!!!");
    expect(id).toMatch(/^event-category-[0-9a-z]+$/);
    expect(stableCategoryId(" !!! ")).toBe(id);
    expect(stableCategoryId("???")).not.toBe(id);
  });
});
