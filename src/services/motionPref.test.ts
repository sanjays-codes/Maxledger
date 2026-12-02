import { describe, expect, it } from "vitest";
import { resolveMotion } from "./motionPref";

describe("resolveMotion", () => {
  it("defaults to Full", () => {
    expect(resolveMotion(null, false)).toEqual({ mode: "full", source: "default" });
  });
  it("follows the system when nothing was chosen", () => {
    expect(resolveMotion(null, true)).toEqual({ mode: "reduced", source: "system" });
    expect(resolveMotion(undefined, true)).toEqual({ mode: "reduced", source: "system" });
  });
  it("a saved choice beats the system setting", () => {
    expect(resolveMotion("full", true)).toEqual({ mode: "full", source: "chosen" });
    expect(resolveMotion("reduced", false)).toEqual({
      mode: "reduced",
      source: "chosen"
    });
  });
  it("ignores unknown stored values", () => {
    expect(resolveMotion("fast", false)).toEqual({ mode: "full", source: "default" });
  });
});
