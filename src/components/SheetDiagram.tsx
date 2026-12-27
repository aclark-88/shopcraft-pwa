import { useState } from 'react';
import type { OptimizedSheet, PlacedPart } from '../engine/sheetOptimizer';
import type { UnitSystem } from '../types/specs';
import { formatDimension } from '../utils/units';

interface SheetDiagramProps {
  sheet: OptimizedSheet;
  unit: UnitSystem;
}

const CABINET_PALETTE = [
  '#f59e0b', // amber
  '#0ea5e9', // sky
  '#10b981', // emerald
  '#8b5cf6', // violet
  '#f43f5e', // rose
  '#06b6d4', // cyan
  '#84cc16', // lime
  '#f97316', // orange
];

function colorForCabinet(label: string): string {
  let hash = 0;
  for (let i = 0; i < label.length; i++) {
    hash = (hash * 31 + label.charCodeAt(i)) | 0;
  }
  return CABINET_PALETTE[Math.abs(hash) % CABINET_PALETTE.length];
}

export function SheetDiagram({ sheet, unit }: SheetDiagramProps) {
  const [selectedPart, setSelectedPart] = useState<PlacedPart | null>(null);
  const [showCutOrder, setShowCutOrder] = useState(true);

  const pad = 34;
  const viewW = sheet.sheetLengthMm + pad * 2;
  const viewH = sheet.sheetWidthMm + pad * 2;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            Sheet #{sheet.sheetIndex + 1} — {sheet.materialLabel} ({sheet.sheetSize})
          </h4>
          <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {formatDimension(sheet.sheetLengthMm, unit)} ×{' '}
            {formatDimension(sheet.sheetWidthMm, unit)} · Kerf {sheet.kerfMm}mm ·{' '}
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {sheet.yieldPercent}% yield
            </span>{' '}
            ({sheet.wastePercent}% waste) · {sheet.placedParts.length} pcs
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCutOrder((v) => !v)}
          className={`min-h-10 rounded-xl border px-3 text-xs font-semibold transition ${
            showCutOrder
              ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
              : 'border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {showCutOrder ? 'Hide Cut Sequence' : 'Show Cut Sequence'}
        </button>
      </div>

      {/* Interactive SVG Sheet Layout */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-2 dark:border-slate-800">
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="h-auto w-full min-w-[540px]"
          role="img"
          aria-label={`Sheet ${sheet.sheetIndex + 1} nesting layout`}
        >
          {/* Outer Sheet Boundary */}
          <rect
            x={pad}
            y={pad}
            width={sheet.sheetLengthMm}
            height={sheet.sheetWidthMm}
            fill="#1e293b"
            stroke="#64748b"
            strokeWidth={4}
          />

          {/* Dimension labels along sheet top & left */}
          <text
            x={pad + sheet.sheetLengthMm / 2}
            y={pad - 10}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize={24}
            fontFamily="monospace"
          >
            Grain Length → {formatDimension(sheet.sheetLengthMm, unit)}
          </text>
          <text
            x={pad - 12}
            y={pad + sheet.sheetWidthMm / 2}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize={24}
            fontFamily="monospace"
            transform={`rotate(-90 ${pad - 12} ${pad + sheet.sheetWidthMm / 2})`}
          >
            Width {formatDimension(sheet.sheetWidthMm, unit)}
          </text>

          {/* Usable Offcut Remnants */}
          {sheet.remnants.map((rem, idx) => (
            <g key={`rem-${idx}`}>
              <rect
                x={pad + rem.x}
                y={pad + rem.y}
                width={rem.length}
                height={rem.width}
                fill="#0f172a"
                fillOpacity={0.65}
                stroke="#334155"
                strokeWidth={2}
                strokeDasharray="14 10"
              />
              {rem.length > 260 && rem.width > 120 && (
                <text
                  x={pad + rem.x + rem.length / 2}
                  y={pad + rem.y + rem.width / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#64748b"
                  fontSize={22}
                  fontFamily="monospace"
                >
                  OFFCUT {Math.round(rem.length)}×{Math.round(rem.width)}
                </text>
              )}
            </g>
          ))}

          {/* Placed Parts */}
          {sheet.placedParts.map((part) => {
            const color = colorForCabinet(part.cabinetLabel);
            const isSelected = selectedPart?.instanceId === part.instanceId;
            const fontSize = Math.max(
              18,
              Math.min(34, Math.min(part.placedLength / 7, part.placedWidth / 3.2)),
            );

            return (
              <g
                key={part.instanceId}
                className="cursor-pointer"
                onClick={() => setSelectedPart(part)}
              >
                <rect
                  x={pad + part.x}
                  y={pad + part.y}
                  width={part.placedLength}
                  height={part.placedWidth}
                  fill={color}
                  fillOpacity={isSelected ? 0.52 : 0.28}
                  stroke={isSelected ? '#ffffff' : color}
                  strokeWidth={isSelected ? 6 : 3}
                />
                {part.placedLength >= 140 && part.placedWidth >= 65 && (
                  <>
                    <text
                      x={pad + part.x + part.placedLength / 2}
                      y={pad + part.y + part.placedWidth / 2 - fontSize * 0.45}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#f8fafc"
                      fontSize={fontSize}
                      fontWeight="bold"
                      fontFamily="sans-serif"
                    >
                      [{part.cabinetLabel}] {part.partName.slice(0, 22)}
                    </text>
                    <text
                      x={pad + part.x + part.placedLength / 2}
                      y={pad + part.y + part.placedWidth / 2 + fontSize * 0.65}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#e2e8f0"
                      fontSize={fontSize * 0.85}
                      fontFamily="monospace"
                    >
                      {formatDimension(part.placedLength, unit, 0)} ×{' '}
                      {formatDimension(part.placedWidth, unit, 0)}
                      {part.rotated ? ' ↻' : ''}
                    </text>
                  </>
                )}
              </g>
            );
          })}

          {/* Guillotine Cut Lines (Amber = Full-length RIP, Sky = CROSSCUT) */}
          {showCutOrder &&
            sheet.cutSteps.map((step) => {
              const isRip = step.type === 'rip' || step.type === 'sub_rip';
              const stroke = isRip ? '#fbbf24' : '#38bdf8';
              const x1 = step.axis === 'horizontal' ? pad + step.startMm : pad + step.positionMm;
              const y1 = step.axis === 'horizontal' ? pad + step.positionMm : pad + step.startMm;
              const x2 = step.axis === 'horizontal' ? pad + step.endMm : pad + step.positionMm;
              const y2 = step.axis === 'horizontal' ? pad + step.positionMm : pad + step.endMm;
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;

              return (
                <g key={`cut-${step.stepNumber}`} pointerEvents="none">
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={stroke}
                    strokeWidth={isRip ? 5 : 3.5}
                    strokeDasharray={isRip ? '18 8' : '10 8'}
                  />
                  <circle cx={midX} cy={midY} r={20} fill="#0f172a" stroke={stroke} strokeWidth={3} />
                  <text
                    x={midX}
                    y={midY + 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={stroke}
                    fontSize={20}
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {step.stepNumber}
                  </text>
                </g>
              );
            })}
        </svg>
      </div>

      {/* Selected Part Callout */}
      {selectedPart && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs">
          <div>
            <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
              [{selectedPart.cabinetLabel}]
            </span>{' '}
            <strong className="text-slate-900 dark:text-white">{selectedPart.partName}</strong>{' '}
            ·{' '}
            <span className="font-mono">
              {formatDimension(selectedPart.placedLength, unit)} ×{' '}
              {formatDimension(selectedPart.placedWidth, unit)}
            </span>{' '}
            · Strip {selectedPart.stripIndex + 1}
            {selectedPart.rotated ? ' (Rotated 90°)' : ''}
          </div>
          <button
            type="button"
            onClick={() => setSelectedPart(null)}
            className="text-xs font-semibold text-slate-500 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Shop Cut Sequence Breakdown */}
      {showCutOrder && sheet.cutSteps.length > 0 && (
        <details className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <summary className="cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-200">
            Shop Breakdown Sequence ({sheet.cutSteps.length} cuts — Full-Length Rips First, Then Crosscuts)
          </summary>
          <ol className="mt-2.5 space-y-1.5 text-xs">
            {sheet.cutSteps.map((step) => (
              <li
                key={step.stepNumber}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                      step.type === 'rip' || step.type === 'sub_rip'
                        ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                        : 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {step.stepNumber}
                  </span>
                  <span className="font-semibold uppercase text-[10px] tracking-wider text-slate-500">
                    {step.type === 'rip'
                      ? 'RIP'
                      : step.type === 'sub_rip'
                        ? 'SUB-RIP'
                        : 'CROSSCUT'}
                  </span>
                  <span className="text-slate-800 dark:text-slate-200">{step.label}</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {step.recommendedTool}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
