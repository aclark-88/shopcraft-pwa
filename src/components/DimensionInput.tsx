import { useEffect, useState } from 'react';
import type { UnitSystem } from '../types/specs';
import {
  formatDimension,
  formatDimensionCompact,
  parseDimensionInput,
} from '../utils/units';

interface DimensionInputProps {
  label: string;
  helper?: string;
  valueMm: number;
  unit: UnitSystem;
  minMm?: number;
  maxMm?: number;
  stepMm?: number;
  onChangeMm: (nextMm: number) => void;
}

export function DimensionInput({
  label,
  helper,
  valueMm,
  unit,
  minMm = 0,
  maxMm = 5000,
  stepMm = 0.5,
  onChangeMm,
}: DimensionInputProps) {
  const [draft, setDraft] = useState(() => formatDimensionCompact(valueMm, unit, 2));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatDimensionCompact(valueMm, unit, 2));
    }
  }, [valueMm, unit, focused]);

  const commit = () => {
    const parsed = parseDimensionInput(draft, unit);
    if (parsed !== null) {
      const clamped = Math.min(maxMm, Math.max(minMm, parsed));
      onChangeMm(clamped);
      setDraft(formatDimensionCompact(clamped, unit, 2));
    } else {
      setDraft(formatDimensionCompact(valueMm, unit, 2));
    }
  };

  const bump = (deltaMm: number) => {
    const next = Math.min(maxMm, Math.max(minMm, Math.round((valueMm + deltaMm) * 100) / 100));
    onChangeMm(next);
  };

  const altUnit: UnitSystem = unit === 'mm' ? 'in' : 'mm';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/80 dark:bg-slate-800/70">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label className="text-sm font-medium text-slate-800 dark:text-slate-100">
          {label}
        </label>
        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
          ≈ {formatDimension(valueMm, altUnit, 2)}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => bump(-stepMm)}
          aria-label={`Decrease ${label}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-lg font-semibold text-slate-700 active:scale-95 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
        >
          −
        </button>
        <div className="relative flex-1">
          <input
            type="text"
            inputMode="decimal"
            value={draft}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              commit();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            onChange={(e) => setDraft(e.target.value)}
            className="h-11 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 pr-11 font-mono text-sm font-semibold text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
            {unit === 'mm' ? 'mm' : 'in'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => bump(stepMm)}
          aria-label={`Increase ${label}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-lg font-semibold text-slate-700 active:scale-95 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
        >
          +
        </button>
      </div>
      {helper && (
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{helper}</p>
      )}
    </div>
  );
}
