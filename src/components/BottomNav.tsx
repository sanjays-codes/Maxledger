import { useLayoutEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";

export interface NavTab<Id extends string> {
  id: Id;
  label: string;
  Icon: LucideIcon;
}

interface Props<Id extends string> {
  tabs: NavTab<Id>[];
  active: Id;
  onSelect: (id: Id) => void;
  /** Recurring entries waiting. Shown on the Budgets tab. */
  budgetBadge?: number;
}

/**
 * Main navigation. Icon-only 44px tabs; the active tab also shows its label.
 * A single pill slides to the active tab with transform only (--duration-nav on
 * --ease-settle from tokens.css; no movement when Motion is Reduced).
 */
export default function BottomNav<Id extends string>({
  tabs,
  active,
  onSelect,
  budgetBadge = 0
}: Props<Id>) {
  const navRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    function place(animate: boolean) {
      const current = nav?.querySelector<HTMLElement>(".nav-item.active");
      if (!nav || !current) return;
      nav.style.setProperty("--pill-x", `${current.offsetLeft}px`);
      nav.style.setProperty("--pill-w", `${current.offsetWidth}px`);
      // The first placement must not slide in from the left edge.
      if (animate) nav.classList.add("ready");
    }

    place(nav.classList.contains("ready"));
    const frame = requestAnimationFrame(() => place(true));

    // When the bar itself changes size (rotation, keyboard) the pill jumps to
    // its new place instead of sliding there late.
    let settle = 0;
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            nav.classList.add("no-slide");
            place(true);
            cancelAnimationFrame(settle);
            settle = requestAnimationFrame(() => {
              settle = requestAnimationFrame(() => nav.classList.remove("no-slide"));
            });
          })
        : null;
    observer?.observe(nav);

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(settle);
      observer?.disconnect();
    };
  }, [active, tabs.length]);

  return (
    <nav className="bottom-nav" aria-label="Main" ref={navRef}>
      <span className="nav-pill" aria-hidden="true" />
      {tabs.map(({ id, label, Icon }) => {
        const isActive = active === id;
        const badge = id === "budgets" ? budgetBadge : 0;
        const accessibleName =
          badge > 0
            ? `${label}, ${badge} recurring ${badge === 1 ? "entry" : "entries"} waiting`
            : label;

        return (
          <button
            key={id}
            type="button"
            className={`nav-item${isActive ? " active" : ""}`}
            aria-label={accessibleName}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelect(id)}
          >
            <Icon size={20} strokeWidth={1.5} aria-hidden />
            {isActive && <span className="nav-label">{label}</span>}
            {badge > 0 && (
              <span className="nav-badge" aria-hidden="true">
                {badge > 9 ? "9+" : badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
