import "../styles/filters.css";

export interface FilterChip<T extends string> {
  id: T;
  label: string;
  count?: number;
}

interface Props<T extends string> {
  chips: FilterChip<T>[];
  /** The selected chip id. Use null or "custom" when none should look selected. */
  value: T | null | "custom";
  onChange: (id: T) => void;
  label: string;
}

export default function FilterChips<T extends string>({
  chips,
  value,
  onChange,
  label
}: Props<T>) {
  return (
    <div className="chip-row" role="group" aria-label={label}>
      {chips.map(chip => (
        <button
          key={chip.id}
          type="button"
          className={`filter-chip${value === chip.id ? " filter-chip-active" : ""}`}
          aria-pressed={value === chip.id}
          onClick={() => onChange(chip.id)}
        >
          {chip.label}
          {chip.count !== undefined && (
            <span className="filter-chip-count">{chip.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
