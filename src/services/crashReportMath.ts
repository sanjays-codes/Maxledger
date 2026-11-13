/**
 * Cleans an error before it leaves the phone. MaxLedger holds money figures and
 * personal notes, so crash reports carry only a short, scrubbed description.
 */

const MAX_MESSAGE = 200;
const MAX_STACK = 1200;

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Runs of 4 or more digits (amounts, phone numbers, account numbers). */
const LONG_NUMBER = /\d[\d,.\s]{2,}\d/g;

export function scrubText(text: string, max: number): string {
  return text
    .replace(EMAIL, "[email]")
    .replace(LONG_NUMBER, "[number]")
    .slice(0, max);
}

export interface CleanError {
  message: string;
  stack: string;
}

export function cleanError(error: unknown, scope: string): CleanError {
  const err =
    error instanceof Error ? error : new Error(String(error ?? "Unknown error"));
  const name = err.name && err.name !== "Error" ? `${err.name}: ` : "";

  const text = scrubText(`${name}${err.message || "(no message)"}`, MAX_MESSAGE);

  return {
    message: `[${scope}] ${text}`,
    // Stack lines hold file names and line numbers, not user data.
    stack: scrubText(err.stack ?? "", MAX_STACK)
  };
}
