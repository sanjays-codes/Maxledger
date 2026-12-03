/**
 * The few drawing operations the PDF layout needs. Keeping them behind this
 * small interface means the layout code (pdfWriter.ts) does not depend on
 * jsPDF and can be tested with a fake surface.
 *
 * All sizes are millimetres, except font sizes, which are points.
 * `y` is measured from the top of the page; text `y` is the text baseline.
 */
export interface PdfSurface {
  readonly pageWidth: number;
  readonly pageHeight: number;

  setFont(style: "normal" | "bold"): void;
  setFontSize(points: number): void;
  setTextColor(hex: string): void;
  setFillColor(hex: string): void;
  setDrawColor(hex: string): void;
  setLineWidth(mm: number): void;

  text(value: string, x: number, y: number, align?: "left" | "right" | "center"): void;
  /** Width of `value` in the current font and size. */
  textWidth(value: string): number;
  rect(x: number, y: number, w: number, h: number, style: "F" | "S" | "FD", radius?: number): void;
  line(x1: number, y1: number, x2: number, y2: number): void;
  /** Optional: draws a PNG data URI. Surfaces without it simply skip the logo. */
  /** Optional: filled or stroked closed shape. Charts that need it are skipped without it. */
  polygon?(points: [number, number][], style: "F" | "S" | "FD"): void;
  image?(dataUri: string, x: number, y: number, w: number, h: number): void;

  addPage(): void;
  pageCount(): number;
  goToPage(page: number): void;
}

/** The parts of a jsPDF document that the adapter below uses. */
export interface JsPdfLike {
  internal: { pageSize: { getWidth(): number; getHeight(): number } };
  setFont(fontName: string, fontStyle?: string): unknown;
  setFontSize(size: number): unknown;
  setTextColor(r: number, g: number, b: number): unknown;
  setFillColor(r: number, g: number, b: number): unknown;
  setDrawColor(r: number, g: number, b: number): unknown;
  setLineWidth(width: number): unknown;
  text(text: string, x: number, y: number, options?: { align?: string }): unknown;
  getTextWidth(text: string): number;
  rect(x: number, y: number, w: number, h: number, style?: string): unknown;
  roundedRect(x: number, y: number, w: number, h: number, rx: number, ry: number, style?: string): unknown;
  line(x1: number, y1: number, x2: number, y2: number): unknown;
  lines(lines: number[][], x: number, y: number, scale?: number[], style?: string, closed?: boolean): unknown;
  addImage(data: string, format: string, x: number, y: number, w: number, h: number): unknown;
  addPage(): unknown;
  getNumberOfPages(): number;
  setPage(page: number): unknown;
}

export function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;

  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

/** Draws onto a jsPDF document using the built-in Helvetica font. */
export function createJsPdfSurface(doc: JsPdfLike): PdfSurface {
  return {
    pageWidth: doc.internal.pageSize.getWidth(),
    pageHeight: doc.internal.pageSize.getHeight(),

    setFont: (style) => void doc.setFont("helvetica", style),
    setFontSize: (points) => void doc.setFontSize(points),
    setTextColor: (hex) => void doc.setTextColor(...hexToRgb(hex)),
    setFillColor: (hex) => void doc.setFillColor(...hexToRgb(hex)),
    setDrawColor: (hex) => void doc.setDrawColor(...hexToRgb(hex)),
    setLineWidth: (mm) => void doc.setLineWidth(mm),

    text: (value, x, y, align = "left") => void doc.text(value, x, y, { align }),
    textWidth: (value) => doc.getTextWidth(value),
    rect: (x, y, w, h, style, radius = 0) =>
      void (radius > 0
        ? doc.roundedRect(x, y, w, h, radius, radius, style)
        : doc.rect(x, y, w, h, style)),
    line: (x1, y1, x2, y2) => void doc.line(x1, y1, x2, y2),
    polygon: (points, style) => {
      const [first, ...rest] = points;
      if (!first) return;
      const deltas = rest.map((point, index) => {
        const previous = index === 0 ? first : rest[index - 1];
        return [point[0] - previous[0], point[1] - previous[1]];
      });
      void doc.lines(deltas, first[0], first[1], [1, 1], style, true);
    },
    image: (dataUri, x, y, w, h) => void doc.addImage(dataUri, "PNG", x, y, w, h),

    addPage: () => void doc.addPage(),
    pageCount: () => doc.getNumberOfPages(),
    goToPage: (page) => void doc.setPage(page),
  };
}
