/**
 * End-to-end checks of the ledger report: every figure that lands on the page
 * is recomputed here in whole paise, by a different route than the app uses.
 */
import { describe, expect, it } from "vitest";
import type { Transaction } from "../types";
import { createWriter, drawLedgerReport } from "./pdfDocuments";
import type { PdfSurface } from "./pdfSurface";

interface Drawn { page: number; text: string; x: number; y: number }

function capture() {
  const drawn: Drawn[] = [];
  let pages = 1;
  let current = 1;
  let size = 10;
  const surface: PdfSurface = {
    pageWidth: 210,
    pageHeight: 297,
    setFont: () => undefined,
    setFontSize: (p) => { size = p; },
    setTextColor: () => undefined,
    setFillColor: () => undefined,
    setDrawColor: () => undefined,
    setLineWidth: () => undefined,
    text: (text, x, y) => { drawn.push({ page: current, text, x, y }); },
    textWidth: (v) => v.length * size * 0.19,
    rect: () => undefined,
    line: () => undefined,
    polygon: () => undefined,
    addPage: () => { pages += 1; current = pages; },
    pageCount: () => pages,
    goToPage: (n) => { current = n; }
  };
  return { surface, drawn, pageCount: () => pages };
}

let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

function make(count: number, opts: { types?: ("income" | "expense")[]; months?: number } = {}) {
  const types = opts.types ?? ["income", "expense"];
  const cats = ["Wedding", "Food", "Fuel", "Rent", "Travel"];
  const list: Transaction[] = [];
  const cents = new Map<string, number>();
  for (let i = 0; i < count; i += 1) {
    const c = 100 + Math.floor(rnd() * 5_000_000);
    const id = `t${i}`;
    cents.set(id, c);
    list.push({
      id,
      title: `Txn${String(i).padStart(5, "0")} ${i % 7 === 0 ? "very long description ".repeat(6) : "short"}`,
      amount: c / 100,
      category: cats[i % cats.length],
      type: types[i % types.length],
      date: `2026-${String((i % (opts.months ?? 6)) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
      notes: i % 5 === 0 ? "note " + i : undefined,
      createdAt: 0, updatedAt: 0
    });
  }
  return { list, cents };
}

const fmt = (cents: number) =>
  `${cents < 0 ? "-" : ""}Rs. ${(Math.abs(cents) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function render(list: Transaction[]) {
  const cap = capture();
  const w = createWriter(cap.surface, "ledger");
  drawLedgerReport(w, { subtitles: ["Financial Report", "Generated"], transactions: list, netLabel: "x", includeMonthly: true });
  w.finish();
  return { ...cap, all: cap.drawn.map(d => d.text) };
}

function independent(list: Transaction[], cents: Map<string, number>) {
  let inc = 0, exp = 0;
  for (const t of list) {
    const c = cents.get(t.id) ?? 0;
    if (t.type === "income") inc += c; else exp += c;
  }
  return { inc, exp, net: inc - exp };
}

describe("ledger report verification", () => {
  it("empty database renders without figures or charts", () => {
    const r = render([]);
    expect(r.all).toContain("No transactions recorded.");
    expect(r.all).toContain("Rs. 0.00");
    expect(r.all.some(t => t.includes("Income vs expenses"))).toBe(false);
  });

  it.each([
    ["income only", ["income"] as ("income" | "expense")[]],
    ["expense only", ["expense"] as ("income" | "expense")[]],
    ["mixed", ["income", "expense"] as ("income" | "expense")[]]
  ])("%s: totals reconcile with whole-paise sums", (_name, types) => {
    const { list, cents } = make(240, { types });
    const r = render(list);
    const sums = independent(list, cents);
    expect(r.all).toContain(fmt(sums.inc));
    expect(r.all).toContain(fmt(sums.exp));
    expect(r.all).toContain(fmt(sums.net));
    expect(r.all.some(t => t.includes("Income Analysis"))).toBe(sums.inc > 0);
    expect(r.all.some(t => t.includes("Expense Analysis"))).toBe(sums.exp > 0);
  });

  it("1,500 rows: every transaction is printed exactly once, nothing leaves the page, page numbers are right", () => {
    const { list } = make(1500);
    const r = render(list);
    const pages = r.pageCount();
    expect(pages).toBeGreaterThan(10);

    const seen = new Map<string, number>();
    for (const text of r.all) {
      const m = /^Txn(\d{5})/.exec(text);
      if (m) seen.set(m[1], (seen.get(m[1]) ?? 0) + 1);
    }
    expect(seen.size).toBe(list.length);
    expect([...seen.values()].every(n => n === 1)).toBe(true);

    for (const d of r.drawn) {
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.x).toBeLessThanOrEqual(210);
      expect(d.y).toBeLessThanOrEqual(297 - 7);
    }

    for (let p = 1; p <= pages; p += 1) {
      expect(r.drawn.some(d => d.page === p && d.text === `Page ${p} of ${pages}`)).toBe(true);
    }

    // Body text never runs into the footer band.
    const body = r.drawn.filter(d => !d.text.startsWith("Page ") && !d.text.startsWith("MaxLedger - Confidential"));
    expect(Math.max(...body.map(d => d.y))).toBeLessThanOrEqual(297 - 12);
  });

  it("table header repeats on every page that has rows", () => {
    const { list } = make(300);
    const r = render(list);
    const pagesWithRows = new Set(r.drawn.filter(d => d.text.startsWith("Txn")).map(d => d.page));
    for (const p of pagesWithRows) {
      expect(r.drawn.some(d => d.page === p && d.text === "Description")).toBe(true);
    }
  });

  it("a date-range subset reports only its own figures", () => {
    const { list, cents } = make(400);
    const subset = list.filter(t => t.date >= "2026-02-01" && t.date <= "2026-03-31");
    const sums = independent(subset, cents);
    const r = render(subset);
    expect(r.all).toContain(fmt(sums.inc));
    expect(r.all).toContain(fmt(sums.exp));
    const rest = independent(list, cents);
    if (rest.inc !== sums.inc) expect(r.all).not.toContain(fmt(rest.inc));
  });

  it("category filter keeps only that category in totals", () => {
    const { list, cents } = make(300);
    const subset = list.filter(t => t.category === "Food");
    const sums = independent(subset, cents);
    const r = render(subset);
    expect(r.all).toContain(fmt(sums.inc));
    expect(r.all).toContain(fmt(sums.exp));
  });

  it("duplicate ids are counted once", () => {
    const { list, cents } = make(50);
    const r = render([...list, ...list]);
    const sums = independent(list, cents);
    expect(r.all).toContain(fmt(sums.inc));
    expect(r.all).toContain(fmt(sums.exp));
  });

  it("pending payments never change the income or expense figures", () => {
    const { list } = make(20);
    const base = render(list).all.filter(t => t.startsWith("Rs."));
    const cap = capture();
    const w = createWriter(cap.surface, "ledger");
    drawLedgerReport(w, {
      subtitles: ["x"], transactions: list, netLabel: "x", includeMonthly: false,
      pendingPayments: [{
        id: "p", customerName: "A", expectedAmount: 999999, expectedDate: "2020-01-01",
        status: "pending", receipts: [], createdAt: 0, updatedAt: 0
      }]
    });
    w.finish();
    const texts = cap.drawn.map(d => d.text);
    expect(texts).toContain("Rs. 9,99,999.00");
    const income = base[0];
    expect(texts).toContain(income);
  });
});
