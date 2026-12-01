import { useId } from "react";
import { EMOJI_CHOICES } from "../services/emoji";

interface Props {
  /** The chosen emoji. An empty string means none. */
  value: string;
  onChange: (emoji: string) => void;
  label?: string;
}

/** A row of emoji buttons for a category. Buttons only, so no keyboard is needed. */
export default function EmojiPicker({ value, onChange, label = "Emoji" }: Props) {
  const labelId = useId();

  // An emoji saved earlier that is not in the list is still shown and selectable.
  const choices =
    value && !EMOJI_CHOICES.includes(value) ? [value, ...EMOJI_CHOICES] : EMOJI_CHOICES;

  return (
    <div className="emoji-picker" role="group" aria-labelledby={labelId}>
      <span className="emoji-picker-label" id={labelId}>{label}</span>

      <div className="emoji-picker-grid">
        <button
          type="button"
          className={`emoji-picker-none${value === "" ? " active" : ""}`}
          aria-pressed={value === ""}
          onClick={() => onChange("")}
        >
          None
        </button>

        {choices.map(emoji => (
          <button
            type="button"
            key={emoji}
            className={value === emoji ? "active" : ""}
            aria-label={`Emoji ${emoji}`}
            aria-pressed={value === emoji}
            onClick={() => onChange(emoji)}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
