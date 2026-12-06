/**
 * Chart colours, read from the design tokens in tokens.css.
 *
 * Recharts draws SVG, and its colour props need real values, so they are read
 * once from the page's CSS variables instead of being copied here as hex. If
 * a token is renamed in tokens.css, the charts follow it.
 *
 * One accent per chart: green is money in, and money out is the neutral
 * --muted. Green against red fails the colour-blind check (deutan delta E 4.3,
 * the minimum is 6), so red is kept for real alerts only. Green against
 * --muted measures 12.0 (deutan) and 18.1 (normal vision), both passing.
 */
export interface ChartTheme {
  income: string;
  expense: string;
  grid: string;
  axis: string;
  text: string;
  tooltipBg: string;
  tooltipBorder: string;
  cursor: string;
  mono: string;
  /** Dashed estimate line. Neutral, so it is told apart by its dashes, not by colour. */
  estimate: string;
  /** The zero line on a balance chart. */
  zero: string;
}

export function readChartTheme(): ChartTheme {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim() || "currentColor";

  return {
    income: read("--green"),
    expense: read("--muted"),
    grid: read("--border-subtle"),
    axis: read("--muted"),
    text: read("--text"),
    tooltipBg: read("--surface-3"),
    tooltipBorder: read("--border-strong"),
    cursor: read("--border-subtle"),
    mono: read("--font-mono"),
    estimate: read("--text-2"),
    zero: read("--border-strong")
  };
}
