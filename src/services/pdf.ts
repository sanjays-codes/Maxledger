import { saveFileToDevice } from "./files";
import { createWriter, type PdfDocument } from "./pdfDocuments";
import { createJsPdfSurface, type JsPdfLike } from "./pdfSurface";
import type { ReportTheme } from "./reportTemplate";
import { showToast } from "./toast";

function reason(error: unknown): string {
  const message =
    error instanceof Error ? error.message : String(error ?? "unknown error");
  return message.slice(0, 120);
}

const PAGE_WIDTH_PX = 794; // A4 at 96 dpi
const A4_RATIO = 297 / 210;

function waitForIframe(iframe: HTMLIFrameElement): Promise<void> {
  return new Promise(resolve => {
    const done = () => resolve();
    iframe.addEventListener("load", done, { once: true });
    setTimeout(done, 3000);
  });
}

/**
 * Renders an HTML string to a real A4 PDF file and saves it straight to the
 * device (Downloads) with Open / Share buttons. No print dialog.
 */
async function renderHtmlPdf(
  fileName: string,
  html: string
): Promise<void> {
  const name = fileName.toLowerCase().endsWith(".pdf")
    ? fileName
    : `${fileName}.pdf`;

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf")
  ]);

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText =
    `position:fixed;left:-10000px;top:0;width:${PAGE_WIDTH_PX}px;` +
    "height:1200px;border:0;visibility:hidden;";
  document.body.appendChild(iframe);

  try {
    const loaded = waitForIframe(iframe);
    iframe.srcdoc = html;
    await loaded;

    const doc = iframe.contentDocument;
    if (!doc || !doc.body) throw new Error("Could not render report.");

    try {
      await doc.fonts?.ready;
    } catch {
      // Fonts API not available; continue.
    }

    const target = doc.documentElement;
    const height = Math.max(target.scrollHeight, doc.body.scrollHeight);
    iframe.style.height = `${height}px`;

    const canvas = await html2canvas(doc.body, {
      scale: height > 6000 ? 1 : 1.5,
      backgroundColor: "#ffffff",
      useCORS: true,
      windowWidth: PAGE_WIDTH_PX,
      width: PAGE_WIDTH_PX,
      height
    });

    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const sliceHeightPx = Math.floor(canvas.width * A4_RATIO);

    let offset = 0;
    let first = true;

    while (offset < canvas.height) {
      const sliceHeight = Math.min(sliceHeightPx, canvas.height - offset);
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = sliceHeight;

      const ctx = slice.getContext("2d");
      if (!ctx) throw new Error("Canvas not supported.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(
        canvas, 0, offset, canvas.width, sliceHeight,
        0, 0, canvas.width, sliceHeight
      );

      if (!first) pdf.addPage();
      first = false;

      pdf.addImage(
        slice.toDataURL("image/jpeg", 0.92),
        "JPEG",
        0,
        0,
        pageWidthMm,
        (sliceHeight / canvas.width) * pageWidthMm > pageHeightMm
          ? pageHeightMm
          : (sliceHeight / canvas.width) * pageWidthMm
      );

      offset += sliceHeight;
    }

    const dataUri = pdf.output("datauristring");
    const base64 = dataUri.slice(dataUri.indexOf("base64,") + 7);

    await saveFileToDevice(name, { base64 }, "application/pdf");
  } finally {
    iframe.remove();
  }
}

export async function savePdfFromHtml(
  fileName: string,
  html: string
): Promise<void> {
  try {
    await renderHtmlPdf(fileName, html);
  } catch (error) {
    console.error("PDF generation failed:", error);
    showToast(`Unable to create the PDF (${reason(error)}). Please try again.`);
  }
}

/**
 * Saves a real text PDF (selectable, searchable, small) drawn with jsPDF.
 *
 * The built-in PDF font cannot draw non-Latin scripts. If the document holds
 * such text, or drawing fails for any reason, this falls back to the older
 * image-based PDF built from `fallbackHtml`, so the user always gets a PDF
 * that shows every character.
 */
export async function savePdfDocument(
  fileName: string,
  theme: ReportTheme,
  draw: PdfDocument,
  fallbackHtml: () => string
): Promise<void> {
  const name = fileName.toLowerCase().endsWith(".pdf")
    ? fileName
    : `${fileName}.pdf`;

  async function buildTextPdf(lenient: boolean): Promise<string | null> {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({
      unit: "mm",
      format: "a4",
      orientation: "portrait",
      compress: true
    });

    doc.setProperties({
      title: name.replace(/\.pdf$/i, ""),
      creator: "MaxLedger"
    });

    const writer = createWriter(
      createJsPdfSurface(doc as unknown as JsPdfLike),
      theme
    );
    writer.lenient = lenient;

    draw(writer);

    if (writer.unsupported) return null;

    writer.finish();
    const dataUri = doc.output("datauristring");
    return dataUri.slice(dataUri.indexOf("base64,") + 7);
  }

  let lastError: unknown = null;

  // 1) Real text PDF.
  let base64: string | null = null;
  try {
    base64 = await buildTextPdf(false);
  } catch (error) {
    console.error("Text PDF failed:", error);
    lastError = error;
  }

  // 2) Image PDF (shows every script, but fragile on some phones).
  if (base64 === null) {
    try {
      await renderHtmlPdf(name, fallbackHtml());
      return;
    } catch (error) {
      console.error("Image PDF failed:", error);
      lastError = error;
    }

    // 3) Last resort: text PDF with "?" for characters it cannot draw.
    try {
      base64 = await buildTextPdf(true);
    } catch (error) {
      console.error("Lenient text PDF failed:", error);
      lastError = error;
    }
  }

  if (base64 === null) {
    showToast(`Unable to create the PDF (${reason(lastError)}). Please try again.`);
    return;
  }

  try {
    await saveFileToDevice(name, { base64 }, "application/pdf");
  } catch (error) {
    console.error("PDF save failed:", error);
    showToast(`PDF was created but could not be saved (${reason(error)}).`);
  }
}
