import { describe, expect, it } from "vitest";
import {
  buildCalendarEntries,
  categoriesOf,
  dayColours,
  filterEntries,
  groupByDate,
  monthGrid,
  NO_FILTERS,
  overdueEntries,
  upcomingEntries,
  weekDates,
  type CalendarInput
} from "./financialCalendar";
import { occurrenceTransactionId } from "./recurringModel";
import type { Budget, CashDistribution, PendingPayment, RecurringEntry, Transaction } from "../types";

const TODAY = "2026-06-15";

const tx = (over: Partial<Transaction> & Pick<Transaction, "type" | "amount" | "date">): Transaction => ({
  id: `t_${over.date}_${over.amount}_${over.type}`,
  title: "Item",
  category: "General",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const pending = (over: Partial<PendingPayment> = {}): PendingPayment => ({
  id: "p1",
  customerName: "Asha",
  expectedAmount: 10000,
  expectedDate: "2026-06-20",
  status: "pending",
  receipts: [],
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const recurring = (over: Partial<RecurringEntry> = {}): RecurringEntry => ({
  id: "r1",
  name: "Rent",
  type: "expense",
  amount: 5000,
  category: "Rent",
  frequency: "monthly",
  startDate: "2026-06-20",
  mode: "manual",
  status: "active",
  nextDueDate: "2026-06-20",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const event: CashDistribution = {
  id: "e1",
  eventName: "Wedding",
  eventAttendedDate: "2026-06-18",
  category: "Wedding",
  members: [
    {
      id: "m1",
      teamMemberId: "tm1",
      memberName: "Ravi",
      allocatedAmount: 3000,
      payments: [{ id: "pay1", amount: 1000, paidDate: "2026-06-19", createdAt: 1 }]
    }
  ],
  createdAt: 1,
  updatedAt: 1
};

const input = (over: Partial<CalendarInput> = {}): CalendarInput => ({
  transactions: [],
  pendingPayments: [],
  recurringEntries: [],
  cashDistributions: [],
  budgets: [],
  deletedTransactionIds: [],
  ...over
});

const june = { from: "2026-06-01", to: "2026-06-30", today: TODAY };

describe("month and week dates", () => {
  it("builds whole weeks that contain the month", () => {
    const grid = monthGrid("2026-06");

    expect(grid.length % 7).toBe(0);
    expect(grid[0]).toBe("2026-05-31"); // 1 Jun 2026 is a Monday
    expect(grid).toContain("2026-06-30");
    expect(monthGrid("2026-02").length).toBe(28); // 1 Feb 2026 is a Sunday and the month has 28 days: 4 weeks
  });

  it("can start the week on Monday", () => {
    expect(monthGrid("2026-06", 1)[0]).toBe("2026-06-01");
    expect(weekDates("2026-06-17", 1)[0]).toBe("2026-06-15");
  });
});

describe("buildCalendarEntries", () => {
  it("is empty with no data", () => {
    expect(buildCalendarEntries(input(), june)).toEqual([]);
  });

  it("shows recorded income and expenses in their own colours", () => {
    const entries = buildCalendarEntries(
      input({
        transactions: [
          tx({ type: "income", amount: 500, date: "2026-06-03" }),
          tx({ type: "expense", amount: 200.5, date: "2026-06-04" }),
          tx({ type: "expense", amount: 9, date: "2026-07-01" })
        ]
      }),
      june
    );

    expect(entries.map(item => [item.kind, item.amountPaise])).toEqual([
      ["income", 50_000],
      ["expense", 20_050]
    ]);
    expect(entries.every(item => item.recorded)).toBe(true);
  });

  it("splits pending payments into due (amber) and expected (blue), by remaining amount", () => {
    const entries = buildCalendarEntries(
      input({
        pendingPayments: [
          pending({ id: "future", expectedDate: "2026-06-20" }),
          pending({
            id: "late",
            expectedDate: "2026-06-10",
            receipts: [{ id: "x", amount: 4000, receivedDate: "2026-06-05", method: "Cash" }]
          }),
          pending({ id: "paid", receipts: [{ id: "y", amount: 10000, receivedDate: "2026-06-05", method: "Cash" }] }),
          pending({ id: "gone", status: "cancelled" }),
          pending({ id: "undated", expectedDate: "" })
        ]
      }),
      june
    );

    expect(entries.map(item => [item.ref.id, item.kind, item.amountPaise, item.overdue, item.recorded])).toEqual([
      ["late", "pending", 600_000, true, false],
      ["future", "expected", 1_000_000, false, false]
    ]);
  });

  it("shows unrecorded recurring occurrences once, and the recorded one as a transaction", () => {
    const entry = recurring();
    const done = tx({
      type: "expense",
      amount: 5000,
      date: "2026-06-20",
      id: occurrenceTransactionId(entry.id, "2026-06-20"),
      recurringId: entry.id,
      recurringDueDate: "2026-06-20"
    });

    const open = buildCalendarEntries(input({ recurringEntries: [entry] }), june);
    const handled = buildCalendarEntries(input({ transactions: [done], recurringEntries: [entry] }), june);

    expect(open.map(item => item.kind)).toEqual(["recurring_expense"]);
    expect(handled.map(item => item.kind)).toEqual(["expense"]);
  });

  it("ignores paused recurring entries and marks past unrecorded ones overdue", () => {
    expect(buildCalendarEntries(input({ recurringEntries: [recurring({ status: "paused" })] }), june)).toEqual([]);

    const late = buildCalendarEntries(
      input({ recurringEntries: [recurring({ startDate: "2026-06-10", nextDueDate: "2026-06-10" })] }),
      june
    );

    expect(late[0]).toMatchObject({ date: "2026-06-10", overdue: true });
  });

  it("puts budgets on the last day of their month with spending so far", () => {
    const budget: Budget = { id: "b1", category: "Food", amount: 1000, month: "2026-06" };
    const entries = buildCalendarEntries(
      input({
        budgets: [budget],
        transactions: [
          tx({ type: "expense", amount: 250, date: "2026-06-02", category: "Food" }),
          tx({ type: "expense", amount: 999, date: "2026-06-02", category: "Fuel" }),
          tx({ type: "expense", amount: 400, date: "2026-05-30", category: "Food" })
        ]
      }),
      june
    );
    const found = entries.find(item => item.kind === "budget");

    expect(found?.date).toBe("2026-06-30");
    expect(found?.detail).toMatch(/25%/);
  });

  it("shows events and team payments in purple", () => {
    const entries = buildCalendarEntries(input({ cashDistributions: [event] }), june);

    expect(entries.map(item => [item.kind, item.date, item.flow])).toEqual([
      ["event", "2026-06-18", "none"],
      ["team_payment", "2026-06-19", "expense"]
    ]);
    expect(entries[0].detail).toMatch(/still to pay/);
    expect(dayColours(entries)).toEqual(["purple"]);
  });
});

describe("filters", () => {
  const data = input({
    transactions: [
      tx({ type: "income", amount: 500, date: "2026-06-03", category: "Sales" }),
      tx({ type: "expense", amount: 100, date: "2026-06-03", category: "Food" })
    ],
    pendingPayments: [pending({ expectedDate: "2026-06-01" })],
    cashDistributions: [event]
  });
  const all = buildCalendarEntries(data, june);

  it("filters by income, expense, category, events and overdue", () => {
    expect(filterEntries(all, { ...NO_FILTERS, flow: "income" }).every(item => item.flow === "income")).toBe(true);
    expect(filterEntries(all, { ...NO_FILTERS, flow: "expense" }).map(item => item.kind)).toEqual([
      "expense",
      "team_payment"
    ]);
    expect(filterEntries(all, { ...NO_FILTERS, category: "Food" })).toHaveLength(1);
    expect(filterEntries(all, { ...NO_FILTERS, eventsOnly: true }).map(item => item.kind)).toEqual([
      "event",
      "team_payment"
    ]);
    expect(filterEntries(all, { ...NO_FILTERS, overdueOnly: true }).map(item => item.kind)).toEqual(["pending"]);
  });

  it("lists categories and groups by date", () => {
    expect(categoriesOf(all)).toEqual(["Food", "Pending payment", "Sales", "Wedding"]);
    expect(groupByDate(all).get("2026-06-03")).toHaveLength(2);
  });
});

describe("overdue and upcoming", () => {
  it("lists only money that should have moved already", () => {
    const data = input({
      pendingPayments: [
        pending({ id: "a", expectedDate: "2026-05-01" }),
        pending({ id: "b", expectedDate: "2026-06-20" })
      ],
      recurringEntries: [recurring({ startDate: "2026-06-01", nextDueDate: "2026-06-01" })],
      transactions: [tx({ type: "expense", amount: 1, date: "2026-06-01" })]
    });

    expect(overdueEntries(data, TODAY).map(item => item.ref.id)).toEqual(["a", "r1"]);
  });

  it("starts today and covers 30 days", () => {
    const data = input({
      transactions: [tx({ type: "income", amount: 1, date: "2026-06-14" })],
      pendingPayments: [pending({ expectedDate: "2026-07-14" }), pending({ id: "far", expectedDate: "2026-07-15" })]
    });

    expect(upcomingEntries(data, TODAY).map(item => item.ref.id)).toEqual(["p1"]);
  });
});
