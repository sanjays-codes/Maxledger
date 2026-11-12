import type { CashDistribution } from "../types";
import { matchesCategoryFilter, NO_CATEGORY } from "./eventCategories";

export type ExportScopeMode = "all" | "category" | "member";

export interface ExportScope {
  mode: ExportScopeMode;
  /** Category name, or NO_CATEGORY for events without one. Used when mode is "category". */
  category: string;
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
    const name = scope.category;
    const picked = events.filter(event => matchesCategoryFilter(event, name));

    return {
      events: picked,
      label:
        name === NO_CATEGORY ? "No category" : `Category - ${name || "None"}`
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
