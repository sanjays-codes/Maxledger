import { HELP_CATEGORIES, HELP_TUTORIALS } from "./helpContent";
import type { HelpCategory, HelpTutorial } from "./helpTypes";

function tokens(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

function categoryTitle(categories: HelpCategory[], id: string): string {
  return categories.find(category => category.id === id)?.title ?? "";
}

/**
 * Tutorials that contain every word of the query. Title matches rank first,
 * then summary and section name, then the rest of the text.
 */
export function searchTutorials(
  query: string,
  tutorials: HelpTutorial[] = HELP_TUTORIALS,
  categories: HelpCategory[] = HELP_CATEGORIES
): HelpTutorial[] {
  const words = tokens(query);

  if (words.length === 0) return [];

  const scored: { tutorial: HelpTutorial; score: number }[] = [];

  for (const tutorial of tutorials) {
    const title = tutorial.title.toLowerCase();
    const summary = tutorial.summary.toLowerCase();
    const section = categoryTitle(categories, tutorial.categoryId).toLowerCase();
    const body = [
      tutorial.whatItDoes,
      tutorial.whyYouNeedIt,
      tutorial.whereToFind,
      ...tutorial.steps,
      tutorial.example ?? "",
      ...(tutorial.notes ?? [])
    ]
      .join(" ")
      .toLowerCase();

    let score = 0;
    let matchesAll = true;

    for (const word of words) {
      if (title.includes(word)) score += 3;
      else if (summary.includes(word) || section.includes(word)) score += 2;
      else if (body.includes(word)) score += 1;
      else {
        matchesAll = false;
        break;
      }
    }

    if (matchesAll) scored.push({ tutorial, score });
  }

  // Array.sort is stable, so equal scores keep their original order.
  return scored.sort((a, b) => b.score - a.score).map(item => item.tutorial);
}

/** Sections whose name or description contains every word of the query. */
export function searchCategories(
  query: string,
  categories: HelpCategory[] = HELP_CATEGORIES
): HelpCategory[] {
  const words = tokens(query);

  if (words.length === 0) return [];

  return categories.filter(category => {
    const text = `${category.title} ${category.summary}`.toLowerCase();

    return words.every(word => text.includes(word));
  });
}
