/** Emoji choices offered when making or editing a category. */
export const EMOJI_CHOICES: string[] = [
  "💼", "💰", "💵", "🏦", "📈", "🎁", "🧾", "🛒",
  "🍔", "🍽️", "☕", "🛍️", "🚗", "🚲", "⛽", "🚌",
  "🏠", "💡", "📱", "📚", "🎓", "💊", "🩺", "🏋️",
  "🎬", "🎮", "🎵", "✈️", "🏖️", "👕", "🐶", "🛠️",
  "💍", "🏢", "🎉", "🎤", "🎪", "🎂", "📅", "⏳"
];

/**
 * Built-in emoji for the starter categories, by lower-case name. A category
 * the person has not given an emoji of their own falls back to this.
 */
const DEFAULT_EMOJI: Record<string, string> = {
  salary: "💼",
  freelance: "💻",
  business: "🏢",
  "event work": "📅",
  "other income": "➕",
  "pending payment": "⏳",
  food: "🍔",
  transport: "🚲",
  shopping: "🛍️",
  education: "📚",
  bills: "🧾",
  entertainment: "🎮",
  health: "🩺",
  "other expense": "🏷️",
  wedding: "💍",
  corporate: "🏢",
  party: "🎉",
  concert: "🎤",
  festival: "🎪"
};

interface Named {
  name: string;
  emoji?: string;
  type?: string;
}

/** Keeps a short, trimmed emoji string, or undefined when there is none. */
export function cleanEmoji(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;

  const trimmed = value.trim();
  if (!trimmed) return undefined;

  return Array.from(trimmed).slice(0, 8).join("");
}

/**
 * Reads a saved emoji from stored or restored data. A string stays a string
 * (empty means "None"); anything else is undefined, so the built-in one applies.
 */
export function readEmoji(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return cleanEmoji(value) ?? "";
}

/**
 * The emoji for a category name: the one saved on the category, else the
 * built-in one, else nothing. When a type is given, only a category of that
 * type matches, so an income and an expense category with one name stay apart.
 */
export function emojiFor(name: string, items: Named[], type?: string): string {
  const key = name.trim().toLowerCase();

  const match = items.find(
    item =>
      item.name.trim().toLowerCase() === key &&
      (!type || !item.type || item.type === type)
  );

  // An emoji saved as an empty string means the person chose "None".
  if (match && typeof match.emoji === "string") return cleanEmoji(match.emoji) || "";

  return DEFAULT_EMOJI[key] || "";
}

/** "🍔 Food", or just "Food" when the category has no emoji. */
export function labelWithEmoji(name: string, items: Named[], type?: string): string {
  const emoji = emojiFor(name, items, type);
  return emoji ? `${emoji} ${name}` : name;
}
