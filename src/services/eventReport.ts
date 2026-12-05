/**
 * One event's profit report: the data, the Excel sheets, the PDF drawing and
 * the HTML fallback all come from the same `buildEventReport`, so the file
 * can never disagree with the screen. Nothing is stored; it is built on demand
 * from the event, its linked customer payments and its linked expenses.
 *
 * Event expenses are ledger transactions, so each one is recorded and paid.
 * Money still owed to the team and still to collect from customers is listed
 * apart and never enters profit.
 */
import type { CashDistribution, Category, PendingPayment, Transaction } from "../types";
import {
  eventProfit,
  expensesOfEvent,
  paymentsOfEvent,
  type EventProfit
} from "./eventProfit";
import { memberPaid, memberPending, memberStatus, statusLabel } from "./distributionMath";
import { escapeHtml, formatDate, formatTime12, money } from "./format";
import { subMoney } from "./money";
import {
  pendingStatusKey,
  PENDING_STATUS_LABELS,
  receivedTotal,
  remainingAmount
} from "./pendingMath";
import type { PdfWriter } from "./pdfWriter";
import {
  bannerHeader,
  footer,
  htmlDocument,
  row,
  summaryCards,
  table
} from "./reportTemplate";
import type { SheetDefinition } from "./xlsx";

/** Suggested names for event expenses. Custom names are always allowed. */
export const EVENT_EXPENSE_PRESETS = [
  "Venue",
  "Transport",
  "Food",
  "Equipment",
  "Decoration",
  "Staff"
] as const;

/** Preset names first, then the person's own categories, without repeats (ignoring capitals). */
export function eventExpenseCategoryOptions(userCategories: readonly string[]): string[] {
  const seen = new Set<string>();

  return [...EVENT_EXPENSE_PRESETS, ...userCategories].filter(name => {
    const key = name.trim().toLowerCase();

    if (!key || seen.has(key)) return false;
    seen.add(key);

    return true;
  });
}

export interface EventReport {
  event: CashDistribution;
  generatedOn: string;
  profit: EventProfit;
  customers: {
    name: string;
    expected: number;
    received: number;
    outstanding: number;
    status: string;
    expectedDate: string;
  }[];
  receipts: { customer: string; date: string; amount: number; method: string }[];
  expenses: {
    title: string;
    date: string;
    category: string;
    amount: number;
    notes: string;
    status: "Paid";
  }[];
  team: {
    name: string;
    assigned: number;
    paid: number;
    remaining: number;
    status: string;
  }[];
  teamPayments: { member: string; date: string; amount: number; reference: string }[];
}

export function buildEventReport(
  event: CashDistribution,
  payments: readonly PendingPayment[],
  transactions: readonly Transaction[],
  generatedOn: string
): EventReport {
  const linked = paymentsOfEvent(payments, event.id);

  return {
    event,
    generatedOn,
    profit: eventProfit(event, payments, transactions),
    customers: linked.map(payment => ({
      name: payment.customerName,
      expected: payment.status === "cancelled" ? 0 : payment.expectedAmount,
      received: receivedTotal(payment),
      outstanding: payment.status === "cancelled" ? 0 : remainingAmount(payment),
      status: PENDING_STATUS_LABELS[pendingStatusKey(payment, generatedOn)],
      expectedDate: payment.expectedDate
    })),
    receipts: linked
      .flatMap(payment =>
        payment.receipts.map(receipt => ({
          customer: payment.customerName,
          date: receipt.receivedDate,
          amount: receipt.amount,
          method: receipt.method
        }))
      )
      .sort((a, b) => a.date.localeCompare(b.date)),
    expenses: expensesOfEvent(transactions, event.id)
      .map(item => ({
        title: item.title,
        date: item.date,
        category: item.category,
        amount: item.amount,
        notes: item.notes ?? "",
        status: "Paid" as const
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    team: event.members.map(member => ({
      name: member.memberName,
      assigned: member.allocatedAmount,
      paid: memberPaid(member),
      remaining: memberPending(member),
      status: statusLabel(memberStatus(member))
    })),
    teamPayments: event.members
      .flatMap(member =>
        (member.payments ?? []).map(payment => ({
          member: member.memberName,
          date: payment.paidDate,
          amount: payment.amount,
          reference: payment.referenceNote ?? ""
        }))
      )
      .sort((a, b) => a.date.localeCompare(b.date))
  };
}

const marginText = (profit: EventProfit) =>
  profit.margin === null ? "n/a" : `${profit.margin.toFixed(1)}%`;
const signed = (value: number) => (value < 0 ? `-${money(-value)}` : money(value));

/** Excel sheets: Summary, Customer payments, Receipts, Expenses, Team, Team payments. */
export function eventReportSheets(report: EventReport): SheetDefinition[] {
  const { event, profit } = report;

  return [
    {
      name: "Summary",
      headers: ["Item", "Value"],
      rows: [
        ["Event", event.eventName],
        ["Event date", event.eventAttendedDate],
        ["Location", event.location ?? ""],
        ["Category", event.category ?? ""],
        ["Generated", report.generatedOn],
        ["Revenue received", profit.revenue],
        ["Team paid", profit.teamPaid],
        ["Other expenses", profit.otherExpenses],
        ["Profit", profit.profit],
        [
          "Margin %",
          profit.margin === null ? "n/a" : Math.round(profit.margin * 100) / 100
        ],
        ["Expected from customers", profit.expected],
        ["Outstanding from customers (not profit)", profit.outstanding],
        ["Team assigned", profit.teamAllocated],
        ["Team still owed (not an expense yet)", profit.teamUnpaid],
        [
          "Payment completion %",
          profit.collectedPercent === null
            ? "n/a"
            : Math.round(profit.collectedPercent * 100) / 100
        ]
      ],
      moneyColumns: []
    },
    {
      name: "Customer payments",
      headers: [
        "Customer",
        "Expected date",
        "Expected",
        "Received",
        "Outstanding",
        "Status"
      ],
      rows: report.customers.map(item => [
        item.name,
        item.expectedDate,
        item.expected,
        item.received,
        item.outstanding,
        item.status
      ]),
      moneyColumns: [2, 3, 4],
      dateColumns: [1]
    },
    {
      name: "Receipts",
      headers: ["Customer", "Date", "Amount", "Method"],
      rows: report.receipts.map(item => [
        item.customer,
        item.date,
        item.amount,
        item.method
      ]),
      moneyColumns: [2],
      dateColumns: [1]
    },
    {
      name: "Expenses",
      headers: ["Name", "Date", "Category", "Amount", "Description", "Payment status"],
      rows: report.expenses.map(item => [
        item.title,
        item.date,
        item.category,
        item.amount,
        item.notes,
        item.status
      ]),
      moneyColumns: [3],
      dateColumns: [1]
    },
    {
      name: "Team",
      headers: ["Member", "Assigned", "Paid", "Remaining", "Status"],
      rows: report.team.map(item => [
        item.name,
        item.assigned,
        item.paid,
        item.remaining,
        item.status
      ]),
      moneyColumns: [1, 2, 3]
    },
    {
      name: "Team payments",
      headers: ["Member", "Date", "Amount", "Reference"],
      rows: report.teamPayments.map(item => [
        item.member,
        item.date,
        item.amount,
        item.reference
      ]),
      moneyColumns: [2],
      dateColumns: [1]
    }
  ];
}

/** PDF drawing, for savePdfDocument. */
export function drawEventReport(w: PdfWriter, report: EventReport): void {
  const { event, profit } = report;

  w.brandHeader("Event Profit Report", "Event Report", event.eventName, "#d9eee5");

  w.hero(
    [
      event.eventName,
      `Event date: ${formatDate(event.eventAttendedDate)}`,
      `Time: ${formatTime12(event.inTime) || "—"} to ${formatTime12(event.outTime) || "—"}`,
      `Location: ${event.location || "—"}`,
      ...(event.category ? [`Category: ${event.category}`] : []),
      `Generated: ${formatDate(report.generatedOn)}`
    ],
    "#effaf4"
  );

  w.summaryCards([
    { label: "Revenue received", value: money(profit.revenue) },
    { label: "Total costs", value: money(profit.teamPaid + profit.otherExpenses) },
    { label: profit.profit < 0 ? "Loss so far" : "Profit", value: signed(profit.profit) },
    { label: "Margin", value: marginText(profit) }
  ]);

  w.paragraph(
    "Profit = money received minus team payments made minus other event expenses. Money still to collect and amounts still owed to the team are shown separately and are not part of profit."
  );

  w.heading("Outstanding", false);
  w.table(
    [
      { header: "Item", weight: 30 },
      { header: "Amount", weight: 14, align: "right" }
    ],
    [
      ["Expected from customers", money(profit.expected)],
      ["Still to collect from customers", money(profit.outstanding)],
      ["Assigned to team", money(profit.teamAllocated)],
      ["Still owed to team", money(profit.teamUnpaid)],
      [
        "Payment completion",
        profit.collectedPercent === null
          ? "n/a"
          : `${profit.collectedPercent.toFixed(0)}%`
      ]
    ]
  );

  w.heading("Customer payments", false);
  w.table(
    [
      { header: "Customer", weight: 22 },
      { header: "Expected", weight: 14, align: "right" },
      { header: "Received", weight: 14, align: "right" },
      { header: "Outstanding", weight: 14, align: "right" },
      { header: "Status", weight: 12 }
    ],
    report.customers.length
      ? report.customers.map(item => [
          item.name,
          money(item.expected),
          money(item.received),
          money(item.outstanding),
          item.status
        ])
      : [["No customer payments linked", "", "", "", ""]]
  );

  w.heading("Expenses", false);
  w.table(
    [
      { header: "Name", weight: 20 },
      { header: "Date", weight: 12 },
      { header: "Category", weight: 14 },
      { header: "Amount", weight: 12, align: "right" },
      { header: "Status", weight: 8 }
    ],
    report.expenses.length
      ? report.expenses.map(item => [
          item.title,
          formatDate(item.date),
          item.category,
          money(item.amount),
          item.status
        ])
      : [["No expenses recorded", "", "", "", ""]]
  );

  w.heading("Team payments", false);
  w.table(
    [
      { header: "Member", weight: 20 },
      { header: "Assigned", weight: 13, align: "right" },
      { header: "Paid", weight: 13, align: "right" },
      { header: "Remaining", weight: 13, align: "right" },
      { header: "Status", weight: 11 }
    ],
    report.team.length
      ? report.team.map(item => [
          item.name,
          money(item.assigned),
          money(item.paid),
          money(item.remaining),
          item.status
        ])
      : [["No team members", "", "", "", ""]]
  );

  if (report.teamPayments.length || report.receipts.length) {
    w.heading("Payment history", false);
    w.table(
      [
        { header: "Type", weight: 14 },
        { header: "Who", weight: 20 },
        { header: "Date", weight: 14 },
        { header: "Amount", weight: 13, align: "right" },
        { header: "Detail", weight: 18 }
      ],
      [
        ...report.receipts.map(item => [
          "Received",
          item.customer,
          formatDate(item.date),
          money(item.amount),
          item.method
        ]),
        ...report.teamPayments.map(item => [
          "Team paid",
          item.member,
          formatDate(item.date),
          money(item.amount),
          item.reference
        ])
      ]
    );
  }
}

/** Plain HTML version, used if the drawn PDF cannot be made. */
export function buildEventReportHtml(report: EventReport): string {
  const { event, profit } = report;
  const e = escapeHtml;
  const section = (title: string, headers: string[], rows: string[][]) =>
    `<h2>${e(title)}</h2>${
      rows.length
        ? table({ headers, rows: rows.map(cells => row(cells.map(e))).join("") })
        : "<p>Nothing recorded.</p>"
    }`;

  const body = `
    ${bannerHeader(`Event Profit Report · ${event.eventName} · ${formatDate(event.eventAttendedDate)}`)}
    ${summaryCards([
      { label: "Revenue received", value: money(profit.revenue) },
      {
        label: profit.profit < 0 ? "Loss so far" : "Profit",
        value: signed(profit.profit)
      },
      { label: "Margin", value: marginText(profit) },
      { label: "Still to collect", value: money(profit.outstanding) }
    ])}
    <p>Profit = money received minus team payments made (${money(profit.teamPaid)}) minus other event expenses (${money(profit.otherExpenses)}). Unpaid customer and team amounts are not included. Still owed to team: ${money(profit.teamUnpaid)}.</p>
    ${section(
      "Customer payments",
      ["Customer", "Expected", "Received", "Outstanding", "Status"],
      report.customers.map(i => [
        i.name,
        money(i.expected),
        money(i.received),
        money(i.outstanding),
        i.status
      ])
    )}
    ${section(
      "Expenses",
      ["Name", "Date", "Category", "Amount", "Status"],
      report.expenses.map(i => [
        i.title,
        formatDate(i.date),
        i.category,
        money(i.amount),
        i.status
      ])
    )}
    ${section(
      "Team",
      ["Member", "Assigned", "Paid", "Remaining", "Status"],
      report.team.map(i => [
        i.name,
        money(i.assigned),
        money(i.paid),
        money(i.remaining),
        i.status
      ])
    )}
    ${section(
      "Team payment history",
      ["Member", "Date", "Amount", "Reference"],
      report.teamPayments.map(i => [
        i.member,
        formatDate(i.date),
        money(i.amount),
        i.reference
      ])
    )}
    ${footer(["Generated by MaxLedger"])}
  `;

  return htmlDocument({ title: `MaxLedger ${event.eventName}`, theme: "navy", body });
}

/** Revenue minus costs, to the paisa; used by tests to cross-check the report. */
export const reportProfit = (report: EventReport): number =>
  subMoney(
    subMoney(report.profit.revenue, report.profit.teamPaid),
    report.profit.otherExpenses
  );

/**
 * The expense categories with `name` included. If one with that name already
 * exists (ignoring capitals) the same array comes back, so nothing is duplicated.
 */
export function ensureExpenseCategory(
  categories: Category[],
  name: string,
  now: number,
  id: string
): Category[] {
  const clean = name.trim();
  const key = clean.toLowerCase();

  if (
    !key ||
    categories.some(
      item => item.type === "expense" && item.name.trim().toLowerCase() === key
    )
  ) {
    return categories;
  }

  return [
    ...categories,
    { id, name: clean, type: "expense", color: "#10b981", icon: "circle", updatedAt: now }
  ];
}
