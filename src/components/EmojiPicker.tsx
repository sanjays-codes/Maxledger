import { useId, useState } from "react";
import { EMOJI_CHOICES } from "../services/emoji";
import { EMOJI_GROUPS } from "../services/emojiData";

const POPULAR = "popular";

interface Props {
  /** The chosen emoji. An empty string means none. */
  value: string;
  onChange: (emoji: string) => void;
  label?: string;
}

/**
 * Emoji buttons for a category, in tabs: Popular first, then every emoji
 * grouped like a phone keyboard. Buttons only, so no keyboard is needed.
 */
export default function EmojiPicker({ value, onChange, label = "Emoji" }: Props) {
  const labelId = useId();

  // Open on the tab that holds the saved emoji, else on Popular.
  const [tab, setTab] = useState(() => {
    if (!value || EMOJI_CHOICES.includes(value)) return POPULAR;
    return EMOJI_GROUPS.find(group => group.emojis.includes(value))?.id ?? POPULAR;
  });

  const group = EMOJI_GROUPS.find(item => item.id === tab);

  // An emoji saved earlier that is not in any list is still shown and selectable.
  const popular =
    value && !EMOJI_CHOICES.includes(value) && !EMOJI_GROUPS.some(item => item.emojis.includes(value))
      ? [value, ...EMOJI_CHOICES]
      : EMOJI_CHOICES;

  const choices = group ? group.emojis : popular;

  return (
    <div className="emoji-picker" role="group" aria-labelledby={labelId}>
      <span className="emoji-picker-label" id={labelId}>{label}</span>

      <div className="emoji-picker-tabs" role="group" aria-label="Emoji groups">
        {[{ id: POPULAR, label: "Popular" }, ...EMOJI_GROUPS].map(item => (
          <button
            type="button"
            key={item.id}
            className={tab === item.id ? "active" : ""}
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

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
