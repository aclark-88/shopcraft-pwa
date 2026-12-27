import { Printer } from 'lucide-react';
import type { CabinetBuildResult } from '../types/cabinet';
import { getBlumSlideSpec, type ShopSpecs } from '../types/specs';
import { formatDimension } from '../utils/units';

interface Elevations2DViewProps {
  build: CabinetBuildResult;
  specs: ShopSpecs;
}

export function Elevations2DView({ build, specs }: Elevations2DViewProps) {
  const { cabinet } = build;
  const blum = getBlumSlideSpec(specs);
  const T = specs.carcassThickness;
  const isWall = cabinet.type === 'wall';
  const tkH = isWall ? 0 : specs.toeKickHeight;
  const pad = 110;

  const frontW = cabinet.width + pad * 2;
  const frontH = cabinet.height + pad * 2;

  const sideW = cabinet.depth + pad * 2.4;
  const sideH = cabinet.height + pad * 2;

  // Drawer stack elevation layout
  let cursorY = pad;
  const drawerFrontRects = cabinet.drawerStack.map((slot) => {
    const slotH = slot.moduleUnits32mm * specs.systemGrid;
    const frontHSlot = slotH - specs.revealGap;
    const y = cursorY + specs.revealGap / 2;
    cursorY += slotH;
    const shaker = build.shakerFronts.find((f) => f.id === `${slot.id}-front`);
    const drawer = build.drawers.find((d) => d.slotId === slot.id);
    return { slot, y, frontHSlot, slotH, shaker, drawer };
  });

  const doorShaker = build.shakerFronts.find((f) => f.id === 'doors');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            2D Shop Drawings — [{cabinet.label}] {cabinet.name}
          </h3>
          <p className="font-mono text-xs text-slate-500">
            {formatDimension(cabinet.width, specs.unit)} W ×{' '}
            {formatDimension(cabinet.height, specs.unit)} H ×{' '}
            {formatDimension(cabinet.depth, specs.unit)} D · 32mm System ({specs.revealGap}mm reveal)
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950"
        >
          <Printer className="h-4 w-4" />
          Print / Save PDF
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* FRONT ELEVATION SVG */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Front Elevation (5-Piece Shaker &amp; 32mm Reveals)
          </h4>
          <svg
            viewBox={`0 0 ${frontW} ${frontH}`}
            className="h-auto max-h-[480px] w-full rounded-xl bg-slate-950"
          >
            {/* Outer Cabinet Box */}
            <rect
              x={pad}
              y={pad}
              width={cabinet.width}
              height={build.boxHeight}
              fill="#1e293b"
              stroke="#94a3b8"
              strokeWidth={3}
            />

            {/* Toe-Kick Zone */}
            {!isWall && (
              <rect
                x={pad}
                y={pad + build.boxHeight}
                width={cabinet.width}
                height={tkH}
                fill="#0f172a"
                stroke="#64748b"
                strokeWidth={2}
                strokeDasharray="10 6"
              />
            )}

            {/* Drawer Fronts (5-piece Shaker outline) */}
            {drawerFrontRects.map((df) => (
              <g key={df.slot.id}>
                <rect
                  x={pad + specs.revealGap / 2}
                  y={df.y}
                  width={cabinet.width - specs.revealGap}
                  height={df.frontHSlot}
                  fill="#334155"
                  stroke="#fbbf24"
                  strokeWidth={2.5}
                />
                {/* Inner Shaker Panel */}
                {df.shaker && df.shaker.visiblePanelHeight > 10 && (
                  <rect
                    x={pad + specs.revealGap / 2 + df.shaker.stileWidth}
                    y={df.y + df.shaker.railWidth}
                    width={df.shaker.visiblePanelWidth}
                    height={df.shaker.visiblePanelHeight}
                    fill="#1e293b"
                    stroke="#64748b"
                    strokeWidth={1.5}
                  />
                )}
                <text
                  x={pad + cabinet.width / 2}
                  y={df.y + df.frontHSlot / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#f8fafc"
                  fontSize={26}
                  fontFamily="monospace"
                >
                  {formatDimension(df.frontHSlot, specs.unit)} ({df.slot.moduleUnits32mm}U)
                  {df.slot.slotType === 'false_front' ? ' FALSE' : ''}
                </text>
              </g>
            ))}

            {/* Doors (1 or 2) */}
            {doorShaker && cabinet.doorConfig.count > 0 && (
              <g>
                {Array.from({ length: cabinet.doorConfig.count }).map((_, i) => {
                  const x =
                    pad +
                    specs.revealGap / 2 +
                    i * (doorShaker.frontWidth + specs.revealGap);
                  const y =
                    cabinet.type === 'appliance_cabinet'
                      ? pad + specs.revealGap / 2
                      : pad + build.boxHeight - doorShaker.frontHeight - specs.revealGap / 2;
                  return (
                    <g key={`door-${i}`}>
                      <rect
                        x={x}
                        y={y}
                        width={doorShaker.frontWidth}
                        height={doorShaker.frontHeight}
                        fill="#334155"
                        stroke="#38bdf8"
                        strokeWidth={2.5}
                      />
                      <rect
                        x={x + doorShaker.stileWidth}
                        y={y + doorShaker.railWidth}
                        width={Math.max(10, doorShaker.visiblePanelWidth)}
                        height={Math.max(10, doorShaker.visiblePanelHeight)}
                        fill="#1e293b"
                        stroke="#64748b"
                        strokeWidth={1.5}
                      />
                      {/* Architectural Hinge Swing Triangle */}
                      <polyline
                        points={
                          i === 0 && cabinet.doorConfig.swing !== 'right'
                            ? `${x},${y} ${x + doorShaker.frontWidth},${y + doorShaker.frontHeight / 2} ${x},${y + doorShaker.frontHeight}`
                            : `${x + doorShaker.frontWidth},${y} ${x},${y + doorShaker.frontHeight / 2} ${x + doorShaker.frontWidth},${y + doorShaker.frontHeight}`
                        }
                        fill="none"
                        stroke="#38bdf8"
                        strokeOpacity={0.45}
                        strokeWidth={2}
                        strokeDasharray="10 8"
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Appliance Cutout Callout */}
            {cabinet.type === 'appliance_cabinet' && cabinet.applianceConfig && (
              <g>
                <rect
                  x={pad + (cabinet.width - cabinet.applianceConfig.cutoutWidth) / 2}
                  y={
                    pad +
                    build.boxHeight -
                    T -
                    cabinet.applianceConfig.cutoutElevationFromBottom -
                    cabinet.applianceConfig.cutoutHeight
                  }
                  width={cabinet.applianceConfig.cutoutWidth}
                  height={cabinet.applianceConfig.cutoutHeight}
                  fill="#0f172a"
                  stroke="#f43f5e"
                  strokeWidth={3}
                  strokeDasharray="12 6"
                />
                <text
                  x={pad + cabinet.width / 2}
                  y={
                    pad +
                    build.boxHeight -
                    T -
                    cabinet.applianceConfig.cutoutElevationFromBottom -
                    cabinet.applianceConfig.cutoutHeight / 2
                  }
                  textAnchor="middle"
                  fill="#fda4af"
                  fontSize={26}
                  fontFamily="monospace"
                >
                  CUTOUT {cabinet.applianceConfig.cutoutWidth}×{cabinet.applianceConfig.cutoutHeight}
                </text>
              </g>
            )}

            {/* Overall Width Dimension Line (Top) */}
            <line x1={pad} y1={pad - 36} x2={pad + cabinet.width} y2={pad - 36} stroke="#fbbf24" strokeWidth={2} />
            <text
              x={pad + cabinet.width / 2}
              y={pad - 48}
              textAnchor="middle"
              fill="#fbbf24"
              fontSize={28}
              fontWeight="bold"
              fontFamily="monospace"
            >
              W: {formatDimension(cabinet.width, specs.unit)}
            </text>

            {/* Overall Height Dimension Line (Left) */}
            <line x1={pad - 36} y1={pad} x2={pad - 36} y2={pad + cabinet.height} stroke="#38bdf8" strokeWidth={2} />
            <text
              x={pad - 52}
              y={pad + cabinet.height / 2}
              textAnchor="middle"
              fill="#38bdf8"
              fontSize={28}
              fontWeight="bold"
              fontFamily="monospace"
              transform={`rotate(-90 ${pad - 52} ${pad + cabinet.height / 2})`}
            >
              H: {formatDimension(cabinet.height, specs.unit)}
            </text>
          </svg>
        </div>

        {/* SIDE CROSS-SECTION SVG (32mm System Holes & Blum Slide Callouts) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Side Cross-Section (32mm System Holes &amp; Blum Undermount Clearances)
          </h4>
          <svg
            viewBox={`0 0 ${sideW} ${sideH}`}
            className="h-auto max-h-[480px] w-full rounded-xl bg-slate-950"
          >
            {/* Carcass Side Outline */}
            <rect
              x={pad}
              y={pad}
              width={cabinet.depth}
              height={build.boxHeight}
              fill="#1e293b"
              stroke="#94a3b8"
              strokeWidth={3}
            />

            {/* Back Panel Thickness */}
            <rect
              x={pad}
              y={pad + T}
              width={specs.backStyle === 'full_inset' ? specs.fullBackThickness : specs.thinBackThickness}
              height={build.interiorHeight}
              fill="#475569"
              stroke="#cbd5e1"
              strokeWidth={1.5}
            />

            {/* Bottom Deck & Top Stretchers/Deck */}
            <rect x={pad} y={pad + build.boxHeight - T} width={cabinet.depth} height={T} fill="#64748b" />
            <rect x={pad} y={pad} width={cabinet.depth} height={T} fill="#64748b" />

            {/* Toe Kick Setback */}
            {!isWall && (
              <rect
                x={pad}
                y={pad + build.boxHeight}
                width={cabinet.depth - specs.toeKickDepth}
                height={tkH}
                fill="#0f172a"
                stroke="#64748b"
                strokeWidth={2}
              />
            )}

            {/* 32mm System Hole Rows (Front @ 37mm setback + Rear row) */}
            {build.systemHoles &&
              build.systemHoles.verticalOffsetsFromBottomInside.map((offsetY, i) => {
                const cy = pad + build.boxHeight - T - offsetY;
                const frontX = pad + cabinet.depth - specs.systemHoleSetback;
                const rearX = pad + cabinet.depth - build.systemHoles!.rearSetback;
                return (
                  <g key={`sh-${i}`}>
                    <circle cx={frontX} cy={cy} r={4.5} fill="#fbbf24" />
                    <circle cx={rearX} cy={cy} r={4.5} fill="#fbbf24" fillOpacity={0.65} />
                  </g>
                );
              })}

            {/* Blum Drawer Boxes in Side Section */}
            {drawerFrontRects.map((df) => {
              if (!df.drawer) return null;
              const boxX = pad + cabinet.depth - df.drawer.boxDepth - 8;
              const boxY = df.y + (df.frontHSlot - df.drawer.maxBoxHeight) / 2;
              return (
                <g key={`sd-${df.slot.id}`}>
                  <rect
                    x={boxX}
                    y={boxY}
                    width={df.drawer.boxDepth}
                    height={df.drawer.maxBoxHeight}
                    fill="#f59e0b"
                    fillOpacity={0.18}
                    stroke="#f59e0b"
                    strokeWidth={2.5}
                  />
                  {/* 13mm Bottom Recess Line */}
                  <line
                    x1={boxX}
                    y1={boxY + df.drawer.maxBoxHeight - 13}
                    x2={boxX + df.drawer.boxDepth}
                    y2={boxY + df.drawer.maxBoxHeight - 13}
                    stroke="#38bdf8"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                  {/* Rear Notch Indicator */}
                  <rect
                    x={boxX}
                    y={boxY + df.drawer.maxBoxHeight - 13}
                    width={16}
                    height={13}
                    fill="#f43f5e"
                  />
                  <text
                    x={boxX + df.drawer.boxDepth / 2}
                    y={boxY + df.drawer.maxBoxHeight / 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#fde68a"
                    fontSize={22}
                    fontFamily="monospace"
                  >
                    {df.drawer.slideLength}mm · H:{Math.round(df.drawer.maxBoxHeight)}
                  </text>
                </g>
              );
            })}

            {/* Depth Dimension (Top) */}
            <line x1={pad} y1={pad - 36} x2={pad + cabinet.depth} y2={pad - 36} stroke="#fbbf24" strokeWidth={2} />
            <text
              x={pad + cabinet.depth / 2}
              y={pad - 48}
              textAnchor="middle"
              fill="#fbbf24"
              fontSize={28}
              fontWeight="bold"
              fontFamily="monospace"
            >
              D: {formatDimension(cabinet.depth, specs.unit)} (Int: {formatDimension(build.interiorDepth, specs.unit)})
            </text>
          </svg>

          {/* Blum Technical Milling Callout Strip */}
          <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl bg-slate-100 p-3 font-mono text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300 sm:grid-cols-2">
            <div>
              <strong>32mm Holes:</strong> Ø{specs.systemHoleDiameter}mm @ {specs.systemHoleSetback}mm setback, 32mm OC
            </div>
            <div>
              <strong>Blum Series:</strong> {blum.label}
            </div>
            <div>
              <strong>Drawer Width:</strong> Opening − 42mm inside · 13mm bottom recess
            </div>
            <div>
              <strong>Rear Notch &amp; Bore:</strong> {blum.rearNotchWidth}×{blum.rearNotchHeight}mm · Ø6×10mm @ 11mm up / 7mm in
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
