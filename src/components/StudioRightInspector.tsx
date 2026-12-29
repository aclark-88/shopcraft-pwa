import { memo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpToLine,
  CheckCircle2,
  Copy,
  Eye,
  FlipHorizontal2,
  Grid2x2,
  Mic,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  AppliancePanelLayout,
  Cabinet,
  CabinetBuildResult,
  ExposedEndTreatment,
  FaucetFinish,
  InteriorBacklitMode,
  RangeHoodStyle,
  Room,
  RoomWall,
  RoomWindow,
  ShelfLedZone,
  SinkConfig,
  SinkFinish,
  SinkStyle,
  UnderCabinetLedMode,
  ValidationIssue,
  WindowStyle,
} from '../types/cabinet';
import { CROWN_MOLDING_OPTIONS, JOINERY_OPTIONS, type ShopSpecs } from '../types/specs';
import {
  getCabinetEffectiveCrown,
  isCrownEligibleCabinet,
} from '../engine/cabinetEngine';
import {
  DEFAULT_WALL_CABINET_ELEVATION_MM,
  getCabinetTotalWidthMm,
  getNormalizedRotationDeg,
  isIslandWall,
  type WallRunMetrics,
} from '../engine/layoutEngine';
import { getCabinetLedGrooves } from '../engine/lightingEngine';
import type { TrimRecommendation } from '../engine/trimAdvisor';
import type { Studio3DCommand } from '../engine/studioCommandEngine';
import { formatDimension } from '../utils/units';
import { DimensionInput } from './DimensionInput';
import type { SelectedPartInfo } from './Cabinet3DModel';
import { StudioAiCopilotPanel } from './StudioAiCopilotPanel';

export type InspectorTabId = 'edit' | 'trim_light' | 'check' | 'ai';

const END_TREATMENT_OPTIONS: { id: ExposedEndTreatment; label: string }[] = [
  { id: 'raw', label: 'Raw / Hidden' },
  { id: 'applied_shaker_panel', label: '3/4" Shaker End Panel' },
  { id: 'veneer_skin', label: '1/4" Veneer Skin' },
  { id: 'finished_veneer', label: 'Finished Veneer Side' },
];

const DEFAULT_ISLAND_AISLE_MM = 1140;
const MIN_ISLAND_AISLE_MM = 762;
const MAX_ISLAND_AISLE_MM = 2438;
const NKBA_AISLE_PRESETS = [
  { label: '36"', mm: 914 },
  { label: '42"', mm: 1067 },
  { label: '48"', mm: 1219 },
  { label: '54"', mm: 1372 },
  { label: '60"', mm: 1524 },
] as const;

interface StudioRightInspectorProps {
  room?: Room;
  allCabinets?: Cabinet[];
  geminiApiKey?: string;
  canUndo?: boolean;
  onUndo?: () => Promise<void>;
  onPushUndoSnapshot?: (label: string) => void;
  onExecuteAiCommands?: (commands: Studio3DCommand[], undoLabel: string) => Promise<string[]>;
  onOpenApiKeySettings?: () => void;
  activeBuild: CabinetBuildResult | undefined;
  selectedWindow?: { wall: RoomWall; win: RoomWindow } | null;
  selectedPart: SelectedPartInfo | null;
  inspectorTab: InspectorTabId;
  specs: ShopSpecs;
  walls: RoomWall[];
  activeCabinetWall: RoomWall;
  activeWallMetric: WallRunMetrics | undefined;
  trimRecommendations: TrimRecommendation[];
  roomValidationIssues: ValidationIssue[];
  totalCheckCount: number;
  getWallTrackLengthMm: (wall: RoomWall) => number;
  onChangeTab: (tab: InspectorTabId) => void;
  onClearSelectedPart: () => void;
  onSelectCabinet: (cabinetId: string) => void;
  onUpdateCabinet: (
    patch: Partial<Cabinet>,
    options?: { allowDirectX?: boolean; undoLabel?: string },
  ) => Promise<void>;
  onUpdateWindow?: (
    wallId: string,
    windowId: string,
    patch: Partial<RoomWindow>,
    nextWallId?: string,
  ) => Promise<void>;
  onDuplicateWindow?: (wallId: string, win: RoomWindow) => Promise<void>;
  onDeleteWindow?: (wallId: string, win: RoomWindow) => Promise<void>;
  onMoveToWall: (wallId: string) => Promise<void>;
  onUpdateIslandAisleMm: (wallId: string, nextAisleMm: number) => Promise<void>;
  onDuplicateCabinet: (cab: Cabinet) => Promise<void>;
  onDeleteCabinet: (cab: Cabinet) => Promise<void>;
  onOptimizeWall: (wall: RoomWall) => Promise<void>;
  onApplyTrimQuickFix: (
    cabinetId: string,
    patch: Partial<Cabinet>,
    actionLabel: string,
  ) => Promise<void>;
  onExtendToCeiling: (cab: Cabinet) => Promise<void>;
  onBulkUpdateCrown?: (group: 'tall' | 'wall', enabled: boolean) => Promise<void>;
  onOpenRoomDimensions: (tab?: 'walls' | 'countertops' | 'island') => void;
  onOpenLightingBlueprint: () => void;
  previewedRecId?: string | null;
  onPreviewRecommendation?: (rec: TrimRecommendation | null) => void;
}

export const StudioRightInspector = memo(function StudioRightInspector({
  room,
  allCabinets = [],
  geminiApiKey = '',
  canUndo = false,
  onUndo,
  onPushUndoSnapshot,
  onExecuteAiCommands,
  onOpenApiKeySettings,
  activeBuild,
  selectedWindow = null,
  selectedPart,
  inspectorTab,
  specs,
  walls,
  activeCabinetWall,
  activeWallMetric,
  trimRecommendations,
  roomValidationIssues,
  totalCheckCount,
  getWallTrackLengthMm,
  onChangeTab,
  onClearSelectedPart,
  onSelectCabinet,
  onUpdateCabinet,
  onUpdateWindow,
  onDuplicateWindow,
  onDeleteWindow,
  onMoveToWall,
  onUpdateIslandAisleMm,
  onDuplicateCabinet,
  onDeleteCabinet,
  onOptimizeWall,
  onApplyTrimQuickFix,
  onExtendToCeiling,
  onBulkUpdateCrown,
  onOpenRoomDimensions,
  onOpenLightingBlueprint,
  previewedRecId = null,
  onPreviewRecommendation,
}: StudioRightInspectorProps) {
  const cab = activeBuild?.cabinet;
  const isIslandCab = isIslandWall(activeCabinetWall);
  const perimeterWalls = walls.filter((w) => !isIslandWall(w));

  const errorIssues = roomValidationIssues.filter((i) => i.severity === 'error');
  const warningIssues = roomValidationIssues.filter((i) => i.severity === 'warning');

  return (
    <aside className="flex w-full shrink-0 flex-col border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 lg:w-80 lg:border-t-0 lg:border-l">
      {/* Compact Selected Item Header (Shows Selected Window OR Selected Cabinet with instant Duplicate & Delete!) */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800">
        {selectedWindow ? (
          <>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="flex items-center gap-1 rounded bg-sky-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  <Grid2x2 className="h-2.5 w-2.5" />
                  {selectedWindow.win.label}
                </span>
                <span className="truncate text-xs font-bold text-zinc-950 dark:text-white">
                  {selectedWindow.win.name}
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                {formatDimension(selectedWindow.win.widthMm, specs.unit, 0)} W ×{' '}
                {formatDimension(selectedWindow.win.heightMm, specs.unit, 0)} H · Sill{' '}
                {formatDimension(selectedWindow.win.sillElevationMm, specs.unit, 0)}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void onDuplicateWindow?.(selectedWindow.wall.id, selectedWindow.win)}
                title="Duplicate window"
                className="flex h-8 w-8 items-center justify-center rounded border border-zinc-200 text-zinc-600 hover:border-zinc-900 hover:text-zinc-950 dark:border-zinc-700 dark:text-zinc-300"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void onDeleteWindow?.(selectedWindow.wall.id, selectedWindow.win)}
                title="Remove window (Undo available)"
                className="flex h-8 w-8 items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-900 dark:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </>
        ) : cab ? (
          <>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-bold text-zinc-950 dark:text-white">
                  {cab.name}
                </span>
                <span className="shrink-0 rounded bg-zinc-200 px-1 py-0.5 font-mono text-[9px] font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {cab.label}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                    isIslandCab
                      ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  {isIslandCab ? 'Freestanding Island' : `Against Wall · ${activeCabinetWall.name}`}
                </span>
                <span className="font-mono">
                  {formatDimension(cab.width, specs.unit, 0)} W ×{' '}
                  {formatDimension(cab.height, specs.unit, 0)} H ×{' '}
                  {formatDimension(cab.depth, specs.unit, 0)} D
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void onDuplicateCabinet(cab)}
                title="Duplicate selected item"
                className="flex h-8 w-8 items-center justify-center rounded border border-zinc-200 text-zinc-600 hover:border-zinc-900 hover:text-zinc-950 dark:border-zinc-700 dark:text-zinc-300"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void onDeleteCabinet(cab)}
                title="Delete selected item (Undo available)"
                className="flex h-8 w-8 items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-900 dark:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </>
        ) : (
          <div className="text-xs font-semibold text-zinc-500">
            Select a cabinet or use the left rail to add one
          </div>
        )}
      </div>

      {/* 4 Calm Progressive-Disclosure Tabs: Edit | Trim & LED | Check | AI Talk */}
      <div className="grid shrink-0 grid-cols-4 border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
        {(
          [
            { id: 'edit', label: 'Edit' },
            { id: 'trim_light', label: 'Trim' },
            { id: 'check', label: 'Check', badge: totalCheckCount },
            { id: 'ai', label: 'AI Talk', isAi: true },
          ] as const
        ).map((t) => {
          const active = inspectorTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                onChangeTab(t.id);
                if (t.id !== 'edit') onClearSelectedPart();
              }}
              className={`relative flex min-h-10 items-center justify-center gap-1 text-[10px] font-bold tracking-wider uppercase transition ${
                active
                  ? 'bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white'
                  : 'isAi' in t
                    ? 'text-sky-700 hover:text-sky-900 dark:text-sky-400'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {'isAi' in t && <Mic className="h-3 w-3 shrink-0" />}
              <span>{t.label}</span>
              {'badge' in t && (
                <span
                  className={`rounded-full px-1 py-0.5 font-mono text-[8px] font-black ${
                    t.badge > 0
                      ? errorIssues.length > 0
                        ? 'bg-rose-600 text-white'
                        : 'bg-amber-500 text-zinc-950'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {t.badge > 0 ? t.badge : '✓'}
                </span>
              )}
              {active && (
                <span
                  className={`absolute right-0 bottom-0 left-0 h-0.5 ${
                    'isAi' in t ? 'bg-sky-600' : 'bg-zinc-950 dark:bg-white'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {inspectorTab === 'ai' ? (
          <StudioAiCopilotPanel
            room={room}
            cabinets={allCabinets}
            specs={specs}
            selectedCabinetId={cab?.id ?? null}
            geminiApiKey={geminiApiKey}
            canUndo={canUndo}
            onUndo={onUndo ?? (async () => {})}
            onPushUndoSnapshot={onPushUndoSnapshot}
            onExecuteCommands={onExecuteAiCommands ?? (async () => [])}
            onOpenApiKeySettings={onOpenApiKeySettings ?? (() => {})}
          />
        ) : selectedPart && inspectorTab === 'edit' ? (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={onClearSelectedPart}
                className="flex items-center gap-1 text-[11px] font-bold text-zinc-700 hover:text-zinc-950 dark:text-zinc-300"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to {selectedPart.cabinetLabel}
              </button>
              <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-400 uppercase">
                Part Cut Spec
              </span>
            </div>

            <div className="border-l-2 border-zinc-900 pl-3 dark:border-white">
              <div className="font-mono text-[11px] font-bold text-zinc-500">
                {selectedPart.cabinetLabel} · {selectedPart.cabinetName}
              </div>
              <div className="text-sm font-bold text-zinc-950 dark:text-white">
                {selectedPart.partName}
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-zinc-200 rounded border border-zinc-200 bg-zinc-50 text-center font-mono dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="p-2">
                <div className="text-[9px] text-zinc-400 uppercase">Len</div>
                <div className="font-bold">{formatDimension(selectedPart.lengthMm, specs.unit)}</div>
              </div>
              <div className="p-2">
                <div className="text-[9px] text-zinc-400 uppercase">Wid</div>
                <div className="font-bold">{formatDimension(selectedPart.widthMm, specs.unit)}</div>
              </div>
              <div className="p-2">
                <div className="text-[9px] text-zinc-400 uppercase">Thk</div>
                <div className="font-bold">
                  {formatDimension(selectedPart.thicknessMm, specs.unit, 2)}
                </div>
              </div>
            </div>

            <div className="divide-y divide-zinc-100 border-t border-b border-zinc-100 dark:divide-zinc-800 dark:border-zinc-800">
              <div className="flex justify-between py-2">
                <span className="text-zinc-500">Material</span>
                <span className="text-right font-medium">{selectedPart.materialLabel}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-zinc-500">Edge Banding</span>
                <span className="font-medium">{selectedPart.edgeBandingText}</span>
              </div>
            </div>

            {selectedPart.millingNotes.length > 0 && (
              <div className="rounded border border-zinc-200 bg-zinc-50 p-2.5 text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                <div className="mb-1 text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                  Shop Milling &amp; Groove Notes
                </div>
                <ul className="list-disc space-y-1 pl-4">
                  {selectedPart.millingNotes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : inspectorTab === 'edit' && selectedWindow ? (
          /* First-Class Window Inspector (Tap any 3D Window -> Edit Position, Size, Sill, Trim, Style, or Delete!) */
          <div className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                  Window Name
                </label>
                <input
                  type="text"
                  value={selectedWindow.win.name}
                  onChange={(e) =>
                    void onUpdateWindow?.(selectedWindow.wall.id, selectedWindow.win.id, {
                      name: e.target.value,
                    })
                  }
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                  Assigned Wall
                </label>
                <select
                  value={selectedWindow.wall.id}
                  onChange={(e) =>
                    void onUpdateWindow?.(
                      selectedWindow.wall.id,
                      selectedWindow.win.id,
                      {},
                      e.target.value,
                    )
                  }
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                >
                  {perimeterWalls.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <DimensionInput
                compact
                label="Distance From Left"
                valueMm={selectedWindow.win.xMm}
                unit={specs.unit}
                stepMm={25.4}
                minMm={0}
                maxMm={selectedWindow.wall.lengthMm}
                onChangeMm={(v) =>
                  void onUpdateWindow?.(selectedWindow.wall.id, selectedWindow.win.id, { xMm: v })
                }
              />
              <DimensionInput
                compact
                label="Window Width"
                valueMm={selectedWindow.win.widthMm}
                unit={specs.unit}
                stepMm={25.4}
                minMm={450}
                maxMm={3000}
                onChangeMm={(v) =>
                  void onUpdateWindow?.(selectedWindow.wall.id, selectedWindow.win.id, {
                    widthMm: v,
                  })
                }
              />
              <DimensionInput
                compact
                label="Window Height"
                valueMm={selectedWindow.win.heightMm}
                unit={specs.unit}
                stepMm={25.4}
                minMm={450}
                maxMm={2200}
                onChangeMm={(v) =>
                  void onUpdateWindow?.(selectedWindow.wall.id, selectedWindow.win.id, {
                    heightMm: v,
                  })
                }
              />
              <DimensionInput
                compact
                label="Sill Height (Floor)"
                valueMm={selectedWindow.win.sillElevationMm}
                unit={specs.unit}
                stepMm={25.4}
                minMm={600}
                maxMm={1800}
                onChangeMm={(v) =>
                  void onUpdateWindow?.(selectedWindow.wall.id, selectedWindow.win.id, {
                    sillElevationMm: v,
                  })
                }
              />
              <DimensionInput
                compact
                label="Casing Trim Width"
                valueMm={selectedWindow.win.casingWidthMm}
                unit={specs.unit}
                stepMm={6.35}
                minMm={0}
                maxMm={160}
                onChangeMm={(v) =>
                  void onUpdateWindow?.(selectedWindow.wall.id, selectedWindow.win.id, {
                    casingWidthMm: v,
                  })
                }
              />
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                  Sash Style
                </label>
                <select
                  value={selectedWindow.win.style}
                  onChange={(e) =>
                    void onUpdateWindow?.(selectedWindow.wall.id, selectedWindow.win.id, {
                      style: e.target.value as WindowStyle,
                    })
                  }
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="casement_pair">Casement Pair</option>
                  <option value="double_hung">Double-Hung</option>
                  <option value="picture">Picture Window</option>
                </select>
              </div>
            </div>

            <div className="rounded border border-sky-200 bg-sky-50/70 p-2.5 text-[11px] text-sky-950 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
              Sill sits{' '}
              <strong>
                {formatDimension(Math.max(0, selectedWindow.win.sillElevationMm - 914), specs.unit, 1)}
              </strong>{' '}
              above a standard 36&quot; countertop. Upper cabinets &amp; shelves automatically stay
              clear of the {formatDimension(selectedWindow.win.casingWidthMm, specs.unit, 1)} trim
              casing.
            </div>

            <button
              type="button"
              onClick={() => void onDeleteWindow?.(selectedWindow.wall.id, selectedWindow.win)}
              className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded border border-rose-300 bg-rose-50 text-xs font-bold text-rose-700 hover:bg-rose-600 hover:text-white dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove Window
            </button>
          </div>
        ) : inspectorTab === 'edit' ? (
          cab ? (
            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                    Cabinet Name
                  </label>
                  <input
                    type="text"
                    value={cab.name}
                    onChange={(e) =>
                      void onUpdateCabinet(
                        { name: e.target.value },
                        { allowDirectX: true, undoLabel: `Rename ${cab.label}` },
                      )
                    }
                    className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                    Assigned Wall
                  </label>
                  <select
                    value={cab.wallId ?? walls[0].id}
                    onChange={(e) => void onMoveToWall(e.target.value)}
                    className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  >
                    {walls.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <DimensionInput
                  compact
                  label="From Left"
                  valueMm={Math.round(cab.position?.x ?? 0)}
                  unit={specs.unit}
                  stepMm={specs.unit === 'in' ? 25.4 : 25}
                  minMm={0}
                  maxMm={Math.round(getWallTrackLengthMm(activeCabinetWall))}
                  onChangeMm={(v) =>
                    void onUpdateCabinet(
                      { position: { ...cab.position, x: Math.round(v) } },
                      { undoLabel: `Move ${cab.name}` },
                    )
                  }
                />
                <DimensionInput
                  compact
                  label="Width"
                  valueMm={Math.round(cab.width)}
                  unit={specs.unit}
                  stepMm={specs.unit === 'in' ? 25.4 : 25}
                  minMm={200}
                  maxMm={2400}
                  onChangeMm={(v) =>
                    void onUpdateCabinet(
                      { width: Math.round(v) },
                      { undoLabel: `Resize ${cab.name} width` },
                    )
                  }
                />
                <DimensionInput
                  compact
                  label={
                    cab.type === 'floating_shelf'
                      ? 'Thickness'
                      : cab.type === 'wall' || cab.type === 'range_hood'
                        ? 'Box Height'
                        : 'Total H (Box+TK)'
                  }
                  valueMm={Math.round(cab.height)}
                  unit={specs.unit}
                  stepMm={cab.type === 'floating_shelf' ? 5 : 32}
                  minMm={cab.type === 'floating_shelf' ? 32 : 300}
                  maxMm={2600}
                  onChangeMm={(v) => {
                    const wholeH = Math.round(v);
                    void onUpdateCabinet(
                      cab.type === 'floating_shelf' && cab.floatingShelfConfig
                        ? {
                            height: wholeH,
                            floatingShelfConfig: {
                              ...cab.floatingShelfConfig,
                              shelfThicknessMm: wholeH,
                            },
                          }
                        : { height: wholeH },
                      { allowDirectX: true, undoLabel: `Resize ${cab.name} height` },
                    );
                  }}
                />
                <DimensionInput
                  compact
                  label="Depth"
                  valueMm={Math.round(cab.depth)}
                  unit={specs.unit}
                  stepMm={specs.unit === 'in' ? 25.4 : 25}
                  minMm={150}
                  maxMm={900}
                  onChangeMm={(v) =>
                    void onUpdateCabinet(
                      { depth: Math.round(v) },
                      { allowDirectX: true, undoLabel: `Resize ${cab.name} depth` },
                    )
                  }
                />
              </div>
              {cab.type !== 'wall' &&
                cab.type !== 'floating_shelf' &&
                cab.type !== 'range_hood' && (
                  <div className="flex flex-wrap items-center justify-between gap-1 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-[10px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300">
                    <span>
                      Carcass Box:{' '}
                      <strong className="text-zinc-950 dark:text-white">
                        {formatDimension(Math.max(100, cab.height - specs.toeKickHeight), specs.unit, 0)}
                      </strong>
                    </span>
                    <span>
                      +{' '}
                      {specs.toeKickStyle === 'axilo_legs'
                        ? 'AXILO Feet'
                        : specs.toeKickStyle === 'separate_ladder'
                          ? 'Separate Ladder'
                          : 'Notched TK'}{' '}
                      <strong className="text-amber-700 dark:text-amber-400">
                        {formatDimension(specs.toeKickHeight, specs.unit, 0)}
                      </strong>
                    </span>
                  </div>
                )}

              {/* Clean 1-Row Nudge Bar (whole-mm 25mm in Metric, 1" in Imperial!) */}
              {(() => {
                const nudgeStep = specs.unit === 'in' ? 25 : 25;
                const nudgeLabel = specs.unit === 'in' ? '1"' : '25mm';
                return (
                  <div className="grid grid-cols-4 gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateCabinet(
                          { position: { ...cab.position, x: 0 } },
                          { undoLabel: `Snap ${cab.name} flush left` },
                        )
                      }
                      className="h-8 rounded border border-zinc-300 bg-white text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      ⇤ Left
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateCabinet(
                          {
                            position: {
                              ...cab.position,
                              x: Math.max(0, Math.round((cab.position?.x ?? 0) - nudgeStep)),
                            },
                          },
                          { undoLabel: `Nudge ${cab.name} left` },
                        )
                      }
                      className="h-8 rounded border border-zinc-300 bg-white font-mono text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      ← {nudgeLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateCabinet(
                          {
                            position: {
                              ...cab.position,
                              x: Math.round((cab.position?.x ?? 0) + nudgeStep),
                            },
                          },
                          { undoLabel: `Nudge ${cab.name} right` },
                        )
                      }
                      className="h-8 rounded border border-zinc-300 bg-white font-mono text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      {nudgeLabel} →
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateCabinet(
                          {
                            position: {
                              ...cab.position,
                              x: Math.max(
                                0,
                                Math.round(
                                  getWallTrackLengthMm(activeCabinetWall) -
                                    getCabinetTotalWidthMm(cab),
                                ),
                              ),
                            },
                          },
                          { undoLabel: `Snap ${cab.name} flush right` },
                        )
                      }
                      className="h-8 rounded border border-zinc-300 bg-white text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      Right ⇥
                    </button>
                  </div>
                );
              })()}

              {/* Compact Freestanding Island Orientation Bar — ONLY on Islands! */}
              {isIslandCab && cab.type !== 'floating_shelf' && (() => {
                const rotDeg = getNormalizedRotationDeg(cab);
                const setRot = (nextDeg: 0 | 90 | 180 | 270) =>
                  void onUpdateCabinet(
                    { position: { ...cab.position, rotationY: nextDeg } },
                    { undoLabel: `Rotate ${cab.name} to ${nextDeg}°` },
                  );
                return (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/40 px-2.5 py-2 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                    <div>
                      <div className="text-[10px] font-bold text-emerald-900 dark:text-emerald-300">
                        Island Facing ({rotDeg}°)
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {rotDeg === 180 ? 'Faces kitchen aisle' : rotDeg === 0 ? 'Faces room' : 'End-cap'}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setRot(((rotDeg + 180) % 360) as 0 | 90 | 180 | 270)}
                        className="flex h-8 items-center gap-1 rounded border border-zinc-300 bg-white px-2.5 text-[10px] font-bold text-zinc-800 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        <FlipHorizontal2 className="h-3 w-3" />
                        Flip 180°
                      </button>
                      <button
                        type="button"
                        onClick={() => setRot(((rotDeg + 90) % 360) as 0 | 90 | 180 | 270)}
                        className="flex h-8 items-center gap-1 rounded border border-zinc-300 bg-white px-2 text-[10px] font-bold text-zinc-800 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        <RotateCw className="h-3 w-3" />
                        90°
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Collapsible Kitchen Sink & Countertop Cutout Card (Sink Bases Only) */}
              {cab.type === 'sink_base' && (() => {
                const maxSinkW = Math.max(
                  380,
                  Math.round(cab.width - 2 * specs.carcassThickness - 32),
                );
                const curSink: SinkConfig = cab.sinkConfig ?? {
                  enabled: false,
                  style: 'undermount_single',
                  finish: 'stainless',
                  widthMm: Math.min(maxSinkW, cab.width >= 860 ? 762 : 610),
                  depthMm: 457,
                  bowlDepthMm: 229,
                  faucetFinish: 'brushed_nickel',
                };
                const updateSink = (patch: Partial<SinkConfig>, label = 'Update sink') =>
                  void onUpdateCabinet(
                    { sinkConfig: { ...curSink, ...patch } },
                    { allowDirectX: true, undoLabel: `${label} on ${cab.name}` },
                  );

                return (
                  <details
                    open={curSink.enabled}
                    className="rounded-lg border border-sky-200 bg-sky-50/40 dark:border-sky-900/60 dark:bg-sky-950/20"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[11px] font-bold text-sky-950 dark:text-sky-200">
                      <span>
                        Sink &amp; Cutout ·{' '}
                        <span className="font-normal opacity-80">
                          {curSink.enabled
                            ? `${curSink.style === 'apron_farmhouse' ? 'Farmhouse' : curSink.style === 'undermount_double' ? 'Double' : 'Undermount'} · ${formatDimension(curSink.widthMm, specs.unit, 0)}`
                            : 'Off'}
                        </span>
                      </span>
                      <span className="text-[10px] opacity-60">▾</span>
                    </summary>
                    <div className="space-y-2 border-t border-sky-200/70 p-2.5 dark:border-sky-900/50">
                      <label className="flex cursor-pointer items-center justify-between">
                        <span className="text-[11px] font-semibold">Show Sink &amp; Cutout</span>
                        <input
                          type="checkbox"
                          checked={curSink.enabled}
                          onChange={(e) =>
                            updateSink(
                              { enabled: e.target.checked },
                              e.target.checked ? 'Add sink' : 'Remove sink',
                            )
                          }
                          className="h-4 w-4 accent-sky-600"
                        />
                      </label>

                      {curSink.enabled && (
                        <>
                          <div className="grid grid-cols-2 gap-1">
                            {(
                              [
                                ['undermount_single', 'Single Undermount'],
                                ['undermount_double', '50/50 Double'],
                                ['apron_farmhouse', 'Farmhouse Apron'],
                                ['prep_bar', 'Prep / Bar'],
                              ] as [SinkStyle, string][]
                            ).map(([sid, lbl]) => (
                              <button
                                key={sid}
                                type="button"
                                onClick={() =>
                                  updateSink(
                                    {
                                      style: sid,
                                      widthMm:
                                        sid === 'prep_bar'
                                          ? Math.min(maxSinkW, 457)
                                          : curSink.widthMm,
                                    },
                                    `Sink style: ${lbl}`,
                                  )
                                }
                                className={`h-7 rounded border text-[10px] font-bold ${
                                  curSink.style === sid
                                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                    : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-4 gap-1">
                            {[
                              { label: '18"', mm: 457 },
                              { label: '24"', mm: 610 },
                              { label: '30"', mm: 762 },
                              { label: '33"', mm: 838 },
                            ].map((opt) => {
                              const disabled = opt.mm > maxSinkW + 10;
                              const active = Math.abs(curSink.widthMm - opt.mm) <= 15;
                              return (
                                <button
                                  key={opt.label}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() =>
                                    updateSink({ widthMm: Math.min(maxSinkW, opt.mm) }, `Sink ${opt.label}`)
                                  }
                                  className={`h-7 rounded border font-mono text-[10px] font-bold ${
                                    active
                                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                      : disabled
                                        ? 'cursor-not-allowed border-zinc-200 bg-zinc-100 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-950'
                                        : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              aria-label="Sink Finish"
                              value={curSink.finish}
                              onChange={(e) =>
                                updateSink({ finish: e.target.value as SinkFinish }, 'Sink finish')
                              }
                              className="h-8 w-full rounded border border-zinc-300 bg-white px-1.5 text-[10px] font-semibold dark:border-zinc-700 dark:bg-zinc-900"
                            >
                              <option value="stainless">Stainless Sink</option>
                              <option value="white_fireclay">White Fireclay</option>
                              <option value="matte_black">Matte Black</option>
                            </select>
                            <select
                              aria-label="Faucet Finish"
                              value={curSink.faucetFinish ?? 'brushed_nickel'}
                              onChange={(e) =>
                                updateSink(
                                  { faucetFinish: e.target.value as FaucetFinish },
                                  'Faucet finish',
                                )
                              }
                              className="h-8 w-full rounded border border-zinc-300 bg-white px-1.5 text-[10px] font-semibold dark:border-zinc-700 dark:bg-zinc-900"
                            >
                              <option value="brushed_nickel">Nickel Faucet</option>
                              <option value="matte_black">Black Faucet</option>
                              <option value="brushed_brass">Brass Faucet</option>
                              <option value="chrome">Chrome Faucet</option>
                            </select>
                          </div>
                        </>
                      )}
                    </div>
                  </details>
                );
              })()}

              {/* Unit-Specific Doors & Interior Shelves (ONLY for Tall Pantry, Base Door, Wall Upper, Sink Base & Appliance Housing!) */}
              {(cab.type === 'tall' ||
                cab.type === 'base_door' ||
                cab.type === 'wall' ||
                cab.type === 'sink_base' ||
                cab.type === 'appliance_cabinet') && (() => {
                const maxShelves = cab.type === 'tall' ? 6 : cab.type === 'wall' ? 4 : 2;
                const curDoors = cab.doorConfig.count;
                const curSwing = cab.doorConfig.swing ?? (curDoors === 2 ? 'pair' : 'left');
                return (
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                        {cab.type === 'tall' ? 'Pantry Doors & Shelves' : 'Doors & Interior Shelves'}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {curDoors === 0 ? 'Open' : curDoors === 1 ? `1 Door (${curSwing})` : '2 Doors (Pair)'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          [0, 'No Doors (Open)'],
                          [1, '1 Door'],
                          [2, '2 Doors (Pair)'],
                        ] as const
                      ).map(([cnt, lbl]) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() =>
                            void onUpdateCabinet(
                              {
                                doorConfig: {
                                  ...cab.doorConfig,
                                  count: cnt,
                                  swing: cnt === 2 ? 'pair' : cnt === 1 ? (curSwing === 'right' ? 'right' : 'left') : undefined,
                                },
                              },
                              { allowDirectX: true, undoLabel: `Set ${cab.name} to ${lbl}` },
                            )
                          }
                          className={`h-7 rounded border text-[10px] font-bold transition ${
                            curDoors === cnt
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {curDoors === 1 && (
                      <div className="grid grid-cols-2 gap-1">
                        {(['left', 'right'] as const).map((sw) => (
                          <button
                            key={sw}
                            type="button"
                            onClick={() =>
                              void onUpdateCabinet(
                                { doorConfig: { ...cab.doorConfig, swing: sw } },
                                { allowDirectX: true, undoLabel: `Hinge ${cab.name} ${sw}` },
                              )
                            }
                            className={`h-7 rounded border text-[10px] font-bold ${
                              curSwing === sw
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                            }`}
                          >
                            Hinge {sw === 'left' ? 'Left' : 'Right'}
                          </button>
                        ))}
                      </div>
                    )}

                    {cab.type !== 'sink_base' && (
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                          Adjustable Shelves
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              void onUpdateCabinet(
                                { shelfCount: Math.max(0, cab.shelfCount - 1) },
                                { allowDirectX: true, undoLabel: `Remove shelf from ${cab.name}` },
                              )
                            }
                            className="h-7 w-7 rounded border border-zinc-300 bg-white font-mono text-xs font-bold dark:border-zinc-700 dark:bg-zinc-900"
                          >
                            −
                          </button>
                          <span className="w-6 text-center font-mono text-xs font-bold">
                            {cab.shelfCount}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void onUpdateCabinet(
                                { shelfCount: Math.min(maxShelves, cab.shelfCount + 1) },
                                { allowDirectX: true, undoLabel: `Add shelf to ${cab.name}` },
                              )
                            }
                            className="h-7 w-7 rounded border border-zinc-300 bg-white font-mono text-xs font-bold dark:border-zinc-700 dark:bg-zinc-900"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Unit-Specific Range Vent Hood Configurator (ONLY for Range Hoods!) */}
              {cab.type === 'range_hood' && (() => {
                const hCfg = cab.rangeHoodConfig ?? {
                  style: 'custom_wood_shaker' as RangeHoodStyle,
                  finish: 'matching_cabinet' as const,
                  chimneyToCeiling: true,
                  insertCfm: 600,
                };
                const cookOnWall = allCabinets.find(
                  (c) =>
                    (c.wallId ?? walls[0].id) === (cab.wallId ?? walls[0].id) &&
                    (c.type === 'induction_cooktop_base' ||
                      c.undercounterConfig?.applianceCategory === 'range'),
                );
                return (
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                      Vent Hood Style &amp; Alignment
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['custom_wood_shaker', 'Plaster + Beam'],
                          ['stainless_chimney', 'SS Chimney'],
                          ['under_cabinet_insert', 'Under-Cab'],
                        ] as [RangeHoodStyle, string][]
                      ).map(([sid, lbl]) => (
                        <button
                          key={sid}
                          type="button"
                          onClick={() =>
                            void onUpdateCabinet(
                              {
                                rangeHoodConfig: {
                                  ...hCfg,
                                  style: sid,
                                  finish: sid === 'custom_wood_shaker' ? 'plaster_warm' : 'stainless',
                                },
                              },
                              { allowDirectX: true, undoLabel: `Hood style: ${lbl}` },
                            )
                          }
                          className={`h-7 rounded border text-[10px] font-bold ${
                            hCfg.style === sid
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    {hCfg.style === 'custom_wood_shaker' ? (
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            ['plaster_warm', 'Warm Plaster Upper'],
                            ['stainless', 'Match Cabinets Upper'],
                          ] as const
                        ).map(([fin, lbl]) => (
                          <button
                            key={fin}
                            type="button"
                            onClick={() =>
                              void onUpdateCabinet(
                                { rangeHoodConfig: { ...hCfg, finish: fin } },
                                { allowDirectX: true, undoLabel: `Hood upper: ${lbl}` },
                              )
                            }
                            className={`h-7 rounded border text-[10px] font-bold ${
                              (hCfg.finish === 'stainless' ? 'stainless' : 'plaster_warm') === fin
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1">
                        {(['stainless', 'matte_black'] as const).map((fin) => (
                          <button
                            key={fin}
                            type="button"
                            onClick={() =>
                              void onUpdateCabinet(
                                { rangeHoodConfig: { ...hCfg, finish: fin } },
                                { allowDirectX: true, undoLabel: `Hood finish: ${fin}` },
                              )
                            }
                            className={`h-7 rounded border text-[10px] font-bold ${
                              (hCfg.finish ?? 'stainless') === fin
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                            }`}
                          >
                            {fin === 'stainless' ? 'Brushed Stainless' : 'Matte Black'}
                          </button>
                        ))}
                      </div>
                    )}
                    {cookOnWall && (
                      <button
                        type="button"
                        onClick={() => {
                          const cookCenter =
                            (cookOnWall.position?.x ?? 0) + getCabinetTotalWidthMm(cookOnWall) / 2;
                          const centeredX = Math.max(0, Math.round(cookCenter - cab.width / 2));
                          void onUpdateCabinet(
                            { position: { ...cab.position, x: centeredX, y: 1676 } },
                            { allowDirectX: true, undoLabel: `Center ${cab.name} over ${cookOnWall.name}` },
                          );
                        }}
                        className="flex h-8 w-full items-center justify-center rounded bg-zinc-900 px-2.5 text-[10px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                      >
                        Center Over {cookOnWall.name} (30&quot; NKBA Gap)
                      </button>
                    )}
                  </div>
                );
              })()}

              {/* Unit-Specific Induction Cooktop Controls (ONLY for Induction Cooktop Bases!) */}
              {cab.type === 'induction_cooktop_base' && (() => {
                const iCfg = cab.inductionConfig ?? {
                  topZoneType: 'false_front' as const,
                  airflowClearanceHeight: 140,
                  burnerCount: (cab.width >= 850 ? 5 : 4) as 4 | 5,
                };
                return (
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                      Induction Cooktop Surface &amp; Airflow
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {([4, 5] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() =>
                            void onUpdateCabinet(
                              { inductionConfig: { ...iCfg, burnerCount: cnt } },
                              { allowDirectX: true, undoLabel: `Set ${cnt}-zone induction` },
                            )
                          }
                          className={`h-7 rounded border text-[10px] font-bold ${
                            (iCfg.burnerCount ?? (cab.width >= 850 ? 5 : 4)) === cnt
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                          }`}
                        >
                          {cnt}-Zone Glass ({cnt === 5 ? '36"' : '30"'})
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['false_front', 'Top False Front'],
                          ['shallow_drawer', 'Shallow Utensil Drawer'],
                        ] as const
                      ).map(([zt, lbl]) => (
                        <button
                          key={zt}
                          type="button"
                          onClick={() =>
                            void onUpdateCabinet(
                              { inductionConfig: { ...iCfg, topZoneType: zt } },
                              { allowDirectX: true, undoLabel: `Induction top: ${lbl}` },
                            )
                          }
                          className={`h-7 rounded border text-[10px] font-bold ${
                            iCfg.topZoneType === zt
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Unit-Specific Floating Shelf & 90° L-Corner Shelf Controls (ONLY for Floating Shelves!) */}
              {cab.type === 'floating_shelf' && (() => {
                const fCfg = cab.floatingShelfConfig ?? {
                  construction: 'torsion_box' as const,
                  bracketType: 'hidden_steel_rods' as const,
                  shelfThicknessMm: cab.height || 50,
                  lightingZone: 'none' as const,
                  shape: 'straight' as const,
                  returnLegLengthMm: 610,
                  cornerSide: 'right' as const,
                };
                const isCorner = fCfg.shape === 'l_corner';
                return (
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                        Floating Shelf Shape
                      </span>
                      <span className="text-[10px] text-zinc-500">Drag across walls in 3D</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['straight', 'Straight Shelf'],
                          ['l_corner', '90° L-Corner Shelf'],
                        ] as const
                      ).map(([sh, lbl]) => (
                        <button
                          key={sh}
                          type="button"
                          onClick={() =>
                            void onUpdateCabinet(
                              {
                                floatingShelfConfig: {
                                  ...fCfg,
                                  shape: sh,
                                  returnLegLengthMm: fCfg.returnLegLengthMm ?? 610,
                                  cornerSide: fCfg.cornerSide ?? 'right',
                                },
                              },
                              { allowDirectX: true, undoLabel: `Shelf shape: ${lbl}` },
                            )
                          }
                          className={`h-7 rounded border text-[10px] font-bold ${
                            (fCfg.shape ?? 'straight') === sh
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    {isCorner && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <DimensionInput
                          compact
                          label="Return Leg Length"
                          valueMm={Math.round(fCfg.returnLegLengthMm ?? 610)}
                          unit={specs.unit}
                          stepMm={25}
                          minMm={250}
                          maxMm={1800}
                          onChangeMm={(v) =>
                            void onUpdateCabinet(
                              {
                                floatingShelfConfig: {
                                  ...fCfg,
                                  shape: 'l_corner',
                                  returnLegLengthMm: Math.round(v),
                                },
                              },
                              { allowDirectX: true, undoLabel: 'Resize corner shelf leg' },
                            )
                          }
                        />
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                            90° Turn Side
                          </label>
                          <div className="grid grid-cols-2 gap-1">
                            {(['left', 'right'] as const).map((cs) => (
                              <button
                                key={cs}
                                type="button"
                                onClick={() =>
                                  void onUpdateCabinet(
                                    {
                                      floatingShelfConfig: {
                                        ...fCfg,
                                        shape: 'l_corner',
                                        cornerSide: cs,
                                      },
                                    },
                                    { allowDirectX: true, undoLabel: `Corner turn ${cs}` },
                                  )
                                }
                                className={`h-9 rounded border text-[10px] font-bold uppercase ${
                                  (fCfg.cornerSide ?? 'right') === cs
                                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                    : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                                }`}
                              >
                                {cs}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Wall Upper / Floating Shelf / Range Hood Vertical Elevation (Whole-mm!) */}
              {(cab.type === 'wall' ||
                cab.type === 'floating_shelf' ||
                cab.type === 'range_hood') && (() => {
                const defaultElev =
                  cab.type === 'range_hood' ? 1676 : DEFAULT_WALL_CABINET_ELEVATION_MM;
                const mountY = Math.round(
                  cab.position?.y > 0 ? cab.position.y : defaultElev,
                );
                const counterGapMm = Math.max(0, Math.round(mountY - 914));
                const vStep = 25;
                const vLbl = specs.unit === 'in' ? '1"' : '25mm';
                const setY = (nextY: number, lbl: string) =>
                  void onUpdateCabinet(
                    {
                      position: {
                        ...cab.position,
                        y: Math.max(1016, Math.min(2500, Math.round(nextY))),
                      },
                    },
                    { allowDirectX: true, undoLabel: lbl },
                  );
                const stdSnapMm = cab.type === 'range_hood' ? 1676 : 1372;
                const stdSnapLbl = cab.type === 'range_hood' ? '66" Hood' : '54" Std';
                return (
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <DimensionInput
                      compact
                      label="Height Off Floor (Up / Down)"
                      valueMm={mountY}
                      unit={specs.unit}
                      stepMm={specs.unit === 'in' ? 25.4 : 25}
                      minMm={1016}
                      maxMm={2500}
                      onChangeMm={(v) => setY(v, `Move ${cab.name} vertically`)}
                    />
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => setY(mountY - vStep, `Lower ${cab.name}`)}
                        className="h-7 rounded border border-zinc-300 bg-white font-mono text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                      >
                        ↓ {vLbl}
                      </button>
                      <button
                        type="button"
                        onClick={() => setY(mountY + vStep, `Raise ${cab.name}`)}
                        className="h-7 rounded border border-zinc-300 bg-white font-mono text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                      >
                        ↑ {vLbl}
                      </button>
                      <button
                        type="button"
                        onClick={() => setY(stdSnapMm, `Snap ${cab.name} to ${stdSnapLbl}`)}
                        className={`h-7 rounded border text-[10px] font-bold ${
                          Math.abs(mountY - stdSnapMm) <= 10
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                        }`}
                      >
                        {stdSnapLbl}
                      </button>
                    </div>
                    {mountY < 2000 && (
                      <div className="text-[10px] text-zinc-500">
                        {cab.type === 'range_hood' ? 'Above cooktop:' : 'Backsplash gap:'}{' '}
                        <strong className="font-mono">
                          {formatDimension(counterGapMm, specs.unit, 0)}
                        </strong>
                        {cab.type === 'range_hood'
                          ? counterGapMm >= 750 && counterGapMm <= 920
                            ? ' (NKBA 30"–36" ✓)'
                            : ''
                          : counterGapMm >= 445 && counterGapMm <= 470
                            ? ' (18" Std ✓)'
                            : ''}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Collapsible Island Alleyway & Paneling Card (Islands Only) */}
              {isIslandCab && (() => {
                const curAisle = Math.round(activeCabinetWall.islandAisleMm ?? DEFAULT_ISLAND_AISLE_MM);
                return (
                  <details className="rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
                    <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
                      <span>
                        Island Alleyway &amp; Wrap ·{' '}
                        <span className="font-mono font-normal text-zinc-500">
                          {formatDimension(curAisle, specs.unit, 0)}
                        </span>
                      </span>
                      <span className="text-[10px] opacity-60">▾</span>
                    </summary>
                    <div className="space-y-2 border-t border-zinc-200 p-2.5 dark:border-zinc-800">
                      <DimensionInput
                        compact
                        label="Clear Walkway"
                        valueMm={curAisle}
                        unit={specs.unit}
                        stepMm={25}
                        minMm={MIN_ISLAND_AISLE_MM}
                        maxMm={MAX_ISLAND_AISLE_MM}
                        onChangeMm={(v) => void onUpdateIslandAisleMm(activeCabinetWall.id, Math.round(v))}
                      />
                      <div className="grid grid-cols-5 gap-1">
                        {NKBA_AISLE_PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => void onUpdateIslandAisleMm(activeCabinetWall.id, p.mm)}
                            className={`min-h-7 rounded border font-mono text-[10px] font-bold ${
                              Math.abs(curAisle - p.mm) <= 8
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenRoomDimensions('island')}
                        className="flex min-h-8 w-full items-center justify-center gap-1.5 rounded bg-zinc-900 px-2.5 text-[10px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                      >
                        <Sparkles className="h-3 w-3" />
                        Style Island Paneling &amp; 12&quot; Overhang
                      </button>
                    </div>
                  </details>
                );
              })()}

              {/* Panel-Ready Toggle (Appliances Only) */}
              {(cab.type === 'undercounter_appliance_opening' ||
                cab.type === 'appliance_cabinet') && (() => {
                const isOpening = cab.type === 'undercounter_appliance_opening';
                const isPaneled = isOpening
                  ? Boolean(cab.undercounterConfig?.panelReady)
                  : Boolean(cab.applianceConfig?.panelReady);
                const curLayout: AppliancePanelLayout =
                  (isOpening
                    ? cab.undercounterConfig?.panelLayout
                    : cab.applianceConfig?.panelLayout) ?? 'single';

                return (
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span className="text-[11px] font-bold">Panel-Ready Custom Front</span>
                      <input
                        type="checkbox"
                        checked={isPaneled}
                        onChange={(e) => {
                          if (isOpening && cab.undercounterConfig) {
                            void onUpdateCabinet(
                              {
                                undercounterConfig: {
                                  ...cab.undercounterConfig,
                                  panelReady: e.target.checked,
                                },
                              },
                              { allowDirectX: true, undoLabel: `Toggle panel-ready on ${cab.name}` },
                            );
                          } else if (cab.applianceConfig) {
                            void onUpdateCabinet(
                              {
                                applianceConfig: {
                                  ...cab.applianceConfig,
                                  panelReady: e.target.checked,
                                },
                              },
                              { allowDirectX: true, undoLabel: `Toggle panel-ready on ${cab.name}` },
                            );
                          }
                        }}
                        className="h-4 w-4 accent-emerald-600"
                      />
                    </label>
                    {isOpening && isPaneled && cab.undercounterConfig && (
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            ['single', 'Single Panel'],
                            ['french_door', 'French Door'],
                            ['bottom_freezer', 'Top + Freezer'],
                            ['drawer_split', '2-Drawer'],
                          ] as const
                        ).map(([lid, lbl]) => (
                          <button
                            key={lid}
                            type="button"
                            onClick={() =>
                              void onUpdateCabinet(
                                {
                                  undercounterConfig: {
                                    ...cab.undercounterConfig!,
                                    panelReady: true,
                                    panelLayout: lid,
                                  },
                                },
                                { allowDirectX: true, undoLabel: `Change ${cab.name} panel layout` },
                              )
                            }
                            className={`h-7 rounded border text-[10px] font-bold ${
                              curLayout === lid
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Crown Molding Yes / No Toggle (All Tall Pantries, Tall Appliance Towers & Wall Uppers) */}
              {!isIslandCab && isCrownEligibleCabinet(cab) && (() => {
                const effCrown = getCabinetEffectiveCrown(cab, specs);
                const isTallGroup =
                  cab.type === 'tall' ||
                  (cab.type === 'appliance_cabinet' && cab.height > 1100);
                const crownStyleLabel =
                  CROWN_MOLDING_OPTIONS.find((o) => o.id === effCrown.style)?.shortLabel ??
                  'Shaker Fascia';
                const peerCount = allCabinets.filter((c) => {
                  const w = walls.find((wl) => wl.id === (c.wallId ?? walls[0]?.id));
                  if (w && isIslandWall(w)) return false;
                  return isTallGroup
                    ? c.type === 'tall' || (c.type === 'appliance_cabinet' && c.height > 1100)
                    : c.type === 'wall';
                }).length;

                return (
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-bold text-zinc-900 dark:text-white">
                          Crown Molding
                        </span>
                        <span className="rounded bg-zinc-200/80 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                          {effCrown.enabled
                            ? `${crownStyleLabel} · ${formatDimension(effCrown.heightMm, specs.unit, 0)}`
                            : 'Off'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenRoomDimensions('walls')}
                        className="text-[10px] font-semibold text-zinc-500 underline hover:text-zinc-900 dark:hover:text-white"
                      >
                        Style
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateCabinet(
                            { crownMolding: true },
                            { allowDirectX: true, undoLabel: `Turn ON crown on ${cab.name}` },
                          )
                        }
                        className={`min-h-10 rounded border text-[11px] font-bold transition ${
                          effCrown.enabled
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                        }`}
                      >
                        Yes · Crown On
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateCabinet(
                            { crownMolding: false },
                            { allowDirectX: true, undoLabel: `Turn OFF crown on ${cab.name}` },
                          )
                        }
                        className={`min-h-10 rounded border text-[11px] font-bold transition ${
                          !effCrown.enabled
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                        }`}
                      >
                        No · No Crown
                      </button>
                    </div>
                    {onBulkUpdateCrown && peerCount > 1 && (
                      <div className="flex items-center justify-between gap-2 border-t border-zinc-200 pt-2 dark:border-zinc-800">
                        <span className="text-[10px] font-medium text-zinc-500">
                          All {peerCount} {isTallGroup ? 'tall cabinets' : 'wall uppers'}:
                        </span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              void onBulkUpdateCrown(isTallGroup ? 'tall' : 'wall', true)
                            }
                            className="min-h-7 rounded border border-zinc-300 bg-white px-2 text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                          >
                            All Yes
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void onBulkUpdateCrown(isTallGroup ? 'tall' : 'wall', false)
                            }
                            className="min-h-7 rounded border border-zinc-300 bg-white px-2 text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                          >
                            All No
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Collapsible Construction & Ceiling Options (Keeps Edit Panel Ultra-Clean!) */}
              {cab.type !== 'undercounter_appliance_opening' &&
                cab.type !== 'floating_shelf' && (
                  <details className="rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
                    <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[11px] font-bold text-zinc-700 dark:text-zinc-300">
                      <span>
                        Joinery &amp; Ceiling ·{' '}
                        <span className="font-normal text-zinc-500">
                          {JOINERY_OPTIONS.find((j) => j.id === cab.joineryMethod)?.shortLabel ??
                            'Screws/Staples'}
                        </span>
                      </span>
                      <span className="text-[10px] opacity-60">▾</span>
                    </summary>
                    <div className="space-y-2.5 border-t border-zinc-200 p-2.5 dark:border-zinc-800">
                      <div className="grid grid-cols-3 gap-1">
                        {JOINERY_OPTIONS.map((opt) => {
                          const active = cab.joineryMethod === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                void onUpdateCabinet(
                                  { joineryMethod: opt.id },
                                  { allowDirectX: true, undoLabel: `Change ${cab.name} joinery` },
                                )
                              }
                              className={`min-h-8 rounded border px-1.5 text-[10px] font-bold transition ${
                                active
                                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                  : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                              }`}
                            >
                              {opt.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                      {!isIslandCab &&
                        (cab.type === 'wall' ||
                          cab.type === 'tall' ||
                          cab.type === 'appliance_cabinet') && (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => void onExtendToCeiling(cab)}
                              className="flex min-h-8 flex-1 items-center justify-center gap-1 rounded border border-zinc-900 bg-white px-2 text-[10px] font-bold text-zinc-900 hover:bg-zinc-900 hover:text-white dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                            >
                              <ArrowUpToLine className="h-3.5 w-3.5" />
                              Extend to Ceiling
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenRoomDimensions('walls')}
                              className="min-h-8 rounded border border-zinc-300 bg-white px-2.5 text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                            >
                              Crown
                            </button>
                          </div>
                        )}
                    </div>
                  </details>
                )}
            </div>
          ) : (
            <p className="text-xs text-zinc-400">Tap any cabinet in 3D or add one from the left bar.</p>
          )
        ) : inspectorTab === 'trim_light' ? (
          cab ? (
            <div className="space-y-4 text-xs">
              {/* Section 1: Fillers, Scribe Strips & End Panels */}
              {cab.type !== 'floating_shelf' && (
                <div className="space-y-2.5 rounded border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                      {isIslandCab ? 'Island Ends & Back Paneling' : 'Wall Scribes & End Panels'}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      Span {formatDimension(getCabinetTotalWidthMm(cab), specs.unit, 0)}
                    </span>
                  </div>

                  {/* Wall Scribe Fillers ONLY appear on Perimeter Walls (islands have exposed ends, not drywall!) */}
                  {!isIslandCab && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <DimensionInput
                          compact
                          label="Left Wall Scribe"
                          valueMm={cab.leftFillerWidth ?? 0}
                          unit={specs.unit}
                          minMm={0}
                          maxMm={200}
                          onChangeMm={(v) =>
                            void onUpdateCabinet(
                              v > 0
                                ? { leftFillerWidth: v, leftEndTreatment: 'raw' }
                                : { leftFillerWidth: 0 },
                              { undoLabel: `Adjust ${cab.name} left scribe` },
                            )
                          }
                        />
                        <DimensionInput
                          compact
                          label="Right Wall Scribe"
                          valueMm={cab.rightFillerWidth ?? 0}
                          unit={specs.unit}
                          minMm={0}
                          maxMm={200}
                          onChangeMm={(v) =>
                            void onUpdateCabinet(
                              v > 0
                                ? { rightFillerWidth: v, rightEndTreatment: 'raw' }
                                : { rightFillerWidth: 0 },
                              { undoLabel: `Adjust ${cab.name} right scribe` },
                            )
                          }
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateCabinet(
                              { leftFillerWidth: 38, leftEndTreatment: 'raw' },
                              { undoLabel: `Add 1.5" wall scribe L on ${cab.name}` },
                            )
                          }
                          className="h-7 rounded border border-zinc-300 bg-white text-[10px] font-semibold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                        >
                          +1½&quot; Left
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateCabinet(
                              { rightFillerWidth: 38, rightEndTreatment: 'raw' },
                              { undoLabel: `Add 1.5" wall scribe R on ${cab.name}` },
                            )
                          }
                          className="h-7 rounded border border-zinc-300 bg-white text-[10px] font-semibold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                        >
                          +1½&quot; Right
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateCabinet(
                              { leftFillerWidth: 0, rightFillerWidth: 0 },
                              { undoLabel: `Clear fillers on ${cab.name}` },
                            )
                          }
                          className="h-7 rounded border border-zinc-300 bg-white text-[10px] font-semibold text-zinc-500 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900"
                        >
                          Clear
                        </button>
                      </div>
                    </>
                  )}

                  <div className={`grid grid-cols-2 gap-2 ${!isIslandCab ? 'border-t border-zinc-200 pt-2.5 dark:border-zinc-800' : ''}`}>
                    <div>
                      <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                        Left End Panel
                      </label>
                      <select
                        value={
                          cab.leftEndTreatment && cab.leftEndTreatment !== 'raw'
                            ? cab.leftEndTreatment
                            : cab.type === 'undercounter_appliance_opening' &&
                                cab.undercounterConfig?.leftEndPanel
                              ? 'finished_veneer'
                              : 'raw'
                        }
                        onChange={(e) => {
                          const next = e.target.value as ExposedEndTreatment;
                          const isOpening = cab.type === 'undercounter_appliance_opening';
                          const ucPatch = isOpening
                            ? {
                                undercounterConfig: {
                                  ...(cab.undercounterConfig ?? {}),
                                  applianceName:
                                    cab.undercounterConfig?.applianceName ?? cab.name,
                                  leftEndPanel: next !== 'raw',
                                  rightEndPanel: Boolean(
                                    cab.undercounterConfig?.rightEndPanel,
                                  ),
                                },
                              }
                            : {};
                          void onUpdateCabinet(
                            next !== 'raw'
                              ? {
                                  leftEndTreatment: next,
                                  leftFillerWidth: 0,
                                  ...ucPatch,
                                }
                              : { leftEndTreatment: 'raw', ...ucPatch },
                            { allowDirectX: true, undoLabel: `Set ${cab.name} left end panel` },
                          );
                        }}
                        className="h-8 w-full rounded border border-zinc-300 bg-white px-1.5 text-[10px] font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                      >
                        {END_TREATMENT_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                        Right End Panel
                      </label>
                      <select
                        value={
                          cab.rightEndTreatment && cab.rightEndTreatment !== 'raw'
                            ? cab.rightEndTreatment
                            : cab.type === 'undercounter_appliance_opening' &&
                                cab.undercounterConfig?.rightEndPanel
                              ? 'finished_veneer'
                              : 'raw'
                        }
                        onChange={(e) => {
                          const next = e.target.value as ExposedEndTreatment;
                          const isOpening = cab.type === 'undercounter_appliance_opening';
                          const ucPatch = isOpening
                            ? {
                                undercounterConfig: {
                                  ...(cab.undercounterConfig ?? {}),
                                  applianceName:
                                    cab.undercounterConfig?.applianceName ?? cab.name,
                                  leftEndPanel: Boolean(
                                    cab.undercounterConfig?.leftEndPanel,
                                  ),
                                  rightEndPanel: next !== 'raw',
                                },
                              }
                            : {};
                          void onUpdateCabinet(
                            next !== 'raw'
                              ? {
                                  rightEndTreatment: next,
                                  rightFillerWidth: 0,
                                  ...ucPatch,
                                }
                              : { rightEndTreatment: 'raw', ...ucPatch },
                            { allowDirectX: true, undoLabel: `Set ${cab.name} right end panel` },
                          );
                        }}
                        className="h-8 w-full rounded border border-zinc-300 bg-white px-1.5 text-[10px] font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                      >
                        {END_TREATMENT_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {/* Island Back Panel Option ONLY shown for Freestanding Island cabinets! */}
                  {isIslandCab && (
                    <div className="space-y-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                      <div>
                        <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                          Individual Cabinet Rear Back Panel
                        </label>
                        <select
                          value={cab.backPanelTreatment ?? 'raw'}
                          onChange={(e) =>
                            void onUpdateCabinet(
                              { backPanelTreatment: e.target.value as ExposedEndTreatment },
                              { allowDirectX: true, undoLabel: `Set ${cab.name} island back panel` },
                            )
                          }
                          className="h-8 w-full rounded border border-zinc-300 bg-white px-2 text-[10px] font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                        >
                          <option value="raw">Use Continuous Island Wrap (Recommended)</option>
                          <option value="applied_shaker_panel">
                            3/4&quot; Individual Shaker Back Panel
                          </option>
                          <option value="veneer_skin">
                            1/4&quot; Finished Veneer Back Skin
                          </option>
                          <option value="finished_veneer">Finished Veneer Rear Face</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenRoomDimensions('island')}
                        className="flex min-h-8 w-full items-center justify-center gap-1.5 rounded bg-zinc-900 px-2.5 text-[10px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                      >
                        <Sparkles className="h-3 w-3" />
                        Open Continuous Island Wrap &amp; Seating Designer
                      </button>
                    </div>
                  )}
                  <p className="text-[10px] leading-snug text-zinc-500">
                    {isIslandCab
                      ? 'Island cabinets show decorative end & seating back paneling options only — wall scribes are hidden automatically.'
                      : 'Each side uses either a Wall Scribe OR an Exposed End Panel — switching one clears the other so trim never overlaps.'}
                  </p>
                </div>
              )}

              {/* Crown Molding Yes / No (Mirrored in Trim & Light tab for quick access) */}
              {!isIslandCab && isCrownEligibleCabinet(cab) && (() => {
                const effCrown = getCabinetEffectiveCrown(cab, specs);
                const isTallGroup =
                  cab.type === 'tall' ||
                  (cab.type === 'appliance_cabinet' && cab.height > 1100);
                return (
                  <div className="space-y-2 rounded border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                        Top Crown Molding
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenRoomDimensions('walls')}
                        className="text-[10px] font-semibold text-zinc-500 underline hover:text-zinc-900 dark:hover:text-white"
                      >
                        Change Profile
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateCabinet(
                            { crownMolding: true },
                            { allowDirectX: true, undoLabel: `Turn ON crown on ${cab.name}` },
                          )
                        }
                        className={`min-h-9 rounded border text-[11px] font-bold transition ${
                          effCrown.enabled
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                        }`}
                      >
                        Yes · Crown On
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateCabinet(
                            { crownMolding: false },
                            { allowDirectX: true, undoLabel: `Turn OFF crown on ${cab.name}` },
                          )
                        }
                        className={`min-h-9 rounded border text-[11px] font-bold transition ${
                          !effCrown.enabled
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                        }`}
                      >
                        No · No Crown
                      </button>
                    </div>
                    {onBulkUpdateCrown && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] text-zinc-500">
                          {isTallGroup
                            ? 'Match adjacent fridge / tall tops:'
                            : 'Quick apply to all wall uppers:'}
                        </span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              void onBulkUpdateCrown(isTallGroup ? 'tall' : 'wall', true)
                            }
                            className="h-7 rounded border border-zinc-300 bg-white px-2 text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                          >
                            All Yes
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void onBulkUpdateCrown(isTallGroup ? 'tall' : 'wall', false)
                            }
                            className="h-7 rounded border border-zinc-300 bg-white px-2 text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                          >
                            All No
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Section 2: Recessed LED Lighting & Glass Doors */}
              {cab.type !== 'undercounter_appliance_opening' && (() => {
                const lCfg = cab.lightingConfig ?? {};
                const grooves = getCabinetLedGrooves(cab, specs);

                if (cab.type === 'floating_shelf' && cab.floatingShelfConfig) {
                  const fCfg = cab.floatingShelfConfig;
                  return (
                    <div className="space-y-2.5 rounded border border-amber-300/70 bg-amber-50/40 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold tracking-wider text-amber-800 uppercase dark:text-amber-400">
                          Floating Shelf LED Groove
                        </span>
                        <button
                          type="button"
                          onClick={onOpenLightingBlueprint}
                          className="text-[10px] font-bold text-zinc-700 underline dark:text-zinc-300"
                        >
                          Blueprint &amp; BOM
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            ['none', 'No LED'],
                            ['under_back_wash', 'Back Wash (22mm)'],
                            ['under_front_task', 'Front Task (55mm)'],
                            ['top_and_under', 'Top + Under'],
                          ] as [ShelfLedZone, string][]
                        ).map(([zid, lbl]) => (
                          <button
                            key={zid}
                            type="button"
                            onClick={() =>
                              void onUpdateCabinet(
                                { floatingShelfConfig: { ...fCfg, lightingZone: zid } },
                                { allowDirectX: true, undoLabel: `Change ${cab.label} LED groove` },
                              )
                            }
                            className={`h-8 rounded border text-[10px] font-bold ${
                              fCfg.lightingZone === zid
                                ? 'border-amber-600 bg-amber-500 text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="space-y-2.5 rounded border border-amber-300/70 bg-amber-50/40 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold tracking-wider text-amber-800 uppercase dark:text-amber-400">
                        Custom LED Grooves &amp; Glass
                      </span>
                      <button
                        type="button"
                        onClick={onOpenLightingBlueprint}
                        className="text-[10px] font-bold text-zinc-700 underline dark:text-zinc-300"
                      >
                        Blueprint &amp; BOM
                      </button>
                    </div>

                    {cab.type === 'wall' && (
                      <div>
                        <label className="mb-1 block text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
                          Under-Cabinet Recessed Channel
                        </label>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['none', 'Off'],
                              ['front_task', 'Front Task'],
                              ['back_wash', 'Wall Wash'],
                            ] as [UnderCabinetLedMode, string][]
                          ).map(([mid, lbl]) => (
                            <button
                              key={mid}
                              type="button"
                              onClick={() =>
                                void onUpdateCabinet(
                                  { lightingConfig: { ...lCfg, underCabinet: mid } },
                                  { allowDirectX: true, undoLabel: `Set ${cab.label} under-cab LED` },
                                )
                              }
                              className={`h-8 rounded border text-[10px] font-bold ${
                                (lCfg.underCabinet ?? 'none') === mid
                                  ? 'border-amber-600 bg-amber-500 text-zinc-950'
                                  : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {(cab.type === 'wall' || cab.type === 'tall') && (
                      <>
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
                            Backlit Interior Channels
                          </label>
                          <select
                            value={lCfg.interiorBacklit ?? 'none'}
                            onChange={(e) =>
                              void onUpdateCabinet(
                                {
                                  lightingConfig: {
                                    ...lCfg,
                                    interiorBacklit: e.target.value as InteriorBacklitMode,
                                  },
                                },
                                { allowDirectX: true, undoLabel: `Set ${cab.label} backlit channels` },
                              )
                            }
                            className="h-8 w-full rounded border border-zinc-300 bg-white px-2 text-[11px] font-semibold dark:border-zinc-700 dark:bg-zinc-900"
                          >
                            <option value="none">No Interior Lighting</option>
                            <option value="rear_vertical_pair">
                              Backlit Rear Vertical Pair (−20mm shelf gap)
                            </option>
                            <option value="front_vertical_pair">
                              Front Vertical Pair (58mm behind hinges)
                            </option>
                            <option value="top_rear_wash">Top-Rear Downward Wall Wash</option>
                          </select>
                        </div>

                        {cab.doorConfig.count > 0 && (
                          <label className="flex cursor-pointer items-center justify-between text-[11px] font-semibold">
                            <span>Glass Display Door Insert</span>
                            <input
                              type="checkbox"
                              checked={Boolean(lCfg.glassDoorInsert)}
                              onChange={(e) =>
                                void onUpdateCabinet(
                                  {
                                    lightingConfig: {
                                      ...lCfg,
                                      glassDoorInsert: e.target.checked,
                                    },
                                  },
                                  { allowDirectX: true, undoLabel: `Toggle glass door on ${cab.label}` },
                                )
                              }
                              className="h-4 w-4 accent-amber-500"
                            />
                          </label>
                        )}
                      </>
                    )}

                    {cab.type !== 'wall' && (
                      <label className="flex cursor-pointer items-center justify-between text-[11px] font-semibold">
                        <span>Toe-Kick Floor Accent LED Groove</span>
                        <input
                          type="checkbox"
                          checked={Boolean(lCfg.toeKickAccent)}
                          onChange={(e) =>
                            void onUpdateCabinet(
                              { lightingConfig: { ...lCfg, toeKickAccent: e.target.checked } },
                              { allowDirectX: true, undoLabel: `Toggle toe-kick LED on ${cab.label}` },
                            )
                          }
                          className="h-4 w-4 accent-amber-500"
                        />
                      </label>
                    )}

                    {grooves.length > 0 && (
                      <div className="rounded bg-white/90 p-2 text-[10px] text-amber-950 dark:bg-zinc-900 dark:text-amber-200">
                        <strong>Active Groove:</strong>{' '}
                        {grooves
                          .map((g) => `${g.zoneLabel} (${g.grooveWidthMm}×${g.grooveDepthMm}mm)`)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <p className="text-xs text-zinc-400">Select a cabinet or shelf to adjust trim &amp; LEDs.</p>
          )
        ) : (
          /* TAB 3: CHECK WORK — Complete Pre-Build & Shop Verification Dashboard! */
          <div className="space-y-3.5 text-xs">
            {/* Overall Health Status Banner */}
            <div
              className={`flex items-center gap-2.5 rounded-lg border p-3 ${
                errorIssues.length > 0
                  ? 'border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                  : totalCheckCount > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              }`}
            >
              {totalCheckCount === 0 ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <ShieldCheck className="h-5 w-5 shrink-0" />
              )}
              <div>
                <div className="font-bold">
                  {errorIssues.length > 0
                    ? `${errorIssues.length} Build Error(s) Found`
                    : totalCheckCount > 0
                      ? `${totalCheckCount} Trim / Shop Suggestion(s)`
                      : 'All Shop & Layout Checks Passed!'}
                </div>
                <div className="text-[10px] opacity-80">
                  Checked 3D collisions, windows, Blum slides, hinge overlay, exposed ends &amp;
                  fillers.
                </div>
              </div>
            </div>

            {/* Active Wall Run Meter + 1-Tap Optimize */}
            <div className="space-y-2 rounded border border-zinc-900 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-950">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  {activeCabinetWall.name}
                </span>
                <span className="font-mono text-[11px] font-bold">
                  {formatDimension(activeCabinetWall.lengthMm, specs.unit, 0)}
                </span>
              </div>
              {activeWallMetric && (
                <div className="space-y-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                  <div className="flex justify-between">
                    <span className="font-sans text-zinc-500">Base / Tall Run</span>
                    <span
                      className={activeWallMetric.floorRemainingMm < 0 ? 'font-bold text-rose-600' : ''}
                    >
                      {formatDimension(activeWallMetric.floorUsedMm, specs.unit, 0)} (
                      {activeWallMetric.floorRemainingMm >= 0 ? '+' : ''}
                      {formatDimension(activeWallMetric.floorRemainingMm, specs.unit, 0)} left)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-zinc-500">Wall Uppers</span>
                    <span>
                      {formatDimension(activeWallMetric.upperUsedMm, specs.unit, 0)}
                      {activeWallMetric.backsplashMarginMm > 0
                        ? ` (-${activeWallMetric.backsplashMarginMm}mm stone)`
                        : ''}
                    </span>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => void onOptimizeWall(activeCabinetWall)}
                className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded bg-zinc-900 px-3 text-[11px] font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Optimize Wall &amp; Fillers
              </button>
            </div>

            {/* Deterministic Build Validation Issues (Collisions, Windows, Blum Slides, Hinges) */}
            {(errorIssues.length > 0 || warningIssues.length > 0) && (
              <div className="space-y-2">
                <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  Engineering &amp; Clearance Checks ({errorIssues.length + warningIssues.length})
                </div>
                {[...errorIssues, ...warningIssues].map((issue) => (
                  <div
                    key={issue.id}
                    className={`space-y-1 rounded border p-2.5 ${
                      issue.severity === 'error'
                        ? 'border-rose-300 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30'
                        : 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1 font-bold text-zinc-900 dark:text-white">
                        <AlertTriangle
                          className={`h-3.5 w-3.5 shrink-0 ${
                            issue.severity === 'error' ? 'text-rose-600' : 'text-amber-600'
                          }`}
                        />
                        {issue.code.replace(/_/g, ' ')}
                      </span>
                      {issue.cabinetId && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCabinet(issue.cabinetId!);
                            onChangeTab('edit');
                          }}
                          className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold dark:border-zinc-700 dark:bg-zinc-900"
                        >
                          {issue.cabinetLabel}
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-700 dark:text-zinc-300">
                      {issue.message}
                    </p>
                    <p className="text-[10px] text-zinc-500">{issue.suggestion}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Interactive Clearances & Workflow Advisor — Real Functional Issues Front-and-Center! */}
            {(() => {
              const priorityOrder = { action: 0, recommended: 1, info: 2 } as const;
              const clearanceAndWorkflow = trimRecommendations
                .filter((r) => r.severity !== 'info')
                .sort((a, b) => priorityOrder[a.severity] - priorityOrder[b.severity]);
              const summaryNotes = trimRecommendations.filter((r) => r.severity === 'info');

              const renderRecCard = (rec: TrimRecommendation) => {
                const isPreviewing = previewedRecId === rec.id;
                return (
                  <div
                    key={rec.id}
                    onClick={() => {
                      if (rec.cabinetId) onSelectCabinet(rec.cabinetId);
                      onPreviewRecommendation?.(isPreviewing ? null : rec);
                    }}
                    className={`cursor-pointer space-y-1.5 rounded-lg border p-2.5 transition ${
                      isPreviewing
                        ? 'border-sky-500 bg-sky-50/90 ring-2 ring-sky-400/50 dark:border-sky-400 dark:bg-sky-950/40'
                        : rec.severity === 'action'
                          ? 'border-rose-300 bg-rose-50/60 hover:border-rose-500 dark:border-rose-800 dark:bg-rose-950/30'
                          : rec.severity === 'recommended'
                            ? 'border-amber-300 bg-amber-50/60 hover:border-amber-500 dark:border-amber-800 dark:bg-amber-950/30'
                            : 'border-zinc-200 bg-zinc-50 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {rec.locationHint && (
                          <div className="text-[9.5px] font-bold tracking-wider text-zinc-500 uppercase">
                            {rec.locationHint}
                          </div>
                        )}
                        <div className="font-bold text-zinc-900 dark:text-white">{rec.title}</div>
                      </div>
                      {rec.preview3D && (
                        <span
                          className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            isPreviewing
                              ? 'bg-sky-600 text-white'
                              : 'border border-zinc-300 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                          }`}
                        >
                          <Eye className="h-2.5 w-2.5" />
                          {isPreviewing ? 'In 3D' : 'Show'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-600 dark:text-zinc-400">
                      {rec.reason}
                    </p>
                    {rec.preview3D?.changeSummary && (
                      <div className="rounded bg-white/80 px-2 py-1 text-[10px] font-semibold text-sky-900 dark:bg-zinc-900/80 dark:text-sky-300">
                        Proposed: {rec.preview3D.changeSummary}
                      </div>
                    )}
                    {rec.quickFixes && rec.cabinetId && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {rec.quickFixes.map((fix) => (
                          <button
                            key={fix.label}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPreviewRecommendation?.(null);
                              void onApplyTrimQuickFix(rec.cabinetId!, fix.patch, fix.label);
                            }}
                            className="rounded bg-zinc-900 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                          >
                            {fix.label}
                          </button>
                        ))}
                      </div>
                    )}
                    {rec.kind === 'island_panel_wrap' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenRoomDimensions('island');
                        }}
                        className="rounded bg-zinc-900 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                      >
                        Open Island Paneling Designer
                      </button>
                    )}
                    {rec.kind === 'countertop_height' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenRoomDimensions('countertops');
                        }}
                        className="rounded border border-zinc-300 bg-white px-2.5 py-1 text-[10px] font-bold text-zinc-800 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        Configure Countertops
                      </button>
                    )}
                  </div>
                );
              };

              return (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                        Clearances &amp; Workflow ({clearanceAndWorkflow.length})
                      </span>
                      <span className="text-[9.5px] font-semibold text-sky-600 dark:text-sky-400">
                        Tap card to highlight
                      </span>
                    </div>
                    {clearanceAndWorkflow.length === 0 ? (
                      <div className="rounded border border-emerald-200 bg-emerald-50/60 p-2.5 text-[11px] text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                        All door swings, extended drawers, appliances, aisles &amp; 90° corners clear cleanly!
                      </div>
                    ) : (
                      clearanceAndWorkflow.map(renderRecCard)
                    )}
                  </div>

                  {summaryNotes.length > 0 && (
                    <details className="rounded-lg border border-zinc-200 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-950/60">
                      <summary className="cursor-pointer select-none px-2.5 py-2 text-[10px] font-bold tracking-[0.12em] text-zinc-500 uppercase">
                        Optional Trim &amp; Summary Notes ({summaryNotes.length})
                      </summary>
                      <div className="space-y-2 border-t border-zinc-200 p-2 dark:border-zinc-800">
                        {summaryNotes.map(renderRecCard)}
                      </div>
                    </details>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </aside>
  );
});
