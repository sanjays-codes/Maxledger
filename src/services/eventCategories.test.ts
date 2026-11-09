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
