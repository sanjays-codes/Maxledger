import { describe, expect, it } from "vitest";
import type { CashDistribution } from "../types";
import {
  buildCashDistributionReportHtml,
  buildEventReceiptHtml,
  buildPaymentReceiptHtml,
  paymentReceiptReference
} from "./cashDocuments";
import { eventPending, memberStatus } from "./distributionMath";
import { escapeHtml } from "./format";

const event: CashDistribution = {
  id: "abcdef123456",
  eventName: "Wedding <Shoot> & Co",
  eventAttendedDate: "2026-11-02",
  members: [
    {
      id: "m1",
      teamMemberId: "t1",
      memberName: "Asha",
      allocatedAmount: 5000,
      payments: [
        { id: "p1abcdefgh", amount: 2000, paidDate: "2026-11-03", createdAt: 1 },
        { id: "p2", amount: 1000, paidDate: "2026-11-05", createdAt: 2 }
      ]
    },
    { id: "m2", teamMemberId: "t2", memberName: "Ravi", allocatedAmount: 3000, payments: [] }
  ],
  createdAt: 1,
  updatedAt: 1
};

describe("distribution maths", () => {
  it("works out pending money and status", () => {
    expect(eventPending(event)).toBe(5000);
    expect(memberStatus(event.members[0])).toBe("partial");
    expect(memberStatus(event.members[1])).toBe("unpaid");
  });
});

describe("report and receipt HTML", () => {
  it("escapes user text", () => {
    expect(escapeHtml(`<b>"x" & 'y'</b>`)).toBe(
      "&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;"
    );

    const html = buildEventReceiptHtml(event);
    expect(html).toContain("Wedding &lt;Shoot&gt; &amp; Co");
    expect(html).not.toContain("<Shoot>");
  });

  it("shows the running total and balance on a payment receipt", () => {
    const html = buildPaymentReceiptHtml(event, event.members[0], event.members[0].payments[0]);

    expect(html).toContain("Total paid up to this receipt</span><strong>₹2,000");
    expect(html).toContain("Remaining balance</span><strong>₹3,000");
    expect(html).toContain(paymentReceiptReference(event.members[0].payments[0]));
  });

  it("includes every member on the event receipt", () => {
    const html = buildEventReceiptHtml(event);

    expect(html).toContain("Asha");
    expect(html).toContain("Ravi");
    expect(html).toContain("No payment recorded");
  });
});

describe("all-events report HTML", () => {
  const timed = { ...event, inTime: "09:00", outTime: "18:30", category: "Wedding" };
  const second = { ...timed, id: "zzz999", eventName: "Birthday" };

  it("shows in/out time and each payment with its date", () => {
    const html = buildCashDistributionReportHtml([timed], "All events");

    expect(html).toContain("In: 9:00 AM");
    expect(html).toContain("Out: 6:30 PM");
    expect(html).toContain("₹2,000");
    expect(html).toContain("3 Nov 2026");
    expect(html).toContain("5 Nov 2026");
    expect(html).toContain("No payment recorded");
  });

  it("adds an overview table only when there are several events", () => {
    expect(buildCashDistributionReportHtml([timed], "x")).not.toContain("Events overview");
    expect(buildCashDistributionReportHtml([timed, second], "x")).toContain("Events overview");
  });
});
