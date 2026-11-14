import { useEffect, useState } from "react";
import type { AppData } from "../types";
import {
  CLOUD_LIMIT_BYTES,
  formatKb,
  measureLedgerBytes,
  usageLevel,
  usagePercent
} from "../services/storageUsage";

interface Props {
  data: AppData;
}

/** Shows how much of the 1,000 KB cloud limit this ledger uses. Read only. */
export default function StorageUsage({ data }: Props) {
  const [bytes, setBytes] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    // Wait a moment so typing or quick edits do not recompute every time.
    const timer = window.setTimeout(() => {
      measureLedgerBytes(data)
        .then(size => {
          if (!cancelled) setBytes(size);
        })
        .catch(() => {
          if (!cancelled) setBytes(null);
        });
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [data]);

  if (bytes === null) return null;

  const percent = usagePercent(bytes);
  const level = usageLevel(bytes);

  return (
    <div className="settings-card storage-usage">
      <h3>Cloud storage</h3>
      <p className="storage-usage-text">
        {formatKb(bytes)} of {formatKb(CLOUD_LIMIT_BYTES)} used ({percent}%)
      </p>
      <div
        className="storage-usage-bar"
        role="progressbar"
        aria-label="Cloud storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div
          className={`storage-usage-fill ${level}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      {level !== "ok" && (
        <p className={`storage-usage-note ${level}`}>
          {level === "full"
            ? "Almost full. Cloud sync stops at 1,000 KB, so export a backup and archive old entries soon."
            : "Getting full. Consider exporting a backup and archiving old entries."}
        </p>
      )}
    </div>
  );
}
