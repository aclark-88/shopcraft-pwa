import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpToLine,
  Crown,
  FlipHorizontal2,
  Layers,
  LayoutGrid,
  Plus,
  Ruler,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Cabinet,
  IslandDesignConfig,
  IslandPanelStyle,
  Room,
  RoomLayoutPreset,
  RoomWall,
} from '../types/cabinet';
import {
  COUNTERTOP_MATERIAL_OPTIONS,
  CROWN_MOLDING_OPTIONS,
  ISLAND_PANEL_STYLE_OPTIONS,
  type CountertopMaterial,
  type CrownMoldingStyle,
  type ShopSpecs,
} from '../types/specs';
import { calculateCeilingRunPlan } from '../engine/ceilingEngine';
import { computeRoomCountertops } from '../engine/countertopEngine';
import { isIslandWall } from '../engine/layoutEngine';
import { formatDimension } from '../utils/units';
import { DimensionInput } from './DimensionInput';

export type RoomStudioTab = 'walls' | 'countertops' | 'island';

interface RoomDimensionsModalProps {
  open: boolean;
  initialTab?: RoomStudioTab;
  onClose: () => void;
  room: Room;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  onUpdateSpecs?: (patch: Partial<ShopSpecs>) => void;
  onSaveRoomStructure: (
    ceilingHeightMm: number,
    layoutPreset: RoomLayoutPreset,
    walls: RoomWall[],
  ) => Promise<void>;
  onRunToCeiling: (options: {
    mode: 'single_tall_upper' | 'stacked_transom_uppers';
    glassBacklitTransoms: boolean;
    includeTallCabinets: boolean;
    ceilingHeightMm: number;
  }) => Promise<void>;
  onFlipAllIslandCabinets?: (targetDeg: 0 | 180) => Promise<void>;
}

const LAYOUT_PRESETS: {
  id: RoomLayoutPreset;
  label: string;
  wallCount: number;
  desc: string;
}[] = [
  { id: 'single_wall', label: 'Single Wall', wallCount: 1, desc: 'One straight run' },
  { id: 'l_shape_right', label: 'L-Shape (Right)', wallCount: 2, desc: 'Back + Right 90° return' },
  { id: 'l_shape_left', label: 'L-Shape (Left)', wallCount: 2, desc: 'Back + Left 90° return' },
  { id: 'u_shape', label: 'U-Shape', wallCount: 3, desc: 'Back + Left & Right 90°' },
  { id: 'galley', label: 'Galley', wallCount: 2, desc: 'Two parallel facing walls' },
];

const CEILING_PRESETS = [
  { label: `8' 0"`, mm: 2438 },
  { label: `9' 0"`, mm: 2743 },
  { label: `10' 0"`, mm: 3048 },
] as const;

const CROWN_HEIGHT_PRESETS = [
  { label: '2"', mm: 51 },
  { label: '3"', mm: 76 },
  { label: '4"', mm: 102 },
  { label: '5.5"', mm: 140 },
] as const;

const OVERHANG_PRESETS = [
  { label: 'Flush (0")', mm: 0 },
  { label: '10"', mm: 254 },
  { label: '12" Std', mm: 305 },
  { label: '15" Deep', mm: 381 },
] as const;

export function RoomDimensionsModal({
  open,
  initialTab = 'walls',
  onClose,
  room,
  cabinets,
  specs,
  onUpdateSpecs,
  onSaveRoomStructure,
  onRunToCeiling,
  onFlipAllIslandCabinets,
}: RoomDimensionsModalProps) {
  const [tab, setTab] = useState<RoomStudioTab>(initialTab);
  const [ceilingMm, setCeilingMm] = useState(room.ceilingHeightMm || 2743);
  const [layoutPreset, setLayoutPreset] = useState<RoomLayoutPreset>(
    room.layoutPreset ?? (room.walls.filter((w) => !w.name.toLowerCase().includes('island')).length >= 2 ? 'l_shape_right' : 'single_wall'),
  );
  const [draftWalls, setDraftWalls] = useState<RoomWall[]>(room.walls);
  const [ceilingMode, setCeilingMode] = useState<'single_tall_upper' | 'stacked_transom_uppers'>(
    'stacked_transom_uppers',
  );
  const [glassTransoms, setGlassTransoms] = useState(true);
  const [includeTall, setIncludeTall] = useState(true);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      const ch = room.ceilingHeightMm || 2743;
      setCeilingMm(ch);
      setDraftWalls(room.walls.map((w) => ({ ...w, islandDesign: w.islandDesign ? { ...w.islandDesign } : undefined })));
      const perimCount = room.walls.filter((w) => !w.name.toLowerCase().includes('island')).length;
      setLayoutPreset(
        room.layoutPreset ?? (perimCount >= 3 ? 'u_shape' : perimCount === 2 ? 'l_shape_right' : 'single_wall'),
      );
      const p = calculateCeilingRunPlan(ch, specs);
      setCeilingMode(p.recommendedMode);
    }
  }, [open, initialTab, room, specs]);

  const plan = useMemo(() => calculateCeilingRunPlan(ceilingMm, specs), [ceilingMm, specs]);
  const ctSummary = useMemo(
    () => computeRoomCountertops({ ...room, layoutPreset, walls: draftWalls }, cabinets, specs),
    [room, layoutPreset, draftWalls, cabinets, specs],
  );

  if (!open) return null;

  const ct = specs.countertop ?? {
    enabled: true,
    material: 'calacatta_marble' as CountertopMaterial,
    thicknessMm: 38,
    frontOverhangMm: 38,
    sideOverhangMm: 25,
    includeBackSplashCurb: false,
  };

  const islandWallIdx = draftWalls.findIndex((w) => isIslandWall(w));
  const islandWall = islandWallIdx >= 0 ? draftWalls[islandWallIdx] : null;
  const islandDesign: IslandDesignConfig = islandWall?.islandDesign ?? {
    panelStyle: 'vertical_v_groove',
    seatingOverhangMm: 305,
    endSupportColumns: true,
  };

  const applyLayoutPreset = (nextPreset: RoomLayoutPreset) => {
    setLayoutPreset(nextPreset);
    const meta = LAYOUT_PRESETS.find((p) => p.id === nextPreset)!;
    const perim = draftWalls.filter((w) => !w.name.toLowerCase().includes('island'));
    const islands = draftWalls.filter((w) => w.name.toLowerCase().includes('island'));

    const nextPerim = [...perim];
    while (nextPerim.length < meta.wallCount) {
      const n = nextPerim.length + 1;
      const defaultName =
        n === 2
          ? nextPreset === 'l_shape_left'
            ? 'Left Return Wall'
            : nextPreset === 'galley'
              ? 'Opposite Wall'
              : 'Right Return Wall'
          : 'Left Return Wall';
      nextPerim.push({
        id: `wall-${Date.now()}-${n}`,
        name: defaultName,
        zone: 'perimeter_wall',
        lengthMm: 3048,
        hasLedgestoneBacksplash: false,
      });
    }
    setDraftWalls([...nextPerim.slice(0, Math.max(meta.wallCount, perim.length)), ...islands]);
  };

  const toggleIslandInRoom = (enable: boolean) => {
    if (enable && !islandWall) {
      setDraftWalls((prev) => [
        ...prev,
        {
          id: `wall-island-${Date.now()}`,
          name: 'Center Island Run',
          zone: 'freestanding_island',
          lengthMm: 2743,
          hasLedgestoneBacksplash: false,
          islandAisleMm: 1140,
          islandDesign: {
            panelStyle: 'vertical_v_groove',
            seatingOverhangMm: 305,
            endSupportColumns: true,
          },
        },
      ]);
    } else if (!enable && islandWall) {
      setDraftWalls((prev) => prev.filter((w) => w.id !== islandWall.id));
    }
  };

  const updateIslandDesign = (patch: Partial<IslandDesignConfig>) => {
    if (!islandWall) return;
    setDraftWalls((prev) =>
      prev.map((w) =>
        w.id === islandWall.id
          ? {
              ...w,
              islandDesign: {
                panelStyle: 'vertical_v_groove',
                seatingOverhangMm: 305,
                ...(w.islandDesign ?? {}),
                ...patch,
              },
            }
          : w,
      ),
    );
  };

  const handleSelectCrown = (style: CrownMoldingStyle) => {
    const meta = CROWN_MOLDING_OPTIONS.find((c) => c.id === style);
    onUpdateSpecs?.({
      crownMoldingStyle: style,
      crownMoldingHeightMm:
        style === 'none'
          ? 0
          : specs.crownMoldingHeightMm > 0
            ? specs.crownMoldingHeightMm
            : (meta?.defaultHeightMm ?? 76),
    });
  };

  const handleSave = async () => {
    await onSaveRoomStructure(ceilingMm, layoutPreset, draftWalls);
    onClose();
  };

  const handleApplyRunToCeiling = async () => {
    await onSaveRoomStructure(ceilingMm, layoutPreset, draftWalls);
    await onRunToCeiling({
      mode: ceilingMode,
      glassBacklitTransoms: glassTransoms,
      includeTallCabinets: includeTall,
      ceilingHeightMm: ceilingMm,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div>
            <div className="text-[10px] font-bold tracking-[0.16em] text-zinc-500 uppercase">
              Room Architecture, Countertops &amp; Island Millwork
            </div>
            <h2 className="flex items-center gap-2 text-base font-bold">
              <Ruler className="h-4 w-4" />
              Room Walls, 36&quot; Countertops &amp; Island Studio
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Clean Studio Tabs */}
        <div className="grid grid-cols-3 border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
          {(
            [
              { id: 'walls', label: 'Walls, Ceiling & Crown', icon: LayoutGrid },
              { id: 'countertops', label: `Countertops (${ctSummary.totalAreaSqFt} ft²)`, icon: Layers },
              { id: 'island', label: 'Island Wrap & Seating', icon: Sparkles },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative flex min-h-11 items-center justify-center gap-1.5 text-xs font-bold tracking-wider uppercase transition ${
                  active
                    ? 'bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="truncate">{item.label}</span>
                {active && (
                  <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-zinc-950 dark:bg-white" />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'walls' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* LEFT: Room Layout Preset + Exact Walls */}
              <div className="space-y-4">
                <div className="space-y-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                      Room Wall Shape (Zero Corner Gaps)
                    </span>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-bold">
                      <input
                        type="checkbox"
                        checked={Boolean(islandWall)}
                        onChange={(e) => toggleIslandInRoom(e.target.checked)}
                        className="h-4 w-4 accent-zinc-900"
                      />
                      Center Island
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {LAYOUT_PRESETS.map((lp) => {
                      const active = layoutPreset === lp.id;
                      return (
                        <button
                          key={lp.id}
                          type="button"
                          onClick={() => applyLayoutPreset(lp.id)}
                          className={`rounded border p-2 text-left transition ${
                            active
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900'
                          }`}
                        >
                          <div className="text-[11px] font-bold">{lp.label}</div>
                          <div className={`text-[9.5px] ${active ? 'opacity-80' : 'text-zinc-500'}`}>
                            {lp.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Ceiling Height */}
                <div className="space-y-2 rounded-lg border border-zinc-200 p-3.5 dark:border-zinc-800">
                  <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                    Ceiling Height
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CEILING_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setCeilingMm(p.mm);
                          setCeilingMode(calculateCeilingRunPlan(p.mm, specs).recommendedMode);
                        }}
                        className={`min-h-8 rounded border font-mono text-xs font-bold ${
                          Math.abs(ceilingMm - p.mm) <= 10
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <DimensionInput
                    compact
                    label="Measured Ceiling Height"
                    valueMm={ceilingMm}
                    unit={specs.unit}
                    stepMm={25.4}
                    minMm={2100}
                    maxMm={3800}
                    onChangeMm={setCeilingMm}
                  />
                </div>

                {/* Individual Wall Lengths */}
                <div className="space-y-2 rounded-lg border border-zinc-200 p-3.5 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                      Walls ({draftWalls.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftWalls((prev) => [
                          ...prev,
                          {
                            id: `wall-${Date.now()}`,
                            name: `Wall ${prev.length + 1}`,
                            lengthMm: 3048,
                            hasLedgestoneBacksplash: false,
                          },
                        ])
                      }
                      className="flex items-center gap-1 rounded border border-zinc-300 px-2 py-0.5 text-[10px] font-bold hover:border-zinc-900 dark:border-zinc-700"
                    >
                      <Plus className="h-3 w-3" /> Add Wall
                    </button>
                  </div>
                  {draftWalls.map((w, idx) => (
                    <div
                      key={w.id}
                      className="space-y-1.5 rounded border border-zinc-200 bg-zinc-50/70 p-2.5 dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <label className="mb-0.5 block text-[10px] font-semibold text-zinc-500">
                            Wall Name
                          </label>
                          <input
                            type="text"
                            value={w.name}
                            onChange={(e) =>
                              setDraftWalls((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it)),
                              )
                            }
                            className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        </div>
                        <div className="w-36">
                          <DimensionInput
                            compact
                            label="Length"
                            valueMm={w.lengthMm}
                            unit={specs.unit}
                            stepMm={25.4}
                            minMm={900}
                            maxMm={9000}
                            onChangeMm={(v) =>
                              setDraftWalls((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, lengthMm: v } : it)),
                              )
                            }
                          />
                        </div>
                        {draftWalls.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setDraftWalls((prev) => prev.filter((_, i) => i !== idx))}
                            title="Remove wall"
                            className="flex h-9 w-8 shrink-0 items-center justify-center rounded border border-zinc-200 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:border-zinc-800"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      {!w.name.toLowerCase().includes('island') && (
                        <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-zinc-500">
                          <input
                            type="checkbox"
                            checked={Boolean(w.hasLedgestoneBacksplash)}
                            onChange={(e) =>
                              setDraftWalls((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, hasLedgestoneBacksplash: e.target.checked } : it,
                                ),
                              )
                            }
                            className="h-3.5 w-3.5 accent-zinc-900"
                          />
                          Stone ledgestone backsplash ({specs.backsplashAllowance}mm scribe allowance)
                        </label>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* RIGHT: Crown Molding + Run to Ceiling */}
              <div className="space-y-4">
                <div className="space-y-2.5 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                    <Crown className="h-3.5 w-3.5 text-amber-600" />
                    Crown Molding Profile
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CROWN_MOLDING_OPTIONS.map((opt) => {
                      const active = (specs.crownMoldingStyle ?? 'none') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectCrown(opt.id)}
                          className={`rounded border p-2 text-left transition ${
                            active
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-200 bg-zinc-50 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950'
                          }`}
                        >
                          <div className="text-[11px] font-bold">{opt.shortLabel}</div>
                          <div className={`text-[9.5px] leading-tight ${active ? 'opacity-80' : 'text-zinc-500'}`}>
                            {opt.detail}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {(specs.crownMoldingStyle ?? 'none') !== 'none' && (
                    <div className="grid grid-cols-4 gap-1 pt-1">
                      {CROWN_HEIGHT_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => onUpdateSpecs?.({ crownMoldingHeightMm: p.mm })}
                          className={`min-h-7 rounded border font-mono text-[10px] font-bold ${
                            Math.abs((specs.crownMoldingHeightMm ?? 76) - p.mm) <= 5
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Run to Ceiling */}
                <div className="space-y-3 rounded-lg border-2 border-zinc-900 bg-zinc-50 p-4 dark:border-zinc-500 dark:bg-zinc-950">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <ArrowUpToLine className="h-4 w-4" />
                    Run Cabinets to Ceiling ({formatDimension(ceilingMm, specs.unit, 0)})
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCeilingMode('single_tall_upper')}
                      className={`rounded border p-2 text-left text-xs ${
                        ceilingMode === 'single_tall_upper'
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                          : 'border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900'
                      }`}
                    >
                      <div className="flex justify-between font-bold">
                        <span>Single Tall Upper + Crown</span>
                        <span className="font-mono text-[10px]">
                          {formatDimension(plan.singleUpperHeightMm, specs.unit, 0)} H
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCeilingMode('stacked_transom_uppers')}
                      className={`rounded border p-2 text-left text-xs ${
                        ceilingMode === 'stacked_transom_uppers'
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                          : 'border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900'
                      }`}
                    >
                      <div className="flex justify-between font-bold">
                        <span>Stacked Double-Decker Uppers (9&apos;/10&apos;)</span>
                        <span className="font-mono text-[10px]">
                          {formatDimension(plan.stackedMainUpperHeightMm, specs.unit, 0)} +{' '}
                          {formatDimension(plan.stackedTransomHeightMm, specs.unit, 0)}
                        </span>
                      </div>
                    </button>
                  </div>
                  {ceilingMode === 'stacked_transom_uppers' && (
                    <label className="flex cursor-pointer items-center justify-between text-[11px] font-semibold">
                      <span>Glass-Front Backlit Transom Uppers</span>
                      <input
                        type="checkbox"
                        checked={glassTransoms}
                        onChange={(e) => setGlassTransoms(e.target.checked)}
                        className="h-4 w-4 accent-amber-500"
                      />
                    </label>
                  )}
                  <label className="flex cursor-pointer items-center justify-between text-[11px] font-semibold">
                    <span>Also Extend Tall Cabinets to Match</span>
                    <input
                      type="checkbox"
                      checked={includeTall}
                      onChange={(e) => setIncludeTall(e.target.checked)}
                      className="h-4 w-4 accent-zinc-900"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleApplyRunToCeiling()}
                    className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded bg-zinc-900 px-4 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Run Cabinets to Ceiling
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'countertops' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-4">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div>
                    <div className="text-xs font-bold">Render 3D Architectural Countertops</div>
                    <div className="text-[11px] text-zinc-500">
                      Continuous slabs across base runs, 90° L-corners &amp; island overhang
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={ct.enabled}
                    onChange={(e) =>
                      onUpdateSpecs?.({ countertop: { ...ct, enabled: e.target.checked } })
                    }
                    className="h-5 w-5 accent-zinc-900"
                  />
                </label>

                <div className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                  <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                    Countertop Material &amp; Color
                  </div>
                  {(
                    [
                      ['quartz', 'Engineered Quartz'],
                      ['marble_stone', 'Marble, Quartzite & Natural Stone'],
                      ['wood', 'Butcher Block Wood'],
                    ] as const
                  ).map(([cat, title]) => (
                    <div key={cat} className="space-y-1">
                      <div className="text-[10px] font-bold text-zinc-400">{title}</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {COUNTERTOP_MATERIAL_OPTIONS.filter((m) => m.category === cat).map((m) => {
                          const active = !ct.customColorHex && ct.material === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() =>
                                onUpdateSpecs?.({
                                  countertop: {
                                    ...ct,
                                    enabled: true,
                                    material: m.id,
                                    customColorHex: undefined,
                                  },
                                })
                              }
                              className={`flex items-center gap-2 rounded border px-2.5 py-1.5 text-left text-[11px] font-bold transition ${
                                active
                                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                  : 'border-zinc-200 bg-zinc-50 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950'
                              }`}
                            >
                              <span
                                className="h-4 w-4 shrink-0 rounded-full border border-black/20"
                                style={{
                                  background: `linear-gradient(135deg, ${m.hex} 58%, ${m.veinHex} 100%)`,
                                }}
                              />
                              <span className="truncate">{m.shortLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                    <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                      Custom Stone / Slab Color
                    </span>
                    <div className="flex items-center gap-2">
                      {ct.customColorHex && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSpecs?.({
                              countertop: { ...ct, customColorHex: undefined },
                            })
                          }
                          className="text-[10px] font-bold text-zinc-500 underline"
                        >
                          Reset
                        </button>
                      )}
                      <input
                        type="color"
                        value={
                          ct.customColorHex ||
                          COUNTERTOP_MATERIAL_OPTIONS.find((m) => m.id === ct.material)?.hex ||
                          '#f5f4f0'
                        }
                        onChange={(e) =>
                          onUpdateSpecs?.({
                            countertop: {
                              ...ct,
                              enabled: true,
                              customColorHex: e.target.value,
                            },
                          })
                        }
                        className="h-8 w-12 cursor-pointer rounded border border-zinc-300"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                {/* 36" Finished Height Engineering Card */}
                <div
                  className={`rounded-lg border p-4 text-xs ${
                    ctSummary.heightStatus === 'optimal_36'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                      : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                  }`}
                >
                  <div className="text-[10px] font-bold tracking-[0.14em] uppercase opacity-75">
                    Finished Countertop Height (NKBA 36&quot; Target)
                  </div>
                  <div className="mt-1 font-mono text-lg font-black">
                    {formatDimension(ctSummary.finishedCounterHeightMm, specs.unit, 1)}
                    <span className="ml-2 text-xs font-semibold opacity-80">
                      ({ctSummary.totalAreaSqFt} sq ft total slab)
                    </span>
                  </div>
                  <div className="mt-1 text-[11px]">{ctSummary.heightLabel}</div>
                </div>

                <div className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['3cm Quartz (1¼")', 30],
                        ['1½" Standard', 38],
                        ['1¾" Butcher Blk', 44],
                      ] as const
                    ).map(([lbl, mm]) => (
                      <button
                        key={mm}
                        type="button"
                        onClick={() =>
                          onUpdateSpecs?.({ countertop: { ...ct, thicknessMm: mm } })
                        }
                        className={`min-h-8 rounded border text-[10px] font-bold ${
                          Math.abs(ct.thicknessMm - mm) <= 2
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <DimensionInput
                      compact
                      label="Slab Thickness"
                      valueMm={ct.thicknessMm}
                      unit={specs.unit}
                      stepMm={2}
                      minMm={19}
                      maxMm={76}
                      onChangeMm={(v) =>
                        onUpdateSpecs?.({ countertop: { ...ct, thicknessMm: v } })
                      }
                    />
                    <DimensionInput
                      compact
                      label="Front Lip Overhang"
                      valueMm={ct.frontOverhangMm}
                      unit={specs.unit}
                      stepMm={6.35}
                      minMm={19}
                      maxMm={64}
                      onChangeMm={(v) =>
                        onUpdateSpecs?.({ countertop: { ...ct, frontOverhangMm: v } })
                      }
                    />
                    <DimensionInput
                      compact
                      label="Exposed Side Overhang"
                      valueMm={ct.sideOverhangMm}
                      unit={specs.unit}
                      stepMm={6.35}
                      minMm={0}
                      maxMm={50}
                      onChangeMm={(v) =>
                        onUpdateSpecs?.({ countertop: { ...ct, sideOverhangMm: v } })
                      }
                    />
                  </div>

                  <label className="flex cursor-pointer items-center justify-between border-t border-zinc-200 pt-2.5 text-[11px] font-semibold dark:border-zinc-800">
                    <span>Include 4&quot; Matching Stone Backsplash Curb</span>
                    <input
                      type="checkbox"
                      checked={Boolean(ct.includeBackSplashCurb)}
                      onChange={(e) =>
                        onUpdateSpecs?.({
                          countertop: { ...ct, includeBackSplashCurb: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-zinc-900"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {tab === 'island' && (
            <div>
              {!islandWall ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-300 p-8 text-center dark:border-zinc-700">
                  <div className="text-sm font-bold">No Center Island in This Room Yet</div>
                  <p className="max-w-md text-xs text-zinc-500">
                    Add a Center Island run to place functional drawers/appliances facing the
                    kitchen work aisle and wrap the seating back &amp; ends in decorative Shaker
                    wainscot or beaded V-groove paneling.
                  </p>
                  <button
                    type="button"
                    onClick={() => toggleIslandInRoom(true)}
                    className="flex min-h-10 items-center gap-1.5 rounded bg-zinc-900 px-4 text-xs font-bold text-white uppercase dark:bg-white dark:text-zinc-950"
                  >
                    <Plus className="h-4 w-4" />
                    Add Center Island to Room
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {/* Decorative Island Back & End Paneling Style */}
                  <div className="space-y-3">
                    <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                      Decorative Island Back &amp; Seating Paneling
                    </div>
                    <div className="space-y-1.5">
                      {ISLAND_PANEL_STYLE_OPTIONS.map((opt) => {
                        const active = islandDesign.panelStyle === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateIslandDesign({ panelStyle: opt.id as IslandPanelStyle })
                            }
                            className={`w-full rounded border p-2.5 text-left transition ${
                              active
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-200 bg-zinc-50 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950'
                            }`}
                          >
                            <div className="text-xs font-bold">{opt.label}</div>
                            <div className={`text-[10px] ${active ? 'opacity-80' : 'text-zinc-500'}`}>
                              {opt.detail}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Island Orientation, 12" Bar-Stool Overhang & Waterfalls */}
                  <div className="space-y-4">
                    <div className="space-y-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                      <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                        Island Functional Cabinet Direction
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        In most kitchens, drawers/sink/trash face <strong>toward the perimeter work aisle (180°)</strong> while the decorative paneling &amp; 12&quot; seating overhang face out toward the living room.
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => void onFlipAllIslandCabinets?.(180)}
                          className="flex min-h-9 items-center justify-center gap-1.5 rounded bg-zinc-900 px-3 text-[11px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                        >
                          <FlipHorizontal2 className="h-3.5 w-3.5" />
                          Face Kitchen (180°)
                        </button>
                        <button
                          type="button"
                          onClick={() => void onFlipAllIslandCabinets?.(0)}
                          className="flex min-h-9 items-center justify-center gap-1.5 rounded border border-zinc-300 bg-white px-3 text-[11px] font-bold text-zinc-800 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                        >
                          <FlipHorizontal2 className="h-3.5 w-3.5" />
                          Face Room (0°)
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                      <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                        Bar-Stool Seating Overhang &amp; End Styling
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {OVERHANG_PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => updateIslandDesign({ seatingOverhangMm: p.mm })}
                            className={`min-h-8 rounded border text-[10px] font-bold ${
                              Math.abs((islandDesign.seatingOverhangMm ?? 305) - p.mm) <= 10
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>

                      <div className="space-y-2 border-t border-zinc-200 pt-2.5 text-[11px] font-semibold dark:border-zinc-800">
                        <label className="flex cursor-pointer items-center justify-between">
                          <span>Decorative End Support Columns (Under Overhang)</span>
                          <input
                            type="checkbox"
                            checked={Boolean(islandDesign.endSupportColumns)}
                            onChange={(e) =>
                              updateIslandDesign({ endSupportColumns: e.target.checked })
                            }
                            className="h-4 w-4 accent-zinc-900"
                          />
                        </label>
                        <label className="flex cursor-pointer items-center justify-between">
                          <span>Mitered Stone Waterfall — Left End</span>
                          <input
                            type="checkbox"
                            checked={Boolean(islandDesign.waterfallLeft)}
                            onChange={(e) =>
                              updateIslandDesign({ waterfallLeft: e.target.checked })
                            }
                            className="h-4 w-4 accent-zinc-900"
                          />
                        </label>
                        <label className="flex cursor-pointer items-center justify-between">
                          <span>Mitered Stone Waterfall — Right End</span>
                          <input
                            type="checkbox"
                            checked={Boolean(islandDesign.waterfallRight)}
                            onChange={(e) =>
                              updateIslandDesign({ waterfallRight: e.target.checked })
                            }
                            className="h-4 w-4 accent-zinc-900"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded border border-zinc-300 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            className="min-h-9 rounded bg-zinc-900 px-5 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
          >
            Save &amp; Update 3D Room
          </button>
        </div>
      </div>
    </div>
  );
}
