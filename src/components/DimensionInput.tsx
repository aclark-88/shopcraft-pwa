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
  compact?: boolean;
  /** Allow fractional mm (e.g. 18.5mm plywood thickness). Defaults to false in compact layout inputs (whole 1mm min!). */
  allowDecimalMm?: boolean;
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
  compact = false,
  allowDecimalMm,
  onChangeMm,
}: DimensionInputProps) {
  const allowDec = allowDecimalMm ?? !compact;
  const mmDecimals = allowDec ? 2 : 0;
  const normalizeMm = (v: number) => {
    const clamped = Math.min(maxMm, Math.max(minMm, v));
    return allowDec ? Math.round(clamped * 100) / 100 : Math.round(clamped);
  };

  const [draft, setDraft] = useState(() => formatDimensionCompact(valueMm, unit, mmDecimals));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatDimensionCompact(valueMm, unit, mmDecimals));
    }
  }, [valueMm, unit, focused, mmDecimals]);

  const commit = () => {
    const parsed = parseDimensionInput(draft, unit);
    if (parsed !== null) {
      const next = normalizeMm(parsed);
      onChangeMm(next);
      setDraft(formatDimensionCompact(next, unit, mmDecimals));
    } else {
      setDraft(formatDimensionCompact(valueMm, unit, mmDecimals));
    }
  };

  const bump = (deltaMm: number) => {
    const next = normalizeMm(valueMm + deltaMm);
    onChangeMm(next);
  };

  const altUnit: UnitSystem = unit === 'mm' ? 'in' : 'mm';

  if (compact) {
    // Whole-number 1mm minimum step in Metric (never 25.4 -> .4/.8/.2mm noise!)
    const rawStep = stepMm !== 0.5 ? stepMm : unit === 'in' ? 25.4 : 10;
    const compactStep =
      unit === 'mm'
        ? Math.max(1, Math.round(rawStep === 25.4 ? 25 : rawStep === 6.35 ? 5 : rawStep))
        : rawStep;
    return (
      <div className="min-w-0">
        <label className="mb-1 block truncate text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
          {label}
        </label>
        <div className="flex items-center overflow-hidden rounded-md border border-zinc-300 bg-white focus-within:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus-within:border-zinc-400">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => bump(-compactStep)}
            aria-label={`Decrease ${label}`}
            className="flex h-9 w-7 shrink-0 items-center justify-center border-r border-zinc-200 bg-zinc-50 text-sm font-bold text-zinc-600 active:bg-zinc-200 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
          >
            −
          </button>
          <div className="relative min-w-0 flex-1">
            <input
              type="text"
              inputMode={allowDec || unit === 'in' ? 'decimal' : 'numeric'}
              value={draft}
              onFocus={(e) => {
                setFocused(true);
                e.currentTarget.select();
              }}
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
              className="h-9 w-full bg-transparent px-1.5 pr-6 text-center font-mono text-xs font-semibold text-zinc-900 focus:outline-none dark:text-white"
            />
            <span className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-[9px] font-semibold text-zinc-400">
              {unit === 'mm' ? 'mm' : 'in'}
            </span>
          </div>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => bump(compactStep)}
            aria-label={`Increase ${label}`}
            className="flex h-9 w-7 shrink-0 items-center justify-center border-l border-zinc-200 bg-zinc-50 text-sm font-bold text-zinc-600 active:bg-zinc-200 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
          >
            +
          </button>
        </div>
      </div>
    );
  }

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
            onFocus={(e) => {
              setFocused(true);
              e.currentTarget.select();
            }}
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
