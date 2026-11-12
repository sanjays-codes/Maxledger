import { describe, expect, it } from "vitest";
import type { AppData, PaymentReceipt, PendingPayment, Transaction } from "../types";
import { applyPendingEdit, pendingEditProblem, type PendingPaymentEdit } from "./pendingEdit";
import {
  buildPendingReceiptHtml,
  drawPendingReceipt,
  pendingReceiptReference,
  pendingReceiptSummary
} from "./pendingReceipt";
import { createWriter } from "./pdfDocuments";
import type { PdfSurface } from "./pdfSurface";
import { isValidIsoDate, MAX_AMOUNT, parseMoney } from "./validation";

describe("isValidIsoDate", () => {
  it("accepts real dates", () => {
    expect(isValidIsoDate("2026-11-12")).toBe(true);
    expect(isValidIsoDate("2028-02-29")).toBe(true);
  });

  it("rejects impossible or badly written dates", () => {
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("2027-02-29")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("12-11-2026")).toBe(false);
    expect(isValidIsoDate("")).toBe(false);
  });
});

describe("parseMoney", () => {
  it("rounds to paise", () => {
    expect(parseMoney("100.456")).toBe(100.46);
    expect(parseMoney(" 250 ")).toBe(250);
  });

  it("rejects empty, zero, negative, text and too large", () => {
    expect(parseMoney("")).toBeNull();
    expect(parseMoney(null)).toBeNull();
    expect(parseMoney("0")).toBeNull();
    expect(parseMoney("0.004")).toBeNull();
    expect(parseMoney("-5")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("Infinity")).toBeNull();
    expect(parseMoney(String(MAX_AMOUNT + 1))).toBeNull();
  });

  it("accepts the largest allowed amount", () => {
    expect(parseMoney(String(MAX_AMOUNT))).toBe(MAX_AMOUNT);
  });
});

function receipt(id: string, amount: number, receivedDate: string): PaymentReceipt {
  return { id, amount, receivedDate, method: "UPI", notes: "" };
}

function payment(overrides: Partial<PendingPayment> = {}): PendingPayment {
  return {
    id: "p1",
    customerName: "Asha",
    expectedAmount: 1000,
    expectedDate: "2026-12-01",
    eventAttendedDate: "2026-11-01",
    status: "pending",
    receipts: [receipt("r1", 300, "2026-11-05")],
    notes: "",
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  };
}

function income(id: string, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id,
    title: "Payment received - Asha",
    amount: 300,
    category: "Pending payment",
    type: "income",
    date: "2026-11-05",
    eventAttendedDate: "2026-11-01",
    paymentDate: "2026-11-05",
    paymentId: "p1",
    receiptId: "r1",
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  };
}

function data(overrides: Partial<AppData> = {}): AppData {
  return {
    transactions: [income("t1")],
    pendingPayments: [payment()],
    categories: [],
    accounts: [],
    budgets: [],
    teamMembers: [],
    cashDistributions: [],
    deletedTransactionIds: [],
    ...overrides
  };
}

const edit = (changes: Partial<PendingPaymentEdit> = {}): PendingPaymentEdit => ({
  customerName: "Asha K",
  expectedAmount: 1500,
  expectedDate: "2026-12-15",
  eventAttendedDate: "2026-11-02",
  notes: "  Advance paid  ",
  ...changes
});

describe("applyPendingEdit", () => {
  it("corrects the details and stamps the change", () => {
    const result = applyPendingEdit(data(), "p1", edit(), 999);
    const changed = result.pendingPayments[0];

    expect(changed.customerName).toBe("Asha K");
    expect(changed.expectedAmount).toBe(1500);
    expect(changed.expectedDate).toBe("2026-12-15");
    expect(changed.eventAttendedDate).toBe("2026-11-02");
    expect(changed.notes).toBe("Advance paid");
    expect(changed.updatedAt).toBe(999);
  });

  it("never touches money already received", () => {
    const result = applyPendingEdit(data(), "p1", edit(), 999);

    expect(result.pendingPayments[0].receipts).toEqual([receipt("r1", 300, "2026-11-05")]);
    expect(result.transactions[0].amount).toBe(300);
    expect(result.transactions[0].date).toBe("2026-11-05");
    expect(result.transactions[0].paymentDate).toBe("2026-11-05");
  });

  it("keeps the income entries in step with the name and event date", () => {
    const result = applyPendingEdit(data(), "p1", edit(), 999);

    expect(result.transactions[0].title).toBe("Payment received - Asha K");
    expect(result.transactions[0].eventAttendedDate).toBe("2026-11-02");
    expect(result.transactions[0].updatedAt).toBe(999);
  });

  it("leaves a title the user renamed themselves", () => {
    const start = data({ transactions: [income("t1", { title: "Wedding advance" })] });

    const result = applyPendingEdit(start, "p1", edit(), 999);

    expect(result.transactions[0].title).toBe("Wedding advance");
  });

  it("does not touch other payments or unrelated transactions", () => {
    const other = payment({ id: "p2", customerName: "Ravi" });
    const unrelated = income("t2", { paymentId: undefined, receiptId: undefined, title: "Salary" });
    const start = data({
      pendingPayments: [payment(), other],
      transactions: [income("t1"), unrelated]
    });

    const result = applyPendingEdit(start, "p1", edit(), 999);

    expect(result.pendingPayments[1]).toEqual(other);
    expect(result.transactions[1]).toEqual(unrelated);
  });

  it("clears the optional dates when they are emptied", () => {
    const result = applyPendingEdit(
      data(),
      "p1",
      edit({ expectedDate: "", eventAttendedDate: "" }),
      999
    );

    expect(result.pendingPayments[0].expectedDate).toBe("");
    expect(result.pendingPayments[0].eventAttendedDate).toBeUndefined();
    expect(result.transactions[0].eventAttendedDate).toBeUndefined();
  });

  it("allows lowering the expected amount down to what was received", () => {
    const result = applyPendingEdit(data(), "p1", edit({ expectedAmount: 300 }), 999);

    expect(result.pendingPayments[0].expectedAmount).toBe(300);
  });

  it("refuses an amount below what was already received", () => {
    const start = data();

    expect(applyPendingEdit(start, "p1", edit({ expectedAmount: 299.99 }), 999)).toBe(start);
  });

  it("refuses an empty name, bad amount or bad date", () => {
    const start = data();

    expect(applyPendingEdit(start, "p1", edit({ customerName: "   " }), 999)).toBe(start);
    expect(applyPendingEdit(start, "p1", edit({ expectedAmount: 0 }), 999)).toBe(start);
    expect(applyPendingEdit(start, "p1", edit({ expectedDate: "2026-02-31" }), 999)).toBe(start);
    expect(applyPendingEdit(start, "p1", edit({ eventAttendedDate: "nope" }), 999)).toBe(start);
  });

  it("does not edit a cancelled or missing payment", () => {
    const cancelled = data({ pendingPayments: [payment({ status: "cancelled" })] });

    expect(applyPendingEdit(cancelled, "p1", edit(), 999)).toBe(cancelled);
    expect(applyPendingEdit(data(), "missing", edit(), 999).pendingPayments[0].customerName).toBe("Asha");
  });

  it("explains why an edit cannot be saved", () => {
    expect(pendingEditProblem(payment(), edit())).toBeNull();
    expect(pendingEditProblem(payment(), edit({ customerName: "" }))).toBe("Enter a name.");
    expect(pendingEditProblem(payment(), edit({ expectedAmount: 100 }))).toContain("already received");
  });
});

describe("pendingReceiptSummary", () => {
  it("shows the balance after the first receipt", () => {
    const p = payment({
      receipts: [receipt("r1", 300, "2026-11-05"), receipt("r2", 200, "2026-11-09")]
    });

    expect(pendingReceiptSummary(p, p.receipts[0])).toEqual({
      expected: 1000,
      receivedSoFar: 300,
      remaining: 700
    });
    expect(pendingReceiptSummary(p, p.receipts[1])).toEqual({
      expected: 1000,
      receivedSoFar: 500,
      remaining: 500
    });
  });

  it("counts a backdated receipt in date order, not entry order", () => {
    // r2 was entered last but received first.
    const p = payment({
      receipts: [receipt("r1", 300, "2026-11-09"), receipt("r2", 200, "2026-11-02")]
    });

    expect(pendingReceiptSummary(p, p.receipts[1]).receivedSoFar).toBe(200);
    expect(pendingReceiptSummary(p, p.receipts[0]).receivedSoFar).toBe(500);
  });

  it("never shows a negative balance", () => {
    const p = payment({ expectedAmount: 400, receipts: [receipt("a", 300, "2026-11-01"), receipt("b", 300, "2026-11-02")] });

    expect(pendingReceiptSummary(p, p.receipts[1]).remaining).toBe(0);
  });

  it("builds a short reference from the receipt id", () => {
    expect(pendingReceiptReference(receipt("abcdef123456", 1, "2026-11-01"))).toBe("ML-ABCDEF12");
  });
});

describe("pending receipt document", () => {
  function recordingSurface() {
    const texts: string[] = [];

    const surface: PdfSurface = {
      pageWidth: 210,
      pageHeight: 297,
      setFont: () => undefined,
      setFontSize: () => undefined,
      setTextColor: () => undefined,
      setFillColor: () => undefined,
      setDrawColor: () => undefined,
      setLineWidth: () => undefined,
      text: value => void texts.push(value),
      textWidth: value => value.length * 2,
      rect: () => undefined,
      line: () => undefined,
      addPage: () => undefined,
      pageCount: () => 1,
      goToPage: () => undefined
    };

    return { surface, texts };
  }

  it("draws the customer, amount and balance on the PDF", () => {
    const p = payment({ receipts: [receipt("r1", 300, "2026-11-05")] });
    const { surface, texts } = recordingSurface();
    const writer = createWriter(surface, "receipt");

    drawPendingReceipt(writer, p, p.receipts[0]);

    const all = texts.join("|");

    expect(all).toContain("PAYMENT RECEIPT");
    expect(all).toContain("Asha");
    expect(all).toContain("Rs. 300");
    expect(all).toContain("Remaining balance");
    expect(all).toContain("Rs. 700");
    expect(writer.unsupported).toBe(false);
  });

  it("marks the PDF as unsupported for names it cannot draw, so the HTML copy is used", () => {
    const p = payment({ customerName: "ರಾಮ", receipts: [receipt("r1", 300, "2026-11-05")] });
    const { surface } = recordingSurface();
    const writer = createWriter(surface, "receipt");

    drawPendingReceipt(writer, p, p.receipts[0]);

    expect(writer.unsupported).toBe(true);
  });

  it("escapes the customer name in the HTML copy", () => {
    const p = payment({ customerName: "<b>Asha</b>", receipts: [receipt("r1", 300, "2026-11-05")] });

    const html = buildPendingReceiptHtml(p, p.receipts[0]);

    expect(html).not.toContain("<b>Asha</b>");
    expect(html).toContain("&lt;b&gt;Asha&lt;/b&gt;");
  });
});
