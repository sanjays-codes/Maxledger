import { useSyncExternalStore } from "react";
import { Preferences } from "@capacitor/preferences";

/**
 * Motion setting: "full" or "reduced".
 * - Saved on this device only (Capacitor Preferences), not in the app data.
 * - If the person never chose, the phone's "reduce motion" setting decides.
 * - The result is written to <html data-motion="...">, which the CSS reads.
 * It never gates a financial action in either mode.
 */
export type MotionMode = "full" | "reduced";
export type MotionSource = "chosen" | "system" | "default";

export interface MotionState {
  mode: MotionMode;
  source: MotionSource;
}

const KEY = "maxledger_motion";
const QUERY = "(prefers-reduced-motion: reduce)";

/** Pure rule: a saved choice wins, then the system setting, then Full. */
export function resolveMotion(
  stored: string | null | undefined,
  systemReduce: boolean
): MotionState {
  if (stored === "full" || stored === "reduced")
    return { mode: stored, source: "chosen" };
  if (systemReduce) return { mode: "reduced", source: "system" };
  return { mode: "full", source: "default" };
}

function systemReduces(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(QUERY).matches
  );
}

let stored: string | null = null;
let state: MotionState = resolveMotion(null, systemReduces());
const listeners = new Set<() => void>();

function apply(): void {
  const next = resolveMotion(stored, systemReduces());
  if (typeof document !== "undefined")
    document.documentElement.dataset.motion = next.mode;
  if (next.mode !== state.mode || next.source !== state.source) {
    state = next;
    listeners.forEach(listener => listener());
  }
}

let watching = false;

/** Call once before the first render. Never throws; Full if storage fails. */
export async function initMotion(): Promise<void> {
  apply();
  if (
    !watching &&
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function"
  ) {
    watching = true;
    window.matchMedia(QUERY).addEventListener?.("change", apply);
  }
  try {
    const { value } = await Preferences.get({ key: KEY });
    stored = value;
  } catch {
    stored = null;
  }
  apply();
}

export async function setMotionChoice(choice: MotionMode): Promise<void> {
  stored = choice;
  apply();
  try {
    await Preferences.set({ key: KEY, value: choice });
  } catch {
    // The choice still applies for this session.
  }
}

/** For code outside React (scrolling, count-up). */
export function isReducedMotion(): boolean {
  return state.mode === "reduced";
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMotion(): MotionState & {
  reduced: boolean;
  setChoice: (choice: MotionMode) => void;
} {
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => state
  );
  return {
    ...current,
    reduced: current.mode === "reduced",
    setChoice: choice => void setMotionChoice(choice)
  };
}
