import { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { readChartTheme } from "../services/chartTheme";

export interface BalancePoint {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  known: number;
  estimate: number;
}

interface Props {
  data: BalancePoint[];
  showEstimate: boolean;
  /** False when the person chose reduced motion. */
  animate: boolean;
  formatMoney: (amount: number) => string;
  formatCompact: (amount: number) => string;
  formatShortDate: (isoDate: string) => string;
  formatLongDate: (isoDate: string) => string;
}

/**
 * The main chart on the Forecast screen: projected balance, day by day.
 * Loaded on demand so the chart library is not part of the first download.
 *
 * One accent: the known balance is the green line. The optional estimate is
 * a neutral dashed line, so the two differ by dashes and not by colour only.
 * Hairline grid, no axis lines, monospaced labels. Arrow keys move through
 * the days and show the tooltip.
 */
export default function ForecastBalanceChart({
  data,
  showEstimate,
  animate,
  formatMoney,
  formatCompact,
  formatShortDate,
  formatLongDate
}: Props) {
  const theme = useMemo(() => readChartTheme(), []);
  const tick = { fontSize: 11, fill: theme.axis, fontFamily: theme.mono };

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart
        data={data}
        margin={{ top: 12, right: 8, bottom: 0, left: 0 }}
        accessibilityLayer
      >
        <CartesianGrid vertical={false} stroke={theme.grid} />
        <XAxis
          dataKey="date"
          axisLine={false}
          tickLine={false}
          tick={tick}
          tickFormatter={formatShortDate}
          minTickGap={32}
        />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={tick}
          width={52}
          tickFormatter={(value: number) =>
            Math.abs(value) < 10000 ? formatMoney(value) : formatCompact(value)
          }
        />
        <Tooltip
          cursor={{ stroke: theme.cursor }}
          labelFormatter={label => formatLongDate(String(label))}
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
        <ReferenceLine y={0} stroke={theme.zero} strokeDasharray="4 4" />
        <Line
          type="stepAfter"
          dataKey="known"
          name="Known items"
          stroke={theme.income}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
          isAnimationActive={animate}
          animationDuration={320}
          animationEasing="ease-out"
        />
        {showEstimate && (
          <Line
            type="stepAfter"
            dataKey="estimate"
            name="With usual spending (estimate)"
            stroke={theme.estimate}
            strokeWidth={2}
            strokeDasharray="5 4"
            dot={false}
            activeDot={{ r: 4 }}
            isAnimationActive={animate}
            animationDuration={320}
            animationEasing="ease-out"
          />
        )}
      </LineChart>
    </ResponsiveContainer>
  );
}
