import { describe, expect, it } from "vitest";
import { HELP_CATEGORIES, HELP_TUTORIALS } from "./helpContent";
import { findCategory, findTutorial, tutorialPosition, tutorialsInCategory } from "./helpNav";

describe("help content integrity", () => {
  it("has unique category ids", () => {
    const ids = HELP_CATEGORIES.map(category => category.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has unique, well-formed tutorial ids", () => {
    const ids = HELP_TUTORIALS.map(tutorial => tutorial.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(id => /^[a-z0-9-]+$/.test(id))).toBe(true);
  });

  it("puts every tutorial in a real category", () => {
    expect(HELP_TUTORIALS.every(tutorial => findCategory(tutorial.categoryId) !== undefined)).toBe(true);
  });

  it("gives every tutorial the required parts", () => {
    const complete = HELP_TUTORIALS.every(
      tutorial =>
        tutorial.title.trim() !== "" &&
        tutorial.whatItDoes.trim() !== "" &&
        tutorial.whyYouNeedIt.trim() !== "" &&
        tutorial.whereToFind.trim() !== "" &&
        tutorial.steps.length > 0
    );

    expect(complete).toBe(true);
  });
});

describe("help navigation", () => {
  it("finds categories and tutorials by id", () => {
    expect(findCategory("getting-started")?.title).toBe("Getting Started");
    expect(findTutorial("moving-around")?.categoryId).toBe("getting-started");
    expect(findTutorial("missing")).toBeUndefined();
  });

  it("lists tutorials per category", () => {
    expect(tutorialsInCategory("getting-started").length).toBeGreaterThan(0);
    expect(tutorialsInCategory("unknown")).toHaveLength(0);
  });

  it("reports position, previous and next", () => {
    const only = tutorialPosition("moving-around");

    expect(only?.index).toBe(1);
    expect(only?.total).toBe(tutorialsInCategory("getting-started").length);
    expect(only?.prev).toBeNull();
    expect(tutorialPosition("missing")).toBeNull();
  });
});
