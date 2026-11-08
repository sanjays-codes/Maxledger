import type { ReactNode } from "react";
import "../styles/states.css";

type Props = {
  icon: ReactNode;
  title: string;
  hint?: string;
  /** Optional button, for example "Add transaction" or "Clear filters". */
  actionLabel?: string;
  onAction?: () => void;
  /** Smaller version for lists inside cards. */
  compact?: boolean;
};

/**
 * One empty state for every list. It reuses the existing .empty-state look
 * and always tells the person what to do next.
 */
export default function EmptyState({
  icon,
  title,
  hint,
  actionLabel,
  onAction,
  compact = false
}: Props) {
  return (
    <div className={`empty-state ${compact ? "empty-compact" : ""}`} role="status">
      <div className="empty-icon" aria-hidden="true">
        {icon}
      </div>

      <h3>{title}</h3>
      {hint && <p>{hint}</p>}

      {actionLabel && onAction && (
        <button type="button" className="empty-action" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
