/**
 * Motion timings and the count-up curve for code that animates outside CSS.
 * Display only. Nothing here touches money, totals or saved data.
 *
 * These match the CSS scale in tokens.css (--duration-fast 120, --duration 200,
 * --duration-slow 320). CSS cannot read from here and this file cannot read
 * from CSS, so if a value changes, change both.
 */
export const COUNT_FIRST_MS = 700;
export const COUNT_UPDATE_MS = 300;
export const FLIP_MS = 200;
/** A deleted row fades out faster than rows slide: closing is quicker than opening. */
export const EXIT_MS = 120;
/** A sheet or dialog leaves in this long. Mirrors --duration-sheet-out; a test keeps them equal. */
export const SHEET_OUT_MS = 160;

/**
 * Value to show `t` (0 to 1) of the way from `from` to `target`. Ease-out
 * cubic. The result is a whole number until t reaches 1, and at t >= 1 it is
 * exactly `target`, so the real figure is always what ends up on screen.
 */
export function countUpValue(from: number, target: number, t: number): number {
  if (t >= 1) return target;
  const clamped = Math.max(0, t);
  const eased = 1 - Math.pow(1 - clamped, 3);
  return Math.round(from + (target - from) * eased);
}
