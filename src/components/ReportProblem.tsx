import { useState } from "react";
import { CheckCircle2, ChevronDown, MessageSquare } from "lucide-react";
import FilterChips, { type FilterChip } from "./FilterChips";
import { sendFeedback } from "../services/feedback";
import {
  FEEDBACK_MAX_LENGTH,
  cleanFeedbackText,
  validateFeedback,
  type FeedbackType
} from "../services/feedbackModel";

const TYPE_CHIPS: FilterChip<FeedbackType>[] = [
  { id: "bug", label: "Problem" },
  { id: "idea", label: "Idea" },
  { id: "other", label: "Other" }
];

const PLACEHOLDERS: Record<FeedbackType, string> = {
  bug: "What went wrong? Which screen were you on, and what did you tap?",
  idea: "What would make MaxLedger better for you?",
  other: "Tell us anything else."
};

/** Settings card where a person can send a problem report, idea or note. */
export default function ReportProblem() {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<FeedbackType>("bug");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit() {
    const problem = validateFeedback(type, text);

    if (problem) {
      setError(problem);
      return;
    }

    setSending(true);
    setError("");

    try {
      await sendFeedback(type, text);
      setSent(true);
      setText("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not send your report.");
    } finally {
      setSending(false);
    }
  }

  function sendAnother() {
    setSent(false);
    setError("");
  }

  const length = cleanFeedbackText(text).length;

  return (
    <div className="fb-card">
      <button
        type="button"
        className="help-settings-card"
        aria-expanded={open}
        aria-controls="fb-panel"
        onClick={() => setOpen(value => !value)}
      >
        <MessageSquare size={18} strokeWidth={1.5} />
        <span>
          <strong>Report a problem</strong>
          <small>Found a bug or have an idea? Tell us</small>
        </span>
        <ChevronDown size={18} strokeWidth={1.5} className={`fb-chevron${open ? " fb-chevron-open" : ""}`} />
      </button>

      {open && (
        <div id="fb-panel" className="fb-panel">
          {sent ? (
            <div className="fb-done" role="status">
              <CheckCircle2 size={28} strokeWidth={1.5} />
              <strong>Thank you! Your report was sent.</strong>
              <span>We read every report and use it to improve MaxLedger.</span>
              <div className="fb-actions">
                <button type="button" onClick={sendAnother}>
                  Send another
                </button>
                <button type="button" onClick={() => setOpen(false)}>
                  Close
                </button>
              </div>
            </div>
          ) : (
            <form
              className="fb-form"
              onSubmit={event => {
                event.preventDefault();
                void handleSubmit();
              }}
            >
              <FilterChips
                chips={TYPE_CHIPS}
                value={type}
                onChange={setType}
                label="Type of report"
              />

              <label htmlFor="fb-message">Your message</label>
              <textarea
                id="fb-message"
                value={text}
                maxLength={FEEDBACK_MAX_LENGTH}
                placeholder={PLACEHOLDERS[type]}
                disabled={sending}
                onChange={event => {
                  setText(event.target.value);
                  if (error) setError("");
                }}
              />
              <div className="fb-meta">
                <span>
                  {length.toLocaleString("en-IN")} / {FEEDBACK_MAX_LENGTH.toLocaleString("en-IN")}
                </span>
              </div>

              {error && (
                <p className="fb-error" role="alert">
                  {error}
                </p>
              )}

              <p className="fb-note">
                Your account email and phone type are sent with this so we can follow up. Please do
                not include passwords or card numbers.
              </p>

              <button type="submit" className="submit-button fb-send" disabled={sending}>
                {sending ? "Sending..." : "Send report"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
