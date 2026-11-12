import { describe, expect, it } from "vitest";
import {
  fromBase64,
  hashPin,
  isValidPin,
  lockoutSeconds,
  randomSalt,
  safeEqual,
  shouldLock,
  toBase64
} from "./appLockMath";

describe("isValidPin", () => {
  it("accepts 4 to 6 digits only", () => {
    expect(isValidPin("1234")).toBe(true);
    expect(isValidPin("123456")).toBe(true);
    expect(isValidPin("123")).toBe(false);
    expect(isValidPin("1234567")).toBe(false);
    expect(isValidPin("12a4")).toBe(false);
    expect(isValidPin("")).toBe(false);
  });
});

describe("lockoutSeconds", () => {
  it("allows a few mistakes, then waits longer each time", () => {
    expect(lockoutSeconds(0)).toBe(0);
    expect(lockoutSeconds(4)).toBe(0);
    expect(lockoutSeconds(5)).toBe(30);
    expect(lockoutSeconds(7)).toBe(30);
    expect(lockoutSeconds(8)).toBe(120);
    expect(lockoutSeconds(10)).toBe(600);
    expect(lockoutSeconds(50)).toBe(600);
  });
});

describe("shouldLock", () => {
  it("never locks if the app was not in the background", () => {
    expect(shouldLock(null, 1000, 0)).toBe(false);
  });

  it("locks once the delay has passed", () => {
    expect(shouldLock(0, 59_999, 60_000)).toBe(false);
    expect(shouldLock(0, 60_000, 60_000)).toBe(true);
    expect(shouldLock(100, 100, 0)).toBe(true);
  });
});

describe("hashing", () => {
  it("round-trips base64", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    expect(Array.from(fromBase64(toBase64(bytes)))).toEqual(Array.from(bytes));
  });

  it("gives the same hash for the same PIN and salt", async () => {
    const salt = randomSalt();
    expect(await hashPin("1234", salt, 1000)).toBe(await hashPin("1234", salt, 1000));
  });

  it("gives different hashes for a different PIN or salt", async () => {
    const salt = randomSalt();
    const base = await hashPin("1234", salt, 1000);
    expect(await hashPin("1235", salt, 1000)).not.toBe(base);
    expect(await hashPin("1234", randomSalt(), 1000)).not.toBe(base);
  });

  it("never contains the PIN", async () => {
    expect(await hashPin("987654", randomSalt(), 1000)).not.toContain("987654");
  });
});

describe("safeEqual", () => {
  it("compares strings", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
});
