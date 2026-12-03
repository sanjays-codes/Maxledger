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
import { formatDate, formatDateTime12, formatTime12, money, moneyFixed, today } from "./format";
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
import {
  pendingEmptyText,
  pendingIntro,
  pendingOutsideNote,
  summarizePending,
  type SummaryRange
} from "./pendingSummary";
import { localToday } from "./pendingMath";
import { drawBarChart, drawDonutChart, drawLineChart, drawRankedBars } from "./pdfCharts";
import {
  buildLedgerModel,
  monthLabel,
  noteText,
  type CategoryRow,
  type TypeStats,
} from "./reportModel";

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
  /** When given, only pending payments with an event date in it are shown. */
  pendingRange?: SummaryRange;
}

/** Customer name over the income category, or just the category when there is no name. */
function pendingLabel(item: PendingPayment): string {
  const category = item.category || "Pending payment";
  const name = item.customerName?.trim();
  return name && name !== category ? `${name}\n${category}` : category;
}

const PENDING_COLORS: Partial<Record<PendingStatusKey, string>> = {
  overdue: "#b53b3b",
  partially_paid: "#b7791f",
};

function drawAnalysis(
  w: PdfWriter,
  title: string,
  noun: string,
  stats: TypeStats,
  rows: CategoryRow[],
  color: string
): void {
  w.heading(title);

  w.summaryCards(
    [
      { label: `Total ${noun}`, value: moneyFixed(stats.total), tone: noun === "income" ? "income" : "expense" },
      { label: "Entries", value: String(stats.count) },
      { label: `Average ${noun}`, value: moneyFixed(stats.average) },
    ],
    3
  );

  if (stats.highest) {
    w.paragraph(
      `Highest ${noun === "expenses" ? "expense" : noun}: ${moneyFixed(stats.highest.amount)} - ${stats.highest.title} ` +
        `(${stats.highest.category}, ${formatDate(stats.highest.date)})`,
      w.colors.ink,
      9
    );
  }

  w.table(
    [
      { header: "Category", weight: 40 },
      { header: "Entries", weight: 14, align: "right" },
      { header: "Amount", weight: 28, align: "right" },
      { header: "Share", weight: 18, align: "right" },
    ],
    rows.map((row) => [
      { text: row.category, bold: true },
      String(row.count),
      { text: moneyFixed(row.total), color },
      `${row.share.toFixed(1)}%`,
    ]),
    { size: 8.5 }
  );

  const slices = rows.map((row) => ({ label: row.category, value: row.total }));

  if (w.canDrawShapes && rows.length >= 2) {
    w.space(2);
    if (noun === "income") drawRankedBars(w, "Income by category", slices, color, moneyFixed);
    else drawDonutChart(w, "Expense distribution by category", slices, moneyFixed);
  }
}

export function drawLedgerReport(
  w: PdfWriter,
  { subtitles, transactions, includeMonthly, pendingPayments, pendingRange }: LedgerReportOptions
): void {
  const model = buildLedgerModel(transactions);
  const sorted = model.transactions;

  w.titleBlock(subtitles);

  const pending = pendingPayments
    ? summarizePending(pendingPayments, localToday(), pendingRange)
    : null;

  w.summaryCards(
    [
      { label: "Total income", value: moneyFixed(model.income.total), tone: "income" },
      { label: "Total expenses", value: moneyFixed(model.expense.total), tone: "expense" },
      { label: "Net cash flow", value: moneyFixed(model.net), tone: model.net < 0 ? "expense" : "income" },
      { label: "Transactions", value: String(model.count) },
      { label: "Average transaction", value: moneyFixed(model.average) },
      { label: "Highest transaction", value: moneyFixed(model.highest ? Math.abs(model.highest.amount) : 0) },
      { label: "Savings rate", value: `${model.savingsRate.toFixed(1)}%` },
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
    3
  );

  w.paragraph(
    "Figures cover actual recorded income and expenses in this period only. Pending payments are expected money and are not counted as income. " +
      "MaxLedger does not track an opening or closing balance, so none is shown.",
    w.colors.muted,
    8
  );

  const trend = model.trend;

  if (trend && w.canDrawShapes) {
    const unit = trend.granularity;
    const labels = trend.points.map((p) => p.label);
    const positive = trend.points.filter((p) => p.net > 0).length;
    const negative = trend.points.filter((p) => p.net < 0).length;
    const note = trend.truncated ? `Latest ${trend.points.length} ${unit}s shown` : undefined;

    w.heading("Cash-Flow Analysis");
    w.paragraph(
      `Positive cash-flow ${unit}s: ${positive}. Negative cash-flow ${unit}s: ${negative}. ` +
        `Net cash flow for the period: ${moneyFixed(model.net)}.`,
      w.colors.ink,
      9
    );
    drawBarChart(
      w,
      `Income vs expenses by ${unit}`,
      labels,
      [
        { name: "Income", color: w.colors.income, values: trend.points.map((p) => p.income) },
        { name: "Expenses", color: w.colors.expense, values: trend.points.map((p) => p.expenses) },
      ],
      note
    );
    w.space(3);
    drawLineChart(w, `Net cash flow by ${unit}`, labels, trend.points.map((p) => p.net), "#0e8a56", note);
    w.space(2);
  }

  if (model.income.count > 0) {
    drawAnalysis(w, "Income Analysis", "income", model.income, model.incomeCategories, w.colors.income);
  }

  if (model.expense.count > 0) {
    drawAnalysis(w, "Expense Analysis", "expenses", model.expense, model.expenseCategories, w.colors.expense);
  }

  if (includeMonthly) {
    w.heading("Monthly Summary");

    if (model.months.length === 0) {
      w.paragraph("No monthly data available.");
    } else {
      w.paragraph(
        `${model.positiveMonths} month(s) with positive cash flow, ${model.negativeMonths} with negative cash flow.`,
        w.colors.muted,
        9
      );

      w.table(
        [
          { header: "Month", weight: 22 },
          { header: "Income", weight: 26, align: "right" },
          { header: "Expenses", weight: 26, align: "right" },
          { header: "Net", weight: 26, align: "right" },
        ],
        [...model.months].reverse().map((m) => [
          monthLabel(m.month),
          { text: moneyFixed(m.income), color: w.colors.income },
          { text: moneyFixed(m.expenses), color: w.colors.expense },
          { text: moneyFixed(m.net), bold: true, color: m.net < 0 ? w.colors.expense : w.colors.income },
        ])
      );
    }
  }

  if (pending) {
    w.heading("Pending Payments");

    if (pending.open.length === 0) {
      w.paragraph(pendingEmptyText(pending, Boolean(pendingRange)));
    } else {
      w.paragraph(pendingIntro(pending, Boolean(pendingRange)), w.colors.muted, 9);

      w.table(
        [
          { header: "Customer / Category", weight: 21 },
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
            { text: pendingLabel(item), bold: true },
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

    if (pendingRange && pending.outsideCount > 0) {
      w.paragraph(pendingOutsideNote(pending), w.colors.muted, 9);
    }
  }

  w.heading("Transaction Details");

  if (sorted.length === 0) {
    w.paragraph("No transactions recorded.");
  } else {
    w.table(
      [
        { header: "Date", weight: 14 },
        { header: "Description", weight: 25 },
        { header: "Category", weight: 16 },
        { header: "Type", weight: 9 },
        { header: "Amount", weight: 16, align: "right" },
        { header: "Notes", weight: 24 },
      ],
      sorted.map((item) => [
        formatDate(item.date),
        item.title,
        item.category,
        item.type === "income" ? "Income" : "Expense",
        {
          text: moneyFixed(item.amount),
          color: item.type === "income" ? w.colors.income : w.colors.expense,
        },
        noteText(item, formatDate) || "—",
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
  { header: "Event", weight: 20 },
  { header: "Date", weight: 12 },
  { header: "In", weight: 8 },
  { header: "Out", weight: 8 },
  { header: "Allocated", weight: 13, align: "right" as const },
  { header: "Paid", weight: 13, align: "right" as const },
  { header: "Pending", weight: 13, align: "right" as const },
  { header: "Status", weight: 13 },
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

  w.titleBlock([`Cash Distribution Report - ${label}`, `Generated ${formatDateTime12()}`]);

  w.summaryCards(
    [
      { label: "Events", value: String(source.length) },
      { label: "Total allocated", value: moneyFixed(totals.allocated) },
      { label: "Total paid", value: moneyFixed(totals.paid), tone: "income" },
      { label: "Total pending", value: moneyFixed(totals.pending), tone: "expense" },
    ],
    4
  );

  w.paragraph(
    "Allocated is the amount set aside for each team member at an event. Paid is what has been recorded as paid out; pending is the difference.",
    w.colors.muted,
    8
  );

  if (source.length >= 2 && w.canDrawShapes) {
    const ranked = [...source].sort((a, b) => eventAllocated(b) - eventAllocated(a)).slice(0, 8);
    drawBarChart(
      w,
      "Event distribution: paid vs pending",
      ranked.map((event) => event.eventName),
      [
        { name: "Paid", color: w.colors.income, values: ranked.map(eventPaid) },
        { name: "Pending", color: "#b7791f", values: ranked.map(eventPending) },
      ],
      source.length > ranked.length ? `Top ${ranked.length} of ${source.length} events by allocated amount` : undefined
    );
    w.space(3);
  }

  const people = new Map<string, { name: string; events: number; allocated: number; paid: number; pending: number }>();
  for (const event of source) {
    for (const member of event.members) {
      const key = member.teamMemberId || member.memberName;
      const row = people.get(key) ?? { name: member.memberName, events: 0, allocated: 0, paid: 0, pending: 0 };
      row.events += 1;
      row.allocated = addMoney(row.allocated, member.allocatedAmount);
      row.paid = addMoney(row.paid, memberPaid(member));
      row.pending = addMoney(row.pending, memberPending(member));
      people.set(key, row);
    }
  }

  if (source.length > 1 && people.size > 0) {
    w.heading("Team member summary", false);
    w.table(
      [
        { header: "Team member", weight: 28 },
        { header: "Events", weight: 10, align: "right" },
        { header: "Allocated", weight: 20, align: "right" },
        { header: "Paid", weight: 20, align: "right" },
        { header: "Pending", weight: 20, align: "right" },
      ],
      [...people.values()]
        .sort((a, b) => b.pending - a.pending || a.name.localeCompare(b.name))
        .map((row) => [
          { text: row.name, bold: true },
          String(row.events),
          moneyFixed(row.allocated),
          { text: moneyFixed(row.paid), color: w.colors.income },
          { text: moneyFixed(row.pending), bold: row.pending > 0, color: row.pending > 0 ? w.colors.expense : undefined },
        ]),
      { size: 8.5 }
    );
  }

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
          moneyFixed(eventAllocated(event)),
          moneyFixed(eventPaid(event)),
          moneyFixed(eventPending(event)),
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
      total: `Allocated ${moneyFixed(eventAllocated(event))}`,
      paid: moneyFixed(eventPaid(event)),
      pending: moneyFixed(eventPending(event)),
    });

    w.table(
      MEMBER_COLUMNS,
      event.members.length
        ? event.members.map((member) => {
            const history = paymentHistoryLines(member);
            const status = memberStatus(member);

            return [
              { text: member.memberName, bold: true },
              moneyFixed(member.allocatedAmount),
              moneyFixed(memberPaid(member)),
              moneyFixed(memberPending(member)),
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
  w.brandHeader(
    "Event Cash Distribution Summary",
    "Event Receipt",
    eventReceiptReference(event),
    RECEIPT_RULE
  );

  w.hero(
    [
      event.eventName,
      `Event attended: ${formatDate(event.eventAttendedDate)}`,
      `In Time: ${formatTime12(event.inTime) || "—"}`,
      `Out Time: ${formatTime12(event.outTime) || "—"}`,
      `Location: ${event.location || "—"}`,
      ...(event.category ? [`Category: ${event.category}`] : []),
    ],
    RECEIPT_TINT
  );

  w.summaryCards([
    { label: "Total Allocated", value: money(eventAllocated(event)) },
    { label: "Total Paid", value: money(eventPaid(event)) },
    { label: "Outstanding Balance", value: money(eventPending(event)) },
  ]);

  w.heading("Team Payment Breakdown", false);

  w.table(
    [
      { header: "Team Member", weight: 20 },
      { header: "Allocated", weight: 14, align: "right" },
      { header: "Paid", weight: 14, align: "right" },
      { header: "Payment History", weight: 27 },
      { header: "Pending", weight: 14, align: "right" },
      { header: "Status", weight: 11 },
    ],
    event.members.map((member) => {
      const history = (member.payments || []).length
        ? (member.payments || [])
            .map((payment) =>
              [money(payment.amount), formatDate(payment.paidDate), payment.referenceNote]
                .filter(Boolean)
                .join(" - ")
            )
            .join("\n")
        : "No payment recorded";

      return [
        member.memberName,
        money(member.allocatedAmount),
        money(memberPaid(member)),
        { text: history, color: w.colors.muted },
        money(memberPending(member)),
        statusLabel(memberStatus(member)),
      ];
    })
  );

  w.footer([`Generated on ${formatDate(today())}`, "Generated by MaxLedger"]);
}
