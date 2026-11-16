import { describe, expect, it } from "vitest";
import { findTutorial } from "./helpNav";
import { INTRO_TUTORIAL_ID, tutorialIdFromEvent } from "./helpLaunch";

describe("help launch", () => {
  it("starts the intro tour at a tutorial that exists", () => {
    expect(findTutorial(INTRO_TUTORIAL_ID)).toBeDefined();
  });

  it("reads the tutorial id from an event", () => {
    const event = { detail: { tutorialId: "add-income" } } as unknown as Event;

    expect(tutorialIdFromEvent(event)).toBe("add-income");
  });

  it("ignores events without a usable id", () => {
    expect(tutorialIdFromEvent({} as Event)).toBeUndefined();
    expect(
      tutorialIdFromEvent({ detail: { tutorialId: 5 } } as unknown as Event)
    ).toBeUndefined();
  });
});
