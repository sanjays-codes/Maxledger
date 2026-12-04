import { describe, expect, it } from "vitest";
import type { CashDistribution } from "../types";
import { scopeEvents, scopeEventsInPeriod } from "./cashExportScope";
import { computePeriodRange } from "./periodRange";
import { NO_CATEGORY } from "./eventCategories";

const member = (teamMemberId: string, memberName: string, amount: number) => ({
  id: `m-${teamMemberId}`,
  teamMemberId,
  memberName,
  allocatedAmount: amount,
  payments: []
});

const event = (
  id: string,
  category: string | undefined,
  members: ReturnType<typeof member>[]
): CashDistribution => ({
  id,
  eventName: `Event ${id}`,
  eventAttendedDate: "2026-01-01",
  category,
  members,
  createdAt: 1,
  updatedAt: 1
});

const events = [
  event("1", "Wedding", [member("a", "Asha", 100), member("b", "Ravi", 200)]),
  event("2", "wedding", [member("a", "Asha", 50)]),
  event("3", "Party", [member("b", "Ravi", 70)]),
  event("4", undefined, [member("a", "Asha", 10)])
];

describe("scopeEvents", () => {
  it("returns everything for all", () => {
    const result = scopeEvents(events, { mode: "all", category: "", memberId: "" });
    expect(result.events).toHaveLength(4);
    expect(result.label).toBe("All events");
  });

  it("filters by category ignoring case", () => {
    const result = scopeEvents(events, {
      mode: "category",
      category: "Wedding",
      memberId: ""
    });
    expect(result.events.map(item => item.id)).toEqual(["1", "2"]);
    expect(result.label).toBe("Category - Wedding");
  });

  it("combines several categories", () => {
    const result = scopeEvents(events, {
      mode: "category",
      category: "",
      categories: ["Wedding", "Party", NO_CATEGORY],
      memberId: ""
    });
    expect(result.events.map(item => item.id)).toEqual(["1", "2", "3", "4"]);
    expect(result.label).toBe("3 categories");

    const two = scopeEvents(events, {
      mode: "category",
      category: "",
      categories: ["Wedding", "Party"],
      memberId: ""
    });
    expect(two.events.map(item => item.id)).toEqual(["1", "2", "3"]);
    expect(two.label).toBe("Categories - Wedding, Party");
  });

  it("filters events without a category", () => {
    const result = scopeEvents(events, {
      mode: "category",
      category: NO_CATEGORY,
      memberId: ""
    });
    expect(result.events.map(item => item.id)).toEqual(["4"]);
    expect(result.label).toBe("No category");
  });

  it("keeps only the chosen member's rows", () => {
    const result = scopeEvents(events, {
      mode: "member",
      category: "",
      memberId: "b"
    });
    expect(result.events.map(item => item.id)).toEqual(["1", "3"]);
    expect(result.events[0].members).toHaveLength(1);
    expect(result.events[0].members[0].memberName).toBe("Ravi");
    expect(result.label).toBe("Member - Ravi");
    // The original data is not changed.
    expect(events[0].members).toHaveLength(2);
  });

  it("returns nothing for a member with no events", () => {
    const result = scopeEvents(events, {
      mode: "member",
      category: "",
      memberId: "zzz"
    });
    expect(result.events).toHaveLength(0);
  });
});

describe("scopeEventsInPeriod", () => {
  const dated = [
    { ...event("1", "Wedding", [member("a", "Asha", 100), member("b", "Ravi", 200)]), eventAttendedDate: "2026-03-05" },
    { ...event("2", "Wedding", [member("a", "Asha", 50)]), eventAttendedDate: "2026-04-10" },
    { ...event("3", "Party", [member("b", "Ravi", 70)]), eventAttendedDate: "2026-03-20" }
  ];

  const march = computePeriodRange("monthly", {
    day: "",
    month: "2026-03",
    year: "",
    from: "",
    to: ""
  });

  it("keeps everything for all time", () => {
    const result = scopeEventsInPeriod(dated, { mode: "all", category: "", memberId: "" }, null);
    expect(result.events).toHaveLength(3);
    expect(result.label).toBe("All events");
  });

  it("limits to the period when the scope is all", () => {
    const result = scopeEventsInPeriod(dated, { mode: "all", category: "", memberId: "" }, march);
    expect(result.events.map(item => item.id)).toEqual(["1", "3"]);
    expect(result.label).toBe(march.label);
  });

  it("combines a period with a category", () => {
    const result = scopeEventsInPeriod(
      dated,
      { mode: "category", category: "Wedding", memberId: "" },
      march
    );
    expect(result.events.map(item => item.id)).toEqual(["1"]);
    expect(result.label).toBe(`${march.label} · Category - Wedding`);
  });

  it("combines a period with one team member", () => {
    const result = scopeEventsInPeriod(
      dated,
      { mode: "member", category: "", memberId: "b" },
      march
    );
    expect(result.events.map(item => item.id)).toEqual(["1", "3"]);
    expect(result.events[0].members).toHaveLength(1);
    expect(result.label).toBe(`${march.label} · Member - Ravi`);
  });

  it("returns nothing for an invalid period", () => {
    const bad = computePeriodRange("custom", { day: "", month: "", year: "", from: "2026-05-01", to: "2026-04-01" });
    expect(scopeEventsInPeriod(dated, { mode: "all", category: "", memberId: "" }, bad).events).toHaveLength(0);
  });
});
