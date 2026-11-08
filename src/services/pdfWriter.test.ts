import { describe, expect, it } from "vitest";
import { PdfWriter, toPdfText, wrapText, type PdfColors } from "./pdfWriter";
import type { PdfSurface } from "./pdfSurface";

const colors: PdfColors = {
  ink: "#111111", muted: "#666666", line: "#dddddd", rowLine: "#eeeeee",
  thBg: "#f0f0f0", thInk: "#222222", accent: "#007744", statBg: "#ffffff",
  footer: "#777777", income: "#0f7a46", expense: "#b53b3b"
};

/** A surface that records what was drawn. Every character is 2mm wide. */
function fakeSurface() {
  const texts: Array<{ page: number; value: string; y: number }> = [];
  let page = 1;
  let pages = 1;

  const surface: PdfSurface = {
    pageWidth: 210,
    pageHeight: 297,
    setFont: () => undefined,
    setFontSize: () => undefined,
    setTextColor: () => undefined,
    setFillColor: () => undefined,
    setDrawColor: () => undefined,
    setLineWidth: () => undefined,
    text: (value, _x, y) => void texts.push({ page, value, y }),
    textWidth: (value) => value.length * 2,
    rect: () => undefined,
    line: () => undefined,
    addPage: () => {
      pages += 1;
      page = pages;
    },
    pageCount: () => pages,
    goToPage: (n) => {
      page = n;
    }
  };

  return { surface, texts, pagesDrawn: () => pages };
}

describe("toPdfText", () => {
  it("turns the rupee sign into Rs. and keeps negatives readable", () => {
    expect(toPdfText("₹1,250.00").text).toBe("Rs. 1,250.00");
    expect(toPdfText("₹-500").text).toBe("-Rs. 500");
  });

  it("replaces typographic characters", () => {
    expect(toPdfText("a — b · c").text).toBe("a - b - c");
  });

  it("flags text the built-in font cannot draw", () => {
    expect(toPdfText("Ravi").supported).toBe(true);
    expect(toPdfText("José").supported).toBe(true);
    expect(toPdfText("ಮದುವೆ").supported).toBe(false);
    expect(toPdfText("राम").supported).toBe(false);
  });
});

describe("wrapText", () => {
  const measure = (value: string) => value.length * 2;

  it("wraps on spaces", () => {
    expect(wrapText("aaa bbb ccc", 14, measure)).toEqual(["aaa bbb", "ccc"]);
  });

  it("breaks a word that is wider than the column", () => {
    expect(wrapText("abcdefghij", 10, measure)).toEqual(["abcde", "fghij"]);
  });

  it("keeps explicit new lines", () => {
    expect(wrapText("one\ntwo", 100, measure)).toEqual(["one", "two"]);
  });
});

describe("PdfWriter", () => {
  it("starts a new page and repeats the table header", () => {
    const { surface, texts, pagesDrawn } = fakeSurface();
    const writer = new PdfWriter(surface, colors);

    writer.table(
      [{ header: "Name", weight: 1 }, { header: "Amount", weight: 1, align: "right" }],
      Array.from({ length: 120 }, (_, i) => [`Row ${i}`, `${i}`])
    );
    writer.finish();

    expect(pagesDrawn()).toBeGreaterThan(1);
    const headers = texts.filter((t) => t.value === "Name");
    expect(headers.length).toBe(pagesDrawn());
    expect(new Set(headers.map((h) => h.page)).size).toBe(pagesDrawn());
  });

  it("never draws below the bottom margin", () => {
    const { surface, texts } = fakeSurface();
    const writer = new PdfWriter(surface, colors);

    writer.table(
      [{ header: "A", weight: 1 }],
      Array.from({ length: 200 }, (_, i) => [`row ${i}`])
    );

    const body = texts.filter((t) => t.value.startsWith("row"));
    expect(Math.max(...body.map((t) => t.y))).toBeLessThan(297 - 14);
  });

  it("adds Page x of y to every page", () => {
    const { surface, texts, pagesDrawn } = fakeSurface();
    const writer = new PdfWriter(surface, colors);

    writer.table(
      [{ header: "A", weight: 1 }],
      Array.from({ length: 150 }, (_, i) => [`row ${i}`])
    );
    writer.finish();

    const total = pagesDrawn();
    expect(texts.some((t) => t.value === `Page 1 of ${total}`)).toBe(true);
    expect(texts.some((t) => t.value === `Page ${total} of ${total}`)).toBe(true);
  });

  it("marks the document unsupported when a name is not Latin", () => {
    const { surface } = fakeSurface();
    const writer = new PdfWriter(surface, colors);

    writer.table([{ header: "Name", weight: 1 }], [["ಮದುವೆ"]]);

    expect(writer.unsupported).toBe(true);
  });

  it("keeps a document with normal text supported", () => {
    const { surface } = fakeSurface();
    const writer = new PdfWriter(surface, colors);

    writer.table([{ header: "Name", weight: 1 }], [["Asha ₹5,000"]]);

    expect(writer.unsupported).toBe(false);
  });
});
                                                    
