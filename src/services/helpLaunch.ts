/**
 * A tiny, dependency-free way for any screen (for example the welcome screen)
 * to ask the app to open the Help Center, optionally at one tutorial.
 * Nothing is stored, so it cannot touch financial or account data.
 */
export const HELP_OPEN_EVENT = "maxledger:open-help";

/** The first lesson of Getting Started. The intro tour begins here. */
export const INTRO_TUTORIAL_ID = "moving-around";

export interface HelpOpenDetail {
  tutorialId?: string;
}

export function requestHelp(tutorialId?: string): void {
  window.dispatchEvent(
    new CustomEvent<HelpOpenDetail>(HELP_OPEN_EVENT, { detail: { tutorialId } })
  );
}

/** Reads the tutorial id from an open-help event, ignoring anything malformed. */
export function tutorialIdFromEvent(event: Event): string | undefined {
  const detail = (event as CustomEvent<HelpOpenDetail>).detail;

  return typeof detail?.tutorialId === "string" ? detail.tutorialId : undefined;
}
