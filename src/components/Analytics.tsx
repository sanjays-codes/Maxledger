import { useMemo, useState } from "react";
import { useCountUp } from "../hooks/useCountUp";
import { useMotion } from "../services/motionPref";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
  CartesianGrid
} from "recharts";
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  TrendingDown,
  TrendingUp,
  Wallet
} from "lucide-react";
import type { PendingPayment, Transaction } from "../types";
import EmptyState from "./EmptyState";
import { printPeriodFinancialReport } from "../services/report";
import { exportFinancialReportExcel } from "../services/excel";
import {
  bestIncomeMonth,
  categoryIncreases,
  forecastMonthEnd,
  incomeBySource,
  incomeCategoryChanges,
  incomeSummary,
  monthKeyOf,
  monthlyTrend,
  monthOverMonth,
  monthsBetween,
  previousMonthKey,
  type Change,
  type TrendPoint
} from "../services/insights";
import { addMoney, sumMoney } from "../services/money";
import { computePeriodRange } from "../services/periodRange";
import { calculateTotals } from "../services/totals";

interface Props {
  transactions: Transaction[];
  /** Included in the PDF report so it shows what is still to be collected. */
  pendingPayments: PendingPayment[];
  /** Receives exactly the rows chosen by the period and category filters. */
  onExportCSV: (transactions: Transaction[]) => void;
}

type ReportMode = "monthly" | "yearly" | "custom";

// Chart colours. SVG attributes cannot read CSS variables, so the values from
// tokens.css are repeated here. Green and red keep one meaning: income and
// expenses. The category colours avoid both, and every slice also has a name
// and a percentage in the list, so colour is never the only signal.
const CHART = {
  income: "#42df98",
  expense: "#ff8982",
  grid: "rgba(237, 242, 239, 0.08)",
  axis: "#8a9690",
  tooltipBg: "#171b19",
  tooltipBorder: "rgba(237, 242, 239, 0.2)",
  text: "#edf2ef",
  surface: "#111413"
};

const COLORS = [
  "#60a5fa",
  "#a78bfa",
  "#fbbf24",
  "#fb923c",
  "#f472b6",
  "#38bdf8",
  "#c084fc",
  "#a3aea8"
];

const TOOLTIP_STYLE = {
  background: CHART.tooltipBg,
  border: `1px solid ${CHART.tooltipBorder}`,
  borderRadius: 10,
  color: CHART.text
};

const currency = (amount: number) =>
  `₹${amount.toLocaleString("en-IN", {
    maximumFractionDigits: 0
  })}`;

/** Rupees with the minus sign in front: -₹3,000. */
const signedCurrency = (amount: number) =>
  amount < 0 ? `-${currency(-amount)}` : currency(amount);

const monthName = (month: string) => {
  const [year, mon] = month.split("-").map(Number);

  return new Date(year, mon - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric"
  });
};

/** "▲ ₹200 (20%)", "▼ ₹250 (25%)", "▲ ₹300 (new)" or "No change". */
function describeChange(item: Change): string {
  if (item.change === 0) return "No change";

  const arrow = item.change > 0 ? "▲" : "▼";
  const size = currency(Math.abs(item.change));
  const percent =
    item.percent === null ? "new" : `${Math.abs(item.percent).toFixed(0)}%`;

  return `${arrow} ${size} (${percent})`;
}

/** Colour for a change. For expenses, going up is the bad direction. */
function changeTone(item: Change, upIsGood: boolean): string {
  if (item.change === 0) return "";

  return item.change > 0 === upIsGood ? "income" : "expense";
}

/** "12 Nov 2026" for a "YYYY-MM-DD" date. */
const dateLabel = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);

  return new Date(year, month - 1, day).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
};

const compactCurrency = (amount: number) => {
  if (amount >= 10000000) return `₹${+(amount / 10000000).toFixed(1)}Cr`;
  if (amount >= 100000) return `₹${+(amount / 100000).toFixed(1)}L`;
  if (amount >= 1000) return `₹${+(amount / 1000).toFixed(1)}K`;
  return `₹${amount}`;
};


const monthKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const currentDate = new Date();

export default function Analytics({
  transactions,
  pendingPayments,
  onExportCSV
}: Props) {
  const [mode, setMode] = useState<ReportMode>("monthly");

  // Chosen export categories. An empty list means every category.
  const [exportSelected, setExportSelected] = useState<string[]>([]);

  const [selectedMonth, setSelectedMonth] = useState(
    monthKey(currentDate)
  );

  const [selectedYear, setSelectedYear] = useState(
    String(currentDate.getFullYear())
  );

  const [startDate, setStartDate] = useState(
    `${currentDate.getFullYear()}-01-01`
  );

  const [endDate, setEndDate] = useState(
        new Date(Date.now() - currentDate.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10)
  );

  const years = useMemo(() => {
    const available = transactions
      .map(item => Number(item.date.slice(0, 4)))
      .filter(year => Number.isFinite(year) && year > 0);

    const allYears = [
      currentDate.getFullYear(),
      ...available
    ];

    return [...new Set(allYears)].sort((a, b) => b - a);
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter(item => {
      if (mode === "monthly") {
        return item.date.slice(0, 7) === selectedMonth;
      }

      if (mode === "yearly") {
        return item.date.slice(0, 4) === selectedYear;
      }

      return (
        startDate &&
        endDate &&
        startDate <= endDate &&
        item.date >= startDate &&
        item.date <= endDate
      );
    });
  }, [
    transactions,
    mode,
    selectedMonth,
    selectedYear,
    startDate,
    endDate
  ]);

  const {
    income: totalIncome,
    expenses: totalExpenses,
    savings,
    savingsRate
  } = useMemo(() => calculateTotals(filteredTransactions), [filteredTransactions]);

  const categoryData = useMemo(() => {
    const totals: Record<string, number> = {};

    filteredTransactions
      .filter(item => item.type === "expense")
      .forEach(item => {
        totals[item.category] = addMoney(totals[item.category] || 0, item.amount);
      });

    return Object.entries(totals)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions]);

  // The chart follows the period you picked: six months ending at the chosen
  // month, the twelve months of the chosen year, or the months a custom range
  // touches (latest 12). It never drifts to "today".
  const trendData = useMemo(() => {
    const labelFor = (month: string, withYear: boolean) => {
      const [year, mon] = month.split("-").map(Number);

      return new Date(year, mon - 1, 1).toLocaleDateString("en-IN", {
        month: "short",
        ...(withYear ? { year: "2-digit" as const } : {})
      });
    };

    let points: TrendPoint[];

    if (mode === "yearly") {
      points = monthlyTrend(transactions, `${selectedYear}-12`, 12);
    } else if (mode === "custom") {
      const months = monthsBetween(startDate, endDate, 12);

      points = months.length
        ? monthlyTrend(transactions, months[months.length - 1], months.length)
        : [];
    } else {
      points = monthlyTrend(transactions, selectedMonth, 6);
    }

    return points.map(point => ({
      month: labelFor(point.month, mode !== "yearly"),
      income: point.income,
      expenses: point.expenses
    }));
  }, [transactions, mode, selectedYear, selectedMonth, startDate, endDate]);

  const periodLabel = useMemo(() => {
    if (mode === "monthly") {
      const [year, month] = selectedMonth.split("-").map(Number);

      return new Date(year, month - 1, 1)
        .toLocaleDateString("en-IN", {
          month: "long",
          year: "numeric"
        });
    }

    if (mode === "yearly") {
      return selectedYear;
    }

    return startDate && endDate
      ? `${startDate} to ${endDate}`
      : "Select date range";
  }, [mode, selectedMonth, selectedYear, startDate, endDate]);

  const invalidRange =
    mode === "custom" &&
    (!startDate || !endDate || startDate > endDate);

  const insights = useMemo(() => {
    if (mode !== "monthly") return null;

    const now = new Date();
    const isRunning = selectedMonth === monthKeyOf(now);

    // A month that is still running is compared with the same days of the
    // month before, not with all of it.
    const throughDay = isRunning ? now.getDate() : undefined;
    const change = monthOverMonth(transactions, selectedMonth, throughDay);
    if (!change.hasData) return null;

    const previousName = monthName(previousMonthKey(selectedMonth));

    return {
      previousLabel:
        throughDay === undefined
          ? previousName
          : `${previousName}, same days (1–${throughDay})`,
      change,
      increases: categoryIncreases(transactions, selectedMonth, 3, throughDay),
      forecast:
        selectedMonth === monthKeyOf(now)
          ? forecastMonthEnd(transactions, now)
          : null
    };
  }, [mode, transactions, selectedMonth]);

  // Income insights follow the chosen period in every mode.
  const incomeStats = useMemo(
    () => incomeSummary(filteredTransactions),
    [filteredTransactions]
  );

  // The five biggest sources; anything smaller is grouped so the list stays short.
  const incomeSourceRows = useMemo(() => {
    const sources = incomeBySource(filteredTransactions);
    const top = sources.slice(0, 5);
    const rest = sources.slice(5);

    if (rest.length === 0) return top;

    return [
      ...top,
      {
        category: `Other sources (${rest.length})`,
        total: sumMoney(rest.map(item => item.total)),
        count: rest.reduce((sum, item) => sum + item.count, 0),
        share: rest.reduce((sum, item) => sum + item.share, 0)
      }
    ];
  }, [filteredTransactions]);

  // Monthly view only: which income sources moved against the month before.
  const incomeChanges = useMemo(() => {
    if (mode !== "monthly") return null;

    const now = new Date();
    const throughDay =
      selectedMonth === monthKeyOf(now) ? now.getDate() : undefined;
    const previousName = monthName(previousMonthKey(selectedMonth));

    return {
      previousLabel:
        throughDay === undefined
          ? previousName
          : `${previousName}, same days (1–${throughDay})`,
      items: incomeCategoryChanges(transactions, selectedMonth, 3, throughDay)
    };
  }, [mode, transactions, selectedMonth]);

  // Yearly view only: the month that earned the most.
  const bestMonth = useMemo(
    () =>
      mode === "yearly"
        ? bestIncomeMonth(monthlyTrend(transactions, `${selectedYear}-12`, 12))
        : null,
    [mode, transactions, selectedYear]
  );

  // Categories that exist in the chosen period, for the export filter.
  const exportCategories = useMemo(
    () =>
      [...new Set(filteredTransactions.map(item => item.category))]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [filteredTransactions]
  );

  // Chosen categories that exist in the current period. If none are left
  // (for example after changing the period), the export covers all categories.
  const activeCategories = useMemo(
    () => exportSelected.filter(name => exportCategories.includes(name)),
    [exportSelected, exportCategories]
  );
  const allCategories = activeCategories.length === 0;

  const exportRows = useMemo(
    () =>
      allCategories
        ? filteredTransactions
        : filteredTransactions.filter(item =>
            activeCategories.includes(item.category)
          ),
    [filteredTransactions, activeCategories, allCategories]
  );

  const exportLabel = allCategories
    ? periodLabel
    : `${periodLabel} - ${
        activeCategories.length <= 2
          ? activeCategories.join(", ")
          : `${activeCategories.length} categories`
      }`;

  const toggleExportCategory = (name: string) =>
    setExportSelected(current =>
      current.includes(name)
        ? current.filter(item => item !== name)
        : [...current, name]
    );

  const canExport = !invalidRange && exportRows.length > 0;

  // The report's pending section covers the same dates as its transactions.
  const reportRange = useMemo(
    () =>
      computePeriodRange(mode, {
        day: "",
        month: selectedMonth,
        year: selectedYear,
        from: startDate,
        to: endDate
      }),
    [mode, selectedMonth, selectedYear, startDate, endDate]
  );

  const exportPDF = () => {
    printPeriodFinancialReport(
      exportRows,
      exportLabel,
      // Pending payments have no category, so only add them to the full report.
      allCategories ? pendingPayments : undefined,
      { from: reportRange.from, to: reportRange.to }
    );
  };

  const exportExcel = () => {
    void exportFinancialReportExcel(exportRows, exportLabel);
  };

  // Step the chosen month back or forward. A cleared month input is ignored.
  const shiftMonth = (delta: number) => {
    const [year, month] = selectedMonth.split("-").map(Number);

    if (!year || !month) return;

    setSelectedMonth(monthKey(new Date(year, month - 1 + delta, 1)));
  };

  const isCurrentMonth = selectedMonth >= monthKey(currentDate);

  // Display only: the exact figures are what the screen shows when it stops.
  const { reduced } = useMotion();
  const shownSavings = useCountUp(savings, "analytics-savings");
  const shownIncome = useCountUp(totalIncome, "analytics-income");
  const shownExpenses = useCountUp(totalExpenses, "analytics-expenses");
  const chartMotion = {
    isAnimationActive: !reduced,
    animationDuration: 600,
    animationEasing: "ease-out" as const
  };

  return (
    <section className="analytics-page">
      <div className="welcome">
        <p>Financial insights</p>
        <h2>Your analytics.</h2>
        <span>Understand where your money goes.</span>
      </div>

      <section className="analytics-panel">
        <div className="analytics-heading">
          <h3>Report period</h3>
          <p>Pick a period to analyse or export.</p>
        </div>

        <div className="filter-tabs">
          <button
            className={mode === "monthly" ? "filter-active" : ""}
            onClick={() => setMode("monthly")}
          >
            Monthly
          </button>

          <button
            className={mode === "yearly" ? "filter-active" : ""}
            onClick={() => setMode("yearly")}
          >
            Yearly
          </button>

          <button
            className={mode === "custom" ? "filter-active" : ""}
            onClick={() => setMode("custom")}
          >
            Custom
          </button>
        </div>

        {mode === "monthly" && (
          <div className="an-month-nav">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft size={18} strokeWidth={1.5} />
            </button>

            <label className="analytics-date-control">
              Select month
              <input
                type="month"
                value={selectedMonth}
                onChange={event => setSelectedMonth(event.target.value)}
              />
            </label>

            <button
              type="button"
              aria-label="Next month"
              disabled={isCurrentMonth}
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight size={18} strokeWidth={1.5} />
            </button>
          </div>
        )}

        {mode === "yearly" && (
          <label className="analytics-date-control">
            Select year
            <select
              value={selectedYear}
              onChange={event => setSelectedYear(event.target.value)}
            >
              {years.map(year => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
        )}

        {mode === "custom" && (
          <div className="analytics-custom-range">
            <label>
              From
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={event => setStartDate(event.target.value)}
              />
            </label>

            <label>
              To
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={event => setEndDate(event.target.value)}
              />
            </label>
          </div>
        )}

        <details className="an-export">
          <summary>
            <Download size={18} strokeWidth={1.5} aria-hidden="true" /> Export report
            <span>{canExport ? `${exportRows.length} rows` : "Nothing to export"}</span>
          </summary>

        <div className="analytics-export">
          <div
            className="analytics-export-categories"
            role="group"
            aria-label="Categories to export"
          >
            <span className="analytics-export-categories-title">
              Categories
            </span>
            <div className="chip-row chip-row-wrap">
              <button
                type="button"
                className={`filter-chip${
                  allCategories ? " filter-chip-active" : ""
                }`}
                aria-pressed={allCategories}
                onClick={() => setExportSelected([])}
                disabled={invalidRange}
              >
                All categories
              </button>
              {exportCategories.map(name => {
                const selected = activeCategories.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    className={`filter-chip${
                      selected ? " filter-chip-active" : ""
                    }`}
                    aria-pressed={selected}
                    onClick={() => toggleExportCategory(name)}
                    disabled={invalidRange}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="analytics-export-count" aria-live="polite">
            {invalidRange
              ? "Fix the date range to export."
              : `${exportRows.length} transaction${
                  exportRows.length === 1 ? "" : "s"
                } · ${exportLabel}`}
          </p>

          <div className="analytics-export-buttons">
            <button
              type="button"
              className="add-button analytics-export-primary"
              onClick={exportPDF}
              disabled={!canExport}
            >
              <Download size={18} strokeWidth={1.5} aria-hidden="true" /> PDF
            </button>
            <button
              type="button"
              className="add-button"
              onClick={exportExcel}
              disabled={!canExport}
            >
              <Download size={18} strokeWidth={1.5} aria-hidden="true" /> Excel
            </button>
            <button
              type="button"
              className="add-button"
              onClick={() => onExportCSV(exportRows)}
              disabled={!canExport}
            >
              <Download size={18} strokeWidth={1.5} aria-hidden="true" /> CSV
            </button>
          </div>
        </div>
        </details>
      </section>

      {invalidRange ? (
        <EmptyState
          icon={<CalendarDays />}
          title="Check your date range"
          hint="The start date must be on or before the end date."
        />
      ) : (
        <>
          <section className="an-hero" aria-label="Financial summary">
            <span className="an-eyebrow">{periodLabel} · Net savings</span>
            <h3
              className={savings < 0 ? "an-hero-amount an-negative" : "an-hero-amount"}
              aria-label={signedCurrency(savings)}
            >
              <span aria-hidden="true">{signedCurrency(shownSavings)}</span>
            </h3>
            <span className="double-rule mx-grow-x" aria-hidden="true" />

            <div
              className="an-rate"
              role="progressbar"
              aria-label="Savings rate"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(Math.min(100, Math.max(0, savingsRate)))}
            >
              <span
                className="mx-grow-x"
                style={{ width: `${Math.min(100, Math.max(0, savingsRate))}%` }}
              />
            </div>

            <p className="an-rate-text">
              {totalIncome <= 0
                ? totalExpenses > 0
                  ? "No income in this period"
                  : "No activity in this period"
                : savingsRate >= 0
                  ? `Saving ${savingsRate.toFixed(1)}% of income`
                  : `Spent ${(100 - savingsRate).toFixed(1)}% of income`}
            </p>

            <div className="an-flows">
              <div className="an-flow an-flow-in">
                <TrendingUp size={18} strokeWidth={1.5} aria-hidden="true" />
                <span>Income</span>
                <strong aria-label={currency(totalIncome)}>{currency(shownIncome)}</strong>
              </div>

              <div className="an-flow an-flow-out">
                <TrendingDown size={18} strokeWidth={1.5} aria-hidden="true" />
                <span>Expenses</span>
                <strong aria-label={currency(totalExpenses)}>{currency(shownExpenses)}</strong>
              </div>
            </div>
          </section>

          {insights && (
            <section className="analytics-panel" aria-label="Spending insights">
              <div className="analytics-heading">
                <h3>Spending insights</h3>
                <p>Compared with {insights.previousLabel}</p>
              </div>

              <div className="an-deltas">
                <article className="an-delta">
                  <span>Income</span>
                  <h3 className={`an-tone-${changeTone(insights.change.income, true) || "flat"}`}>
                    {describeChange(insights.change.income)}
                  </h3>
                </article>

                <article className="an-delta">
                  <span>Expenses</span>
                  <h3 className={`an-tone-${changeTone(insights.change.expenses, false) || "flat"}`}>
                    {describeChange(insights.change.expenses)}
                  </h3>
                </article>

                <article className="an-delta">
                  <span>Net savings</span>
                  <h3 className={`an-tone-${changeTone(insights.change.savings, true) || "flat"}`}>
                    {describeChange(insights.change.savings)}
                  </h3>
                </article>
              </div>

              <div className="insight-block">
                <h4>Biggest increases</h4>

                {insights.increases.length === 0 ? (
                  <p className="insight-note">
                    No category cost more than last month.
                  </p>
                ) : (
                  <div className="analytics-category-list">
                    {insights.increases.map(item => (
                      <div className="analytics-category-row" key={item.category}>
                        <span>{item.category}</span>
                        <strong className="expense-text">
                          {describeChange(item)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {insights.forecast && (
                <div className="insight-block">
                  <h4>Month-end forecast</h4>

                  <div className="an-delta an-forecast">
                    <span>Expected balance on the last day</span>
                    <h3
                      className={
                        insights.forecast.projectedEndBalance < 0 ? "expense" : ""
                      }
                    >
                      {signedCurrency(insights.forecast.projectedEndBalance)}
                    </h3>
                  </div>

                  <p className="insight-note">
                    Balance today {signedCurrency(insights.forecast.balanceNow)}, minus about{" "}
                    {currency(insights.forecast.projectedExpenses)} more spending
                    ({currency(insights.forecast.dailySpend)} a day for the{" "}
                    {insights.forecast.daysLeft} days left). New income is not
                    guessed.
                    {insights.forecast.early &&
                      " It is early in the month, so this is a rough guess."}
                  </p>
                </div>
              )}
            </section>
          )}

          <section className="analytics-panel" aria-label="Income insights">
            <div className="analytics-heading">
              <h3>Income insights</h3>
              <p>{periodLabel}</p>
            </div>

            {incomeStats.count === 0 ? (
              <EmptyState
                compact
                icon={<TrendingUp size={18} strokeWidth={1.5} />}
                title="No income in this period"
                hint="Pick another period or add an income entry."
              />
            ) : (
              <>
                <div className="an-deltas">
                  <article className="an-delta">
                    <span>Entries</span>
                    <h3>{incomeStats.count}</h3>
                  </article>

                  <article className="an-delta">
                    <span>Average</span>
                    <h3 className="income">{currency(incomeStats.average)}</h3>
                  </article>

                  <article className="an-delta">
                    <span>Largest</span>
                    <h3 className="income">
                      {currency(incomeStats.largest?.amount ?? 0)}
                    </h3>
                  </article>
                </div>

                {incomeStats.largest && (
                  <p className="insight-note">
                    Largest income: {incomeStats.largest.title} on{" "}
                    {dateLabel(incomeStats.largest.date)}.
                    {bestMonth &&
                      ` Best month: ${monthName(bestMonth.month)} (${currency(
                        bestMonth.income
                      )}).`}
                  </p>
                )}

                <div className="insight-block">
                  <h4>Income sources</h4>

                  <div className="an-cat-list">
                    {incomeSourceRows.map(item => (
                      <div className="an-cat-row" key={item.category}>
                        <div className="an-cat-line">
                          <span
                            className="an-dot"
                            style={{ background: CHART.income }}
                          />
                          <span className="an-cat-name">{item.category}</span>
                          <span className="an-cat-share">
                            {item.share.toFixed(0)}%
                          </span>
                          <strong>{currency(item.total)}</strong>
                        </div>

                        <div className="an-cat-bar">
                          <span
                            className="mx-grow-x"
                            style={{
                              width: `${item.share}%`,
                              background: CHART.income
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {incomeChanges && incomeChanges.items.length > 0 && (
              <div className="insight-block">
                <h4>Income changes</h4>

                <div className="analytics-category-list">
                  {incomeChanges.items.map(item => (
                    <div className="analytics-category-row" key={item.category}>
                      <span>{item.category}</span>
                      <strong
                        className={`an-tone-${changeTone(item, true) || "flat"}`}
                      >
                        {describeChange(item)}
                      </strong>
                    </div>
                  ))}
                </div>

                <p className="insight-note">
                  Compared with {incomeChanges.previousLabel}
                </p>
              </div>
            )}
          </section>

          {mode === "yearly" && (
            <section className="analytics-panel">
              <div className="analytics-heading">
                <h3>Yearly summary</h3>
                <p>{selectedYear}</p>
              </div>

              <div className="analytics-summary">
                <article className="an-delta">
                  <span>Yearly income</span>
                  <h3 className="income">{currency(totalIncome)}</h3>
                </article>

                <article className="an-delta">
                  <span>Yearly expenses</span>
                  <h3 className="expense">{currency(totalExpenses)}</h3>
                </article>

                <article className="an-delta">
                  <span>Yearly net savings</span>
                  <h3>{signedCurrency(savings)}</h3>
                </article>
              </div>
            </section>
          )}

          <section className="analytics-panel">
            <div className="analytics-heading">
              <h3>Income vs expenses</h3>
              <p>
                {mode === "yearly"
                  ? `Monthly trend · ${selectedYear}`
                  : mode === "custom"
                    ? "Months in your range"
                    : `6 months to ${monthName(selectedMonth)}`}
              </p>
            </div>

            {trendData.every(
              item => item.income === 0 && item.expenses === 0
            ) ? (
              <EmptyState
                compact
                icon={<BarChart3 size={18} strokeWidth={1.5} />}
                title="No trends yet"
                hint="Add transactions to see your monthly trends."
              />
            ) : (
              <div className="analytics-chart">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={trendData} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} />
                    <XAxis dataKey="month" stroke={CHART.axis} tick={{ fontSize: 12 }} />
                    <YAxis
                      stroke={CHART.axis}
                      tick={{ fontSize: 12 }}
                      width={56}
                      tickFormatter={(value: number) => compactCurrency(value)}
                    />
                    <Tooltip
                      formatter={value => currency(Number(value))}
                      contentStyle={TOOLTIP_STYLE}
                      itemStyle={{ color: CHART.text }}
                      labelStyle={{ color: CHART.text }}
                    />
                    <Legend />
                    <Bar
                      dataKey="income"
                      name="Income"
                      fill={CHART.income}
                      radius={[5, 5, 0, 0]}
                      {...chartMotion}
                    />
                    <Bar
                      dataKey="expenses"
                      name="Expenses"
                      fill={CHART.expense}
                      radius={[5, 5, 0, 0]}
                      {...chartMotion}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="analytics-panel">
            <div className="analytics-heading">
              <h3>Spending breakdown</h3>
              <p>By category · {periodLabel}</p>
            </div>

            {categoryData.length === 0 ? (
              <EmptyState
                compact
                icon={<Wallet size={18} strokeWidth={1.5} />}
                title="No expenses in this period"
                hint="Pick another period or add an expense."
              />
            ) : (
              <>
                <div className="analytics-chart an-donut">
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie
                        data={categoryData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={90}
                        innerRadius={52}
                        paddingAngle={categoryData.length > 1 ? 3 : 0}
                        stroke={CHART.surface}
                        {...chartMotion}
                      >
                        {categoryData.map((item, index) => (
                          <Cell
                            key={item.name}
                            fill={COLORS[index % COLORS.length]}
                          />
                        ))}
                      </Pie>

                      <Tooltip
                        formatter={value => currency(Number(value))}
                        contentStyle={TOOLTIP_STYLE}
                        itemStyle={{ color: CHART.text, fontWeight: 500 }}
                        labelStyle={{ color: CHART.text }}
                      />

                    </PieChart>
                  </ResponsiveContainer>

                  <div className="an-donut-center">
                    <span>Total spent</span>
                    <strong>{currency(totalExpenses)}</strong>
                  </div>
                </div>

                <div className="an-cat-list">
                  {categoryData.map((item, index) => {
                    const share =
                      totalExpenses > 0 ? (item.value / totalExpenses) * 100 : 0;
                    const color = COLORS[index % COLORS.length];

                    return (
                      <div className="an-cat-row" key={item.name}>
                        <div className="an-cat-line">
                          <span className="an-dot" style={{ background: color }} />
                          <span className="an-cat-name">{item.name}</span>
                          <span className="an-cat-share">{share.toFixed(0)}%</span>
                          <strong>{currency(item.value)}</strong>
                        </div>

                        <div className="an-cat-bar">
                          <span className="mx-grow-x" style={{ width: `${share}%`, background: color }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </section>
  );
}
