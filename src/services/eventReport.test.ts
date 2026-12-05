import { describe, expect, it } from "vitest";
import {
  buildEventReport,
  buildEventReportHtml,
  eventExpenseCategoryOptions,
  ensureExpenseCategory,
  eventReportSheets,
  reportProfit
} from "./eventReport";
import { eventProfit } from "./eventProfit";
import { createWriter } from "./pdfDocuments";
import type { PdfSurface } from "./pdfSurface";
import { drawEventReport } from "./eventReport";
import type { CashDistribution, PendingPayment, Transaction } from "../types";

const event: CashDistribution = {
  id: "e1",
  eventName: "Wedding <A&B>",
  eventAttendedDate: "2026-11-20",
  members: [
    {
      id: "m1",
      teamMemberId: "tm1",
      memberName: "Ravi",
      allocatedAmount: 3000,
      payments: [
        {
          id: "p1",
          amount: 1000.5,
          paidDate: "2026-11-21",
          referenceNote: "UPI",
          createdAt: 1
        }
      ]
    },
    {
      id: "m2",
      teamMemberId: "tm2",
      memberName: "Sam",
      allocatedAmount: 2000,
      payments: []
    }
  ],
  createdAt: 1,
  updatedAt: 1
};

const customer = (over: Partial<PendingPayment>): PendingPayment => ({
  id: "c1",
  customerName: "Asha",
  expectedAmount: 10000,
  expectedDate: "2026-11-25",
  distributionId: "e1",
  status: "partially_paid",
  receipts: [{ id: "r1", amount: 6000.25, receivedDate: "2026-11-22", method: "UPI" }],
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const expense = (over: Partial<Transaction>): Transaction => ({
  id: "x1",
  title: "Hall",
  amount: 1500.1,
  category: "Venue",
  type: "expense",
  date: "2026-11-19",
  distributionId: "e1",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const TODAY = "2026-12-05";

describe("event report", () => {
  const payments = [
    customer({}),
    customer({ id: "c2", customerName: "Other event", distributionId: "e2" }),
    customer({ id: "c3", customerName: "Gone", status: "cancelled", receipts: [] })
  ];
  const transactions = [
    expense({}),
    expense({ id: "x2", distributionId: "e2", amount: 99999 })
  ];
  const report = buildEventReport(event, payments, transactions, TODAY);

  it("matches the profit engine and counts nothing twice", () => {
    expect(report.profit).toEqual(eventProfit(event, payments, transactions));
    expect(report.profit.revenue).toBe(6000.25);
    expect(report.profit.teamPaid).toBe(1000.5);
    expect(report.profit.otherExpenses).toBe(1500.1);
    expect(reportProfit(report)).toBe(3499.65);
    expect(report.expenses).toHaveLength(1);
  });

  it("keeps unpaid amounts apart from profit", () => {
    expect(report.profit.outstanding).toBe(3999.75);
    expect(report.profit.teamUnpaid).toBe(3999.5);
    expect(report.team.map(item => item.remaining)).toEqual([1999.5, 2000]);
  });

  it("lists history and cancelled payments with zero expected", () => {
    expect(report.receipts).toHaveLength(1);
    expect(report.teamPayments).toEqual([
      { member: "Ravi", date: "2026-11-21", amount: 1000.5, reference: "UPI" }
    ]);
    expect(report.customers.find(item => item.name === "Gone")?.expected).toBe(0);
  });

  it("builds all sheets, with the summary agreeing with the report", () => {
    const sheets = eventReportSheets(report);

    expect(sheets.map(sheet => sheet.name)).toEqual([
      "Summary",
      "Customer payments",
      "Receipts",
      "Expenses",
      "Team",
      "Team payments"
    ]);
    expect(sheets[0].rows.find(item => item[0] === "Profit")?.[1]).toBe(3499.65);
    expect(sheets[3].rows[0]).toContain("Paid");
  });

  it("handles an event with no expenses, payments or team", () => {
    const empty = buildEventReport({ ...event, members: [] }, [], [], TODAY);

    expect(empty.profit.profit).toBe(0);
    expect(empty.profit.margin).toBeNull();
    expect(
      eventReportSheets(empty)[0].rows.find(item => item[0] === "Margin %")?.[1]
    ).toBe("n/a");
    expect(buildEventReportHtml(empty)).toContain("Nothing recorded");
  });

  it("escapes the event name in the HTML", () => {
    const html = buildEventReportHtml(report);

    expect(html).toContain("Wedding &lt;A&amp;B&gt;");
    expect(html).not.toContain("<A&B>");
  });

  it("offers presets first and merges custom categories without repeats", () => {
    expect(eventExpenseCategoryOptions(["food", "Props", " "]).slice(0, 8)).toEqual([
      "Venue",
      "Transport",
      "Food",
      "Equipment",
      "Decoration",
      "Staff",
      "Props"
    ]);
  });

  it("adds a missing expense category once and never duplicates", () => {
    const base = [
      { id: "c", name: "Food", type: "expense" as const, color: "#fff", icon: "circle" }
    ];

    expect(ensureExpenseCategory(base, " food ", 1, "n")).toBe(base);

    const added = ensureExpenseCategory(base, "Venue", 1, "n");

    expect(added).toHaveLength(2);
    expect(ensureExpenseCategory(added, "venue", 2, "m")).toBe(added);
  });

  it("draws the PDF with the key figures, for an empty and a full event", () => {
    const draw = (data: ReturnType<typeof buildEventReport>) => {
      const texts: string[] = [];
      const surface: PdfSurface = {
        pageWidth: 210,
        pageHeight: 297,
        setFont: () => undefined,
        setFontSize: () => undefined,
        setTextColor: () => undefined,
        setFillColor: () => undefined,
        setDrawColor: () => undefined,
        setLineWidth: () => undefined,
        text: value => void texts.push(value),
        textWidth: value => value.length * 1.6,
        rect: () => undefined,
        line: () => undefined,
        addPage: () => undefined,
        pageCount: () => 1,
        goToPage: () => undefined
      };
      const writer = createWriter(surface, "ledger");

      drawEventReport(writer, data);
      writer.finish();

      return texts.join("\n");
    };

    const full = draw(report);

    expect(full).toContain("Ravi");
    expect(full).toContain("Asha");
    expect(full).toContain("Hall");
    expect(draw(buildEventReport({ ...event, members: [] }, [], [], TODAY))).toContain(
      "No expenses recorded"
    );
  });
});
