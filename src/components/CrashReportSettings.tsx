import { useEffect, useState } from "react";
import { Bug } from "lucide-react";
import {
  crashReportingAvailable,
  isCrashReportingEnabled,
  setCrashReportingEnabled
} from "../services/crashReporting";

/** Lets the person turn crash reports on or off. Shown in the installed app only. */
export default function CrashReportSettings() {
  const [on, setOn] = useState<boolean | null>(null);

  useEffect(() => {
    void isCrashReportingEnabled().then(setOn);
  }, []);

  if (!crashReportingAvailable() || on === null) return null;

  async function toggle() {
    const next = !on;
    setOn(next);
    await setCrashReportingEnabled(next);
  }

  return (
    <li className="settings-row settings-row-block">
      <div className="settings-row-line">
        <span className="settings-row-icon">
          <Bug size={18} strokeWidth={1.5} />
        </span>
        <span className="settings-row-body">
          <strong>Crash reports</strong>
          <span>
            Send a short error note if the app crashes, so problems can be fixed. It never
            includes your entries, amounts or email.
          </span>
        </span>
        <span className={`settings-badge${on ? " good" : ""}`}>{on ? "On" : "Off"}</span>
      </div>

      <div className="app-lock-form">
        <div className="app-lock-buttons">
          <button type="button" onClick={() => void toggle()}>
            {on ? "Turn off" : "Turn on"}
          </button>
        </div>
      </div>
    </li>
  );
}
