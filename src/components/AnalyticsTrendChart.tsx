import { useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from "recharts";
import { readChartTheme } from "../services/chartTheme";

export interface TrendChartPoint {
  /** Short label such as "Dec" or "Dec 26". */
  month: string;
  income: number;
  expenses: number;
}

interface Props {
  data: TrendChartPoint[];
  /** False when the person chose reduced motion. */
  animate: boolean;
  formatMoney: (amount: number) => string;
  formatCompact: (amount: number) => string;
}

/**
 * The main chart on the Analytics screen: income against expenses by month.
 * Loaded on demand so the chart library is not part of the first download.
 *
 * Quiet by design: hairline horizontal grid, no axis lines, monospaced
 * labels, bars no thicker than 24 px with a 4 px rounded top and a 2 px gap
 * between them. Arrow keys move through the months and show the tooltip.
 */
export default function AnalyticsTrendChart({
  data,
  animate,
  formatMoney,
  formatCompact
}: Props) {
  const theme = useMemo(() => readChartTheme(), []);

  const tick = { fontSize: 11, fill: theme.axis, fontFamily: theme.mono };

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart
        data={data}
        margin={{ top: 12, right: 4, left: 0, bottom: 0 }}
        barGap={2}
        accessibilityLayer
      >
        <CartesianGrid vertical={false} stroke={theme.grid} />
        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={tick} />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={tick}
          width={52}
          tickFormatter={(value: number) =>
            value < 10000 ? formatMoney(value) : formatCompact(value)
          }
        />
        <Tooltip
          cursor={{ fill: theme.cursor }}
          formatter={value => formatMoney(Number(value))}
          contentStyle={{
            background: theme.tooltipBg,
            border: `1px solid ${theme.tooltipBorder}`,
            borderRadius: 10,
            color: theme.text
          }}
          itemStyle={{ color: theme.text }}
          labelStyle={{ color: theme.text }}
        />
        <Bar
          dataKey="income"
          name="Income"
          fill={theme.income}
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
          isAnimationActive={animate}
          animationDuration={320}
          animationEasing="ease-out"
        />
        <Bar
          dataKey="expenses"
          name="Expenses"
          fill={theme.expense}
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
          isAnimationActive={animate}
          animationDuration={320}
          animationEasing="ease-out"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
