import { describe, expect, it } from "vitest";
import type { CashDistribution } from "../types";
import { drawCashDistributionReport, drawLedgerReport, createWriter } from "./pdfDocuments";
import type { PdfSurface } from "./pdfSurface";

function fakeSurface() {
  const texts: string[] = [];
  let pages = 1;

  const surface: PdfSurface = {
    pageWidth: 210,
    pageHeight: 297,
    setFont: () => undefined,
    setFontSize: () => undefined,
    setTextColor: () => undefined,
    setFillColor: () => undefined,
    setDrawColor: () => undefined,
    setLineWidth: () => undefined,
    text: (value) => void texts.push(value),
    textWidth: (value) => value.length * 1.6,
    rect: () => undefined,
    line: () => undefined,
    addPage: () => void (pages += 1),
    pageCount: () => pages,
    goToPage: () => undefined,
  };

  return { surface, texts };
}

const event: CashDistribution = {
  id: "e1",
  eventName: "Wedding",
  eventAttendedDate: "2026-11-02",
  inTime: "09:00",
  outTime: "18:30",
  category: "Wedding",
  location: "Chennai",
  members: [
    {
      id: "m1",
      teamMemberId: "t1",
      memberName: "Asha",
      allocatedAmount: 5000,
      payments: [
        { id: "p1", amount: 2000, paidDate: "2026-11-03", referenceNote: "UPI", createdAt: 1 },
      ],
    },
    { id: "m2", teamMemberId: "t2", memberName: "Ravi", allocatedAmount: 3000, payments: [] },
  ],
  createdAt: 1,
  updatedAt: 1,
};

function render(events: CashDistribution[]) {
  const { surface, texts } = fakeSurface();
  const writer = createWriter(surface, "navy");
  drawCashDistributionReport(writer, events, "All events");
  writer.finish();
  return texts.join("\n");
}

describe("cash distribution PDF", () => {
  it("prints in/out time and payment history for each event", () => {
    const text = render([event]);

    expect(text).toContain("In: 9:00 AM   Out: 6:30 PM");
    expect(text).toContain("Rs. 2,000 - 3 Nov 2026 - UPI");
    expect(text).toContain("No payment recorded");
  });

  it("starts with an overview when there are several events", () => {
    const text = render([event, { ...event, id: "e2", eventName: "Birthday" }]);

    expect(text).toContain("Events overview (2)");
    expect(text).toContain("Birthday");
  });

  it("copes with an event that has no team members", () => {
    expect(render([{ ...event, members: [] }])).toContain("No team members");
  });
});

describe("ledger report with pending payments", () => {
  const tx = [
    { id: "t1", title: "Job", amount: 5000, category: "Work", type: "income" as const, date: "2026-11-02", createdAt: 1, updatedAt: 1 },
  ];

  const pendingPayments = [
    {
      id: "p1", customerName: "Meera", category: "Events", expectedAmount: 2000, expectedDate: "2000-01-01",
      eventAttendedDate: "1999-12-30", status: "pending" as const, receipts: [], createdAt: 1, updatedAt: 1,
    },
  ];

  function draw(withPending: boolean) {
    const { surface, texts } = fakeSurface();
    const writer = createWriter(surface, "ledger");
    drawLedgerReport(writer, {
      subtitles: ["Report"], transactions: tx, netLabel: "Net", includeMonthly: false,
      pendingPayments: withPending ? pendingPayments : undefined,
    });
    writer.finish();
    return texts.join("\n");
  }

  it("lists open pending payments and flags overdue ones", () => {
    const text = draw(true);

    expect(text).toContain("Pending Payments");
    expect(text).toContain("Events");
    expect(text).toContain("Overdue");
    expect(text).toContain("Rs. 2,000.00");
  });

  it("is unchanged when no pending payments are passed", () => {
    expect(draw(false)).not.toContain("Pending Payments");
  });
});
