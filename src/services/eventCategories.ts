import type { CashDistribution } from "../types";

/** Starter categories offered for a cash distribution event. */
export const PRESET_CATEGORIES = [
  "Wedding",
  "Corporate",
  "Party",
  "Concert",
  "Festival"
];

/** Value of the <select> option that reveals the custom-category input. */
export const CUSTOM_OPTION = "__custom__";

export const MAX_CATEGORY_LENGTH = 40;

const clean = (value: string) =>
  value.replace(/\s+/g, " ").trim().slice(0, MAX_CATEGORY_LENGTH);

/**
 * Presets first, then every custom category already used by an event, so a
 * category typed once is offered again without any extra storage.
 */
export function categoryOptions(events: CashDistribution[]): string[] {
  const seen = new Set(PRESET_CATEGORIES.map(name => name.toLowerCase()));
  const custom: string[] = [];

  for (const event of events) {
    const name = clean(event.category || "");
    if (!name || seen.has(name.toLowerCase())) continue;

    seen.add(name.toLowerCase());
    custom.push(name);
  }

  custom.sort((a, b) => a.localeCompare(b));

  return [...PRESET_CATEGORIES, ...custom];
}

/**
 * Turns the form state into the value to store. Returns undefined for "no
 * category". A typed name that matches a known one (ignoring case) reuses the
 * known spelling so "wedding" and "Wedding" do not become two categories.
 */
export function resolveCategory(
  selected: string,
  customText: string,
  known: string[]
): string | undefined {
  const raw = selected === CUSTOM_OPTION ? clean(customText) : clean(selected);
  if (!raw) return undefined;

  return known.find(name => name.toLowerCase() === raw.toLowerCase()) || raw;
}
