import type { AppData } from "../types";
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
import { buildLedgerModel, monthLabel, noteText, type CategoryRow, type TypeStats } from "./reportModel";
import { auth } from "./supabase";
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

function analysisHtml(title: string, noun: string, stats: TypeStats, rows: CategoryRow[], tone: "income" | "expense"): string {
  const highest = stats.highest
    ? `<p class="subtitle">${escapeHtml(
        `Highest ${noun === "expenses" ? "expense" : noun}: ${money(stats.highest.amount)} - ${stats.highest.title} (${stats.highest.category}, ${formatDate(stats.highest.date)})`
      )}</p>`
    : "";

  return `
    <h2>${title}</h2>
    ${summaryCards(
      [
        { label: `Total ${noun}`, value: money(stats.total), tone },
        { label: "Entries", value: String(stats.count) },
        { label: `Average ${noun}`, value: money(stats.average) }
      ],
      3
    )}
    ${highest}
    ${tableOrEmpty(
      {
        headers: ["Category", "Entries", "Amount", "Share"],
        rows: rows
          .map(item =>
            row(
              [escapeHtml(item.category), String(item.count), money(item.total), `${item.share.toFixed(1)}%`],
              ["", "", tone, ""]
            )
          )
          .join("")
      },
      ""
    )}`;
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
  includeMonthly
}: ReportOptions): string {
  const model = buildLedgerModel(transactions);
  const sorted = model.transactions;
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
          rows: [...model.months]
            .reverse()
            .map(m =>
              row(
                [escapeHtml(monthLabel(m.month)), money(m.income), money(m.expenses), money(m.net)],
                ["", "income", "expense", m.net < 0 ? "expense" : "income"]
              )
            )
            .join("")
        },
        "No monthly data available."
      )}`
    : "";

  const body = `
    <div class="doc">
      ${titleBlock(subtitles)}

      ${summaryCards(
        [
          { label: "Total income", value: money(model.income.total), tone: "income" },
          { label: "Total expenses", value: money(model.expense.total), tone: "expense" },
          { label: "Net cash flow", value: money(model.net), tone: model.net < 0 ? "expense" : "income" },
          { label: "Transactions", value: String(model.count) },
          { label: "Average transaction", value: money(model.average) },
          { label: "Highest transaction", value: money(model.highest ? Math.abs(model.highest.amount) : 0) },
          { label: "Savings rate", value: `${model.savingsRate.toFixed(1)}%` },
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
        3
      )}
      <p class="subtitle">Figures cover actual recorded income and expenses in this period only. Pending payments are expected money and are not counted as income. MaxLedger does not track an opening or closing balance, so none is shown.</p>

      ${model.income.count > 0 ? analysisHtml("Income Analysis", "income", model.income, model.incomeCategories, "income") : ""}
      ${model.expense.count > 0 ? analysisHtml("Expense Analysis", "expenses", model.expense, model.expenseCategories, "expense") : ""}

      ${monthly}

      ${pendingSection}

      <h2>Transaction Details</h2>
      ${tableOrEmpty(
        {
          headers: ["Date", "Description", "Category", "Type", "Amount", "Notes"],
          rows: sorted
            .map(item =>
              row(
                [
                  escapeHtml(formatDate(item.date)),
                  escapeHtml(item.title),
                  escapeHtml(item.category),
                  item.type === "income" ? "Income" : "Expense",
                  money(item.amount),
                  escapeHtml(noteText(item, formatDate) || "—").replace(/\n/g, "<br>")
                ],
                ["", "", "", "", item.type, ""]
              )
            )
            .join("")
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

    const preparedFor = auth.currentUser?.displayName?.trim();
    const subtitles = preparedFor
      ? [...options.subtitles, `Prepared for ${preparedFor}`]
      : options.subtitles;

    await savePdfDocument(
      `${safe || "MaxLedger-Report"}-${stamp}.pdf`,
      "ledger",
      writer =>
        drawLedgerReport(writer, {
          subtitles,
          transactions: options.transactions,
          netLabel: options.netLabel,
          includeMonthly: options.includeMonthly,
          pendingPayments: options.pendingPayments,
          pendingRange: options.pendingRange
        }),
      () => buildReportHtml({ ...options, subtitles })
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
