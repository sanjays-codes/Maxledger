import { useEffect, useState } from "react";
import { Repeat } from "lucide-react";
import type { PendingPayment, RecurringEntry } from "../types";
import type { DaysBefore } from "../services/recurringReminders";
import {
  disableRecurringReminders,
  enableRecurringReminders,
  getRecurringReminderPrefs,
  paymentRemindersAvailable,
  setRecurringDaysBefore,
  type RecurringReminderPrefs
} from "../services/paymentReminders";

interface Props {
  recurring: RecurringEntry[];
  payments: PendingPayment[];
}

/** Phone reminders for recurring entries: on or off, and how early to warn. Installed app only. */
export default function RecurringReminderSettings({ recurring, payments }: Props) {
  const [prefs, setPrefs] = useState<RecurringReminderPrefs | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    void getRecurringReminderPrefs().then(value => {
      if (active) setPrefs(value);
    });

    return () => {
      active = false;
    };
  }, []);

  async function toggle() {
    if (busy || prefs === null) return;

    setBusy(true);
    setMessage("");

    try {
      if (prefs.enabled) {
        await disableRecurringReminders(recurring, payments);
        setPrefs({ ...prefs, enabled: false });
        return;
      }

      const result = await enableRecurringReminders(recurring, payments, prefs.daysBefore);

      if (result === "enabled") {
        setPrefs({ ...prefs, enabled: true });
      } else if (result === "denied") {
        setMessage(
          "Notifications are blocked for MaxLedger. Allow them in your phone's app settings, then try again."
        );
      } else {
        setMessage("Reminders are not available on this device.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function changeDays(value: string) {
    if (prefs === null) return;

    const daysBefore: DaysBefore = value === "0" ? 0 : value === "3" ? 3 : 1;

    setPrefs({ ...prefs, daysBefore });
    await setRecurringDaysBefore(daysBefore, recurring, payments);
  }

  if (!paymentRemindersAvailable() || prefs === null) return null;

  return (
    <section className="settings-card" aria-labelledby="settings-recurring-reminders-title">
      <span className="backup-kicker">Reminders</span>
      <h3 id="settings-recurring-reminders-title">Recurring entry reminders</h3>

      <ul className="settings-rows">
        <li className="settings-row settings-row-block">
          <div className="settings-row-line">
            <span className="settings-row-icon">
              <Repeat size={18} strokeWidth={1.5} />
            </span>
            <span className="settings-row-body">
              <strong>Due and waiting entries</strong>
              <span>
                A notification at 9 AM on the due date, and the next morning if it is still waiting.
                Automatic entries are added when you open the app. Open it now and then so reminders
                stay up to date.
              </span>
            </span>
            <span className={`settings-badge${prefs.enabled ? " good" : ""}`}>
              {prefs.enabled ? "On" : "Off"}
            </span>
          </div>

          <div className="app-lock-form">
            {prefs.enabled && (
              <>
                <label htmlFor="rec-reminder-days">Also remind me</label>
                <select
                  id="rec-reminder-days"
                  className="rec-reminder-select"
                  value={String(prefs.daysBefore)}
                  onChange={event => void changeDays(event.target.value)}
                >
                  <option value="0">Only on the due date</option>
                  <option value="1">1 day before</option>
                  <option value="3">3 days before</option>
                </select>
              </>
            )}

            <div className="app-lock-buttons">
              <button type="button" disabled={busy} onClick={() => void toggle()}>
                {prefs.enabled ? "Turn off" : "Turn on"}
              </button>
            </div>
            {message && <p role="alert">{message}</p>}
          </div>
        </li>
      </ul>
    </section>
  );
}
