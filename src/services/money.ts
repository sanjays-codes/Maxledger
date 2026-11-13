/**
 * Exact money arithmetic.
 *
 * Amounts are stored as rupees with two decimals (125.5). Adding such numbers
 * directly drifts (0.1 + 0.2 is 0.30000000000000004), which can leave a fake
 * balance of a fraction of a paisa. Every sum and difference goes through here:
 * values are turned into whole paise, added as whole numbers, and turned back.
 *
 * The stored format is unchanged, so backups and cloud sync are not affected.
 */

/** Rupees to whole paise. Anything that is not a finite number counts as 0. */
export function toPaise(rupees: unknown): number {
  const value = Number(rupees);

  if (!Number.isFinite(value)) return 0;

  // toPrecision strips binary noise first, so 1.005 rounds to 1.01 as written.
  const paise = Math.round(Number((Math.abs(value) * 100).toPrecision(15)));

  return value < 0 ? -paise : paise;
}

/** Whole paise to rupees. */
export const fromPaise = (paise: number): number => paise / 100;

/** Rounds to the nearest paisa. */
export const round2 = (value: number): number => fromPaise(toPaise(value));

/** Adds amounts exactly. */
export function sumMoney(values: readonly unknown[]): number {
  return fromPaise(values.reduce<number>((total, value) => total + toPaise(value), 0));
}

/** a - b, exactly. */
export const subMoney = (a: unknown, b: unknown): number =>
  fromPaise(toPaise(a) - toPaise(b));

/** a + b, exactly. For running totals inside a loop. */
export const addMoney = (a: unknown, b: unknown): number =>
  fromPaise(toPaise(a) + toPaise(b));
