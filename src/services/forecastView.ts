import type { Bucket, DayRow } from "./forecast";

/**
 * Display helpers for the forecast screen. They only choose which rows to show
 * and how wide to draw a bar. They never change an amount: every figure the
 * screen prints still comes straight from the forecast result, in paise.
 */

/** The table shows at most this many rows. The rest are counted, not listed. */
export const CHANGE_ROWS_CAP = 60;

/** A bar for a non-zero amount is never thinner than this, so it stays visible. */
const MIN_VISIBLE_PCT = 3;

/**
 * The first day, then only the days the known balance moves. A long run of
 * identical days would bury the few days that matter.
 */
export function balanceChangeRows(
  rows: DayRow[],
  cap: number = CHANGE_ROWS_CAP
): { rows: DayRow[]; hidden: number } {
  const changed = rows.filter((row, index) => index === 0 || row.balancePaise !== rows[index - 1].balancePaise);

  return {
    rows: changed.slice(0, cap),
    hidden: Math.max(0, changed.length - cap)
  };
}

/**
 * Income and expense bar widths for each bucket, as whole percents of the
 * largest single amount across all buckets. A zero amount is an empty bar.
 */
export function flowBarWidths(buckets: Bucket[]): Array<{ incomePct: number; expensePct: number }> {
  const largest = buckets.reduce((max, bucket) => Math.max(max, bucket.incomePaise, bucket.expensePaise), 0);

  const width = (amountPaise: number): number => {
    if (largest <= 0 || amountPaise <= 0) return 0;

    return Math.min(100, Math.max(MIN_VISIBLE_PCT, Math.round((amountPaise / largest) * 100)));
  };

  return buckets.map(bucket => ({
    incomePct: width(bucket.incomePaise),
    expensePct: width(bucket.expensePaise)
  }));
}
