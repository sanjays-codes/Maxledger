import { useEffect, useRef, type CSSProperties } from "react";
import {
  BarChart3,
  Clock3,
  CloudUpload,
  FileSpreadsheet,
  Users
} from "lucide-react";

type Props = {
  displayName: string;
  email: string;
  isNewAccount: boolean;
  /** Explore MaxLedger: close the welcome screen and go to the app. */
  onContinue: () => void;
  /** Start Tutorial: close the welcome screen and open the intro lessons. */
  onStartTutorial?: () => void;
  /** Skip: close the welcome screen. The tutorial stays available in Help. */
  onSkip?: () => void;
};

const FEATURES = [
  {
    icon: BarChart3,
    title: "Income & expenses",
    text: "Track every rupee with categories, budgets and clear analytics."
  },
  {
    icon: Clock3,
    title: "Pending payments",
    text: "Follow customer dues and record part-payments as they arrive."
  },
  {
    icon: Users,
    title: "Event cash distribution",
    text: "Split event earnings with your team and track every payout."
  },
  {
    icon: FileSpreadsheet,
    title: "Excel, CSV & PDF reports",
    text: "Export professional reports for any period in one tap."
  },
  {
    icon: CloudUpload,
    title: "Secure cloud backup",
    text: "Your ledger syncs to your Google account and stays backed up."
  }
];

export default function WelcomeScreen({
  displayName,
  email,
  isNewAccount,
  onContinue,
  onStartTutorial,
  onSkip
}: Props) {
  const firstName = displayName.trim().split(/\s+/)[0] || "there";
  const dialogRef = useRef<HTMLDivElement>(null);

  // Screen readers start inside the dialog, at its title, instead of on the page behind it.
  useEffect(() => {
    dialogRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={dialogRef}
      className="welcome-screen wl9"
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <div className="welcome-card">
        <div className="welcome-body">
          <div className="brand-icon welcome-logo">M</div>

          <p className="welcome-kicker">
            {isNewAccount ? "Account created" : "Signed in"}
          </p>

          <h1 id="welcome-title">
            {isNewAccount
              ? `Welcome to MaxLedger, ${firstName}!`
              : `Welcome back, ${firstName}!`}
          </h1>

          <p className="welcome-lead">
            {isNewAccount
              ? "Your professional ledger for income, events and team payouts is ready."
              : "Your ledger is ready. Everything is right where you left it."}
          </p>

          <ul className="welcome-features">
            {FEATURES.map(({ icon: Icon, title, text }, index) => (
              <li key={title} style={{ "--i": index } as CSSProperties}>
                <span className="welcome-feature-icon">
                  <Icon size={18} strokeWidth={1.5} />
                </span>
                <span>
                  <strong>{title}</strong>
                  <small>{text}</small>
                </span>
              </li>
            ))}
          </ul>

          {onStartTutorial && (
            <p className="welcome-hint">
              You can open the tutorial any time from the ? icon or from Settings.
            </p>
          )}

          {email && <p className="welcome-account">Signed in as {email}</p>}
        </div>

        {onStartTutorial ? (
          <div className="welcome-actions">
            <button
              type="button"
              className="submit-button welcome-button"
              onClick={onStartTutorial}
            >
              Start Tutorial
            </button>
            <div className="welcome-actions-row">
              <button
                type="button"
                className="welcome-secondary"
                onClick={onContinue}
              >
                Explore MaxLedger
              </button>
              {onSkip && (
                <button type="button" className="welcome-skip" onClick={onSkip}>
                  Skip
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="welcome-actions">
            <button
              type="button"
              className="submit-button welcome-button"
              onClick={onContinue}
            >
              {isNewAccount ? "Get started" : "Continue"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
