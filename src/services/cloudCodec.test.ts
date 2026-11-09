import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLOUD_ENCODING,
  CloudCodecError,
  PLAIN_STORAGE_MAX_BYTES,
  isPackedLedger,
  packLedger,
  storedBytes,
  unpackLedger
} from "./cloudCodec";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Deterministic pseudo-random numbers so the test data never changes. */
function seeded(seed: number) {
  let state = seed;

  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function hexId(random: () => number): string {
  let id = "";
  for (let i = 0; i < 32; i++) {
    id += Math.floor(random() * 16).toString(16);
  }
  return id;
}

function bigLedger(count: number) {
  const random = seeded(42);
  const categories = ["Food", "Travel", "Event Work", "Rent", "Fuel", "Gear"];

  const transactions = Array.from({ length: count }, (_, index) => ({
    id: hexId(random),
    title: `Entry ${index} ${categories[index % categories.length]}`,
    amount: Math.round(random() * 50000) / 100,
    category: categories[index % categories.length],
    type: index % 3 === 0 ? "income" : "expense",
    date: `2026-${String((index % 12) + 1).padStart(2, "0")}-${String((index % 27) + 1).padStart(2, "0")}`,
    createdAt: 1_760_000_000_000 + index * 1000,
    updatedAt: 1_760_000_000_000 + index * 1000
  }));

  return {
    transactions,
    pendingPayments: [],
    categories: [{ id: "c1", name: "Food", type: "expense" }],
    accounts: []
  };
}

describe("cloudCodec", () => {
  it("keeps a small ledger as plain JSON", async () => {
    const small = bigLedger(5);
    const stored = await packLedger(small);

    expect(stored).toEqual(small);
    expect(isPackedLedger(stored)).toBe(false);
    expect(storedBytes(small)).toBeLessThan(PLAIN_STORAGE_MAX_BYTES);
  });

  it("round-trips a 4,000-transaction ledger at under half its size", async () => {
    const ledger = bigLedger(4000);
    const rawBytes = storedBytes(ledger);
    const stored = await packLedger(ledger);

    expect(isPackedLedger(stored)).toBe(true);

    const packed = stored as Record<string, unknown>;
    expect(packed._enc).toBe(CLOUD_ENCODING);
    expect(packed.rawBytes).toBe(rawBytes);
    // Still a map, so the Firestore rule `data is map` passes.
    expect(typeof stored).toBe("object");
    expect(Array.isArray(stored)).toBe(false);

    expect(storedBytes(stored)).toBeLessThan(rawBytes / 2);

    expect(await unpackLedger(stored)).toEqual(ledger);
  });

  it("passes old plain data through unchanged", async () => {
    const plain = bigLedger(10);

    expect(await unpackLedger(plain)).toBe(plain);
  });

  it("falls back to plain storage when CompressionStream is missing", async () => {
    vi.stubGlobal("CompressionStream", undefined);

    const ledger = bigLedger(1000);
    const stored = await packLedger(ledger);

    expect(isPackedLedger(stored)).toBe(false);
    expect(stored).toEqual(ledger);
  });

  it("rejects a payload that is not valid base64", async () => {
    const stored = {
      _enc: CLOUD_ENCODING,
      payload: "%%% not base64 %%%",
      rawBytes: 100
    };

    await expect(unpackLedger(stored)).rejects.toBeInstanceOf(CloudCodecError);
  });

  it("rejects a corrupted gzip payload", async () => {
    const stored = (await packLedger(bigLedger(1000))) as {
      _enc: string;
      payload: string;
      rawBytes: number;
    };

    // Flip characters in the middle of a valid payload.
    const middle = Math.floor(stored.payload.length / 2);
    const damaged = {
      ...stored,
      payload:
        stored.payload.slice(0, middle) +
        "AAAAAAAA" +
        stored.payload.slice(middle + 8)
    };

    await expect(unpackLedger(damaged)).rejects.toBeInstanceOf(CloudCodecError);
  });

  it("rejects a payload whose size does not match rawBytes", async () => {
    const stored = (await packLedger(bigLedger(1000))) as {
      _enc: string;
      payload: string;
      rawBytes: number;
    };

    await expect(
      unpackLedger({ ...stored, rawBytes: stored.rawBytes + 1 })
    ).rejects.toBeInstanceOf(CloudCodecError);
  });

  it("rejects data saved in an unknown format", async () => {
    await expect(
      unpackLedger({ _enc: "zstd-v9", payload: "x", rawBytes: 1 })
    ).rejects.toThrow(/newer format/);
  });
});
