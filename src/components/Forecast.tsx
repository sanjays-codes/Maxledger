import { lazy, Suspense, useMemo, useState } from "react";
import { AlertTriangle, Info, TrendingUp } from "lucide-react";
import EmptyState from "./EmptyState";
import ChartBoundary from "./ChartBoundary";
import ChartSkeleton from "./ChartSkeleton";
import MoneyText from "./MoneyText";
import {
  buildForecast,
  forecastWindow,
  type Bucket,
  type ForecastInput,
  type ForecastItem,
  type ForecastPeriod,
  type ForecastWarning
} from "../services/forecast";
import { formatDate, money } from "../services/format";
import { fromPaise } from "../services/money";
import { addDays } from "../services/recurrence";
import { localToday } from "../services/pendingMath";
import { balanceChangeRows, flowBarWidths } from "../services/forecastView";
import { useMotion } from "../services/motionPref";

const PERIODS: { id: ForecastPeriod; label: string }[] = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "6m", label: "6 months" },
  { id: "custom", label: "Custom" }
];

// Loaded on demand so the chart library is not part of the first download.
const ForecastBalanceChart = lazy(() => import("./ForecastBalanceChart"));

const rupees = (paise: number): string => money(fromPaise(paise));

const compact = (value: number): string => {
  const size = Math.abs(value);
  const sign = value < 0 ? "-" : "";

  if (size >= 10_000_000) return `${sign}${(size / 10_000_000).toFixed(1)}Cr`;
  if (size >= 100_000) return `${sign}${(size / 100_000).toFixed(1)}L`;
  if (size >= 1_000) return `${sign}${(size / 1_000).toFixed(0)}k`;

  return `${value}`;
};

const shortDate = (value: string): string =>
  new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

const bucketLabel = (bucket: Bucket): string =>
  bucket.granularity === "week"
    ? shortDate(bucket.label)
    : new Date(`${bucket.label}-01T00:00:00`).toLocaleDateString("en-IN", {
        month: "short",
        year: "2-digit"
      });

const KIND_LABEL: Record<ForecastItem["kind"], string> = {
  receipt: "Expected receipt",
  recurring_income: "Recurring income",
  recurring_expense: "Recurring payment"
};

function WarningRow({ warning }: { warning: ForecastWarning }) {
  const Icon = warning.severity === "info" ? Info : AlertTriangle;

  return (
    <li className={`pl-warning pl-sev-${warning.severity}`}>
      <Icon size={18} aria-hidden="true" />

      <div>
        <strong>{warning.title}</strong>
        <p>{warning.message}</p>
        <small>How this was worked out: {warning.basis}</small>
      </div>
    </li>
  );
}

function ItemList({ items, empty }: { items: ForecastItem[]; empty: string }) {
  if (items.length === 0) return <p className="pl-muted">{empty}</p>;

  return (
    <ul className="pl-list">
      {items.slice(0, 12).map(item => (
        <li key={item.id}>
          <div>
            <strong>{item.label}</strong>
            <small>
              {KIND_LABEL[item.kind]} · {formatDate(item.date)}
              {item.dueDate ? ` (was due ${formatDate(item.dueDate)})` : ""}
            </small>
          </div>

          <span className={item.direction === "in" ? "pl-in" : "pl-out"}>
            {item.direction === "in" ? "+" : "-"}
            {rupees(item.amountPaise)}
          </span>
        </li>
      ))}

      {items.length > 12 && <li className="pl-muted">and {items.length - 12} more</li>}
    </ul>
  );
}

export default function Forecast(props: ForecastInput) {
  const { transactions, pendingPayments, recurringEntries, cashDistributions, deletedTransactionIds } =
    props;

  const today = useMemo(() => localToday(), []);
  const { reduced } = useMotion();
  const [period, setPeriod] = useState<ForecastPeriod>("30d");
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(() => addDays(today, 29));
  const [withEstimate, setWithEstimate] = useState(false);

  const range = useMemo(
    () => forecastWindow(period, today, { from: customFrom, to: customTo }),
    [period, today, customFrom, customTo]
  );

  const result = useMemo(
    () =>
      range
        ? buildForecast(
            { transactions, pendingPayments, recurringEntries, cashDistributions, deletedTransactionIds },
            { window: range, today }
          )
        : null,
    [range, today, transactions, pendingPayments, recurringEntries, cashDistributions, deletedTransactionIds]
  );

  const showEstimate = withEstimate && !!result?.estimate.available;

  const balanceData = useMemo(
    () =>
      (result?.rows ?? []).map(row => ({
        date: row.date,
        known: fromPaise(row.balancePaise),
        estimate: fromPaise(row.balanceWithEstimatePaise)
      })),
    [result]
  );

  const flowBars = useMemo(() => flowBarWidths(result?.buckets ?? []), [result]);

  const changeRows = useMemo(() => balanceChangeRows(result?.rows ?? []), [result]);

  const chartSummary = result
    ? `Projected balance from ${formatDate(result.window.from)} to ${formatDate(result.window.to)}. It starts at ${rupees(result.openingPaise)}, ends at ${rupees(result.closingPaise)}, and is lowest at ${rupees(result.lowest.balancePaise)} on ${formatDate(result.lowest.date)}.`
    : "";

  return (
    <section className="pl-forecast" aria-label="Cash-flow forecast">
      <div className="pl-chips" role="group" aria-label="Forecast period">
        {PERIODS.map(item => (
          <button
            key={item.id}
            type="button"
            className="mx-chip"
            aria-pressed={period === item.id}
            onClick={() => setPeriod(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {period === "custom" && (
        <div className="pl-custom">
          <label>
            From
            <input
              type="date"
              value={customFrom}
              min={today}
              onChange={event => setCustomFrom(event.target.value)}
            />
          </label>

          <label>
            To
            <input
              type="date"
              value={customTo}
              min={customFrom || today}
              onChange={event => setCustomTo(event.target.value)}
            />
          </label>
        </div>
      )}

      {!range && (
        <p className="pl-notice" role="alert">
          Choose a start date and an end date that is the same day or later.
        </p>
      )}

      {range?.note && <p className="pl-notice">{range.note}</p>}

      {result?.status === "empty" && (
        <EmptyState
          icon={<TrendingUp size={28} />}
          title="Nothing to forecast yet"
          hint="Add transactions, pending payments with an expected date, or recurring entries. The forecast only uses records you have entered."
        />
      )}

      {result && result.status === "ok" && (
        <>
          <article className="pl-hero mx-card mx-card--hero">
            <p className="pl-badge">Forecast, not a record</p>
            <span>Projected balance on {formatDate(result.window.to)}</span>
            <strong className="pl-hero-amount">
              <MoneyText text={rupees(result.closingPaise)} />
            </strong>

            {result.closingPaise < 0 && (
              <p className="pl-below">
                <AlertTriangle size={16} aria-hidden="true" />
                Below zero on this date
              </p>
            )}

            <dl>
              <div>
                <dt>Start of period</dt>
                <dd>
                  <MoneyText text={rupees(result.openingPaise)} />
                </dd>
              </div>

              <div>
                <dt>Expected in</dt>
                <dd>
                  +<MoneyText text={rupees(result.incomePaise)} />
                </dd>
              </div>

              <div>
                <dt>Scheduled out</dt>
                <dd>
                  -<MoneyText text={rupees(result.expensesPaise)} />
                </dd>
              </div>
            </dl>

            {showEstimate && (
              <p className="pl-estimate">
                With your usual spending (estimate): {rupees(result.closingWithEstimatePaise)}
              </p>
            )}
          </article>

          <div className="pl-card pl-main-chart">
            <h3>Daily projected balance</h3>

            <ul className="pl-legend" aria-label="Legend">
              <li>
                <span className="pl-swatch pl-swatch-known" aria-hidden="true" />
                Known items
              </li>
              {showEstimate && (
                <li>
                  <span className="pl-swatch pl-swatch-estimate" aria-hidden="true" />
                  With usual spending (estimate)
                </li>
              )}
            </ul>

            <div className="pl-chart" role="img" aria-label={chartSummary}>
              <ChartBoundary>
                <Suspense fallback={<ChartSkeleton label="Loading balance chart" />}>
                  <ForecastBalanceChart
                    data={balanceData}
                    showEstimate={showEstimate}
                    animate={!reduced}
                    formatMoney={money}
                    formatCompact={compact}
                    formatShortDate={shortDate}
                    formatLongDate={formatDate}
                  />
                </Suspense>
              </ChartBoundary>
            </div>

            <p className="pl-chart-summary">{chartSummary}</p>

            {result.estimate.available ? (
              <label className="pl-check">
                <input
                  type="checkbox"
                  checked={withEstimate}
                  onChange={event => setWithEstimate(event.target.checked)}
                />
                Include my usual spending (estimate of {rupees(result.estimate.dailyPaise)} a day)
              </label>
            ) : (
              <p className="pl-muted">Usual spending estimate: {result.estimate.reason}</p>
            )}

            <details className="pl-chart-table">
              <summary>View as table</summary>
              <table>
                <caption className="pl-sr-only">Projected balance on the days it changes</caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Known balance</th>
                    {showEstimate && <th scope="col">With estimate</th>}
                  </tr>
                </thead>
                <tbody>
                  {changeRows.rows.map(row => (
                    <tr key={row.date}>
                      <th scope="row">{formatDate(row.date)}</th>
                      <td>{rupees(row.balancePaise)}</td>
                      {showEstimate && <td>{rupees(row.balanceWithEstimatePaise)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {changeRows.hidden > 0 && (
                <p className="pl-muted">and {changeRows.hidden} more days when the balance changes</p>
              )}
            </details>
          </div>

          <div className="pl-card">
            <h3>Warnings</h3>

            {result.warnings.length === 0 ? (
              <p className="pl-muted">
                No warnings. Based only on dated receipts and recurring entries; spending you have
                not scheduled is not included.
              </p>
            ) : (
              <ul className="pl-warnings">
                {result.warnings.map(warning => (
                  <WarningRow key={warning.id} warning={warning} />
                ))}
              </ul>
            )}
          </div>

          <dl className="pl-stats">
            <div>
              <dt>Balance today (actual)</dt>
              <dd>
                <MoneyText text={rupees(result.currentBalancePaise)} />
              </dd>
              <small>All recorded transactions, same as Home</small>
            </div>

            <div>
              <dt>Customer receipts expected</dt>
              <dd>
                <MoneyText text={rupees(result.receiptsPaise)} />
              </dd>
              <small>Not part of your balance until received</small>
            </div>

            <div>
              <dt>Recurring payments</dt>
              <dd>
                <MoneyText text={rupees(result.recurringExpensesPaise)} />
              </dd>
              <small>{result.upcomingBills.length} scheduled</small>
            </div>

            <div>
              <dt>Lowest projected balance</dt>
              <dd>
                <MoneyText text={rupees(result.lowest.balancePaise)} />
              </dd>
              <small>On {formatDate(result.lowest.date)}</small>
            </div>
          </dl>

          <div className="pl-card">
            <h3>Expected income and payments</h3>

            <ul className="pl-flow">
              {result.buckets.map((bucket, index) => (
                <li key={bucket.label}>
                  <span className="pl-flow-name">{bucketLabel(bucket)}</span>

                  <span className="pl-flow-bars" aria-hidden="true">
                    <span className="pl-flow-in" style={{ width: `${flowBars[index]?.incomePct ?? 0}%` }} />
                    <span className="pl-flow-out" style={{ width: `${flowBars[index]?.expensePct ?? 0}%` }} />
                  </span>

                  <span className="pl-flow-nums">
                    <span>In +{rupees(bucket.incomePaise)}</span>
                    <span>Out -{rupees(bucket.expensePaise)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {result.window.days > 35 && (
            <div className="pl-card">
              <h3>Projected balance by month</h3>

              <ul className="pl-list">
                {result.monthEnd.map(month => (
                  <li key={month.label}>
                    <div>
                      <strong>{bucketLabel(month)}</strong>
                      <small>
                        In +{rupees(month.incomePaise)} · Out -{rupees(month.expensePaise)}
                      </small>
                    </div>

                    <span className={month.endBalancePaise < 0 ? "pl-out" : ""}>
                      {rupees(month.endBalancePaise)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pl-card">
            <h3>Upcoming payments</h3>
            <ItemList items={result.upcomingBills} empty="No recurring payments are scheduled in this period." />
          </div>

          <div className="pl-card">
            <h3>Expected customer receipts</h3>
            <ItemList items={result.expectedReceipts} empty="No dated customer receipts fall in this period." />
          </div>

          <div className="pl-card">
            <h3>Actual compared with forecast</h3>

            {result.comparison.actual.hasData ? (
              <dl className="pl-compare">
                <div>
                  <dt>
                    Actual, {formatDate(result.comparison.actual.from)} to{" "}
                    {formatDate(result.comparison.actual.to)}
                  </dt>
                  <dd>
                    Net {rupees(result.comparison.actual.netPaise)} (in{" "}
                    {rupees(result.comparison.actual.incomePaise)}, out{" "}
                    {rupees(result.comparison.actual.expensePaise)})
                  </dd>
                </div>

                <div>
                  <dt>
                    Forecast, {formatDate(result.window.from)} to {formatDate(result.window.to)}
                  </dt>
                  <dd>
                    Net {rupees(result.comparison.forecastNetPaise)} (known items only)
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="pl-muted">No transactions were recorded in the {result.window.days} days before today.</p>
            )}

            <p className="pl-muted">
              The forecast lists only dated receipts and recurring payments, so it will usually
              look smaller than actual spending.
            </p>
          </div>

          <p className="pl-method">
            How it works: balance today (all recorded transactions) + expected receipts (remaining
            amount of pending payments with an expected date) - recurring payments not yet recorded.
            Received money only changes your balance when you record it. Paid and cancelled payments,
            and recurring entries already recorded, are left out.
          </p>
        </>
      )}
    </section>
  );
}
