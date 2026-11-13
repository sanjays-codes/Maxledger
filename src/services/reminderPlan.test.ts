import { describe, expect, it } from "vitest";
import type { PendingPayment } from "../types";
import {
  DIGEST_ID,
  MAX_REMINDERS,
  buildReminderPlan,
  reminderId
} from "./reminderPlan";

// "Now" is 12 Nov 2026, 8:00 AM on the phone's clock.
const MORNING = new Date(2026, 10, 12, 8, 0, 0);
const AFTERNOON = new Date(2026, 10, 12, 15, 0, 0);

function payment(overrides: Partial<PendingPayment> = {}): PendingPayment {
  return {
    id: "p1",
    customerName: "Asha",
    expectedAmount: 5000,
    expectedDate: "2026-11-12",
    status: "pending",
    receipts: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  };
}

describe("buildReminderPlan", () => {
  it("reminds on the due date and the morning after", () => {
    const plan = buildReminderPlan([payment({ expectedDate: "2026-11-15" })], MORNING);

    expect(plan.map(item => item.kind)).toEqual(["due", "overdue"]);
    expect(plan[0].at).toEqual(new Date(2026, 10, 15, 9, 0, 0));
    expect(plan[1].at).toEqual(new Date(2026, 10, 16, 9, 0, 0));
    expect(plan[0].body).toContain("Asha");
    expect(plan[0].body).toContain("₹5,000");
  });

  it("skips today's reminder once 9 AM has passed, but keeps tomorrow's overdue one", () => {
    const plan = buildReminderPlan([payment({ expectedDate: "2026-11-12" })], AFTERNOON);

    expect(plan.map(item => item.kind)).toEqual(["overdue"]);
    expect(plan[0].at).toEqual(new Date(2026, 10, 13, 9, 0, 0));
  });

  it("still reminds today when it is before 9 AM", () => {
    const plan = buildReminderPlan([payment({ expectedDate: "2026-11-12" })], MORNING);

    expect(plan.map(item => item.kind)).toEqual(["due", "overdue"]);
    expect(plan[0].at).toEqual(new Date(2026, 10, 12, 9, 0, 0));
  });

  it("groups payments that are already late into one digest, not one each", () => {
    const plan = buildReminderPlan(
      [
        payment({ id: "a", customerName: "Asha", expectedDate: "2026-11-01" }),
        payment({ id: "b", customerName: "Ravi", expectedDate: "2026-11-05", expectedAmount: 2500 }),
        payment({ id: "c", customerName: "Meera", expectedDate: "2026-11-08", expectedAmount: 1000 })
      ],
      AFTERNOON
    );

    expect(plan).toHaveLength(1);
    expect(plan[0].kind).toBe("digest");
    expect(plan[0].id).toBe(DIGEST_ID);
    expect(plan[0].title).toBe("3 overdue payments");
    expect(plan[0].body).toContain("₹8,500");
    expect(plan[0].body).toContain("Asha, Ravi and 1 more");
    // After 9 AM, so the digest waits for tomorrow morning.
    expect(plan[0].at).toEqual(new Date(2026, 10, 13, 9, 0, 0));
  });

  it("sends the digest this morning when it is before 9 AM", () => {
    const plan = buildReminderPlan([payment({ expectedDate: "2026-11-01" })], MORNING);

    expect(plan[0].kind).toBe("digest");
    expect(plan[0].title).toBe("1 overdue payment");
    expect(plan[0].at).toEqual(new Date(2026, 10, 12, 9, 0, 0));
  });

  it("leaves out paid, cancelled and undated payments", () => {
    const plan = buildReminderPlan(
      [
        payment({
          id: "paid",
          receipts: [{ id: "r", amount: 5000, receivedDate: "2026-11-10", method: "UPI" }]
        }),
        payment({ id: "cancelled", status: "cancelled" }),
        payment({ id: "undated", expectedDate: "" }),
        payment({ id: "bad", expectedDate: "2026-02-31" })
      ],
      MORNING
    );

    expect(plan).toEqual([]);
  });

  it("uses the amount still owed on a part-paid payment", () => {
    const plan = buildReminderPlan(
      [
        payment({
          expectedDate: "2026-11-20",
          receipts: [{ id: "r", amount: 1500, receivedDate: "2026-11-10", method: "Cash" }]
        })
      ],
      MORNING
    );

    expect(plan[0].body).toContain("₹3,500");
  });

  it("treats a part-paid payment past its date as late", () => {
    const plan = buildReminderPlan(
      [
        payment({
          expectedDate: "2026-11-01",
          receipts: [{ id: "r", amount: 1500, receivedDate: "2026-11-10", method: "Cash" }]
        })
      ],
      MORNING
    );

    expect(plan[0].kind).toBe("digest");
    expect(plan[0].body).toContain("₹3,500");
  });

  it("is ordered by time and capped", () => {
    const many = Array.from({ length: 60 }, (_, index) =>
      payment({
        id: `p${index}`,
        expectedDate: `2027-0${(index % 9) + 1}-1${index % 9}`
      })
    );

    const plan = buildReminderPlan(many, MORNING);

    expect(plan).toHaveLength(MAX_REMINDERS);

    for (let index = 1; index < plan.length; index += 1) {
      expect(plan[index].at.getTime()).toBeGreaterThanOrEqual(plan[index - 1].at.getTime());
    }
  });

  it("returns nothing when there are no payments", () => {
    expect(buildReminderPlan([], MORNING)).toEqual([]);
  });
});

describe("reminderId", () => {
  it("is stable and differs by payment and kind", () => {
    expect(reminderId("p1", "due")).toBe(reminderId("p1", "due"));
    expect(reminderId("p1", "due")).not.toBe(reminderId("p1", "overdue"));
    expect(reminderId("p1", "due")).not.toBe(reminderId("p2", "due"));
  });

  it("fits a 32-bit signed integer and never uses the digest id", () => {
    for (let index = 0; index < 500; index += 1) {
      for (const kind of ["due", "overdue"] as const) {
        const id = reminderId(`payment-${index}`, kind);

        expect(Number.isInteger(id)).toBe(true);
        expect(id).toBeGreaterThan(1);
        expect(id).toBeLessThan(2 ** 31);
      }
    }
  });
});
