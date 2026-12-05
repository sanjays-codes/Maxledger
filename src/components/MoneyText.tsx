/**
 * Renders an already formatted rupee string (from the screen's own money()
 * formatter, so grouping and rounding are unchanged) with a smaller, muted
 * rupee sign. Digits use tabular figures and never wrap; see premium/10-type.css.
 */
export default function MoneyText({
  text,
  className = ""
}: {
  text: string;
  className?: string;
}) {
  const hasSign = text.startsWith("₹");

  return (
    <span
      className={`mx-money${text.length > 11 ? " mx-money--long" : ""} ${className}`.trim()}
    >
      {hasSign && <span className="mx-money-sym">{"₹"}</span>}
      {hasSign ? text.slice(1) : text}
    </span>
  );
}
