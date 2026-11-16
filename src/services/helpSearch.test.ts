import { describe, expect, it } from "vitest";
import { searchCategories, searchTutorials } from "./helpSearch";
import type { HelpCategory, HelpTutorial } from "./helpTypes";

const categories: HelpCategory[] = [
  { id: "a", title: "Budgets", summary: "Monthly limits.", icon: "budgets" },
  { id: "b", title: "Backups", summary: "Keep data safe.", icon: "security" }
];

function tutorial(id: string, categoryId: string, title: string, body: string): HelpTutorial {
  return {
    id,
    categoryId,
    title,
    summary: "Summary text.",
    whatItDoes: body,
    whyYouNeedIt: "Reason.",
    whereToFind: "Somewhere.",
    steps: ["Do the thing."]
  };
}

const tutorials: HelpTutorial[] = [
  tutorial("one", "a", "Create a budget", "Set a monthly amount."),
  tutorial("two", "b", "Restore a backup", "Mentions a budget in the body."),
  tutorial("three", "b", "Make a backup", "Saves a file.")
];

describe("searchTutorials", () => {
  it("returns nothing for an empty or blank query", () => {
    expect(searchTutorials("", tutorials, categories)).toHaveLength(0);
    expect(searchTutorials("   ", tutorials, categories)).toHaveLength(0);
  });

  it("ignores case", () => {
    expect(searchTutorials("BACKUP", tutorials, categories)).toHaveLength(2);
  });

  it("requires every word to match", () => {
    expect(searchTutorials("restore backup", tutorials, categories).map(item => item.id)).toEqual(["two"]);
    expect(searchTutorials("restore zebra", tutorials, categories)).toHaveLength(0);
  });

  it("ranks title matches above body matches", () => {
    expect(searchTutorials("budget", tutorials, categories).map(item => item.id)).toEqual(["one", "two"]);
  });

  it("matches the section name", () => {
    expect(searchTutorials("budgets", tutorials, categories).map(item => item.id)).toContain("one");
  });
});

describe("searchCategories", () => {
  it("finds sections by name or description", () => {
    expect(searchCategories("budg", categories).map(item => item.id)).toEqual(["a"]);
    expect(searchCategories("safe", categories).map(item => item.id)).toEqual(["b"]);
    expect(searchCategories("", categories)).toHaveLength(0);
  });
});
