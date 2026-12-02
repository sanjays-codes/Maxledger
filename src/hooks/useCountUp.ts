import { useEffect, useRef, useState } from "react";
import { isReducedMotion } from "../services/motionPref";

// Ids that already counted up from zero in this app session. A screen that is
// opened again shows its number straight away.
const played = new Set<string>();

/**
 * Counts a figure up to its target. The first time for an `id` it runs from
 * zero (700 ms); later changes run from the value on screen (300 ms). The last
 * frame is always the exact target. Reduced motion shows the target at once.
 * Display only: never use the returned value for arithmetic or saving.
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

    const duration = played.has(id) ? 300 : 700;
    const start = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = t >= 1 ? target : Math.round(from + (target - from) * eased);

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
