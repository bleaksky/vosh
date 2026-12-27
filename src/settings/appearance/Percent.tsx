interface PercentProps {
  label: string;
  value: number;
  min: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** A slider in steps of 5 with the percent beside it. */
export function Percent({ label, value, min, disabled, onChange }: PercentProps) {
  return (
    <div className="st-percent">
      <input
        className="st-percent-range"
        type="range"
        min={min}
        max={100}
        step={5}
        aria-label={label}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="st-percent-value">{value}%</span>
    </div>
  );
}
