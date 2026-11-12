/** Largest amount the app accepts, the same limit the transaction form uses. */
export const MAX_AMOUNT = 999_999_999_999;

export const round2 = (value: number): number => Math.round(value * 100) / 100;

/** True for a real calendar date written as YYYY-MM-DD (not 2026-02-31). */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Reads an amount typed into a form. Returns it rounded to paise, or null when
 * it is empty, not a number, zero or negative after rounding, or too large.
 */
export function parseMoney(value: unknown): number | null {
  if (value === null || value === undefined) return null;

  const text = String(value).trim();

  if (text === "") return null;

  const number = Number(text);

  if (!Number.isFinite(number)) return null;

  const rounded = round2(number);

  if (rounded <= 0 || rounded > MAX_AMOUNT) return null;

  return rounded;
}
