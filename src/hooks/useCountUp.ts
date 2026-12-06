import { useEffect, useRef, useState } from "react";
import { isReducedMotion } from "../services/motionPref";
import { COUNT_FIRST_MS, COUNT_UPDATE_MS, countUpValue } from "../services/motionTimings";

// Ids that already counted up from zero in this app session. A screen that is
// opened again shows its number straight away.
const played = new Set<string>();

/**
 * Counts a figure up to its target. The first time for an `id` it runs from
 * zero (700 ms); later changes run from the value on screen (300 ms). The last
 * frame is always the exact target. Reduced motion shows the target at once.
 * Display only: never use the returned value for arithmetic or saving.
 *
 * Every frame sets state, so call this inside a small component (see
 * components/CountUp.tsx), not in a big screen that would re-render whole.
 */
export function useCountUp(target: number, id: string): number {
  const reduced = isReducedMotion() || !Number.isFinite(target);
  const [shown, setShown] = useState(() => (played.has(id) || reduced ? target : 0));
  const shownRef = useRef(shown);

  useEffect(() => {
    if (reduced) return;

    const from = shownRef.current;
    if (from === target) {
      played.add(id);
      return;
    }

    const duration = played.has(id) ? COUNT_UPDATE_MS : COUNT_FIRST_MS;
    const start = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const next = countUpValue(from, target, t);

      shownRef.current = next;
      setShown(next);

      if (t < 1) frame = requestAnimationFrame(tick);
      else played.add(id);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduced, id]);

  return reduced ? target : shown;
}
