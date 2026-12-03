/**
 * Native vector charts for the text PDF (sharp at any zoom, tiny files, no
 * images). Each chart has a title, labelled axes or legend and real values.
 * Callers decide whether there is enough data; nothing here invents values.
 */
import type { PdfWriter } from "./pdfWriter";

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

export interface Slice {
  label: string;
  value: number;
}

const INK = "#141a17";
const MUTED = "#5c6963";
const GRID = "#e3e8e5";
export const PALETTE = ["#0e8a56", "#2f7fa3", "#c98a1b", "#7a62a8", "#b53b3b", "#6b7a72"];

/** 125000 -> "Rs. 1.25L". Short labels for axes and bars. */
export function compactMoney(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const trim = (n: number) => String(Number(n.toFixed(2)));

  if (abs >= 1e7) return `${sign}Rs. ${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}Rs. ${trim(abs / 1e5)}L`;
  if (abs >= 1e3) return `${sign}Rs. ${trim(abs / 1e3)}K`;
  return `${sign}Rs. ${trim(abs)}`;
}

/** Rounds a maximum up to 1, 2, 2.5, 5 or 10 times a power of ten. */
export function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const fraction = value / power;
  const step = [1, 2, 2.5, 5, 10].find(candidate => fraction <= candidate) ?? 10;
  return step * power;
}

function setText(w: PdfWriter, size: number, bold = false, color = INK) {
  const s = w.surface;
  s.setFont(bold ? "bold" : "normal");
  s.setFontSize(size);
  s.setTextColor(color);
}

function put(
  w: PdfWriter, value: string, x: number, y: number,
  size: number, opts: { bold?: boolean; color?: string; align?: "left" | "right" | "center" } = {}
) {
  setText(w, size, opts.bold, opts.color);
  w.surface.text(w.safeText(value), x, y, opts.align ?? "left");
}

function fit(w: PdfWriter, value: string, maxWidth: number, size: number, bold = false): string {
  const text = w.safeText(value);
  setText(w, size, bold);
  if (w.surface.textWidth(text) <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && w.surface.textWidth(`${text.slice(0, cut)}...`) > maxWidth) cut -= 1;
  return `${text.slice(0, cut)}...`;
}

function heading(w: PdfWriter, x: number, top: number, width: number, title: string, series?: ChartSeries[]) {
  put(w, title, x, top + 3.2, 10, { bold: true });

  if (!series) return;
  let cursor = x + width;
  for (const item of [...series].reverse()) {
    setText(w, 8);
    const labelWidth = w.surface.textWidth(w.safeText(item.name));
    cursor -= labelWidth;
    put(w, item.name, cursor, top + 3.2, 8, { color: MUTED });
    cursor -= 4;
    w.surface.setFillColor(item.color);
    w.surface.rect(cursor, top + 1.2, 2.6, 2.6, "F", 0.6);
    cursor -= 5;
  }
}

/** Grouped vertical bars: one group per label, one bar per series. */
export function drawBarChart(w: PdfWriter, title: string, labels: string[], series: ChartSeries[], note?: string) {
  const height = 66;

  w.block(height, (x, top, width) => {
    const s = w.surface;
    heading(w, x, top, width, title, series);

    const plotLeft = x + 17;
    const plotRight = x + width - 2;
    const plotTop = top + 9;
    const plotBottom = top + height - 12;
    const max = niceCeil(Math.max(...series.flatMap(item => item.values), 0));
    const yOf = (value: number) => plotBottom - (value / max) * (plotBottom - plotTop);

    s.setLineWidth(0.2);
    s.setDrawColor(GRID);
    for (let tick = 0; tick <= 4; tick += 1) {
      const value = (max / 4) * tick;
      s.line(plotLeft, yOf(value), plotRight, yOf(value));
      put(w, compactMoney(value), plotLeft - 2, yOf(value) + 1, 7, { color: MUTED, align: "right" });
    }

    const groupWidth = (plotRight - plotLeft) / labels.length;
    const barWidth = Math.min(9, (groupWidth * 0.7) / series.length);
    const showValues = labels.length <= 6;

    labels.forEach((label, index) => {
      const groupX = plotLeft + groupWidth * index + groupWidth / 2 - (barWidth * series.length) / 2;
      series.forEach((item, seriesIndex) => {
        const value = item.values[index] ?? 0;
        const barX = groupX + barWidth * seriesIndex;
        const barTop = yOf(value);
        if (value > 0) {
          s.setFillColor(item.color);
          s.rect(barX, barTop, barWidth - 0.6, plotBottom - barTop, "F");
        }
        if (showValues && value > 0) {
          put(w, compactMoney(value), barX + (barWidth - 0.6) / 2, barTop - 1, 6.5, { color: INK, align: "center" });
        }
      });
      put(w, fit(w, label, groupWidth, 7.5), plotLeft + groupWidth * index + groupWidth / 2, plotBottom + 4.5, 7.5, {
        color: MUTED, align: "center"
      });
    });

    if (note) put(w, note, x + width, top + height - 1.5, 7, { color: MUTED, align: "right" });
  });
}

/** One line over labelled points with a zero baseline (for net cash flow). */
export function drawLineChart(w: PdfWriter, title: string, labels: string[], values: number[], color: string, note?: string) {
  const height = 62;

  w.block(height, (x, top, width) => {
    const s = w.surface;
    heading(w, x, top, width, title);

    const plotLeft = x + 17;
    const plotRight = x + width - 6;
    const plotTop = top + 9;
    const plotBottom = top + height - 12;
    const low = Math.min(...values, 0);
    const high = Math.max(...values, 0);
    const stepValue = niceCeil(Math.max(high - low, 1) / 4);
    const min = Math.floor(low / stepValue) * stepValue;
    const max = Math.max(Math.ceil(high / stepValue) * stepValue, min + stepValue);
    const ticks = Math.round((max - min) / stepValue);
    const pad = 3;
    const yOf = (value: number) =>
      plotBottom - pad - ((value - min) / (max - min)) * (plotBottom - plotTop - pad * 2);

    s.setLineWidth(0.2);
    s.setDrawColor(GRID);
    for (let tick = 0; tick <= ticks; tick += 1) {
      const value = min + stepValue * tick;
      s.line(plotLeft, yOf(value), plotRight, yOf(value));
      put(w, compactMoney(value), plotLeft - 2, yOf(value) + 1, 7, { color: MUTED, align: "right" });
    }

    s.setDrawColor(MUTED);
    s.setLineWidth(0.4);
    s.line(plotLeft, yOf(0), plotRight, yOf(0));

    const step = values.length > 1 ? (plotRight - plotLeft) / (values.length - 1) : 0;
    const pointX = (index: number) => plotLeft + step * index;

    s.setDrawColor(color);
    s.setLineWidth(0.7);
    for (let index = 1; index < values.length; index += 1) {
      s.line(pointX(index - 1), yOf(values[index - 1]), pointX(index), yOf(values[index]));
    }

    const showValues = values.length <= 8;
    values.forEach((value, index) => {
      s.setFillColor(value < 0 ? "#b53b3b" : color);
      s.rect(pointX(index) - 1, yOf(value) - 1, 2, 2, "F", 1);
      if (showValues) {
        put(w, compactMoney(value), pointX(index), yOf(value) + (value < 0 ? 4.5 : -2), 6.5, { align: "center" });
      }
      put(w, fit(w, labels[index], Math.max(step, 14), 7.5), pointX(index), plotBottom + 4.5, 7.5, {
        color: MUTED, align: "center"
      });
    });

    if (note) put(w, note, x + width, top + height - 1.5, 7, { color: MUTED, align: "right" });
  });
}

/** Donut with a legend of amount and share. Slices beyond the 5th are grouped as "Other". */
export function drawDonutChart(
  w: PdfWriter,
  title: string,
  slices: Slice[],
  formatMoney: (value: number) => string,
  centerLabel: (total: number) => string = compactMoney
) {
  const sorted = [...slices].filter(item => item.value > 0).sort((a, b) => b.value - a.value);
  const top5 = sorted.slice(0, 5);
  const rest = sorted.slice(5).reduce((sum, item) => sum + item.value, 0);
  const shown = rest > 0 ? [...top5, { label: "Other", value: rest }] : top5;
  const total = shown.reduce((sum, item) => sum + item.value, 0);
  const height = 52;

  w.block(height, (x, top, width) => {
    const s = w.surface;
    if (!s.polygon || total <= 0) return;
    const polygon = s.polygon.bind(s);

    put(w, title, x, top + 3.2, 10, { bold: true });

    const outer = 19;
    const inner = 11;
    const cx = x + outer + 4;
    const cy = top + 9 + outer + 1;
    let angle = -Math.PI / 2;

    shown.forEach((slice, index) => {
      const sweep = (slice.value / total) * Math.PI * 2;
      const steps = Math.max(2, Math.ceil(sweep / 0.06));
      const points: [number, number][] = [];
      for (let i = 0; i <= steps; i += 1) {
        const a = angle + (sweep * i) / steps;
        points.push([cx + Math.cos(a) * outer, cy + Math.sin(a) * outer]);
      }
      for (let i = steps; i >= 0; i -= 1) {
        const a = angle + (sweep * i) / steps;
        points.push([cx + Math.cos(a) * inner, cy + Math.sin(a) * inner]);
      }
      s.setFillColor(PALETTE[index % PALETTE.length]);
      s.setDrawColor("#ffffff");
      s.setLineWidth(0.3);
      polygon(points, "FD");
      angle += sweep;
    });

    put(w, centerLabel(total), cx, cy + 0.6, 7.5, { bold: true, align: "center" });
    put(w, "total", cx, cy + 4, 6.5, { color: MUTED, align: "center" });

    const legendX = cx + outer + 10;
    const right = x + width;
    shown.forEach((slice, index) => {
      const rowY = top + 12 + index * 6.4;
      s.setFillColor(PALETTE[index % PALETTE.length]);
      s.rect(legendX, rowY - 2.6, 2.8, 2.8, "F", 0.6);
      put(w, fit(w, slice.label, right - legendX - 52, 8.5, true), legendX + 5, rowY, 8.5, { bold: true });
      put(w, `${formatMoney(slice.value)}  (${((slice.value / total) * 100).toFixed(1)}%)`, right, rowY, 8.5, {
        color: MUTED, align: "right"
      });
    });
  });
}

/** Horizontal bars ranked high to low, each with its amount and share. */
export function drawRankedBars(
  w: PdfWriter, title: string, slices: Slice[], color: string, formatMoney: (value: number) => string
) {
  const sorted = [...slices].filter(item => item.value > 0).sort((a, b) => b.value - a.value).slice(0, 6);
  const total = slices.reduce((sum, item) => sum + Math.max(0, item.value), 0);
  const rowH = 7;
  const height = 8 + sorted.length * rowH;

  w.block(height, (x, top, width) => {
    const s = w.surface;
    put(w, title, x, top + 3.2, 10, { bold: true });

    const labelW = 40;
    const valueW = 46;
    const barLeft = x + labelW;
    const barMax = width - labelW - valueW;
    const max = sorted[0]?.value ?? 1;

    sorted.forEach((slice, index) => {
      const rowY = top + 8 + index * rowH;
      put(w, fit(w, slice.label, labelW - 3, 8.5), x, rowY + 3.6, 8.5);
      s.setFillColor("#eef2f0");
      s.rect(barLeft, rowY + 0.8, barMax, 3.6, "F", 0.8);
      s.setFillColor(color);
      s.rect(barLeft, rowY + 0.8, Math.max(0.8, (slice.value / max) * barMax), 3.6, "F", 0.8);
      put(w, `${formatMoney(slice.value)}  (${((slice.value / total) * 100).toFixed(1)}%)`, x + width, rowY + 3.6, 8.5, {
        color: MUTED, align: "right"
      });
    });
  });
}
