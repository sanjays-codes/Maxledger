/** Pure rules for the "Report a problem" form. No Firebase here, so it is easy to test. */

export const FEEDBACK_TYPES = ["bug", "idea", "other"] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];

export const FEEDBACK_MIN_LENGTH = 10;
export const FEEDBACK_MAX_LENGTH = 2000;

/** Wait this long between two reports from the same phone. */
export const FEEDBACK_COOLDOWN_MS = 30_000;

/** Trims the message and turns three or more blank lines into one. */
export function cleanFeedbackText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Returns a message to show the person, or null when the report can be sent. */
export function validateFeedback(type: string, text: string): string | null {
  if (!(FEEDBACK_TYPES as readonly string[]).includes(type)) {
    return "Choose what kind of report this is.";
  }

  const cleaned = cleanFeedbackText(text);

  if (cleaned.length < FEEDBACK_MIN_LENGTH) {
    return `Please write at least ${FEEDBACK_MIN_LENGTH} characters so we can understand the problem.`;
  }

  if (cleaned.length > FEEDBACK_MAX_LENGTH) {
    return `Please keep it under ${FEEDBACK_MAX_LENGTH.toLocaleString("en-IN")} characters.`;
  }

  return null;
}

/** Milliseconds still to wait before another report may be sent (0 = go ahead). */
export function cooldownLeftMs(
  lastSentAt: number,
  now: number,
  cooldown: number = FEEDBACK_COOLDOWN_MS
): number {
  if (!lastSentAt) return 0;
  return Math.max(0, lastSentAt + cooldown - now);
}
