import { describe, expect, it } from "vitest";
import { formatDateTime12, formatTime12 } from "./format";

describe("12-hour times", () => {
  it("converts 24-hour times", () => {
    expect(formatTime12("00:05")).toBe("12:05 AM");
    expect(formatTime12("12:00")).toBe("12:00 PM");
    expect(formatTime12("18:30")).toBe("6:30 PM");
    expect(formatTime12("")).toBe("");
  });

  it("formats a date and time with AM/PM", () => {
    expect(formatDateTime12(new Date(2026, 10, 9, 0, 7))).toBe("9 Nov 2026, 12:07 AM");
    expect(formatDateTime12(new Date(2026, 10, 9, 15, 45))).toBe("9 Nov 2026, 3:45 PM");
  });
});
