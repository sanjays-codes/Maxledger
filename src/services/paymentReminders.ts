import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { LocalNotifications } from "@capacitor/local-notifications";
import { auth } from "./firebase";
import type { PendingPayment } from "../types";
import { buildReminderPlan } from "./reminderPlan";

/**
 * Phone reminders for pending payments: one on the due date and one when a
 * payment is overdue. Off until the person turns it on in Settings, because
 * Android 13 and later ask permission to show notifications.
 *
 * Only works in the installed app. On the web every call does nothing.
 * Reminders are re-planned from the saved payments each time they change,
 * so a payment that is paid or edited stops reminding.
 */

const CHANNEL_ID = "payment-reminders";

const native = () => Capacitor.isNativePlatform();

export const paymentRemindersAvailable = native;

const enabledKey = () => `maxledger_payment_reminders_v1_${auth.currentUser?.uid ?? "guest"}`;

export async function isPaymentRemindersEnabled(): Promise<boolean> {
  try {
    return (await Preferences.get({ key: enabledKey() })).value === "on";
  } catch {
    return false;
  }
}

async function remember(on: boolean): Promise<void> {
  try {
    await Preferences.set({ key: enabledKey(), value: on ? "on" : "off" });
  } catch {
    // The choice still applies for this session.
  }
}

async function permissionGranted(): Promise<boolean> {
  try {
    return (await LocalNotifications.checkPermissions()).display === "granted";
  } catch {
    return false;
  }
}

async function cancelAll(): Promise<void> {
  const { notifications } = await LocalNotifications.getPending();

  if (notifications.length > 0) {
    await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
  }
}

// Runs one re-plan at a time, so two quick edits cannot interleave.
let queue: Promise<void> = Promise.resolve();

/** Replaces every scheduled reminder with the plan for these payments. */
export function syncPaymentReminders(payments: PendingPayment[]): Promise<void> {
  queue = queue.then(async () => {
    if (!native()) return;

    try {
      if (!(await isPaymentRemindersEnabled()) || !(await permissionGranted())) return;

      await LocalNotifications.createChannel({
        id: CHANNEL_ID,
        name: "Payment reminders",
        description: "Due dates and overdue payments",
        importance: 4
      });

      await cancelAll();

      const plan = buildReminderPlan(payments);

      if (plan.length === 0) return;

      await LocalNotifications.schedule({
        notifications: plan.map(item => ({
          id: item.id,
          title: item.title,
          body: item.body,
          channelId: CHANNEL_ID,
          schedule: { at: item.at, allowWhileIdle: true }
        }))
      });
    } catch {
      // Reminders are best effort; they must never break saving or sync.
    }
  });

  return queue;
}

export type EnableResult = "enabled" | "denied" | "unavailable";

/** Turns reminders on. Asks for permission the first time. */
export async function enablePaymentReminders(payments: PendingPayment[]): Promise<EnableResult> {
  if (!native()) return "unavailable";

  try {
    const permission = await LocalNotifications.requestPermissions();

    if (permission.display !== "granted") return "denied";
  } catch {
    return "unavailable";
  }

  await remember(true);
  await syncPaymentReminders(payments);

  return "enabled";
}

/** Turns reminders off and removes the ones already scheduled. */
export async function disablePaymentReminders(): Promise<void> {
  await remember(false);

  if (!native()) return;

  queue = queue.then(async () => {
    try {
      await cancelAll();
    } catch {
      // Nothing to cancel.
    }
  });

  await queue;
}

/** Calls back when the person taps a reminder. Returns a function that stops listening. */
export function onReminderTapped(callback: () => void): () => void {
  if (!native()) return () => undefined;

  let handle: { remove: () => Promise<void> } | null = null;
  let stopped = false;

  void LocalNotifications.addListener("localNotificationActionPerformed", callback)
    .then(listener => {
      if (stopped) void listener.remove();
      else handle = listener;
    })
    .catch(() => undefined);

  return () => {
    stopped = true;
    if (handle) void handle.remove();
  };
}
