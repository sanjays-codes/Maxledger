import "../styles/states.css";

type Props = {
  rows?: number;
  /** "rows" for list items, "cards" for tall cards. */
  variant?: "rows" | "cards";
  /** Read out by screen readers. */
  label?: string;
};

/** Placeholder shown while a list loads. */
export default function Skeleton({
  rows = 5,
  variant = "rows",
  label = "Loading"
}: Props) {
  return (
    <div
      className={`skeleton-list skeleton-${variant}`}
      role="status"
      aria-label={label}
      aria-busy="true"
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div className="skeleton-row" key={index}>
          <span className="skeleton-circle" />

          <span className="skeleton-lines">
            <span className="skeleton-line wide" />
            <span className="skeleton-line short" />
            {variant === "cards" && <span className="skeleton-line mid" />}
          </span>

          <span className="skeleton-line amount" />
        </div>
      ))}
    </div>
  );
}
