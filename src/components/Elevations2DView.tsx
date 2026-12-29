import { useRef, useState } from 'react';
import { Mail, Printer, Share } from 'lucide-react';
import type { CabinetBuildResult } from '../types/cabinet';
import { getBlumSlideSpec, type ShopSpecs } from '../types/specs';
import { formatDimension } from '../utils/units';
import {
  emailWithOptionalFile,
  renderSvgsToPngFile,
  shareOrDownloadFile,
} from '../utils/ipadShare';

interface Elevations2DViewProps {
  build: CabinetBuildResult;
  specs: ShopSpecs;
}

export function Elevations2DView({ build, specs }: Elevations2DViewProps) {
  const drawingsRef = useRef<HTMLDivElement>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const { cabinet } = build;
  const blum = getBlumSlideSpec(specs);
  const T = specs.carcassThickness;
  const isWall = cabinet.type === 'wall';
  const tkH = isWall ? 0 : specs.toeKickHeight;
  const pad = 115;

  const frontW = cabinet.width + pad * 2;
  const frontH = cabinet.height + pad * 2;

  const sideW = cabinet.depth + pad * 2.4;
  const sideH = cabinet.height + pad * 2;

  let cursorY = pad;
  const visibleDrawerStack = cabinet.type === 'tall' ? [] : cabinet.drawerStack;
  const drawerFrontRects = visibleDrawerStack.map((slot) => {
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
      {/* Architectural Sheet Title Block */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-400 uppercase">
            Shop Drawing · Elevation &amp; Cross-Section
          </div>
          <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
            <span className="font-mono">{cabinet.label}</span> — {cabinet.name}
          </h3>
          <p className="font-mono text-xs text-zinc-500">
            {formatDimension(cabinet.width, specs.unit)} W ×{' '}
            {isWall
              ? `${formatDimension(cabinet.height, specs.unit)} Box H`
              : `${formatDimension(build.boxHeight, specs.unit)} Box + ${formatDimension(tkH, specs.unit)} ${
                  specs.toeKickStyle === 'axilo_legs'
                    ? 'AXILO'
                    : specs.toeKickStyle === 'separate_ladder'
                      ? 'Separate Ladder'
                      : 'Toe-Kick'
                } (${formatDimension(cabinet.height, specs.unit)} Total)`}{' '}
            × {formatDimension(cabinet.depth, specs.unit)} D · 32mm System ({specs.revealGap}mm reveal)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const svgs = Array.from(drawingsRef.current?.querySelectorAll('svg') ?? []);
              if (svgs.length === 0) return;
              const file = await renderSvgsToPngFile(
                svgs,
                `shopcraft-elevation-${cabinet.label.toLowerCase()}.png`,
                `${cabinet.label} — ${cabinet.name}`,
                `${formatDimension(cabinet.width, specs.unit)} W × ${formatDimension(cabinet.height, specs.unit)} H × ${formatDimension(cabinet.depth, specs.unit)} D · 32mm System`,
              );
              const out = await shareOrDownloadFile(file, {
                title: `${cabinet.label} Elevation Drawing`,
                preferDownloadOnDesktop: true,
              });
              setExportStatus(
                out === 'shared'
                  ? 'Share Sheet opened — tap "Save Image" for iPad Photos.'
                  : out === 'downloaded'
                    ? `Saved ${file.name}`
                    : null,
              );
            }}
            className="flex min-h-10 items-center gap-1.5 rounded border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <Share className="h-3.5 w-3.5" />
            Photos / Share
          </button>
          <button
            type="button"
            onClick={async () => {
              const svgs = Array.from(drawingsRef.current?.querySelectorAll('svg') ?? []);
              if (svgs.length === 0) return;
              const file = await renderSvgsToPngFile(
                svgs,
                `shopcraft-elevation-${cabinet.label.toLowerCase()}.png`,
                `${cabinet.label} — ${cabinet.name}`,
                `${formatDimension(cabinet.width, specs.unit)} W × ${formatDimension(cabinet.height, specs.unit)} H × ${formatDimension(cabinet.depth, specs.unit)} D · 32mm System`,
              );
              await emailWithOptionalFile({
                subject: `ShopCraft Shop Drawing — ${cabinet.label} ${cabinet.name}`,
                body: `Attached is the 2D Front Elevation & Cross-Section for ${cabinet.label} (${cabinet.name}): ${formatDimension(cabinet.width, specs.unit)} W × ${formatDimension(cabinet.height, specs.unit)} H × ${formatDimension(cabinet.depth, specs.unit)} D.`,
                file,
              });
            }}
            className="flex min-h-10 items-center gap-1.5 rounded border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <Mail className="h-3.5 w-3.5" />
            Email
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex min-h-10 items-center gap-2 rounded bg-zinc-900 px-4 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
          >
            <Printer className="h-4 w-4" />
            Print / PDF
          </button>
        </div>
      </div>

      {exportStatus && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {exportStatus}
        </div>
      )}

      <div ref={drawingsRef} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* FRONT ELEVATION — Pure White Architectural Drafting Paper */}
        <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-2 border-b border-zinc-200 pb-1.5 text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase dark:border-zinc-800">
            01 · Front Elevation (5-Piece Shaker &amp; 32mm Reveals)
          </div>
          <svg
            viewBox={`0 0 ${frontW} ${frontH}`}
            className="h-auto max-h-[480px] w-full rounded border border-zinc-200 bg-white"
          >
            {/* Outer Cabinet Box */}
            <rect
              x={pad}
              y={pad}
              width={cabinet.width}
              height={build.boxHeight}
              fill="#faf8f5"
              stroke="#18181b"
              strokeWidth={3}
            />

            {/* Toe-Kick Zone */}
            {!isWall && (
              <rect
                x={pad}
                y={pad + build.boxHeight}
                width={cabinet.width}
                height={tkH}
                fill="#f4f4f5"
                stroke="#52525b"
                strokeWidth={2}
                strokeDasharray="10 6"
              />
            )}

            {/* Drawer Fronts (5-piece Shaker CAD lines) */}
            {drawerFrontRects.map((df) => (
              <g key={df.slot.id}>
                <rect
                  x={pad + specs.revealGap / 2}
                  y={df.y}
                  width={cabinet.width - specs.revealGap}
                  height={df.frontHSlot}
                  fill="#f3e7d3"
                  stroke="#18181b"
                  strokeWidth={2.5}
                />
                {df.shaker && df.shaker.visiblePanelHeight > 10 && (
                  <rect
                    x={pad + specs.revealGap / 2 + df.shaker.stileWidth}
                    y={df.y + df.shaker.railWidth}
                    width={df.shaker.visiblePanelWidth}
                    height={df.shaker.visiblePanelHeight}
                    fill="#fbf7f0"
                    stroke="#52525b"
                    strokeWidth={1.5}
                  />
                )}
                <text
                  x={pad + cabinet.width / 2}
                  y={df.y + df.frontHSlot / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#18181b"
                  fontSize={24}
                  fontWeight="600"
                  fontFamily="monospace"
                >
                  {formatDimension(df.frontHSlot, specs.unit)} ({df.slot.moduleUnits32mm}U)
                  {df.slot.slotType === 'false_front' ? ' FALSE' : ''}
                </text>
              </g>
            ))}

            {/* Doors */}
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
                        fill="#f3e7d3"
                        stroke="#18181b"
                        strokeWidth={2.5}
                      />
                      <rect
                        x={x + doorShaker.stileWidth}
                        y={y + doorShaker.railWidth}
                        width={Math.max(10, doorShaker.visiblePanelWidth)}
                        height={Math.max(10, doorShaker.visiblePanelHeight)}
                        fill="#fbf7f0"
                        stroke="#52525b"
                        strokeWidth={1.5}
                      />
                      {/* Architectural Hinge Swing Dashed Lines */}
                      <polyline
                        points={
                          i === 0 && cabinet.doorConfig.swing !== 'right'
                            ? `${x},${y} ${x + doorShaker.frontWidth},${y + doorShaker.frontHeight / 2} ${x},${y + doorShaker.frontHeight}`
                            : `${x + doorShaker.frontWidth},${y} ${x},${y + doorShaker.frontHeight / 2} ${x + doorShaker.frontWidth},${y + doorShaker.frontHeight}`
                        }
                        fill="none"
                        stroke="#71717a"
                        strokeWidth={1.75}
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
                  fill="#f4f4f5"
                  stroke="#dc2626"
                  strokeWidth={2.5}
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
                  fill="#b91c1c"
                  fontSize={24}
                  fontWeight="bold"
                  fontFamily="monospace"
                >
                  CUTOUT {cabinet.applianceConfig.cutoutWidth}×{cabinet.applianceConfig.cutoutHeight}
                </text>
              </g>
            )}

            {/* Top Overall Width Dimension Line */}
            <line x1={pad} y1={pad - 36} x2={pad + cabinet.width} y2={pad - 36} stroke="#18181b" strokeWidth={2} />
            <line x1={pad} y1={pad - 48} x2={pad} y2={pad - 24} stroke="#18181b" strokeWidth={2} />
            <line x1={pad + cabinet.width} y1={pad - 48} x2={pad + cabinet.width} y2={pad - 24} stroke="#18181b" strokeWidth={2} />
            <text
              x={pad + cabinet.width / 2}
              y={pad - 50}
              textAnchor="middle"
              fill="#18181b"
              fontSize={26}
              fontWeight="bold"
              fontFamily="monospace"
            >
              {formatDimension(cabinet.width, specs.unit)}
            </text>

            {/* Left Overall Height Dimension Line */}
            <line x1={pad - 36} y1={pad} x2={pad - 36} y2={pad + cabinet.height} stroke="#18181b" strokeWidth={2} />
            <line x1={pad - 48} y1={pad} x2={pad - 24} y2={pad} stroke="#18181b" strokeWidth={2} />
            <line x1={pad - 48} y1={pad + cabinet.height} x2={pad - 24} y2={pad + cabinet.height} stroke="#18181b" strokeWidth={2} />
            <text
              x={pad - 54}
              y={pad + cabinet.height / 2}
              textAnchor="middle"
              fill="#18181b"
              fontSize={26}
              fontWeight="bold"
              fontFamily="monospace"
              transform={`rotate(-90 ${pad - 54} ${pad + cabinet.height / 2})`}
            >
              {formatDimension(cabinet.height, specs.unit)}
            </text>
          </svg>
        </div>

        {/* SIDE CROSS-SECTION — Pure White Architectural Drafting Paper */}
        <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-2 border-b border-zinc-200 pb-1.5 text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase dark:border-zinc-800">
            02 · Side Section (32mm System Holes &amp; Blum Undermount Clearances)
          </div>
          <svg
            viewBox={`0 0 ${sideW} ${sideH}`}
            className="h-auto max-h-[480px] w-full rounded border border-zinc-200 bg-white"
          >
            {/* Carcass Side Outline */}
            <rect
              x={pad}
              y={pad}
              width={cabinet.depth}
              height={build.boxHeight}
              fill="#faf8f5"
              stroke="#18181b"
              strokeWidth={3}
            />

            {/* Back Panel (+ 3/4" Inset Rear Nailers for captured_nailers) */}
            {specs.backStyle === 'captured_nailers' ? (
              <g>
                {/* 3/4" Top & Bottom Inset Rear Nailer Strips flush behind 1/4" back */}
                <rect
                  x={pad}
                  y={pad + T}
                  width={specs.backNailerInsetMm ?? T}
                  height={80}
                  fill="#cbd5e1"
                  stroke="#18181b"
                  strokeWidth={1.5}
                />
                <rect
                  x={pad}
                  y={pad + build.boxHeight - T - 80}
                  width={specs.backNailerInsetMm ?? T}
                  height={80}
                  fill="#cbd5e1"
                  stroke="#18181b"
                  strokeWidth={1.5}
                />
                {/* 1/4" Grooved Back Panel inset forward of rear edge */}
                <rect
                  x={pad + (specs.backNailerInsetMm ?? T)}
                  y={pad + T - (specs.backGrooveDepthMm ?? 6)}
                  width={specs.thinBackThickness}
                  height={build.interiorHeight + 2 * (specs.backGrooveDepthMm ?? 6)}
                  fill="#e4e4e7"
                  stroke="#18181b"
                  strokeWidth={1.5}
                />
              </g>
            ) : (
              <rect
                x={pad}
                y={pad + T}
                width={specs.backStyle === 'full_inset' ? specs.fullBackThickness : specs.thinBackThickness}
                height={build.interiorHeight}
                fill="#e4e4e7"
                stroke="#18181b"
                strokeWidth={1.5}
              />
            )}

            {/* Top Stretchers & Captured Bottom Deck */}
            <rect
              x={pad + (specs.backStyle === 'captured_nailers' ? 0 : 0)}
              y={pad + build.boxHeight - T}
              width={cabinet.depth}
              height={T}
              fill="#d4d4d8"
              stroke="#18181b"
              strokeWidth={1.5}
            />
            {isWall ? (
              <rect x={pad} y={pad} width={cabinet.depth} height={T} fill="#d4d4d8" stroke="#18181b" strokeWidth={1.5} />
            ) : (
              <>
                <rect x={pad + cabinet.depth - 100} y={pad} width={100} height={T} fill="#d4d4d8" stroke="#18181b" strokeWidth={1.5} />
                <rect x={pad} y={pad} width={100} height={T} fill="#d4d4d8" stroke="#18181b" strokeWidth={1.5} />
              </>
            )}

            {/* Toe Kick Base (Separate Ladder / AXILO Feet / Notched) */}
            {!isWall && (
              <g>
                <rect
                  x={pad}
                  y={pad + build.boxHeight}
                  width={cabinet.depth - specs.toeKickDepth}
                  height={tkH}
                  fill="#f4f4f5"
                  stroke="#52525b"
                  strokeWidth={2}
                  strokeDasharray={specs.toeKickStyle === 'separate_ladder' ? '10 6' : undefined}
                />
                {/* Right-side Box Height vs Base Height Dimension Breakdown */}
                <line x1={pad + cabinet.depth + 32} y1={pad} x2={pad + cabinet.depth + 32} y2={pad + build.boxHeight} stroke="#18181b" strokeWidth={2} />
                <line x1={pad + cabinet.depth + 20} y1={pad} x2={pad + cabinet.depth + 44} y2={pad} stroke="#18181b" strokeWidth={2} />
                <line x1={pad + cabinet.depth + 20} y1={pad + build.boxHeight} x2={pad + cabinet.depth + 44} y2={pad + build.boxHeight} stroke="#18181b" strokeWidth={2} />
                <text
                  x={pad + cabinet.depth + 56}
                  y={pad + build.boxHeight / 2}
                  textAnchor="middle"
                  fill="#18181b"
                  fontSize={22}
                  fontWeight="bold"
                  fontFamily="monospace"
                  transform={`rotate(-90 ${pad + cabinet.depth + 56} ${pad + build.boxHeight / 2})`}
                >
                  Box {formatDimension(build.boxHeight, specs.unit)}
                </text>
                <line x1={pad + cabinet.depth + 32} y1={pad + build.boxHeight} x2={pad + cabinet.depth + 32} y2={pad + cabinet.height} stroke="#b45309" strokeWidth={2} />
                <line x1={pad + cabinet.depth + 20} y1={pad + cabinet.height} x2={pad + cabinet.depth + 44} y2={pad + cabinet.height} stroke="#b45309" strokeWidth={2} />
                <text
                  x={pad + cabinet.depth + 56}
                  y={pad + build.boxHeight + tkH / 2}
                  textAnchor="middle"
                  fill="#b45309"
                  fontSize={19}
                  fontWeight="bold"
                  fontFamily="monospace"
                  transform={`rotate(-90 ${pad + cabinet.depth + 56} ${pad + build.boxHeight + tkH / 2})`}
                >
                  TK {formatDimension(tkH, specs.unit)}
                </text>
              </g>
            )}

            {/* 32mm System Hole Rows */}
            {build.systemHoles &&
              build.systemHoles.verticalOffsetsFromBottomInside.map((offsetY, i) => {
                const cy = pad + build.boxHeight - T - offsetY;
                const frontX = pad + cabinet.depth - specs.systemHoleSetback;
                const rearX = pad + cabinet.depth - build.systemHoles!.rearSetback;
                return (
                  <g key={`sh-${i}`}>
                    <circle cx={frontX} cy={cy} r={4} fill="#18181b" />
                    <circle cx={rearX} cy={cy} r={4} fill="#71717a" />
                  </g>
                );
              })}

            {/* Blum Drawer Boxes & Exact Vertical Slide Mounting Lines */}
            {drawerFrontRects.map((df) => {
              if (!df.drawer) return null;
              const boxX = pad + cabinet.depth - df.drawer.boxDepth - 8;
              const slideBottomY = pad + build.boxHeight - df.drawer.slideBottomFromSideBottomMm;
              const screwLineY = pad + build.boxHeight - df.drawer.slideScrewLineFromSideBottomMm;
              const boxBottomY = slideBottomY - blum.runnerBottomClearanceMm;
              const boxY = boxBottomY - df.drawer.maxBoxHeight;
              return (
                <g key={`sd-${df.slot.id}`}>
                  <rect
                    x={boxX}
                    y={boxY}
                    width={df.drawer.boxDepth}
                    height={df.drawer.maxBoxHeight}
                    fill="#f3e7d3"
                    fillOpacity={0.75}
                    stroke="#18181b"
                    strokeWidth={2}
                  />
                  {/* Bottom Edge of Metal Blum Runner Line */}
                  <line
                    x1={boxX}
                    y1={slideBottomY}
                    x2={pad + cabinet.depth - 3}
                    y2={slideBottomY}
                    stroke="#18181b"
                    strokeWidth={3.5}
                  />
                  {/* Upper 37mm Screw Line (+37mm above runner bottom) */}
                  <line
                    x1={boxX}
                    y1={screwLineY}
                    x2={pad + cabinet.depth - 3}
                    y2={screwLineY}
                    stroke="#b45309"
                    strokeWidth={1.8}
                    strokeDasharray="6 4"
                  />
                  {/* Rear Notch Indicator */}
                  <rect
                    x={boxX}
                    y={boxBottomY - 13}
                    width={18}
                    height={13}
                    fill="#dc2626"
                  />
                  <text
                    x={boxX + df.drawer.boxDepth / 2}
                    y={boxY + df.drawer.maxBoxHeight / 2 - 14}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#18181b"
                    fontSize={20}
                    fontWeight="700"
                    fontFamily="monospace"
                  >
                    #{df.drawer.drawerIndexFromBottom} · {df.drawer.slideLength}mm · H:{Math.round(df.drawer.maxBoxHeight)}
                  </text>
                  <text
                    x={boxX + df.drawer.boxDepth / 2}
                    y={boxY + df.drawer.maxBoxHeight / 2 + 16}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#b45309"
                    fontSize={18}
                    fontWeight="700"
                    fontFamily="monospace"
                  >
                    Slide Bot: {df.drawer.slideBottomFromInsideDeckMm}mm deck ({df.drawer.slideBottomFromSideBottomMm}mm side) · Screw: {df.drawer.slideScrewLineFromSideBottomMm}mm
                  </text>
                </g>
              );
            })}

            {/* Depth Dimension Line */}
            <line x1={pad} y1={pad - 36} x2={pad + cabinet.depth} y2={pad - 36} stroke="#18181b" strokeWidth={2} />
            <line x1={pad} y1={pad - 48} x2={pad} y2={pad - 24} stroke="#18181b" strokeWidth={2} />
            <line x1={pad + cabinet.depth} y1={pad - 48} x2={pad + cabinet.depth} y2={pad - 24} stroke="#18181b" strokeWidth={2} />
            <text
              x={pad + cabinet.depth / 2}
              y={pad - 50}
              textAnchor="middle"
              fill="#18181b"
              fontSize={24}
              fontWeight="bold"
              fontFamily="monospace"
            >
              D: {formatDimension(cabinet.depth, specs.unit)} (Int: {formatDimension(build.interiorDepth, specs.unit)})
            </text>
          </svg>

          {/* Technical Callout Strip */}
          <div className="mt-3 grid grid-cols-1 gap-2 rounded border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 sm:grid-cols-2">
            <div>
              <strong>Carcass:</strong>{' '}
              {(specs.bottomStyle ?? 'between_sides') === 'between_sides'
                ? 'Captured Bottom (Between 768mm Sides)'
                : 'Sides on Bottom'}{' '}
              ·{' '}
              {specs.backStyle === 'captured_nailers'
                ? `1/4" (${specs.thinBackThickness}mm) Grooved Back + 3/4" (${specs.backNailerInsetMm ?? T}mm) Inset Nailers`
                : specs.backStyle === 'full_inset'
                  ? 'Full 3/4" Inset Back'
                  : '1/4" Rabbeted Back'}
            </div>
            <div>
              <strong>Base / Toe-Kick:</strong>{' '}
              {isWall
                ? 'Wall-Hung (No Toe-Kick)'
                : specs.toeKickStyle === 'separate_ladder'
                  ? `Separate ${tkH}mm Ladder (Sleepers Aligned Under Sides)`
                  : specs.toeKickStyle === 'axilo_legs'
                    ? `Hafele AXILO Leveling Feet (${tkH}mm)`
                    : `Notched Sides (${tkH}mm)`}
            </div>
            <div>
              <strong>32mm Holes:</strong> Ø{specs.systemHoleDiameter}mm @ {specs.systemHoleSetback}mm setback, 32mm OC
            </div>
            <div>
              <strong>Blum Series:</strong> {blum.label} · Sub-Front/Back = Opening − {blum.insideWidthDeduction}mm · Notch {blum.rearNotchWidth}×{blum.rearNotchHeight}mm
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
