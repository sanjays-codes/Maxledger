import { describe, expect, it } from "vitest";
import { localKeysForUser } from "./accountKeys";

describe("localKeysForUser", () => {
  it("lists every per-account key, all tied to that uid", () => {
    const keys = localKeysForUser("abc123");

    expect(keys.length).toBeGreaterThanOrEqual(4);
    expect(keys.every((key) => key.endsWith("abc123"))).toBe(true);
    expect(keys).toContain("maxledger_data_v1_abc123");
    expect(keys).toContain("maxledger_data_v2_abc123");
  });

  it("never touches another account's keys", () => {
    const mine = new Set(localKeysForUser("a"));
    expect(localKeysForUser("b").some((key) => mine.has(key))).toBe(false);
  });
});
