import { useCallback, useEffect, useRef, useState } from "react";
import { loadHelpProgress, saveHelpProgress } from "../services/helpProgress";
import {
  EMPTY_PROGRESS,
  markViewed,
  mergeProgress,
  setCompleted,
  type HelpProgress
} from "../services/helpProgressMath";

/** Help Center progress, loaded from and saved to this device. */
export function useHelpProgress() {
  const [progress, setProgress] = useState<HelpProgress>(EMPTY_PROGRESS);
  const latest = useRef<HelpProgress>(EMPTY_PROGRESS);
  const loaded = useRef(false);

  const apply = useCallback((change: (current: HelpProgress) => HelpProgress) => {
    const next = change(latest.current);

    latest.current = next;
    setProgress(next);

    // Before the saved copy has loaded, wait so it is merged rather than overwritten.
    if (loaded.current) void saveHelpProgress(next);
  }, []);

  useEffect(() => {
    let cancelled = false;

    void loadHelpProgress().then(saved => {
      if (cancelled) return;

      const merged = mergeProgress(saved, latest.current);

      latest.current = merged;
      loaded.current = true;
      setProgress(merged);
      void saveHelpProgress(merged);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return {
    progress,
    viewed: useCallback(
      (id: string) => apply(current => markViewed(current, id)),
      [apply]
    ),
    complete: useCallback(
      (id: string, done: boolean) => apply(current => setCompleted(current, id, done)),
      [apply]
    ),
    reset: useCallback(() => apply(() => EMPTY_PROGRESS), [apply])
  };
}
