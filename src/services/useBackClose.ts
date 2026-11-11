import { useEffect, useRef } from "react";
import { registerBackHandler } from "../services/backStack";

/**
 * While `active` is true, the phone's Back button calls `onBack` (to close a
 * form, popup or sub-screen) instead of leaving the app.
 */
export function useBackClose(active: boolean, onBack: () => void): void {
  const latest = useRef(onBack);

  useEffect(() => {
    latest.current = onBack;
  });

  useEffect(() => {
    if (!active) return;

    return registerBackHandler(() => latest.current());
  }, [active]);
}
