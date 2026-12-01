/**
 * Cloud storage codec.
 *
 * The whole ledger lives in one Firestore document, which Firestore caps at
 * about 1 MB. To fit more data, larger ledgers are gzipped, base64 encoded and
 * stored as a map:
 *
 *   { _enc: "gzip-base64-v1", payload: "<base64>", rawBytes: <number> }
 *
 * It is still a map, so the Firestore rules (`data is map`) keep passing.
 * Small ledgers stay as plain JSON, and old plain documents still load.
 */

export const CLOUD_ENCODING = "gzip-base64-v1";

/** Ledgers smaller than this are stored as plain, readable JSON. */
export const PLAIN_STORAGE_MAX_BYTES = 60_000;

export interface PackedLedger {
  _enc: typeof CLOUD_ENCODING;
  payload: string;
  rawBytes: number;
}

export class CloudCodecError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CloudCodecError";
  }
}

/** True when the value looks like a packed ledger map. */
export function isPackedLedger(value: unknown): value is PackedLedger {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "_enc" in value
  );
}

/** Size in bytes of a value as it will be stored (its JSON length). */
export function storedBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value) ?? "null").length;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;

  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }

  return btoa(binary);
}

function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

async function runStream(
  input: Uint8Array,
  transform: CompressionStream | DecompressionStream
): Promise<Uint8Array> {
  const stream = new Blob([input as BlobPart])
    .stream()
    .pipeThrough(transform as unknown as ReadableWritablePair);

  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Turns a ledger into the value to store in the `data` field.
 * Always returns a map. Falls back to plain storage when the ledger is small,
 * when CompressionStream is unavailable, or when compressing does not help.
 * Pass 0 as `plainBelowBytes` to compress whatever the size (used for backups).
 */
export async function packLedger(
  data: unknown,
  plainBelowBytes = PLAIN_STORAGE_MAX_BYTES
): Promise<unknown> {
  const json = JSON.stringify(data) ?? "null";
  const raw = new TextEncoder().encode(json);

  if (raw.length < plainBelowBytes) return data;
  if (typeof CompressionStream === "undefined") return data;

  try {
    const compressed = await runStream(raw, new CompressionStream("gzip"));

    const packed: PackedLedger = {
      _enc: CLOUD_ENCODING,
      payload: bytesToBase64(compressed),
      rawBytes: raw.length
    };

    // Keep the plain form if packing somehow made it bigger.
    return storedBytes(packed) < raw.length ? packed : data;
  } catch {
    return data;
  }
}

/**
 * Reads a stored `data` value back into the ledger.
 * Accepts old plain data and packed data. A packed value that cannot be read
 * throws a CloudCodecError. It never returns partial or garbage data.
 */
export async function unpackLedger(stored: unknown): Promise<unknown> {
  if (!isPackedLedger(stored)) return stored;

  if (stored._enc !== CLOUD_ENCODING) {
    throw new CloudCodecError(
      "This cloud data was saved in a newer format. Update MaxLedger to read it."
    );
  }

  if (
    typeof stored.payload !== "string" ||
    typeof stored.rawBytes !== "number"
  ) {
    throw new CloudCodecError(
      "Cloud data is damaged (missing fields). Your data on this device is untouched."
    );
  }

  if (typeof DecompressionStream === "undefined") {
    throw new CloudCodecError(
      "This device cannot read compressed cloud data. Update your browser or Android System WebView."
    );
  }

  try {
    const compressed = base64ToBytes(stored.payload);
    const raw = await runStream(compressed, new DecompressionStream("gzip"));

    if (raw.length !== stored.rawBytes) {
      throw new Error("size mismatch");
    }

    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  } catch {
    throw new CloudCodecError(
      "Cloud data is damaged and could not be read. Your data on this device is untouched."
    );
  }
}
