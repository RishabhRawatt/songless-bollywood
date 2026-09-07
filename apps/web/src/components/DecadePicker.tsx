import { DECADES } from '@bs/shared';
import type { DecadeKey } from '@bs/shared';

/**
 * Pill selector for picking a decade filter before starting practice.
 */
export function DecadePicker({
  selected,
  onChange,
}: {
  selected: DecadeKey;
  onChange: (decade: DecadeKey) => void;
}) {
  return (
    <div className="decade-picker" role="radiogroup" aria-label="Decade filter">
      {DECADES.map((d) => (
        <button
          key={d.key}
          type="button"
          role="radio"
          aria-checked={selected === d.key}
          className={`decade-picker__pill${selected === d.key ? ' decade-picker__pill--active' : ''}`}
          onClick={() => onChange(d.key)}
        >
          {d.label}
        </button>
      ))}
    </div>
  );
}
