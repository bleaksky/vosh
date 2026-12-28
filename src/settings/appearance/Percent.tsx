interface PercentProps {
  label: string;
  value: number;
  min: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** A slider with the percent beside it, up to 100 in steps of 5 unless
 *  told otherwise. */
export function Percent({
  label,
  value,
  min,
  max = 100,
  step = 5,
  disabled,
  onChange,
}: PercentProps) {
  return (
    <div className="st-percent">
      <input
        className="st-percent-range"
        type="range"
        min={min}
        max={max}
        step={step}
        aria-label={label}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="st-percent-value">{value}%</span>
    </div>
  );
}
