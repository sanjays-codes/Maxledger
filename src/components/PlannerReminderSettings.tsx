import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import type { PendingPayment, RecurringEntry } from "../types";
import {
  disablePlannerReminders,
  enablePlannerReminders,
  isPlannerRemindersEnabled,
  paymentRemindersAvailable
} from "../services/paymentReminders";

interface Props {
  payments: PendingPayment[];
  /** Needed so turning payment reminders on or off keeps recurring reminders in step. */
  recurring?: RecurringEntry[];
}

/** Turns phone reminders for event days and ending budgets on or off. Installed app only. */
export default function PlannerReminderSettings({ payments, recurring = [] }: Props) {
  const [on, setOn] = useState<boolean | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    void isPlannerRemindersEnabled().then(value => {
      if (active) setOn(value);
    });

    return () => {
      active = false;
    };
  }, []);

  async function toggle() {
    if (busy || on === null) return;

    setBusy(true);
    setMessage("");

    try {
      if (on) {
        await disablePlannerReminders(payments, recurring);
        setOn(false);
        return;
      }

      const result = await enablePlannerReminders(payments, recurring);

      if (result === "enabled") {
        setOn(true);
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

  if (!paymentRemindersAvailable() || on === null) return null;

  return (
    <section className="settings-card" aria-labelledby="settings-planner-reminders-title">
      <span className="backup-kicker">Reminders</span>
      <h3 id="settings-planner-reminders-title">Event and budget reminders</h3>

      <ul className="settings-rows">
        <li className="settings-row settings-row-block">
          <div className="settings-row-line">
            <span className="settings-row-icon">
              <BellRing size={18} strokeWidth={1.5} />
            </span>
            <span className="settings-row-body">
              <strong>Event days and budget deadlines</strong>
              <span>
                A notification at 9 AM on the day of each coming event, and two days
                before a monthly budget ends. Reminders never change your records.
              </span>
            </span>
            <span className={`settings-badge${on ? " good" : ""}`}>
              {on ? "On" : "Off"}
            </span>
          </div>

          <div className="app-lock-form">
            <div className="app-lock-buttons">
              <button type="button" disabled={busy} onClick={() => void toggle()}>
                {on ? "Turn off" : "Turn on"}
              </button>
            </div>
            {message && <p role="alert">{message}</p>}
          </div>
        </li>
      </ul>
    </section>
  );
}
