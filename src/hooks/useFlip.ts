import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { isReducedMotion } from "../services/motionPref";
import { EXIT_MS, FLIP_MS } from "../services/motionTimings";

const MAX_ROWS = 20;
const OFFSCREEN_PX = 240;
const FLIP_ID = "mx-flip";
const EASE_MOVE = "cubic-bezier(0.65, 0, 0.35, 1)";
const EASE_EXIT = "cubic-bezier(0.7, 0, 0.84, 0)";

interface Ghost {
  id: string;
  node: HTMLElement;
  shell: HTMLElement | null;
  top: number;
  left: number;
  width: number;
}

interface Pending {
  rows: Map<string, number>;
  ghost: Ghost | null;
}

/** A see-through copy of a deleted row that fades out while its neighbours close the gap. */
function playExit(container: HTMLElement, ghost: Ghost) {
  const holder = ghost.shell ?? document.createElement("div");

  holder.appendChild(ghost.node);
  holder.classList.add("mx-flip-ghost");
  holder.setAttribute("aria-hidden", "true");
  holder.setAttribute("inert", "");
  holder.style.top = `${ghost.top}px`;
  holder.style.left = `${ghost.left}px`;
  holder.style.width = `${ghost.width}px`;
  container.appendChild(holder);

  const fade = holder.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: EXIT_MS,
    easing: EASE_EXIT,
    fill: "forwards"
  });

  const remove = () => holder.remove();
  fade.onfinish = remove;
  fade.oncancel = remove;
}

/**
 * FLIP motion for a list. Mark each row with data-flip-id.
 *
 * Call the returned snapshot() just before the state change that adds,
 * removes or reorders rows (pass the row's id when it is being deleted).
 * After that render, rows that stayed slide from their old place to the new
 * one (transform only, first 20 rows, FLIP_MS). A deleted row fades out in
 * EXIT_MS from a copy, while the rows below move up at the same time.
 *
 * Nothing is delayed: the data and the DOM are already final when the motion
 * starts, so save, delete and undo stay immediate. A new snapshot during a
 * slide starts from where the rows are drawn right now, so it can be
 * interrupted at any moment. With reduced motion, snapshot() does nothing.
 */
export function useFlip(root: RefObject<HTMLElement | null>) {
  const pending = useRef<Pending | null>(null);

  const snapshot = useCallback(
    (removingId?: string) => {
      const container = root.current;

      if (isReducedMotion() || !container) {
        pending.current = null;
        return;
      }

      // Reads only, so the browser lays out once. Includes any slide still
      // playing, which is what makes a second change start from the drawn place.
      const containerBox = container.getBoundingClientRect();
      const rows = new Map<string, number>();
      let removing: HTMLElement | null = null;

      container.querySelectorAll<HTMLElement>("[data-flip-id]").forEach(el => {
        const id = el.dataset.flipId as string;
        rows.set(id, el.getBoundingClientRect().top - containerBox.top);
        if (id === removingId) removing = el;
      });

      let ghost: Ghost | null = null;

      if (removing) {
        const row: HTMLElement = removing;
        const rowBox = row.getBoundingClientRect();
        const shellEl = row.parentElement;
        const useShell = shellEl !== null && shellEl !== container;
        const shellBox = useShell ? shellEl.getBoundingClientRect() : rowBox;
        const node = row.cloneNode(true) as HTMLElement;

        node.removeAttribute("data-flip-id");
        ghost = {
          id: removingId as string,
          node,
          shell: useShell ? (shellEl.cloneNode(false) as HTMLElement) : null,
          top: rowBox.top - containerBox.top,
          left: shellBox.left - containerBox.left,
          width: shellBox.width
        };
      }

      const mine: Pending = { rows, ghost };
      pending.current = mine;

      // If the change never reaches the screen, forget this snapshot so it
      // cannot animate an unrelated render later.
      window.requestAnimationFrame(() => {
        if (pending.current === mine) pending.current = null;
      });
    },
    [root]
  );

  // Runs after every render but returns at once unless a snapshot is waiting.
  useLayoutEffect(() => {
    const job = pending.current;
    pending.current = null;

    const container = root.current;
    if (!job || !container || typeof Element.prototype.animate !== "function") return;

    const rows = Array.from(container.querySelectorAll<HTMLElement>("[data-flip-id]"));

    // Stop slides still playing so the new places are measured without them.
    for (const el of rows) {
      for (const running of el.getAnimations()) {
        if (running.id === FLIP_ID) running.cancel();
      }
    }

    // Read everything first, then write, so there is one layout, not one per row.
    const top = container.getBoundingClientRect().top;
    const reach = window.innerHeight + OFFSCREEN_PX;
    const moves: { el: HTMLElement; delta: number }[] = [];

    for (const el of rows) {
      if (moves.length >= MAX_ROWS) break;

      const before = job.rows.get(el.dataset.flipId as string);
      if (before === undefined) continue;

      const now = el.getBoundingClientRect().top - top;
      const delta = before - now;
      if (Math.abs(delta) < 1) continue;

      // Skip rows that are off screen both before and after.
      const from = top + before;
      const to = top + now;
      if (
        (from < -OFFSCREEN_PX && to < -OFFSCREEN_PX) ||
        (from > reach && to > reach)
      ) {
        continue;
      }

      moves.push({ el, delta });
    }

    for (const { el, delta } of moves) {
      const slide = el.animate(
        [{ transform: `translateY(${delta}px)` }, { transform: "none" }],
        { duration: FLIP_MS, easing: EASE_MOVE }
      );
      slide.id = FLIP_ID;
    }

    if (job.ghost && !rows.some(el => el.dataset.flipId === job.ghost?.id)) {
      playExit(container, job.ghost);
    }
  });

  return snapshot;
}
