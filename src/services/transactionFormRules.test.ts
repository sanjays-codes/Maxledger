import { describe, expect, it } from "vitest";
import {
  MAX_TRANSACTION_AMOUNT,
  isValidDateString,
  onlyErrors,
  validateAmount,
  validateCategory,
  validateDate,
  validateOptionalDate,
  validateTitle
} from "./transactionFormRules";

describe("transaction form rules", () => {
  it("accepts real dates only", () => {
    expect(isValidDateString("2026-12-05")).toBe(true);
    expect(isValidDateString("2024-02-29")).toBe(true);
    expect(isValidDateString("2026-02-29")).toBe(false);
    expect(isValidDateString("2026-13-01")).toBe(false);
    expect(isValidDateString("")).toBe(false);
    expect(isValidDateString("5/12/2026")).toBe(false);
  });

  it("requires a name", () => {
    expect(validateTitle("Event payment")).toBe("");
    expect(validateTitle("   ")).toBe("Enter a name for this transaction.");
  });

  it("checks the amount after rounding to paise", () => {
    expect(validateAmount("1250.50")).toBe("");
    expect(validateAmount("0.01")).toBe("");
    expect(validateAmount("")).toBe("Enter an amount greater than ₹0.");
    expect(validateAmount("0")).toBe("Enter an amount greater than ₹0.");
    expect(validateAmount("0.004")).toBe("Enter an amount greater than ₹0.");
    expect(validateAmount("-5")).toBe("Enter an amount greater than ₹0.");
    expect(validateAmount("abc")).toBe("Enter an amount greater than ₹0.");
    expect(validateAmount(String(MAX_TRANSACTION_AMOUNT))).toBe("");
    expect(validateAmount(String(MAX_TRANSACTION_AMOUNT + 1000))).toBe(
      "That amount is too large. Check the digits and try again."
    );
  });

  it("checks category and dates", () => {
    expect(validateCategory(true)).toBe("");
    expect(validateCategory(false)).toBe("Choose a category for this transaction.");
    expect(validateDate("2026-12-05")).toBe("");
    expect(validateDate("")).toBe("Enter a valid date.");
    expect(validateOptionalDate("")).toBe("");
    expect(validateOptionalDate("2026-12-05")).toBe("");
    expect(validateOptionalDate("2026-02-31")).toBe(
      "The event attended date is not valid."
    );
  });

  it("drops empty messages", () => {
    expect(onlyErrors({ amount: "", title: "x" })).toEqual({ title: "x" });
  });
});
