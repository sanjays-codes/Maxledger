import { Capacitor } from "@capacitor/core";
import { auth, supabase } from "./supabase";
import {
  FEEDBACK_COOLDOWN_MS,
  cleanFeedbackText,
  cooldownLeftMs,
  validateFeedback,
  type FeedbackType
} from "./feedbackModel";

const SEND_TIMEOUT_MS = 15_000;

let lastSentAt = 0;

/** Seconds the person still has to wait before sending another report (0 = none). */
export function feedbackWaitSeconds(): number {
  return Math.ceil(cooldownLeftMs(lastSentAt, Date.now(), FEEDBACK_COOLDOWN_MS) / 1000);
}

/**
 * Sends a problem report to the "feedback" table in Supabase.
 * It is write-only for the app: nobody can read reports back from the phone.
 * Read them in the Supabase dashboard (Table Editor > feedback). Throws an Error with a message that is
 * safe to show to the person.
 */
export async function sendFeedback(type: FeedbackType, text: string): Promise<void> {
  const problem = validateFeedback(type, text);
  if (problem) throw new Error(problem);

  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in to send a report.");

  const wait = feedbackWaitSeconds();
  if (wait > 0) {
    throw new Error(`Please wait ${wait} seconds before sending another report.`);
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("You are offline. Connect to the internet and try again.");
  }

  const send = (async () => {
    const { error } = await supabase.from("feedback").insert({
      email: user.email ?? "",
      type,
      message: cleanFeedbackText(text),
      platform: Capacitor.getPlatform()
    });

    if (error) throw new Error(error.message);
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error("Could not confirm that the report was sent. Check your connection and try again.")),
      SEND_TIMEOUT_MS
    );
  });

  try {
    await Promise.race([send, timeout]);
    lastSentAt = Date.now();
  } catch (failure) {
    console.error("Sending the report failed:", failure);

    if (failure instanceof Error && failure.message.startsWith("Could not confirm")) {
      throw failure;
    }

    throw new Error("Could not send your report. Please try again in a little while.");
  } finally {
    if (timer) clearTimeout(timer);
  }
}
