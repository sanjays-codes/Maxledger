import type { CashDistribution, EventCategory } from "../types";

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

/* ---------- Saved category list ---------- */

const sameName = (a?: string, b?: string) =>
  clean(a || "").toLowerCase() === clean(b || "").toLowerCase();

function shortHash(value: string): string {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

/**
 * Id for a category created automatically (a starter category, or one found on
 * an existing event). The same name gives the same id on every device, so two
 * devices that both create it end up with one record after a sync.
 */
export function stableCategoryId(name: string): string {
  const slug = clean(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `event-category-${slug || shortHash(clean(name))}`;
}

/**
 * The saved category list. Until the list has been saved once it is the
 * starter categories. Every category already used by an event is included, so
 * existing events always have a category to show and filter by. A category the
 * user deleted (its id is in `deletedTransactionIds`) is not brought back.
 */
export function ensureEventCategories(data: {
  eventCategories?: EventCategory[];
  cashDistributions?: CashDistribution[];
  deletedTransactionIds?: string[];
}): EventCategory[] {
  const deleted = new Set(data.deletedTransactionIds || []);
  const saved = Array.isArray(data.eventCategories) ? data.eventCategories : null;
  const result: EventCategory[] = saved ? [...saved] : [];
  const known = new Set(result.map(item => clean(item.name).toLowerCase()));

  const add = (raw: string) => {
    const name = clean(raw);
    const key = name.toLowerCase();
    if (!name || known.has(key)) return;

    const id = stableCategoryId(name);
    if (deleted.has(id)) return;

    known.add(key);
    result.push({ id, name, createdAt: 0, updatedAt: 0 });
  };

  if (!saved) PRESET_CATEGORIES.forEach(add);
  for (const event of data.cashDistributions || []) add(event.category || "");

  return result;
}

/** Category names for a dropdown, A to Z. */
export function categoryNames(categories: EventCategory[]): string[] {
  return categories
    .map(item => item.name)
    .sort((a, b) => a.localeCompare(b));
}

/** How many events use each category (keys are lower case). */
export function countEventsByCategory(
  events: CashDistribution[]
): Map<string, number> {
  const counts = new Map<string, number>();

  for (const event of events) {
    const key = clean(event.category || "").toLowerCase();
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }

  return counts;
}

/** Whether an event belongs to the chosen category filter. */
export function matchesCategoryFilter(
  event: CashDistribution,
  filter: string
): boolean {
  if (filter === "all") return true;
  if (filter === NO_CATEGORY) return !clean(event.category || "");
  return sameName(event.category, filter);
}

/** Filter value that means "events without a category". */
export const NO_CATEGORY = "__none__";

/** Renames a category on every event that uses it. */
export function renameCategoryOnEvents(
  events: CashDistribution[],
  from: string,
  to: string,
  now: number
): CashDistribution[] {
  return events.map(event =>
    sameName(event.category, from)
      ? { ...event, category: to, updatedAt: now }
      : event
  );
}

/** Removes a category from every event that uses it. Events are kept. */
export function clearCategoryOnEvents(
  events: CashDistribution[],
  name: string,
  now: number
): CashDistribution[] {
  return events.map(event =>
    sameName(event.category, name)
      ? { ...event, category: undefined, updatedAt: now }
      : event
  );
}
