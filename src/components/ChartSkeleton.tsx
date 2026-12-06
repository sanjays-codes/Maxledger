/**
 * Placeholder with the same height as the main chart, so the page does not
 * jump when the chart code finishes loading. Static: it does not animate.
 */
export default function ChartSkeleton({ label = "Loading chart" }: { label?: string }) {
  return (
    <div className="mx-chart-skeleton" role="status" aria-label={label} aria-busy="true">
      {[48, 72, 36, 84, 58, 66].map((height, index) => (
        <span key={index} style={{ height: `${height}%` }} />
      ))}
    </div>
  );
}
