/**
 * The one shared HTML template for every MaxLedger report and receipt.
 *
 * - `htmlDocument` is the only place that writes <!DOCTYPE>, <head> and <style>.
 * - Colors come from a theme (CSS variables), so reports and receipts share
 *   the same CSS instead of each carrying its own copy.
 * - The small block helpers (tables, summary cards, headers, footer) build
 *   the markup that used to be pasted into each report.
 *
 * Everything that goes into the page must be passed through `escapeHtml`
 * by the caller; these helpers only escape the labels they receive.
 */
import { escapeHtml } from "./format";

export type ReportTheme = "ledger" | "navy" | "receipt";

export const THEMES: Record<ReportTheme, Record<string, string>> = {
  ledger: {
    "--page-bg": "#ffffff",
    "--ink": "#17251d",
    "--muted": "#627268",
    "--line": "#dce5df",
    "--row-line": "#e5ebe7",
    "--th-bg": "#edf4ef",
    "--th-ink": "#17251d",
    "--accent": "#127e4c",
    "--stat-bg": "#ffffff",
    "--footer": "#657169",
  },
  navy: {
    "--page-bg": "#f4f6fb",
    "--ink": "#172033",
    "--muted": "#636d81",
    "--line": "#e1e6f0",
    "--row-line": "#e8ebf2",
    "--th-bg": "#edf1f8",
    "--th-ink": "#34415c",
    "--accent": "#243f75",
    "--stat-bg": "#ffffff",
    "--footer": "#656c7c",
  },
  receipt: {
    "--page-bg": "#f3f6f5",
    "--ink": "#17231f",
    "--muted": "#66736c",
    "--line": "#dce7e1",
    "--row-line": "#e7eee9",
    "--th-bg": "#effaf4",
    "--th-ink": "#087a55",
    "--accent": "#087a55",
    "--stat-bg": "#ffffff",
    "--footer": "#67716b",
  },
};

const BASE_CSS = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 28px;
    background: var(--page-bg);
    color: var(--ink);
    font-family: Arial, Helvetica, sans-serif;
  }
  h1 { margin: 0 0 5px; }
  h2 { margin: 26px 0 12px; font-size: 16px; }
  p { margin: 0 0 8px; }
  .muted { color: var(--muted); font-size: 12px; }
  .income { color: #0f7a46; }
  .expense { color: #b53b3b; }

  table {
    width: 100%;
    border-collapse: collapse;
    margin: 14px 0 22px;
    font-size: 12px;
  }
  th, td {
    padding: 10px 8px;
    border-bottom: 1px solid var(--row-line);
    text-align: left;
  }
  th {
    background: var(--th-bg);
    color: var(--th-ink);
    border-bottom: 2px solid var(--accent);
    font-size: 11px;
    letter-spacing: 0.4px;
    text-transform: uppercase;
  }
  tbody tr:nth-child(even) td { background: rgba(0, 0, 0, 0.025); }
  table.numeric th:not(:first-child),
  table.numeric td:not(:first-child) { text-align: right; }

  .summary {
    display: grid;
    grid-template-columns: repeat(var(--cols, 3), 1fr);
    gap: 12px;
    margin: 20px 0 26px;
  }
  .stat {
    background: var(--stat-bg);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 16px;
  }
  .stat span { display: block; color: var(--muted); font-size: 12px; }
  .stat strong { display: block; margin-top: 8px; font-size: 20px; }
  .stat { border-top: 3px solid var(--accent); }

  .footer {
    margin-top: 28px;
    padding-top: 15px;
    color: var(--footer);
    font-size: 11px;
    line-height: 1.6;
    text-align: center;
  }

  /* Title block for plain ledger reports */
  .doc { max-width: 1000px; margin: 0 auto; }
  .doc h1 {
    padding-left: 12px;
    border-left: 6px solid var(--accent);
    color: var(--accent);
    font-size: 28px;
    letter-spacing: -0.5px;
  }
  .doc .subtitle { color: var(--muted); margin: 0 0 6px; padding-left: 18px; }
  .doc h2 { border-bottom: 2px solid var(--line); padding-bottom: 8px; margin-top: 30px; }
  .doc .footer { text-align: left; margin-top: 35px; padding-top: 0; }

  /* Dark banner used by the cash distribution report */
  .banner {
    background: #101b35;
    color: #fff;
    padding: 28px;
    border-radius: 14px;
    margin-bottom: 22px;
  }
  .banner h1 { margin: 0 0 8px; font-size: 25px; }
  .banner p { margin: 0; color: #c1cbe0; }

  .panel {
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 20px;
    margin-bottom: 18px;
  }
  .panel-heading {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 16px;
  }
  .panel-heading h2 { margin: 0 0 5px; font-size: 17px; }
  .panel-heading p { margin: 0; color: var(--muted); font-size: 12px; }
  .panel-total { font-weight: bold; color: var(--accent); }
  .panel table { margin: 0; }
  .panel-heading p + p { margin-top: 3px; }
  td.history { color: var(--muted); font-size: 11px; line-height: 1.5; }

  /* Receipt sheet */
  .sheet {
    width: 100%;
    max-width: var(--sheet-width, 720px);
    margin: 0 auto;
    padding: 34px;
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 18px;
  }
  .brand {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 16px;
    padding-bottom: 22px;
    border-bottom: 2px solid #d9eee5;
  }
  .brand h1 { margin: 0; color: var(--accent); font-size: 28px; letter-spacing: -1px; }
  .brand p { margin: 6px 0 0; color: var(--muted); font-size: 12px; }
  .brand-label {
    color: var(--accent);
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 2px;
    text-transform: uppercase;
    text-align: right;
  }
  .brand-ref {
    margin-top: 7px;
    color: #52645b;
    font-size: 11px;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .hero {
    margin: 22px 0;
    padding: 20px;
    border-radius: 14px;
    background: #effaf4;
  }
  .hero h2 { margin: 0 0 8px; color: var(--accent); font-size: 18px; }
  .hero p { margin: 0 0 4px; }
  .amount-block {
    margin: 26px 0;
    padding: 22px;
    border-radius: 14px;
    background: #effaf4;
    text-align: center;
  }
  .amount-block span { display: block; color: #566a60; font-size: 12px; }
  .amount-block strong { display: block; margin-top: 7px; color: var(--accent); font-size: 32px; }

  table.details { margin: 0; font-size: 13px; }
  table.details td { padding: 12px 4px; vertical-align: top; }
  table.details td:first-child { width: 42%; color: var(--muted); }
  table.details td:last-child {
    color: #1e3027;
    font-weight: 700;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .balance { margin-top: 4px; padding: 16px; border: 1px solid var(--line); border-radius: 12px; }
  .balance-row { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; font-size: 13px; }
  .balance-row strong { color: var(--accent); }
  .note {
    margin-top: 22px;
    padding: 13px 15px;
    border-left: 3px solid #0b9a6a;
    background: #f7faf8;
    color: #52645b;
    font-size: 12px;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .sheet .footer { border-top: 1px solid var(--row-line); }

  .payment-entry {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 6px 0;
    border-bottom: 1px solid var(--row-line);
  }
  .payment-entry strong { color: var(--accent); }
  .payment-entry span,
  .payment-entry small,
  .no-payment { color: var(--muted); font-size: 10px; }
  .payment-entry small { overflow-wrap: anywhere; }

  @media (max-width: 600px) {
    body { padding: 12px; }
    .sheet { padding: 16px; }
    .summary { grid-template-columns: 1fr 1fr; }
    table { font-size: 10px; }
    th, td { padding: 8px 4px; }
  }

  @media print {
    @page { size: A4; margin: 12mm; }
    body {
      padding: 0;
      background: #fff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet { max-width: none; border: 0; border-radius: 0; padding: 0; box-shadow: none; }
    .banner, .summary, .stat, .panel, .hero, .amount-block, .balance, .note,
    .footer, .payment-entry, .brand { break-inside: avoid; page-break-inside: avoid; }
    .panel { border-radius: 0; box-shadow: none; }
    .panel-heading, h2 { break-after: avoid; page-break-after: avoid; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th, td { overflow-wrap: anywhere; }
  }
`;

function themeCss(theme: ReportTheme): string {
  const variables = Object.entries(THEMES[theme])
    .map(([name, value]) => `${name}: ${value};`)
    .join(" ");

  return `:root { ${variables} }`;
}

export interface HtmlDocumentOptions {
  title: string;
  theme: ReportTheme;
  body: string;
  /** Max width of a receipt sheet in px (receipts only). */
  sheetWidth?: number;
}

/** The single document shell: doctype, head, shared stylesheet and body. */
export function htmlDocument({
  title,
  theme,
  body,
  sheetWidth,
}: HtmlDocumentOptions): string {
  const width = sheetWidth ? `:root { --sheet-width: ${sheetWidth}px; }` : "";

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    ${themeCss(theme)}
    ${width}
    ${BASE_CSS}
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

/* ---------- Block helpers ---------- */

export interface StatCard {
  label: string;
  /** Already-formatted value, e.g. "₹1,200". */
  value: string;
  tone?: "income" | "expense";
}

export function summaryCards(cards: StatCard[], columns = cards.length): string {
  const items = cards
    .map(
      (card) => `
      <div class="stat">
        <span>${escapeHtml(card.label)}</span>
        <strong${card.tone ? ` class="${card.tone}"` : ""}>${card.value}</strong>
      </div>`
    )
    .join("");

  return `<section class="summary" style="--cols: ${columns}">${items}</section>`;
}

export interface TableOptions {
  headers: string[];
  /** Pre-built <tr> markup. */
  rows: string;
  /** Right-align every column after the first. */
  numeric?: boolean;
  className?: string;
}

export function table({ headers, rows, numeric, className }: TableOptions): string {
  const classes = [numeric ? "numeric" : "", className || ""].filter(Boolean).join(" ");
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");

  return `<table${classes ? ` class="${classes}"` : ""}>
    <thead><tr>${head}</tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

/** A table, or a short message when there are no rows. */
export function tableOrEmpty(options: TableOptions, emptyMessage: string): string {
  return options.rows ? table(options) : `<p>${escapeHtml(emptyMessage)}</p>`;
}

/** Build one <tr>. Cells are raw HTML, so escape text before passing it in. */
export function row(cells: string[], cellClasses: string[] = []): string {
  const tds = cells
    .map((cell, index) =>
      cellClasses[index] ? `<td class="${cellClasses[index]}">${cell}</td>` : `<td>${cell}</td>`
    )
    .join("");

  return `<tr>${tds}</tr>`;
}

/** Plain title block used by the ledger reports. */
export function titleBlock(subtitles: string[]): string {
  const lines = subtitles
    .map((line) => `<p class="subtitle">${escapeHtml(line)}</p>`)
    .join("");

  return `<h1>MaxLedger</h1>${lines}`;
}

/** Dark banner used by the cash distribution report. */
export function bannerHeader(subtitle: string): string {
  return `<header class="banner">
    <h1>MaxLedger</h1>
    <p>${escapeHtml(subtitle)}</p>
  </header>`;
}

/** Brand header used by receipts. */
export function brandHeader(options: {
  tagline: string;
  label: string;
  reference: string;
}): string {
  return `<header class="brand">
    <div>
      <h1>MaxLedger</h1>
      <p>${escapeHtml(options.tagline)}</p>
    </div>
    <div>
      <div class="brand-label">${escapeHtml(options.label)}</div>
      <div class="brand-ref">${escapeHtml(options.reference)}</div>
    </div>
  </header>`;
}

/** Footer line(s). */
export function footer(lines: string[]): string {
  return `<footer class="footer">${lines.map(escapeHtml).join("<br />")}</footer>`;
}
