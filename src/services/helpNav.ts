import { HELP_CATEGORIES, HELP_TUTORIALS } from "./helpContent";
import type { HelpCategory, HelpTutorial } from "./helpTypes";

export function findCategory(id: string): HelpCategory | undefined {
  return HELP_CATEGORIES.find(category => category.id === id);
}

export function findTutorial(id: string): HelpTutorial | undefined {
  return HELP_TUTORIALS.find(tutorial => tutorial.id === id);
}

export function tutorialsInCategory(categoryId: string): HelpTutorial[] {
  return HELP_TUTORIALS.filter(tutorial => tutorial.categoryId === categoryId);
}

export interface TutorialPosition {
  /** 1-based position inside its category. */
  index: number;
  total: number;
  prev: HelpTutorial | null;
  next: HelpTutorial | null;
}

/** Where a tutorial sits among the others in its category, for Previous and Next. */
export function tutorialPosition(tutorialId: string): TutorialPosition | null {
  const tutorial = findTutorial(tutorialId);

  if (!tutorial) return null;

  const siblings = tutorialsInCategory(tutorial.categoryId);
  const at = siblings.findIndex(item => item.id === tutorialId);

  return {
    index: at + 1,
    total: siblings.length,
    prev: at > 0 ? siblings[at - 1] : null,
    next: at < siblings.length - 1 ? siblings[at + 1] : null
  };
}
