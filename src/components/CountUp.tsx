import type { ReactNode } from "react";
import { useCountUp } from "../hooks/useCountUp";

/**
 * Counts a figure up and hands each shown value to `children`.
 * The count-up sets state on every frame. Keeping it in this small component
 * means only the figure re-renders, not the whole screen around it.
 * Display only: pass the real value for anything that is saved or added up.
 *
 *   <CountUp value={balance} id="home-balance">
 *     {shown => <MoneyText text={money(shown)} />}
 *   </CountUp>
 */
export default function CountUp({
  value,
  id,
  children
}: {
  value: number;
  /** Stable name. A figure with a name that already played shows at once next time. */
  id: string;
  children: (shown: number) => ReactNode;
}) {
  const shown = useCountUp(value, id);

  return <>{children(shown)}</>;
}
