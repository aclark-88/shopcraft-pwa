import { useState } from 'react';
import type { OptimizedSheet, PlacedPart } from '../engine/sheetOptimizer';
import type { UnitSystem } from '../types/specs';
import { formatDimension } from '../utils/units';

interface SheetDiagramProps {
  sheet: OptimizedSheet;
  unit: UnitSystem;
}

// Restrained architectural drafting paper / birch tones (no random pastel rainbow colors!)
const CABINET_TINTS = [
  '#ffffff',
  '#f7f5f0',
  '#f1ede4',
  '#ebe6dc',
  '#e5e0d5',
];

function tintForCabinet(label: string): string {
  let hash = 0;
  for (let i = 0; i < label.length; i++) {
    hash = (hash * 31 + label.charCodeAt(i)) | 0;
  }
  return CABINET_TINTS[Math.abs(hash) % CABINET_TINTS.length];
}

export function SheetDiagram({ sheet, unit }: SheetDiagramProps) {
  const [selectedPart, setSelectedPart] = useState<PlacedPart | null>(null);
  const [showCutOrder, setShowCutOrder] = useState(true);

  const pad = 38;
  const viewW = sheet.sheetLengthMm + pad * 2;
  const viewH = sheet.sheetWidthMm + pad * 2;

  return (
    <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-2.5 dark:border-zinc-800">
        <div>
          <h4 className="text-sm font-bold text-zinc-950 dark:text-white">
            Sheet #{sheet.sheetIndex + 1} — {sheet.materialLabel} ({sheet.sheetSize})
          </h4>
          <p className="font-mono text-xs text-zinc-500">
            {formatDimension(sheet.sheetLengthMm, unit, 0)} ×{' '}
            {formatDimension(sheet.sheetWidthMm, unit, 0)} · Kerf {sheet.kerfMm}mm ·{' '}
            <strong className="text-zinc-900 dark:text-white">
              {sheet.yieldPercent}% yield
            </strong>{' '}
            ({sheet.wastePercent}% waste) · {sheet.placedParts.length} pcs
          </p>
        </div>

        <div className="flex items-center gap-3">
          {showCutOrder && (
            <div className="hidden items-center gap-2.5 text-[10px] font-semibold text-zinc-500 sm:flex">
              <span className="flex items-center gap-1">
                <span className="inline-block h-0.5 w-4 bg-zinc-900" />
                Rip
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-zinc-500" />
                Crosscut
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowCutOrder((v) => !v)}
            className={`min-h-9 rounded border px-3 text-xs font-semibold transition ${
              showCutOrder
                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            {showCutOrder ? 'Hide Cut Sequence' : 'Show Cut Sequence'}
          </button>
        </div>
      </div>

      {/* Crisp Architectural White Drafting Sheet Diagram */}
      <div className="overflow-x-auto rounded border border-zinc-200 bg-[#faf9f7] p-2">
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="h-auto w-full min-w-[540px]"
          role="img"
          aria-label={`Sheet ${sheet.sheetIndex + 1} nesting layout`}
        >
          {/* Sheet Raw Plywood Background */}
          <rect
            x={pad}
            y={pad}
            width={sheet.sheetLengthMm}
            height={sheet.sheetWidthMm}
            fill="#f4f2ec"
            stroke="#18181b"
            strokeWidth={4}
          />

          {/* Grain & Width Dimension Labels */}
          <text
            x={pad + sheet.sheetLengthMm / 2}
            y={pad - 12}
            textAnchor="middle"
            fill="#52525b"
            fontSize={24}
            fontWeight="600"
            fontFamily="monospace"
          >
            Grain Length → {formatDimension(sheet.sheetLengthMm, unit, 0)}
          </text>
          <text
            x={pad - 14}
            y={pad + sheet.sheetWidthMm / 2}
            textAnchor="middle"
            fill="#52525b"
            fontSize={24}
            fontWeight="600"
            fontFamily="monospace"
            transform={`rotate(-90 ${pad - 14} ${pad + sheet.sheetWidthMm / 2})`}
          >
            Width {formatDimension(sheet.sheetWidthMm, unit, 0)}
          </text>

          {/* Usable Offcut Remnants */}
          {sheet.remnants.map((rem, idx) => (
            <g key={`rem-${idx}`}>
              <rect
                x={pad + rem.x}
                y={pad + rem.y}
                width={rem.length}
                height={rem.width}
                fill="#ffffff"
                stroke="#a1a1aa"
                strokeWidth={2}
                strokeDasharray="14 10"
              />
              {rem.length > 260 && rem.width > 120 && (
                <text
                  x={pad + rem.x + rem.length / 2}
                  y={pad + rem.y + rem.width / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#71717a"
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
            const fill = tintForCabinet(part.cabinetLabel);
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
                  fill={isSelected ? '#18181b' : fill}
                  stroke="#18181b"
                  strokeWidth={isSelected ? 5 : 2.5}
                />
                {part.placedLength >= 140 && part.placedWidth >= 65 && (
                  <>
                    <text
                      x={pad + part.x + part.placedLength / 2}
                      y={pad + part.y + part.placedWidth / 2 - fontSize * 0.45}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={isSelected ? '#ffffff' : '#18181b'}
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
                      fill={isSelected ? '#e4e4e7' : '#3f3f46'}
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

          {/* Guillotine Cut Sequence Lines (Crisp Architectural Monochrome Ink) */}
          {showCutOrder &&
            sheet.cutSteps.map((step) => {
              const isRip = step.type === 'rip' || step.type === 'sub_rip';
              const stroke = isRip ? '#18181b' : '#71717a';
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
                    strokeWidth={isRip ? 4.5 : 3}
                    strokeDasharray={isRip ? undefined : '12 8'}
                  />
                  <circle
                    cx={midX}
                    cy={midY}
                    r={20}
                    fill={isRip ? '#18181b' : '#ffffff'}
                    stroke={stroke}
                    strokeWidth={3}
                  />
                  <text
                    x={midX}
                    y={midY + 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={isRip ? '#ffffff' : '#18181b'}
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

      {selectedPart && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-900 bg-zinc-50 px-3.5 py-2 text-xs dark:border-zinc-600 dark:bg-zinc-950">
          <div>
            <span className="font-mono font-bold">[{selectedPart.cabinetLabel}]</span>{' '}
            <strong>{selectedPart.partName}</strong> ·{' '}
            <span className="font-mono">
              {formatDimension(selectedPart.placedLength, unit, 0)} ×{' '}
              {formatDimension(selectedPart.placedWidth, unit, 0)}
            </span>{' '}
            · Strip {selectedPart.stripIndex + 1}
            {selectedPart.rotated ? ' (Rotated 90°)' : ''}
          </div>
          <button
            type="button"
            onClick={() => setSelectedPart(null)}
            className="text-xs font-semibold text-zinc-500 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {showCutOrder && sheet.cutSteps.length > 0 && (
        <details className="mt-3 rounded border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
          <summary className="cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200">
            Shop Breakdown Sequence ({sheet.cutSteps.length} cuts — Full-Length Rips First, Then Crosscuts)
          </summary>
          <ol className="mt-2.5 divide-y divide-zinc-200 border-t border-zinc-200 text-xs dark:divide-zinc-800 dark:border-zinc-800">
            {sheet.cutSteps.map((step) => (
              <li
                key={step.stepNumber}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-bold text-white ${
                      step.type === 'rip' || step.type === 'sub_rip'
                        ? 'bg-amber-700'
                        : 'bg-blue-700'
                    }`}
                  >
                    {step.stepNumber}
                  </span>
                  <span className="font-mono text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                    {step.type === 'rip'
                      ? 'RIP'
                      : step.type === 'sub_rip'
                        ? 'SUB-RIP'
                        : 'CROSSCUT'}
                  </span>
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">{step.label}</span>
                </div>
                <span className="text-[11px] text-zinc-500">{step.recommendedTool}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
