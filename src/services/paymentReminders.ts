import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { LocalNotifications } from "@capacitor/local-notifications";
import { auth } from "./supabase";
import type { PendingPayment, RecurringEntry } from "../types";
import { buildReminderPlan, MAX_REMINDERS, type PlannedReminder } from "./reminderPlan";
import { buildRecurringReminderPlan, type DaysBefore } from "./recurringReminders";
import { buildPlannerReminderPlan, type PlannerReminderSource } from "./plannerReminders";

/**
 * Phone reminders. Two kinds share one schedule, so one never wipes the other:
 *  - pending payments: on the due date, and when still unpaid the next morning;
 *  - recurring entries: upcoming, due, and waiting (see recurringReminders.ts).
 *
 * Each kind is off until the person turns it on in Settings, because Android
 * 13 and later ask permission to show notifications.
 *
 * Only works in the installed app. On the web every call does nothing.
 * Reminders are re-planned from the saved data each time it changes, so a
 * payment that is paid or an entry that is added stops reminding.
 */

const CHANNEL_ID = "payment-reminders";

const native = () => Capacitor.isNativePlatform();

export const paymentRemindersAvailable = native;

const uid = () => auth.currentUser?.uid ?? "guest";
const enabledKey = () => `maxledger_payment_reminders_v1_${uid()}`;
const recurringKey = () => `maxledger_recurring_reminders_v1_${uid()}`;
const plannerKey = () => `maxledger_planner_reminders_v1_${uid()}`;

/** Latest events, budgets and transactions, so settings screens need not pass them. */
let plannerSource: PlannerReminderSource = {};

export async function isPlannerRemindersEnabled(): Promise<boolean> {
  try {
    return (await Preferences.get({ key: plannerKey() })).value === "on";
  } catch {
    return false;
  }
}

async function rememberPlanner(on: boolean): Promise<void> {
  try {
    await Preferences.set({ key: plannerKey(), value: on ? "on" : "off" });
  } catch {
    // The choice still applies for this session.
  }
}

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

export interface RecurringReminderPrefs {
  enabled: boolean;
  daysBefore: DaysBefore;
}

const DEFAULT_RECURRING_PREFS: RecurringReminderPrefs = { enabled: false, daysBefore: 1 };

const asDaysBefore = (value: unknown): DaysBefore => (value === 0 || value === 3 ? value : 1);

export async function getRecurringReminderPrefs(): Promise<RecurringReminderPrefs> {
  try {
    const raw = (await Preferences.get({ key: recurringKey() })).value;

    if (!raw) return DEFAULT_RECURRING_PREFS;

    const parsed = JSON.parse(raw) as Partial<RecurringReminderPrefs>;

    return { enabled: parsed.enabled === true, daysBefore: asDaysBefore(parsed.daysBefore) };
  } catch {
    return DEFAULT_RECURRING_PREFS;
  }
}

async function saveRecurringPrefs(prefs: RecurringReminderPrefs): Promise<void> {
  try {
    await Preferences.set({ key: recurringKey(), value: JSON.stringify(prefs) });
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

/** Replaces every scheduled reminder with the plan for this data. */
export function syncPaymentReminders(
  payments: PendingPayment[],
  recurring: RecurringEntry[] = [],
  planner?: PlannerReminderSource
): Promise<void> {
  if (planner) plannerSource = planner;

  queue = queue.then(async () => {
    if (!native()) return;

    try {
      const paymentsOn = await isPaymentRemindersEnabled();
      const recurringPrefs = await getRecurringReminderPrefs();
      const plannerOn = await isPlannerRemindersEnabled();

      if ((!paymentsOn && !recurringPrefs.enabled && !plannerOn) || !(await permissionGranted())) return;

      await LocalNotifications.createChannel({
        id: CHANNEL_ID,
        name: "Reminders",
        description: "Payments and recurring entries",
        importance: 4
      });

      await cancelAll();

      const plan: PlannedReminder[] = [
        ...(paymentsOn ? buildReminderPlan(payments) : []),
        ...(recurringPrefs.enabled
          ? buildRecurringReminderPlan(recurring, { daysBefore: recurringPrefs.daysBefore })
          : []),
        ...(plannerOn ? buildPlannerReminderPlan(plannerSource) : [])
      ]
        .sort((a, b) => a.at.getTime() - b.at.getTime())
        .slice(0, MAX_REMINDERS);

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

async function askPermission(): Promise<EnableResult | "granted"> {
  if (!native()) return "unavailable";

  try {
    const permission = await LocalNotifications.requestPermissions();

    return permission.display === "granted" ? "granted" : "denied";
  } catch {
    return "unavailable";
  }
}

/** Removes every scheduled reminder, then puts back those still switched on. */
async function clearAndReplan(payments: PendingPayment[], recurring: RecurringEntry[]): Promise<void> {
  if (!native()) return;

  queue = queue.then(async () => {
    try {
      await cancelAll();
    } catch {
      // Nothing to cancel.
    }
  });

  await queue;
  await syncPaymentReminders(payments, recurring);
}

/** Turns payment reminders on. Asks for permission the first time. */
export async function enablePaymentReminders(
  payments: PendingPayment[],
  recurring: RecurringEntry[] = []
): Promise<EnableResult> {
  const permission = await askPermission();

  if (permission !== "granted") return permission;

  await remember(true);
  await syncPaymentReminders(payments, recurring);

  return "enabled";
}

/** Turns payment reminders off. Recurring reminders, if on, are kept. */
export async function disablePaymentReminders(
  payments: PendingPayment[] = [],
  recurring: RecurringEntry[] = []
): Promise<void> {
  await remember(false);
  await clearAndReplan(payments, recurring);
}

/** Turns recurring entry reminders on. Asks for permission the first time. */
export async function enableRecurringReminders(
  recurring: RecurringEntry[],
  payments: PendingPayment[] = [],
  daysBefore: DaysBefore = 1
): Promise<EnableResult> {
  const permission = await askPermission();

  if (permission !== "granted") return permission;

  await saveRecurringPrefs({ enabled: true, daysBefore });
  await syncPaymentReminders(payments, recurring);

  return "enabled";
}

/** Turns recurring entry reminders off. Payment reminders, if on, are kept. */
export async function disableRecurringReminders(
  recurring: RecurringEntry[] = [],
  payments: PendingPayment[] = []
): Promise<void> {
  const prefs = await getRecurringReminderPrefs();

  await saveRecurringPrefs({ ...prefs, enabled: false });
  await clearAndReplan(payments, recurring);
}

/** Changes how early the "coming up" reminder is sent (0 turns it off). */
export async function setRecurringDaysBefore(
  daysBefore: DaysBefore,
  recurring: RecurringEntry[],
  payments: PendingPayment[] = []
): Promise<void> {
  const prefs = await getRecurringReminderPrefs();

  await saveRecurringPrefs({ ...prefs, daysBefore });
  await syncPaymentReminders(payments, recurring);
}

/** Turns event and budget reminders on. Asks for permission the first time. */
export async function enablePlannerReminders(
  payments: PendingPayment[] = [],
  recurring: RecurringEntry[] = []
): Promise<EnableResult> {
  const permission = await askPermission();

  if (permission !== "granted") return permission;

  await rememberPlanner(true);
  await syncPaymentReminders(payments, recurring);

  return "enabled";
}

/** Turns event and budget reminders off. The other reminders, if on, are kept. */
export async function disablePlannerReminders(
  payments: PendingPayment[] = [],
  recurring: RecurringEntry[] = []
): Promise<void> {
  await rememberPlanner(false);
  await clearAndReplan(payments, recurring);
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
