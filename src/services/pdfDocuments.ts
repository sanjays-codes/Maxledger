/**
 * Text-PDF versions of the MaxLedger reports and receipts. These draw the same
 * content as the HTML builders (report.ts, cashDocuments.ts) with PdfWriter.
 */
import type {
  AppData,
  CashDistribution,
  PendingPayment,
  DistributionMember,
  DistributionPayment,
} from "../types";
import {
  eventAllocated,
  eventPaid,
  eventPending,
  eventStatus,
  memberPaid,
  memberPending,
  memberStatus,
  statusLabel,
} from "./distributionMath";
import { formatDate, formatTime12, money, moneyFixed, today } from "./format";
import { addMoney, subMoney, sumMoney } from "./money";
import { PdfWriter, type PdfColors } from "./pdfWriter";
import type { PdfSurface } from "./pdfSurface";
import {
  eventReceiptReference,
  eventTimesLabel,
  paymentHistoryLines,
  paymentReceiptReference,
} from "./cashDocuments";
import { THEMES, type ReportTheme } from "./reportTemplate";
import {
  PENDING_STATUS_LABELS,
  receivedTotal,
  remainingAmount,
  type PendingStatusKey,
} from "./pendingMath";
import { summarizePending } from "./pendingSummary";
import { calculateTotals } from "./totals";

export type PdfDocument = (writer: PdfWriter) => void;

/** Colors for a theme, taken from the same table the HTML template uses. */
export function themeColors(theme: ReportTheme): PdfColors {
  const t = THEMES[theme];

  return {
    ink: t["--ink"],
    muted: t["--muted"],
    line: t["--line"],
    rowLine: t["--row-line"],
    thBg: t["--th-bg"],
    thInk: t["--th-ink"],
    accent: t["--accent"],
    statBg: t["--stat-bg"],
    footer: t["--footer"],
    income: "#0f7a46",
    expense: "#b53b3b",
  };
}

export function createWriter(surface: PdfSurface, theme: ReportTheme): PdfWriter {
  return new PdfWriter(surface, themeColors(theme));
}

/* ---------- Ledger report ---------- */

export interface LedgerReportOptions {
  subtitles: string[];
  transactions: AppData["transactions"];
  netLabel: string;
  includeMonthly: boolean;
  /** When given, the report shows what is still waiting to be collected. */
  pendingPayments?: PendingPayment[];
}

const PENDING_COLORS: Partial<Record<PendingStatusKey, string>> = {
  overdue: "#b53b3b",
  partially_paid: "#b7791f",
};

export function drawLedgerReport(
  w: PdfWriter,
  { subtitles, transactions, netLabel, includeMonthly, pendingPayments }: LedgerReportOptions
): void {
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));
  const totals = calculateTotals(sorted);

  w.titleBlock(subtitles);

  const pending = pendingPayments ? summarizePending(pendingPayments) : null;

  w.summaryCards(
    [
      { label: "Total income", value: moneyFixed(totals.income), tone: "income" },
      { label: "Total expenses", value: moneyFixed(totals.expenses), tone: "expense" },
      { label: netLabel, value: moneyFixed(totals.savings) },
      { label: "Savings rate", value: `${totals.savingsRate.toFixed(1)}%` },
      ...(pending
        ? [
            { label: "Pending to collect", value: moneyFixed(pending.outstanding) },
            {
              label: "Overdue",
              value: moneyFixed(pending.overdueAmount),
              tone: pending.overdueAmount > 0 ? ("expense" as const) : undefined,
            },
          ]
        : []),
    ],
    2
  );

  if (includeMonthly) {
    const months: Record<string, { income: number; expenses: number }> = {};

    for (const item of sorted) {
      const month = item.date.slice(0, 7);
      months[month] ??= { income: 0, expenses: 0 };
      if (item.type === "income") months[month].income = addMoney(months[month].income, item.amount);
      else months[month].expenses = addMoney(months[month].expenses, item.amount);
    }

    w.heading("Monthly Summary");

    const rows = Object.entries(months)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([month, v]) => [
        month,
        { text: moneyFixed(v.income), color: w.colors.income },
        { text: moneyFixed(v.expenses), color: w.colors.expense },
        moneyFixed(v.income - v.expenses),
      ]);

    if (rows.length === 0) w.paragraph("No monthly data available.");
    else
      w.table(
        [
          { header: "Month", weight: 22 },
          { header: "Income", weight: 26, align: "right" },
          { header: "Expenses", weight: 26, align: "right" },
          { header: "Net", weight: 26, align: "right" },
        ],
        rows
      );
  }

  if (pending) {
    w.heading("Pending Payments");

    if (pending.open.length === 0) {
      w.paragraph("Nothing is waiting to be collected.");
    } else {
      w.paragraph(
        `Status as of ${formatDate(today())} (not limited to the report period). ` +
          `${pending.open.length} ${pending.open.length === 1 ? "payment" : "payments"} open, ` +
          `${moneyFixed(pending.outstanding)} to collect` +
          (pending.overdueCount > 0
            ? `, ${pending.overdueCount} overdue (${moneyFixed(pending.overdueAmount)}).`
            : "."),
        w.colors.muted,
        9
      );

      w.table(
        [
          { header: "Category", weight: 21 },
          { header: "Event date", weight: 13 },
          { header: "Expected on", weight: 13 },
          { header: "Expected", weight: 14, align: "right" },
          { header: "Received", weight: 13, align: "right" },
          { header: "Remaining", weight: 14, align: "right" },
          { header: "Status", weight: 12 },
        ],
        pending.open.map((item) => {
          const status = pending.statusOf(item);

          return [
            { text: item.category || "Pending payment", bold: true },
            item.eventAttendedDate ? formatDate(item.eventAttendedDate) : "—",
            item.expectedDate ? formatDate(item.expectedDate) : "—",
            moneyFixed(item.expectedAmount),
            { text: moneyFixed(receivedTotal(item)), color: w.colors.income },
            { text: moneyFixed(remainingAmount(item)), bold: true },
            {
              text: PENDING_STATUS_LABELS[status],
              bold: true,
              color: PENDING_COLORS[status],
            },
          ];
        }),
        { size: 8 }
      );
    }
  }

  w.heading("Spending by Category");

  const spent: Record<string, number> = {};
  for (const item of sorted) {
    if (item.type === "expense") spent[item.category] = (spent[item.category] || 0) + item.amount;
  }

  const categoryRows = Object.entries(spent)
    .sort((a, b) => b[1] - a[1])
    .map(([category, amount]) => [category, moneyFixed(amount)]);

  if (categoryRows.length === 0) w.paragraph("No expenses recorded.");
  else
    w.table(
      [
        { header: "Category", weight: 60 },
        { header: "Total spent", weight: 40, align: "right" },
      ],
      categoryRows
    );

  w.heading("Transaction History");

  if (sorted.length === 0) {
    w.paragraph("No transactions recorded.");
  } else {
    w.table(
      [
        { header: "Date", weight: 15 },
        { header: "Title", weight: 27 },
        { header: "Category", weight: 18 },
        { header: "Type", weight: 10 },
        { header: "Event date", weight: 15 },
        { header: "Paid on", weight: 15 },
        { header: "Amount", weight: 18, align: "right" },
      ],
      sorted.map((item) => [
        item.date,
        item.title,
        item.category,
        item.type === "income" ? "Income" : "Expense",
        item.eventAttendedDate || "—",
        item.paymentDate || "—",
        {
          text: moneyFixed(item.amount),
          color: item.type === "income" ? w.colors.income : w.colors.expense,
        },
      ]),
      { size: 8 }
    );
  }

  w.footer([
    "Generated by MaxLedger. Keep this report private because it contains financial information.",
  ]);
}

/* ---------- Cash distribution ---------- */

const OVERVIEW_COLUMNS = [
  { header: "Event", weight: 22 },
  { header: "Date", weight: 13 },
  { header: "In", weight: 9 },
  { header: "Out", weight: 9 },
  { header: "Allocated", weight: 13, align: "right" as const },
  { header: "Paid", weight: 13, align: "right" as const },
  { header: "Pending", weight: 13, align: "right" as const },
  { header: "Status", weight: 8 },
];

const MEMBER_COLUMNS = [
  { header: "Team Member", weight: 19 },
  { header: "Allocated", weight: 13, align: "right" as const },
  { header: "Paid", weight: 13, align: "right" as const },
  { header: "Pending", weight: 13, align: "right" as const },
  { header: "Payment History", weight: 30 },
  { header: "Status", weight: 12 },
];

const STATUS_COLORS = {
  paid: "#0f7a46",
  partial: "#b7791f",
  unpaid: "#b53b3b",
  all: "#5b6475",
} as const;

export function drawCashDistributionReport(
  w: PdfWriter,
  source: CashDistribution[],
  label: string
): void {
  const totals = {
    allocated: sumMoney(source.map(eventAllocated)),
    paid: sumMoney(source.map(eventPaid)),
    pending: sumMoney(source.map(eventPending)),
  };

  w.banner(
    `Cash Distribution Report - ${label} - ${today()}`,
    "#101b35",
    "#ffffff",
    "#c1cbe0"
  );

  w.summaryCards([
    { label: "Total Allocated", value: money(totals.allocated) },
    { label: "Total Paid", value: money(totals.paid), tone: "income" },
    { label: "Total Pending", value: money(totals.pending), tone: "expense" },
  ]);

  // A quick overview first, so the whole period reads at a glance.
  if (source.length > 1) {
    w.heading(`Events overview (${source.length})`, false);

    w.table(
      OVERVIEW_COLUMNS,
      source.map((event) => {
        const status = eventStatus(event);

        return [
          { text: event.eventName, bold: true },
          formatDate(event.eventAttendedDate),
          formatTime12(event.inTime) || "-",
          formatTime12(event.outTime) || "-",
          money(eventAllocated(event)),
          money(eventPaid(event)),
          money(eventPending(event)),
          { text: statusLabel(status), bold: true, color: STATUS_COLORS[status] },
        ];
      }),
      { size: 8 }
    );

    w.heading("Event details", false);
  }

  for (const event of source) {
    w.eventBand({
      title: event.eventName,
      meta: [formatDate(event.eventAttendedDate), event.category, event.location]
        .filter(Boolean)
        .join(" - "),
      times: eventTimesLabel(event),
      total: `Allocated ${money(eventAllocated(event))}`,
      paid: money(eventPaid(event)),
      pending: money(eventPending(event)),
    });

    w.table(
      MEMBER_COLUMNS,
      event.members.length
        ? event.members.map((member) => {
            const history = paymentHistoryLines(member);
            const status = memberStatus(member);

            return [
              { text: member.memberName, bold: true },
              money(member.allocatedAmount),
              money(memberPaid(member)),
              money(memberPending(member)),
              {
                text: history.length ? history.join("\n") : "No payment recorded",
                color: w.colors.muted,
              },
              { text: statusLabel(status), bold: true, color: STATUS_COLORS[status] },
            ];
          })
        : [["No team members", "", "", "", "", ""]],
      { size: 8 }
    );
  }

  w.footer(["Generated by MaxLedger"]);
}

/* ---------- Receipts ---------- */

const RECEIPT_RULE = "#d9eee5";
const RECEIPT_TINT = "#effaf4";
const RECEIPT_NOTE = "#f7faf8";
const RECEIPT_PARTIAL = "#b7791f";

export function drawPaymentReceipt(
  w: PdfWriter,
  event: CashDistribution,
  member: DistributionMember,
  payment: DistributionPayment
): void {
  const payments = member.payments || [];
  const index = payments.findIndex((item) => item.id === payment.id);
  const cumulativePaid = sumMoney(
    payments.slice(0, index >= 0 ? index + 1 : payments.length).map(item => item.amount)
  );
  const remaining = Math.max(0, subMoney(member.allocatedAmount, cumulativePaid));

  w.brandHeader(
    "Event cash distribution",
    "Payment Receipt",
    `Receipt ref: ${paymentReceiptReference(payment)}`,
    RECEIPT_RULE
  );

  w.amountBlock("Payment received by team member", money(payment.amount), RECEIPT_TINT);

  w.heading("Payment details", false);

  const detail = (label: string, value: string) => [
    { text: label, color: w.colors.muted },
    { text: value, bold: true },
  ];

  w.table(
    [
      { header: "", weight: 42 },
      { header: "", weight: 58, align: "right" },
    ],
    [
      detail("Team member", member.memberName),
      detail("Event", event.eventName),
      detail("Event date", formatDate(event.eventAttendedDate)),
      detail("Location", event.location || "—"),
      detail("Payment date", formatDate(payment.paidDate)),
      detail("Payment reference / note", payment.referenceNote || "—"),
    ],
    { header: false, size: 9.5 }
  );

  w.heading("Allocation summary", false);
  w.balanceBox([
    ["Total allocated", money(member.allocatedAmount)],
    ["Total paid up to this receipt", money(cumulativePaid)],
    ["Remaining balance", money(remaining)],
  ]);

  w.note(
    "This receipt records a payment entry saved in MaxLedger. Keep it for your records.",
    RECEIPT_NOTE
  );

  w.footer([`Generated on ${formatDate(today())}`, "Generated by MaxLedger"]);
}

export function drawEventReceipt(w: PdfWriter, event: CashDistribution): void {
  const allocated = eventAllocated(event);
  const paid = eventPaid(event);
  const pending = eventPending(event);
  const status = eventStatus(event);
  const collected = allocated > 0 ? Math.min(100, (paid / allocated) * 100) : 0;

  // Paid is green, unpaid is red and part-paid is amber, as in the app.
  const statusColor =
    status === "paid" ? w.colors.income : status === "unpaid" ? w.colors.expense : RECEIPT_PARTIAL;

  w.brandHeader(
    "Event Cash Distribution Summary",
    "Event Receipt",
    eventReceiptReference(event),
    RECEIPT_RULE
  );

  w.infoPanel(
    event.eventName,
    [
      ["Event date", formatDate(event.eventAttendedDate)],
      ["Category", event.category || "-"],
      ["In time", formatTime12(event.inTime) || "-"],
      ["Out time", formatTime12(event.outTime) || "-"],
      ["Location", event.location || "-"],
      ["Team members", String(event.members.length)],
    ],
    RECEIPT_TINT,
    { text: statusLabel(status), color: statusColor }
  );

  w.summaryCards([
    { label: "Total Allocated", value: money(allocated) },
    { label: "Total Paid", value: money(paid), tone: "income" },
    { label: "Outstanding Balance", value: money(pending), tone: pending > 0 ? "expense" : undefined },
  ]);

  w.progress("Collected so far", collected, `${Math.round(collected)}%`);

  w.heading("Team Payment Breakdown", false);

  const memberColor = (memberStatusKey: string) =>
    memberStatusKey === "paid"
      ? w.colors.income
      : memberStatusKey === "unpaid"
        ? w.colors.expense
        : RECEIPT_PARTIAL;

  w.table(
    [
      { header: "Team Member", weight: 20 },
      { header: "Allocated", weight: 14, align: "right" },
      { header: "Paid", weight: 14, align: "right" },
      { header: "Payment History", weight: 27 },
      { header: "Pending", weight: 14, align: "right" },
      { header: "Status", weight: 11 },
    ],
    [
      ...event.members.map((member) => {
        const history = (member.payments || []).length
          ? (member.payments || [])
              .map((payment) =>
                [money(payment.amount), formatDate(payment.paidDate), payment.referenceNote]
                  .filter(Boolean)
                  .join(" - ")
              )
              .join("\n")
          : "No payment recorded";
        const memberState = memberStatus(member);

        return [
          { text: member.memberName, bold: true },
          money(member.allocatedAmount),
          { text: money(memberPaid(member)), color: w.colors.income },
          { text: history, color: w.colors.muted },
          {
            text: money(memberPending(member)),
            color: memberPending(member) > 0 ? w.colors.expense : undefined,
          },
          { text: statusLabel(memberState), bold: true, color: memberColor(memberState) },
        ];
      }),
      // Totals row, so the table adds up to the cards above.
      [
        { text: "Total", bold: true },
        { text: money(allocated), bold: true },
        { text: money(paid), bold: true, color: w.colors.income },
        "",
        { text: money(pending), bold: true, color: pending > 0 ? w.colors.expense : undefined },
        "",
      ],
    ]
  );

  w.note(
    "This receipt summarises the payments saved for this event in MaxLedger. Keep it for your records.",
    RECEIPT_NOTE
  );

  w.footer([`Generated on ${formatDate(today())}`, "Generated by MaxLedger"]);
}
