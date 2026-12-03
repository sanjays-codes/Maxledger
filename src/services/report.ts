import type { AppData } from "../types";
import { addMoney, subMoney } from "./money";
import { escapeHtml, formatDate, formatDateTime12, moneyFixed as money } from "./format";
import { PENDING_STATUS_LABELS, receivedTotal, remainingAmount } from "./pendingMath";
import {
  pendingEmptyText,
  pendingIntro,
  pendingOutsideNote,
  summarizePending,
  type SummaryRange
} from "./pendingSummary";
import { localToday } from "./pendingMath";
import { savePdfDocument } from "./pdf";
import { drawLedgerReport } from "./pdfDocuments";
import { calculateTotals } from "./totals";
import {
  footer,
  htmlDocument,
  row,
  summaryCards,
  tableOrEmpty,
  titleBlock,
} from "./reportTemplate";
import { showToast } from "./toast";

type Transactions = AppData["transactions"];

function getCategoryRows(transactions: Transactions): string {
  const categoryTotals: Record<string, number> = {};

  transactions
    .filter(item => item.type === "expense")
    .forEach(item => {
      categoryTotals[item.category] = addMoney(
        categoryTotals[item.category] || 0,
        item.amount
      );
    });

  return Object.entries(categoryTotals)
    .sort((a, b) => b[1] - a[1])
    .map(([category, amount]) =>
      row([escapeHtml(category), money(amount)])
    )
    .join("");
}

function getTransactionRows(transactions: Transactions): string {
  return [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(item =>
      row(
        [
          escapeHtml(item.date),
          escapeHtml(item.title),
          escapeHtml(item.category),
          item.type === "income" ? "Income" : "Expense",
          escapeHtml(item.eventAttendedDate || "—"),
          escapeHtml(item.paymentDate || "—"),
          money(item.amount)
        ],
        ["", "", "", "", "", "", item.type]
      )
    )
    .join("");
}

function getMonthlyRows(transactions: Transactions): string {
  const monthlyTotals: Record<string, { income: number; expenses: number }> = {};

  transactions.forEach(item => {
    const month = item.date.slice(0, 7);

    if (!monthlyTotals[month]) {
      monthlyTotals[month] = { income: 0, expenses: 0 };
    }

    if (item.type === "income") {
      monthlyTotals[month].income = addMoney(monthlyTotals[month].income, item.amount);
    } else {
      monthlyTotals[month].expenses = addMoney(
        monthlyTotals[month].expenses,
        item.amount
      );
    }
  });

  return Object.entries(monthlyTotals)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, values]) =>
      row(
        [
          escapeHtml(month),
          money(values.income),
          money(values.expenses),
          money(subMoney(values.income, values.expenses))
        ],
        ["", "income", "expense", ""]
      )
    )
    .join("");
}

interface ReportOptions {
  /** When given, the report shows what is still waiting to be collected. */
  pendingPayments?: AppData["pendingPayments"];
  /** When given, only pending payments with an event date in it are shown. */
  pendingRange?: SummaryRange;
  title: string;
  subtitles: string[];
  transactions: Transactions;
  netLabel: string;
  /** Include the month-by-month table (full report only). */
  includeMonthly: boolean;
}

/** Builds the full HTML of a ledger report. Exported so it can be tested. */
export function buildReportHtml({
  pendingPayments,
  pendingRange,
  title,
  subtitles,
  transactions,
  netLabel,
  includeMonthly
}: ReportOptions): string {
  const sorted = [...transactions].sort(
    (a, b) => b.date.localeCompare(a.date)
  );

  const totals = calculateTotals(sorted);
  const pending = pendingPayments
    ? summarizePending(pendingPayments, localToday(), pendingRange)
    : null;

  const pendingSection = pending
    ? `
      <h2>Pending Payments</h2>
      ${
        pending.open.length === 0
          ? `<p>${escapeHtml(pendingEmptyText(pending, Boolean(pendingRange)))}</p>`
          : `<p class="subtitle">${escapeHtml(pendingIntro(pending, Boolean(pendingRange)))}</p>` +
            tableOrEmpty(
              {
                headers: [
                  "Category", "Event date", "Expected on",
                  "Expected", "Received", "Remaining", "Status"
                ],
                rows: pending.open
                  .map(item =>
                    row([
                      escapeHtml(item.category || "Pending payment"),
                      escapeHtml(item.eventAttendedDate ? formatDate(item.eventAttendedDate) : "—"),
                      escapeHtml(item.expectedDate ? formatDate(item.expectedDate) : "—"),
                      money(item.expectedAmount),
                      money(receivedTotal(item)),
                      money(remainingAmount(item)),
                      escapeHtml(PENDING_STATUS_LABELS[pending.statusOf(item)])
                    ])
                  )
                  .join("")
              },
              ""
            )
      }${
        pendingRange && pending.outsideCount > 0
          ? `<p class="subtitle">${escapeHtml(pendingOutsideNote(pending))}</p>`
          : ""
      }`
    : "";

  const monthly = includeMonthly
    ? `
      <h2>Monthly Summary</h2>
      ${tableOrEmpty(
        {
          headers: ["Month", "Income", "Expenses", "Net"],
          rows: getMonthlyRows(sorted)
        },
        "No monthly data available."
      )}`
    : "";

  const body = `
    <div class="doc">
      ${titleBlock(subtitles)}

      ${summaryCards(
        [
          { label: "Total income", value: money(totals.income), tone: "income" },
          { label: "Total expenses", value: money(totals.expenses), tone: "expense" },
          { label: netLabel, value: money(totals.savings) },
          { label: "Savings rate", value: `${totals.savingsRate.toFixed(1)}%` },
          ...(pending
            ? [
                { label: "Pending to collect", value: money(pending.outstanding) },
                {
                  label: "Overdue",
                  value: money(pending.overdueAmount),
                  tone: pending.overdueAmount > 0 ? ("expense" as const) : undefined
                }
              ]
            : [])
        ],
        2
      )}

      ${monthly}

      ${pendingSection}

      <h2>Spending by Category</h2>
      ${tableOrEmpty(
        {
          headers: ["Category", "Total spent"],
          rows: getCategoryRows(sorted)
        },
        "No expenses recorded."
      )}

      <h2>Transaction History</h2>
      ${tableOrEmpty(
        {
          headers: [
            "Date", "Title", "Category", "Type",
            "Event date", "Paid on", "Amount"
          ],
          rows: getTransactionRows(sorted)
        },
        "No transactions recorded."
      )}

      ${footer([
        "Generated by MaxLedger. Keep this report private because it contains financial information."
      ])}
    </div>
  `;

  return htmlDocument({ title, theme: "ledger", body });
}

/** Saves a ledger report as a text PDF (image PDF if it has non-Latin text). */
async function saveReport(options: ReportOptions): Promise<void> {
  try {
    const stamp = new Date().toISOString().slice(0, 10);
    const safe = options.title
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    await savePdfDocument(
      `${safe || "MaxLedger-Report"}-${stamp}.pdf`,
      "ledger",
      writer =>
        drawLedgerReport(writer, {
          subtitles: options.subtitles,
          transactions: options.transactions,
          netLabel: options.netLabel,
          includeMonthly: options.includeMonthly,
          pendingPayments: options.pendingPayments,
          pendingRange: options.pendingRange
        }),
      () => buildReportHtml(options)
    );
  } catch (error) {
    console.error("PDF export failed:", error);
    showToast("Unable to create the PDF. Please try again.");
  }
}

export function printFinancialReport(data: AppData): void {
  const title = "MaxLedger Financial Report";

  void saveReport({
    title,
    subtitles: [`Financial Report · Generated ${formatDateTime12()}`],
    transactions: data.transactions,
    pendingPayments: data.pendingPayments,
    netLabel: "Net balance",
    includeMonthly: true
  });
}

export function printPeriodFinancialReport(
  transactions: Transactions,
  periodLabel: string,
  pendingPayments?: AppData["pendingPayments"],
  pendingRange?: SummaryRange
): void {
  const title = `MaxLedger - ${periodLabel}`;

  void saveReport({
    title,
    subtitles: [
      `Financial Report · ${periodLabel}`,
      `Generated ${formatDateTime12()}`
    ],
    transactions,
    pendingPayments,
    pendingRange,
    netLabel: "Net savings",
    includeMonthly: false
  });
}
