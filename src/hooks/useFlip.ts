import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { isReducedMotion } from "../services/motionPref";
import { FLIP_MS } from "../services/motionTimings";

const MAX_ROWS = 20;

/**
 * FLIP reorder for a list. Mark each row with data-flip-id.
 * Call the returned snapshot() just before the state change that reorders the
 * list; when `key` changes the rows slide from their old place to the new one
 * (transform only, first 20 rows, 200 ms). Nothing is delayed: the data and
 * the DOM are already in their final state.
 */
export function useFlip(root: RefObject<HTMLElement | null>, key: string) {
  const before = useRef<Map<string, number> | null>(null);

  const positions = useCallback(() => {
    const container = root.current;
    const map = new Map<string, number>();
    if (!container) return map;

    const top = container.getBoundingClientRect().top;
    container.querySelectorAll<HTMLElement>("[data-flip-id]").forEach(el => {
      map.set(el.dataset.flipId as string, el.getBoundingClientRect().top - top);
    });
    return map;
  }, [root]);

  const snapshot = useCallback(() => {
    before.current = isReducedMotion() ? null : positions();
  }, [positions]);

  useLayoutEffect(() => {
    const old = before.current;
    before.current = null;
    const container = root.current;
    if (!old || !container || typeof Element.prototype.animate !== "function") return;

    const top = container.getBoundingClientRect().top;
    let moved = 0;

    for (const el of container.querySelectorAll<HTMLElement>("[data-flip-id]")) {
      if (moved >= MAX_ROWS) break;

      const previous = old.get(el.dataset.flipId as string);
      if (previous === undefined) continue;

      const delta = previous - (el.getBoundingClientRect().top - top);
      if (Math.abs(delta) < 1) continue;

      moved += 1;
      el.animate([{ transform: `translateY(${delta}px)` }, { transform: "none" }], {
        duration: FLIP_MS,
        easing: "cubic-bezier(0.65, 0, 0.35, 1)"
      });
    }
    // Runs only when the list order key changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return snapshot;
}
