import { useMemo } from "react";
import { CircleAlert, CircleCheck, Info, Lightbulb } from "lucide-react";
import type { Budget, PendingPayment, RecurringEntry, Transaction } from "../types";
import EmptyState from "./EmptyState";
import { formatDate, money } from "../services/format";
import { localToday } from "../services/pendingMath";
import { buildInsights } from "../services/insightsExtra";
import type { RecommendationTone } from "../services/recommendations";

interface Props {
  transactions: Transaction[];
  pendingPayments: PendingPayment[];
  budgets: Budget[];
  recurringEntries?: RecurringEntry[];
}

const TONE_LABEL: Record<RecommendationTone, string> = {
  watch: "Needs attention",
  info: "Worth knowing",
  good: "Going well"
};

const TONE_RANK: Record<RecommendationTone, number> = { watch: 0, info: 1, good: 2 };

const TONE_ICON = {
  watch: CircleAlert,
  info: Info,
  good: CircleCheck
} satisfies Record<RecommendationTone, typeof Info>;

/**
 * Smart insights: plain-rule observations about the person's own records.
 * Everything is worked out on the device from existing data, nothing is
 * stored, and each card says how its figure was calculated.
 */
export default function SmartInsights({ transactions, pendingPayments, budgets, recurringEntries }: Props) {
  const today = localToday();

  const items = useMemo(
    () => buildInsights({ transactions, pendingPayments, budgets, recurringEntries }, today),
    [transactions, pendingPayments, budgets, recurringEntries, today]
  );

  // Display order only: items that need attention first. The insights themselves are unchanged.
  const ordered = useMemo(
    () => [...items].sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone]),
    [items]
  );
  const counts = useMemo(
    () => ({
      watch: items.filter(item => item.tone === "watch").length,
      info: items.filter(item => item.tone === "info").length,
      good: items.filter(item => item.tone === "good").length
    }),
    [items]
  );

  const hasRecords = transactions.length > 0 || pendingPayments.length > 0;

  if (!hasRecords) {
    return (
      <EmptyState
        icon={<Lightbulb size={28} strokeWidth={1.5} />}
        title="No insights yet"
        hint="Add some income, expenses or pending payments. Insights appear once there is enough real data to compare."
      />
    );
  }

  return (
    <section className="si-page" aria-label="Smart insights">
      <p className="si-note">
        Based only on your own records up to {formatDate(today)}. These are observations, not financial advice or predictions.
      </p>

      {items.length > 0 && (
        <section className="si-hero mx-card mx-card--hero" aria-label="Insights summary">
          <h3 className="si-hero-figure">
            {counts.watch === 0
              ? "Nothing needs attention"
              : `${counts.watch} ${counts.watch === 1 ? "item needs" : "items need"} attention`}
          </h3>
          <p className="si-hero-sub">
            {counts.info} worth knowing · {counts.good} going well
          </p>
        </section>
      )}

      {items.length === 0 ? (
        <EmptyState
          compact
          icon={<CircleCheck size={24} strokeWidth={1.5} />}
          title="Nothing to flag right now"
          hint="Nothing in your records needs attention. Some insights also need a few months of history before they can be shown."
        />
      ) : (
        <ul className="si-list">
          {ordered.map(item => {
            const Icon = TONE_ICON[item.tone];

            return (
              <li key={item.id} className={`si-card si-${item.tone}`}>
                <div className="si-head">
                  <span className="si-icon" aria-hidden="true">
                    <Icon size={18} strokeWidth={1.75} />
                  </span>
                  <div>
                    <span className="si-tag">{TONE_LABEL[item.tone]}</span>
                    <h3>{item.title}</h3>
                  </div>
                </div>

                <p>{item.explanation}</p>

                {item.amount !== null && (
                  <strong className="si-amount">{item.amount < 0 ? `-${money(-item.amount)}` : money(item.amount)}</strong>
                )}

                <details className="si-details">
                  <summary>How this was calculated</summary>
                  <dl>
                    <dt>Compared with</dt>
                    <dd>{item.comparison}</dd>
                    <dt>Method</dt>
                    <dd>{item.method}</dd>
                    <dt>Generated</dt>
                    <dd>{formatDate(item.generatedOn)}</dd>
                  </dl>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
