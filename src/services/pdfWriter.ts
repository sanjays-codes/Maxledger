import { LOGO_ASPECT, LOGO_PNG } from "./pdfLogo";
import type { PdfSurface } from "./pdfSurface";

/**
 * Lays out MaxLedger reports and receipts as a real text PDF (selectable,
 * searchable, small) on any `PdfSurface`.
 *
 * The built-in PDF fonts only cover Western characters and have no rupee sign,
 * so text goes through `safe()`: the rupee sign becomes "Rs." and a few
 * typographic characters become plain ones. If anything still cannot be
 * drawn (for example a name written in Hindi or Tamil), `unsupported` is set
 * and the caller falls back to the image-based PDF so nothing is garbled.
 */

const PT = 0.352778; // millimetres per point
const LINE = 1.35; // line height as a multiple of the font size
const BANNER = "#101613"; // deep charcoal
const EMERALD = "#1cb877";
const BANNER_MUTED = "#9db0a6";

export interface PdfColors {
  ink: string;
  muted: string;
  line: string;
  rowLine: string;
  thBg: string;
  thInk: string;
  accent: string;
  statBg: string;
  footer: string;
  income: string;
  expense: string;
}

export type Align = "left" | "right" | "center";

export interface Column {
  header: string;
  /** Relative width. */
  weight: number;
  align?: Align;
}

export interface CellStyle {
  text: string;
  color?: string;
  bold?: boolean;
}

export type Cell = string | CellStyle;

export interface StatCard {
  label: string;
  value: string;
  tone?: "income" | "expense";
}

/** Mixes a #rrggbb colour with white. `amount` 0 is the colour, 1 is white. */
export function tint(hex: string, amount: number): string {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;

  return `#${[0, 2, 4]
    .map((start) => {
      const channel = parseInt(full.slice(start, start + 2), 16) || 0;
      return Math.round(channel + (255 - channel) * amount)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;
}

/** Replaces characters the built-in font cannot draw. */
export function toPdfText(value: unknown): { text: string; supported: boolean } {
  const text = String(value ?? "")
    .replace(/₹\s*-/g, "-Rs. ")
    .replace(/₹\s*/g, "Rs. ")
    .replace(/[—–−]/g, "-")
    .replace(/·/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/\r/g, "")
    // Emoji and invisible marks cannot be drawn in Helvetica; drop them.
    .replace(/\ufe0e|\ufe0f/g, "")
    .replace(/\u200b|\u200c|\u200d|\u200e|\u200f|\u2060/g, "")
    .replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2B00-\u2BFF]+ ?/gu, "");

  // Printable ASCII, newline, and Latin-1 letters are safe in Helvetica.
  const supported = !/[^\n\x20-\x7E¡-ÿ]/.test(text);

  return { text, supported };
}

/** Splits text into lines no wider than `maxWidth`. Honors "\n". */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (value: string) => number
): string[] {
  const lines: string[] = [];

  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(" ");
    let current = "";

    const push = (value: string) => {
      // A single word wider than the column is broken by characters.
      let rest = value;

      while (rest && measure(rest) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && measure(rest.slice(0, cut)) > maxWidth) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }

      current = rest;
    };

    for (const word of words) {
      if (current === "") {
        push(word);
      } else if (measure(`${current} ${word}`) <= maxWidth) {
        current = `${current} ${word}`;
      } else {
        lines.push(current);
        current = "";
        push(word);
      }
    }

    lines.push(current);
  }

  return lines;
}

export class PdfWriter {
  /** True when some text could not be drawn with the built-in font. */
  unsupported = false;
  /** Last resort: draw "?" for characters the font lacks instead of failing. */
  lenient = false;

  readonly margin = 14;
  private readonly top = 14;
  /** Where content starts on pages after the first (room for the running header). */
  private readonly continuationTop = 24;
  /** Short text shown in the running header of pages 2 and up. */
  runningTitle = "";
  private readonly bottomReserve = 16; // room for the page number
  private y: number;
  private readonly width: number;

  constructor(
    private readonly s: PdfSurface,
    readonly colors: PdfColors
  ) {
    this.width = s.pageWidth - this.margin * 2;
    this.y = this.top;
  }

  /** The drawing surface, for chart code. */
  get surface(): PdfSurface {
    return this.s;
  }

  /** Whether charts can be drawn (the surface supports filled shapes). */
  get canDrawShapes(): boolean {
    return typeof this.s.polygon === "function";
  }

  /** Reserves `height` mm (moving to a new page if needed) and lets `draw` paint inside it. */
  block(height: number, draw: (x: number, top: number, width: number) => void) {
    this.ensure(height);
    draw(this.margin, this.y, this.width);
    this.y += height;
  }

  /* ---------- helpers ---------- */

  /** Text made safe for the built-in font; flags the PDF for the image fallback if it cannot be drawn. */
  safeText(value: unknown): string {
    return this.safe(value);
  }

  private safe(value: unknown): string {
    const { text, supported } = toPdfText(value);
    if (!supported) {
      if (!this.lenient) this.unsupported = true;
      else return text.replace(/[^\n\x20-\x7E¡-ÿ]/g, "?");
    }
    return text;
  }

  private font(size: number, bold = false, color = this.colors.ink) {
    this.s.setFont(bold ? "bold" : "normal");
    this.s.setFontSize(size);
    this.s.setTextColor(color);
  }

  private measure(size: number, bold: boolean) {
    this.s.setFont(bold ? "bold" : "normal");
    this.s.setFontSize(size);
    return (value: string) => this.s.textWidth(value);
  }

  private lineHeight(size: number) {
    return size * PT * LINE;
  }

  /** Baseline of a text line whose top edge is at `top`. */
  private baseline(top: number, size: number) {
    return top + size * PT * 0.95;
  }

  private get limit() {
    return this.s.pageHeight - this.bottomReserve;
  }

  get cursor() {
    return this.y;
  }

  private ensure(height: number): boolean {
    if (this.y + height <= this.limit) return false;
    this.newPage();
    return true;
  }

  newPage() {
    this.s.addPage();
    this.y = this.continuationTop;
  }

  space(mm: number) {
    this.y += mm;
  }

  private drawText(
    value: string,
    x: number,
    top: number,
    size: number,
    opts: { bold?: boolean; color?: string; align?: Align } = {}
  ) {
    this.font(size, opts.bold, opts.color);
    this.s.text(this.safe(value), x, this.baseline(top, size), opts.align);
  }

  /* ---------- blocks ---------- */

  /** Plain title block used by ledger reports. */
  /**
   * Report cover banner: charcoal panel with the logo, the report title and
   * the period / generated lines. `subtitles[0]` is the title line.
   */
  titleBlock(subtitles: string[]) {
    const lines = subtitles.filter(Boolean);
    const [title = "Financial Report", ...rest] = lines;
    this.runningTitle = title;

    const height = 24 + rest.length * 5.2;
    const x = this.margin;
    const logoH = 13;
    const logoW = logoH * LOGO_ASPECT;

    this.s.setFillColor(BANNER);
    this.s.rect(x, this.y, this.width, height, "F", 3);
    this.s.image?.(LOGO_PNG, x + 6, this.y + 5, logoW, logoH);

    const tx = x + 6 + logoW + 5;
    this.drawText("MaxLedger", tx, this.y + 5.5, 17, { bold: true, color: "#ffffff" });
    this.drawText(title, tx, this.y + 13.2, 9.5, { color: EMERALD, bold: true });

    rest.forEach((line, index) => {
      this.drawText(line, x + 6, this.y + 21 + index * 5.2, 8.5, { color: BANNER_MUTED });
    });

    this.s.setFillColor(EMERALD);
    this.s.rect(x, this.y + height - 0.9, this.width, 0.9, "F");

    this.y += height + 7;
  }

  /** Dark banner used by the cash distribution report. */
  banner(subtitle: string, fill: string, titleColor: string, subtitleColor: string) {
    const height = 24;
    this.ensure(height);

    this.s.setFillColor(fill);
    this.s.rect(this.margin, this.y, this.width, height, "F", 3);
    this.drawText("MaxLedger", this.margin + 7, this.y + 5.5, 18, { bold: true, color: titleColor });
    this.drawText(subtitle, this.margin + 7, this.y + 14.5, 9, { color: subtitleColor });
    this.y += height + 6;
  }

  /** Brand header used by receipts. */
  brandHeader(tagline: string, label: string, reference: string, rule: string) {
    const top = this.y;
    const right = this.margin + this.width;

    this.drawText("MaxLedger", this.margin, top, 22, { bold: true, color: this.colors.accent });
    this.drawText(tagline, this.margin, top + 10.5, 8.5, { color: this.colors.muted });
    this.drawText(label.toUpperCase(), right, top + 1.5, 8.5, {
      bold: true,
      color: this.colors.accent,
      align: "right",
    });
    this.drawText(reference, right, top + 7, 8, { color: this.colors.muted, align: "right" });

    this.y = top + 17;
    this.s.setDrawColor(rule);
    this.s.setLineWidth(0.6);
    this.s.line(this.margin, this.y, right, this.y);
    this.y += 7;
  }

  summaryCards(cards: StatCard[], columns = cards.length) {
    const gap = 4;
    const cardWidth = (this.width - gap * (columns - 1)) / columns;
    const height = 17;

    for (let start = 0; start < cards.length; start += columns) {
      this.ensure(height + gap);

      cards.slice(start, start + columns).forEach((card, index) => {
        const x = this.margin + index * (cardWidth + gap);
        const color =
          card.tone === "income"
            ? this.colors.income
            : card.tone === "expense"
              ? this.colors.expense
              : this.colors.ink;

        this.s.setFillColor(this.colors.statBg);
        this.s.setDrawColor(this.colors.line);
        this.s.setLineWidth(0.25);
        this.s.rect(x, this.y, cardWidth, height, "FD", 2);
        this.s.setFillColor(color);
        this.s.rect(x + 4, this.y, cardWidth - 8, 0.9, "F");
        this.drawText(card.label, x + 4, this.y + 4, 8, { color: this.colors.muted });
        this.drawText(card.value, x + 4, this.y + 9.2, 13.5, { bold: true, color });
      });

      this.y += height + gap;
    }

    this.y += 2;
  }

  /** Section heading. `rule` adds the underline used by ledger reports. */
  heading(text: string, rule = true) {
    this.ensure(26); // never leave a heading alone at the bottom of a page
    this.y += 3;
    this.s.setFillColor(EMERALD);
    this.s.rect(this.margin, this.y + 0.6, 1.2, 5.6, "F");
    this.drawText(text, this.margin + 4, this.y, 13, { bold: true });
    this.y += this.lineHeight(13) + 1;

    if (rule) {
      this.s.setDrawColor(this.colors.line);
      this.s.setLineWidth(0.5);
      this.s.line(this.margin, this.y, this.margin + this.width, this.y);
    }

    this.y += 3;
  }

  paragraph(text: string, color = this.colors.muted, size = 9.5) {
    const lines = wrapText(this.safe(text), this.width, this.measure(size, false));

    for (const line of lines) {
      this.ensure(this.lineHeight(size));
      this.drawText(line, this.margin, this.y, size, { color });
      this.y += this.lineHeight(size);
    }

    this.y += 3;
  }

  /** Event title on the left and a total on the right, above a table. */
  panelHeading(title: string, subtitle: string, total: string) {
    this.ensure(34);
    const right = this.margin + this.width;

    this.drawText(title, this.margin, this.y, 11.5, { bold: true });
    this.drawText(total, right, this.y, 11.5, { bold: true, color: this.colors.accent, align: "right" });
    this.y += this.lineHeight(11.5);

    this.drawText(subtitle, this.margin, this.y, 8.5, { color: this.colors.muted });
    this.y += this.lineHeight(8.5) + 2;
  }

  /**
   * Header card for one event in the all-events report: name and allocated
   * total, date / category / location, in and out time, and paid / pending.
   */
  eventBand(event: {
    title: string;
    meta: string;
    times: string;
    total: string;
    paid: string;
    pending: string;
  }) {
    const height = 25;
    this.ensure(height + 16); // keep the card with the start of its table
    const left = this.margin + 5;
    const right = this.margin + this.width - 4;

    this.s.setFillColor(this.colors.statBg);
    this.s.setDrawColor(this.colors.line);
    this.s.setLineWidth(0.25);
    this.s.rect(this.margin, this.y, this.width, height, "FD", 2);
    this.s.setFillColor(this.colors.accent);
    this.s.rect(this.margin, this.y, 1.4, height, "F");

    const totalWidth = this.measure(11.5, true)(this.safe(event.total));
    const titleRoom = this.width - 9 - totalWidth - 4;
    const title = this.fit(this.safe(event.title), titleRoom, 11.5, true);

    this.drawText(title, left, this.y + 2.8, 11.5, { bold: true });
    this.drawText(event.total, right, this.y + 2.8, 11.5, {
      bold: true,
      color: this.colors.accent,
      align: "right",
    });

    const meta = this.fit(this.safe(event.meta), this.width - 9, 8.5, false);
    this.drawText(meta, left, this.y + 9, 8.5, { color: this.colors.muted });
    this.drawText(event.times, left, this.y + 13.6, 8.5, { bold: true });

    this.drawText(`Paid ${event.paid}`, left, this.y + 19, 8.5, {
      bold: true,
      color: this.colors.income,
    });
    this.drawText(`Pending ${event.pending}`, left + 52, this.y + 19, 8.5, {
      bold: true,
      color: this.colors.expense,
    });

    this.y += height + 2;
  }

  /** Shortens text with "..." so it fits `maxWidth`. */
  private fit(text: string, maxWidth: number, size: number, bold: boolean): string {
    const measure = this.measure(size, bold);
    if (measure(text) <= maxWidth) return text;

    let cut = text.length;
    while (cut > 1 && measure(`${text.slice(0, cut)}...`) > maxWidth) cut -= 1;
    return `${text.slice(0, cut)}...`;
  }

  /** Big centered amount (payment receipt). */
  amountBlock(label: string, value: string, fill: string) {
    const height = 26;
    this.ensure(height + 6);
    const center = this.margin + this.width / 2;

    this.s.setFillColor(fill);
    this.s.rect(this.margin, this.y, this.width, height, "F", 3);
    this.drawText(label, center, this.y + 5, 9, { color: this.colors.muted, align: "center" });
    this.drawText(value, center, this.y + 12, 22, { bold: true, color: this.colors.accent, align: "center" });
    this.y += height + 6;
  }

  /** Tinted box with a bold first line (event receipt). */
  hero(lines: string[], fill: string) {
    const first = 13;
    const rest = 9.5;
    const height = 8 + this.lineHeight(first) + (lines.length - 1) * this.lineHeight(rest);
    this.ensure(height + 6);

    this.s.setFillColor(fill);
    this.s.rect(this.margin, this.y, this.width, height, "F", 3);

    let top = this.y + 4.5;
    lines.forEach((line, index) => {
      if (index === 0) {
        this.drawText(line, this.margin + 6, top, first, { bold: true, color: this.colors.accent });
        top += this.lineHeight(first) + 0.5;
      } else {
        this.drawText(line, this.margin + 6, top, rest);
        top += this.lineHeight(rest);
      }
    });

    this.y += height + 6;
  }

  /** Bordered box of "label ... value" rows. */
  balanceBox(rows: Array<[string, string]>) {
    const rowHeight = 7;
    const height = rows.length * rowHeight + 5;
    this.ensure(height + 6);

    this.s.setDrawColor(this.colors.line);
    this.s.setLineWidth(0.25);
    this.s.rect(this.margin, this.y, this.width, height, "S", 2.5);

    rows.forEach(([label, value], index) => {
      const top = this.y + 3 + index * rowHeight;
      this.drawText(label, this.margin + 5, top, 9.5);
      this.drawText(value, this.margin + this.width - 5, top, 9.5, {
        bold: true,
        color: this.colors.accent,
        align: "right",
      });
    });

    this.y += height + 6;
  }

  /** Callout with a colored bar on its left edge. */
  note(text: string, fill: string) {
    const size = 9;
    const lines = wrapText(this.safe(text), this.width - 12, this.measure(size, false));
    const height = lines.length * this.lineHeight(size) + 7;
    this.ensure(height + 6);

    this.s.setFillColor(fill);
    this.s.rect(this.margin, this.y, this.width, height, "F");
    this.s.setFillColor(this.colors.accent);
    this.s.rect(this.margin, this.y, 0.9, height, "F");

    lines.forEach((line, index) => {
      this.drawText(line, this.margin + 6, this.y + 3.5 + index * this.lineHeight(size), size, {
        color: this.colors.muted,
      });
    });

    this.y += height + 6;
  }

  /** Centered footer lines below a rule. */
  footer(lines: string[]) {
    const size = 8;
    this.ensure(this.lineHeight(size) * lines.length + 10);
    this.y += 4;

    this.s.setDrawColor(this.colors.rowLine);
    this.s.setLineWidth(0.25);
    this.s.line(this.margin, this.y, this.margin + this.width, this.y);
    this.y += 4;

    const center = this.margin + this.width / 2;
    for (const line of lines) {
      this.drawText(line, center, this.y, size, { color: this.colors.footer, align: "center" });
      this.y += this.lineHeight(size);
    }
  }

  /**
   * A table with a repeating header row. Rows are kept whole when they fit
   * on a page; text wraps inside its column.
   */
  table(
    columns: Column[],
    rows: Cell[][],
    options: { header?: boolean; size?: number } = {}
  ) {
    const size = options.size ?? 8.5;
    const showHeader = options.header !== false;
    const padX = 2;
    const padY = 1.8;
    const lineH = this.lineHeight(size);
    const totalWeight = columns.reduce((sum, column) => sum + column.weight, 0);
    const widths = columns.map((column) => (column.weight / totalWeight) * this.width);
    const xs = widths.map((_, index) =>
      this.margin + widths.slice(0, index).reduce((sum, w) => sum + w, 0)
    );

    const alignX = (index: number, align: Align) =>
      align === "right"
        ? xs[index] + widths[index] - padX
        : align === "center"
          ? xs[index] + widths[index] / 2
          : xs[index] + padX;

    const drawHeader = () => {
      const height = lineH + padY * 2;
      this.s.setFillColor(this.colors.thBg);
      this.s.rect(this.margin, this.y, this.width, height, "F");

      columns.forEach((column, index) => {
        this.drawText(column.header, alignX(index, column.align ?? "left"), this.y + padY, size, {
          bold: true,
          color: this.colors.thInk,
          align: column.align ?? "left",
        });
      });

      this.y += height;
      this.s.setDrawColor(this.colors.accent);
      this.s.setLineWidth(0.5);
      this.s.line(this.margin, this.y, this.margin + this.width, this.y);
    };

    const usable = this.limit - this.top - lineH - padY * 2;

    if (showHeader) {
      this.ensure(lineH * 2 + padY * 4); // header plus at least one row
      drawHeader();
    }

    const zebra = tint(this.colors.thBg, 0.55);

    for (const [rowIndex, row] of rows.entries()) {
      const cells = row.map((cell, index) => {
        const style: CellStyle = typeof cell === "string" ? { text: cell } : cell;
        const lines = wrapText(
          this.safe(style.text),
          widths[index] - padX * 2,
          this.measure(size, Boolean(style.bold))
        );
        return { style, lines };
      });

      const rowLines = Math.max(1, ...cells.map((cell) => cell.lines.length));
      const rowHeight = rowLines * lineH + padY * 2;

      // Keep a row together when it fits on one page.
      if (rowHeight <= usable && this.ensure(rowHeight) && showHeader) drawHeader();

      let drawn = 0;
      while (drawn < rowLines) {
        // Only a row taller than a whole page ever breaks in the middle.
        if (this.ensure(lineH + padY) && showHeader) drawHeader();

        const fit = Math.max(1, Math.floor((this.limit - this.y - padY) / lineH));
        const count = Math.min(rowLines - drawn, fit);

        // Shade every second row so long tables are easy to follow.
        if (rowIndex % 2 === 1) {
          this.s.setFillColor(zebra);
          this.s.rect(this.margin, this.y + 0.15, this.width, count * lineH + padY * 2 - 0.15, "F");
        }

        cells.forEach((cell, index) => {
          const align = columns[index].align ?? "left";
          cell.lines.slice(drawn, drawn + count).forEach((line, lineIndex) => {
            this.drawText(line, alignX(index, align), this.y + padY + lineIndex * lineH, size, {
              bold: cell.style.bold,
              color: cell.style.color,
              align,
            });
          });
        });

        this.y += count * lineH + padY * 2;
        drawn += count;
      }

      this.s.setDrawColor(this.colors.rowLine);
      this.s.setLineWidth(0.2);
      this.s.line(this.margin, this.y, this.margin + this.width, this.y);
    }

    this.y += 5;
  }

  /** Adds the running header (pages 2+) and footer to every page. Call once, after the last block. */
  finish() {
    const total = this.s.pageCount();
    const right = this.s.pageWidth - this.margin;
    const bottom = this.s.pageHeight;

    for (let page = 1; page <= total; page += 1) {
      this.s.goToPage(page);

      if (page > 1) {
        const logoH = 6;
        this.s.setFillColor(BANNER);
        this.s.rect(this.margin, 8, this.width, 10, "F", 2);
        this.s.image?.(LOGO_PNG, this.margin + 3, 9.5, logoH * LOGO_ASPECT, logoH);
        this.font(9, true, "#ffffff");
        this.s.text("MaxLedger", this.margin + 4 + logoH * LOGO_ASPECT, 14.4, "left");
        this.font(8, false, BANNER_MUTED);
        this.s.text(this.safe(this.runningTitle), right - 3, 14.2, "right");
      }

      this.s.setDrawColor(this.colors.rowLine);
      this.s.setLineWidth(0.25);
      this.s.line(this.margin, bottom - 12, right, bottom - 12);
      this.font(7.5, false, this.colors.footer);
      this.s.text("MaxLedger - Confidential financial report", this.margin, bottom - 8, "left");
      this.font(8, true, this.colors.ink);
      this.s.text(`Page ${page} of ${total}`, right, bottom - 8, "right");
    }

    this.s.goToPage(total);
  }
}
