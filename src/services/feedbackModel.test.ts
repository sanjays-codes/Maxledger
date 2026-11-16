import { describe, expect, it } from "vitest";
import {
  FEEDBACK_MAX_LENGTH,
  cleanFeedbackText,
  cooldownLeftMs,
  validateFeedback
} from "./feedbackModel";

describe("cleanFeedbackText", () => {
  it("trims and tidies blank lines", () => {
    expect(cleanFeedbackText("  hello\r\n\r\n\r\n\r\nworld  ")).toBe("hello\n\nworld");
  });
});

describe("validateFeedback", () => {
  it("accepts a normal report", () => {
    expect(validateFeedback("bug", "The pending tab freezes when I add a payment")).toBeNull();
  });

  it("rejects an unknown type", () => {
    expect(validateFeedback("spam", "The pending tab freezes")).not.toBeNull();
  });

  it("rejects text that is too short, even with spaces around it", () => {
    expect(validateFeedback("bug", "   too short   ")).not.toBeNull();
  });

  it("rejects text that is too long", () => {
    expect(validateFeedback("idea", "a".repeat(FEEDBACK_MAX_LENGTH + 1))).not.toBeNull();
    expect(validateFeedback("idea", "a".repeat(FEEDBACK_MAX_LENGTH))).toBeNull();
  });
});

describe("cooldownLeftMs", () => {
  it("allows the first report", () => {
    expect(cooldownLeftMs(0, 1000)).toBe(0);
  });

  it("counts down and then allows again", () => {
    expect(cooldownLeftMs(1000, 11000, 30000)).toBe(20000);
    expect(cooldownLeftMs(1000, 31000, 30000)).toBe(0);
    expect(cooldownLeftMs(1000, 99000, 30000)).toBe(0);
  });
});
