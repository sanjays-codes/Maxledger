/**
 * Renders an already formatted rupee string (from the screen's own money()
 * formatter, so grouping and rounding are unchanged) with a smaller, muted
 * rupee sign. Digits use tabular figures and never wrap; see premium/10-type.css.
 */
export default function MoneyText({
  text,
  className = "",
  sizeFrom
}: {
  text: string;
  className?: string;
  /**
   * The final text, while `text` is still counting up. The size step is chosen
   * from this, so a big figure does not change font size part-way through.
   */
  sizeFrom?: string;
}) {
  const hasSign = text.startsWith("₹");

  return (
    <span
      className={`mx-money${(sizeFrom ?? text).length > 11 ? " mx-money--long" : ""} ${className}`.trim()}
    >
      {hasSign && <span className="mx-money-sym">{"₹"}</span>}
      {hasSign ? text.slice(1) : text}
    </span>
  );
}
