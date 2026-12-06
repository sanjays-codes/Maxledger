/**
 * Themed confirmation dialog that replaces the browser's window.confirm.
 * Dependency-free and outside React, like toast.ts, so any component can
 * `await confirmAction("Delete this?")`. Resolves true only when the user
 * taps the confirm button. Escape, the backdrop and Cancel all resolve false.
 */
export interface ConfirmOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for destructive actions. Defaults to false. */
  danger?: boolean;
}

import { registerBackHandler } from "./backStack";
import { isReducedMotion } from "./motionPref";
import { SHEET_OUT_MS } from "./motionTimings";

let dialogOpen = false;

export function confirmAction(
  message: string,
  options: ConfirmOptions = {}
): Promise<boolean> {
  if (typeof document === "undefined" || dialogOpen) {
    return Promise.resolve(false);
  }

  dialogOpen = true;

  return new Promise<boolean>(resolve => {
    const previousFocus = document.activeElement as HTMLElement | null;

    const overlay = document.createElement("div");
    overlay.className = "ml-confirm-overlay";

    const dialog = document.createElement("div");
    dialog.className = "ml-confirm-dialog";
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "ml-confirm-title");
    dialog.setAttribute("aria-describedby", "ml-confirm-message");

    const title = document.createElement("h3");
    title.id = "ml-confirm-title";
    title.textContent = options.title || "Please confirm";

    const text = document.createElement("p");
    text.id = "ml-confirm-message";
    text.textContent = message;
    // Keep line breaks so a message can list several lines (backup preview).
    text.style.whiteSpace = "pre-line";

    const actions = document.createElement("div");
    actions.className = "ml-confirm-actions";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "ml-confirm-cancel";
    cancel.textContent = options.cancelLabel || "Cancel";

    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = options.danger
      ? "ml-confirm-ok ml-confirm-danger"
      : "ml-confirm-ok";
    confirm.textContent = options.confirmLabel || "Confirm";

    let unregisterBack = () => {};

    let closed = false;

    /**
     * The answer is final the moment the person taps: the promise resolves, the
     * keys and Back button are released and focus goes back right away. Only the
     * picture lingers, for the 160 ms exit. It cannot be tapped or focused, so
     * nothing can answer twice. With reduced motion it is removed at once.
     */
    function close(result: boolean) {
      if (closed) return;
      closed = true;

      unregisterBack();
      document.removeEventListener("keydown", onKeyDown, true);
      dialogOpen = false;
      previousFocus?.focus?.();
      resolve(result);

      if (isReducedMotion()) {
        overlay.remove();
        return;
      }

      overlay.setAttribute("inert", "");
      overlay.setAttribute("aria-hidden", "true");
      overlay.dataset.closing = "true";
      window.setTimeout(() => overlay.remove(), SHEET_OUT_MS);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close(false);
        return;
      }

      if (event.key === "Tab") {
        // Keep keyboard focus inside the dialog.
        event.preventDefault();
        (document.activeElement === cancel ? confirm : cancel).focus();
      }
    }

    cancel.addEventListener("click", () => close(false));
    confirm.addEventListener("click", () => close(true));
    overlay.addEventListener("click", event => {
      if (event.target === overlay) close(false);
    });
    document.addEventListener("keydown", onKeyDown, true);
    // The phone's Back button cancels the dialog.
    unregisterBack = registerBackHandler(() => close(false));

    actions.append(cancel, confirm);
    dialog.append(title, text, actions);
    overlay.append(dialog);
    document.body.append(overlay);

    // Focus the safe choice first.
    cancel.focus();
  });
}
