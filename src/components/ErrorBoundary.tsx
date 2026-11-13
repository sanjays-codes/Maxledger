import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { saveRescueCopy } from "../services/rescue";
import { reportError } from "../services/crashReporting";

interface Props {
  children: ReactNode;
  /** "app" replaces the whole app, "screen" replaces one screen only. */
  scope: "app" | "screen";
  /** When this changes, a shown error is cleared (for example on a tab change). */
  resetKey?: unknown;
}

interface State {
  error: Error | null;
  rescue: "idle" | "saving" | "saved" | "failed";
}

/**
 * Catches a crash while drawing the screen, so one bad record cannot leave a
 * blank page. It never touches saved data.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, rescue: "idle" };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return {
      error: error instanceof Error ? error : new Error(String(error))
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("MaxLedger screen crashed:", error, info.componentStack);
    reportError(error, this.props.scope);
  }

  componentDidUpdate(previous: Props) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.setState({ error: null, rescue: "idle" });
    }
  }

  private tryAgain = () => {
    this.setState({ error: null, rescue: "idle" });
  };

  private reload = () => {
    window.location.reload();
  };

  private saveCopy = async () => {
    this.setState({ rescue: "saving" });

    const saved = await saveRescueCopy();

    this.setState({ rescue: saved ? "saved" : "failed" });
  };

  render() {
    const { error, rescue } = this.state;

    if (!error) return this.props.children;

    const whole = this.props.scope === "app";

    return (
      <main
        className={`error-screen ${whole ? "error-screen-app" : ""}`}
        role="alert"
      >
        <div className="error-screen-icon" aria-hidden="true">
          <AlertTriangle />
        </div>

        <h2>Something went wrong</h2>

        <p>
          {whole
            ? "MaxLedger could not display this screen."
            : "This screen could not be displayed. You can open another tab from the bar below."}{" "}
          Your saved data has not been changed by this error.
        </p>

        <div className="error-screen-actions">
          <button type="button" className="submit-button" onClick={this.tryAgain}>
            Try again
          </button>

          <button type="button" className="cancel-button" onClick={this.reload}>
            Restart the app
          </button>

          <button
            type="button"
            className="cancel-button"
            onClick={this.saveCopy}
            disabled={rescue === "saving"}
          >
            {rescue === "saving" ? "Saving…" : "Save a copy of my data"}
          </button>
        </div>

        {rescue === "saved" && (
          <p className="error-screen-note">
            Copy saved. You can load it later from Backups, Restore from file.
          </p>
        )}

        {rescue === "failed" && (
          <p className="error-screen-note">
            Could not save a copy. Please try again.
          </p>
        )}

        <details className="error-screen-details">
          <summary>Technical details</summary>
          <pre>{error.message}</pre>
        </details>
      </main>
    );
  }
}
