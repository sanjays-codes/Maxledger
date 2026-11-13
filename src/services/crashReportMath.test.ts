import { describe, expect, it } from "vitest";
import { cleanError, scrubText } from "./crashReportMath";

describe("scrubText", () => {
  it("hides email addresses", () => {
    expect(scrubText("failed for max@example.com today", 100)).toBe("failed for [email] today");
  });

  it("hides long numbers but keeps short ones", () => {
    expect(scrubText("amount 12,500.75 on row 3", 100)).toBe("amount [number] on row 3");
  });

  it("cuts long text", () => {
    expect(scrubText("a".repeat(500), 200)).toHaveLength(200);
  });
});

describe("cleanError", () => {
  it("tags the scope and scrubs the message", () => {
    const result = cleanError(new TypeError("bad value 987654"), "screen");
    expect(result.message).toBe("[screen] TypeError: bad value [number]");
  });

  it("copes with things that are not Error objects", () => {
    expect(cleanError("oops", "app").message).toBe("[app] oops");
    expect(cleanError(undefined, "app").message).toBe("[app] Unknown error");
  });
});
