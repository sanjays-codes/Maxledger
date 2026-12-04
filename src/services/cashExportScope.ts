import type { CashDistribution } from "../types";
import { matchesCategoryFilter, NO_CATEGORY } from "./eventCategories";
import { eventsInRange, type PeriodRange } from "./periodRange";

export type ExportScopeMode = "all" | "category" | "member";

export interface ExportScope {
  mode: ExportScopeMode;
  /** Category name, or NO_CATEGORY for events without one. Used when mode is "category". */
  category: string;
  /** Several categories (or NO_CATEGORY). When set and not empty it replaces `category`. */
  categories?: string[];
  /** Team member id. Used when mode is "member". */
  memberId: string;
  /** Used for the label when the member is no longer in the team list. */
  memberName?: string;
}

export interface ScopedExport {
  events: CashDistribution[];
  /** Short text used in the report heading and the file name. */
  label: string;
}

/**
 * Picks the events to export. For a team member, each event keeps only that
 * member's row so the report shows what that person was allocated and paid,
 * not the whole crew.
 */
export function scopeEvents(
  events: CashDistribution[],
  scope: ExportScope
): ScopedExport {
  if (scope.mode === "category") {
    const names = scope.categories?.length ? scope.categories : [scope.category];
    const picked = events.filter(event =>
      names.some(name => matchesCategoryFilter(event, name))
    );
    const show = (name: string) =>
      name === NO_CATEGORY ? "No category" : name || "None";

    if (names.length === 1) {
      const name = names[0];
      return {
        events: picked,
        label:
          name === NO_CATEGORY ? "No category" : `Category - ${name || "None"}`
      };
    }

    return {
      events: picked,
      label:
        names.length <= 2
          ? `Categories - ${names.map(show).join(", ")}`
          : `${names.length} categories`
    };
  }

  if (scope.mode === "member") {
    const picked = events
      .filter(event =>
        event.members.some(member => member.teamMemberId === scope.memberId)
      )
      .map(event => ({
        ...event,
        members: event.members.filter(
          member => member.teamMemberId === scope.memberId
        )
      }));

    const name =
      scope.memberName ||
      picked[0]?.members[0]?.memberName ||
      "Team member";

    return { events: picked, label: `Member - ${name}` };
  }

  return { events, label: "All events" };
}

/**
 * Picks events for an export that can combine a period (day, month, year or
 * custom range) with a scope (everything, one category or one team member).
 * Pass `period` as null for "all time". The label joins both parts, for
 * example "March 2026 · Category - Wedding".
 */
export function scopeEventsInPeriod(
  events: CashDistribution[],
  scope: ExportScope,
  period: PeriodRange | null
): ScopedExport {
  const inPeriod = period ? eventsInRange(events, period) : events;
  const scoped = scopeEvents(inPeriod, scope);

  if (!period) return scoped;

  return {
    events: scoped.events,
    label:
      scope.mode === "all" ? period.label : `${period.label} · ${scoped.label}`
  };
}
