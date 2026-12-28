import { useEffect, useMemo, useState } from 'react';
import { ArrowUpToLine, Crown, Plus, Ruler, Sparkles, X } from 'lucide-react';
import type { Cabinet, Room, RoomWall } from '../types/cabinet';
import {
  CROWN_MOLDING_OPTIONS,
  type CrownMoldingStyle,
  type ShopSpecs,
} from '../types/specs';
import { calculateCeilingRunPlan } from '../engine/ceilingEngine';
import { formatDimension } from '../utils/units';
import { DimensionInput } from './DimensionInput';

interface RoomDimensionsModalProps {
  open: boolean;
  onClose: () => void;
  room: Room;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  onUpdateSpecs?: (patch: Partial<ShopSpecs>) => void;
  onSaveRoomDimensions: (ceilingHeightMm: number, walls: RoomWall[]) => Promise<void>;
  onRunToCeiling: (options: {
    mode: 'single_tall_upper' | 'stacked_transom_uppers';
    glassBacklitTransoms: boolean;
    includeTallCabinets: boolean;
    ceilingHeightMm: number;
  }) => Promise<void>;
}

const CEILING_PRESETS = [
  { label: `8' 0" (96")`, mm: 2438 },
  { label: `9' 0" (108")`, mm: 2743 },
  { label: `10' 0" (120")`, mm: 3048 },
] as const;

const CROWN_HEIGHT_PRESETS = [
  { label: '2"', mm: 51 },
  { label: '3"', mm: 76 },
  { label: '4"', mm: 102 },
  { label: '5.5"', mm: 140 },
] as const;

export function RoomDimensionsModal({
  open,
  onClose,
  room,
  cabinets,
  specs,
  onUpdateSpecs,
  onSaveRoomDimensions,
  onRunToCeiling,
}: RoomDimensionsModalProps) {
  const [ceilingMm, setCeilingMm] = useState(room.ceilingHeightMm || 2743);
  const [draftWalls, setDraftWalls] = useState<RoomWall[]>(room.walls);
  const [ceilingMode, setCeilingMode] = useState<'single_tall_upper' | 'stacked_transom_uppers'>(
    'stacked_transom_uppers',
  );
  const [glassTransoms, setGlassTransoms] = useState(true);
  const [includeTall, setIncludeTall] = useState(true);

  useEffect(() => {
    if (open) {
      const ch = room.ceilingHeightMm || 2743;
      setCeilingMm(ch);
      setDraftWalls(room.walls.map((w) => ({ ...w })));
      const p = calculateCeilingRunPlan(ch, specs);
      setCeilingMode(p.recommendedMode);
    }
  }, [open, room, specs]);

  const plan = useMemo(
    () => calculateCeilingRunPlan(ceilingMm, specs),
    [ceilingMm, specs],
  );

  if (!open) return null;

  const upperCount = cabinets.filter((c) => c.type === 'wall').length;
  const tallCount = cabinets.filter(
    (c) => c.type === 'tall' || c.type === 'appliance_cabinet',
  ).length;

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

  const handleAddWall = () => {
    const idx = draftWalls.length + 1;
    setDraftWalls((prev) => [
      ...prev,
      {
        id: `wall-${Date.now()}-${idx}`,
        name: `Wall ${idx}`,
        lengthMm: 3048,
        hasLedgestoneBacksplash: false,
      },
    ]);
  };

  const handleSaveDims = async () => {
    await onSaveRoomDimensions(ceilingMm, draftWalls);
    onClose();
  };

  const handleApplyRunToCeiling = async () => {
    // Save updated ceiling & walls first, then run cabinets cleanly to ceiling
    await onSaveRoomDimensions(ceilingMm, draftWalls);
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
              Room Architecture &amp; Millwork Trim
            </div>
            <h2 className="flex items-center gap-2 text-base font-bold">
              <Ruler className="h-4 w-4" />
              Room Dimensions, Ceiling Height &amp; Crown Molding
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* LEFT COLUMN: Ceiling Height + Wall Dimensions */}
            <div className="space-y-4">
              <div className="space-y-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  Room Ceiling Height
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {CEILING_PRESETS.map((p) => {
                    const active = Math.abs(ceilingMm - p.mm) <= 10;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setCeilingMm(p.mm);
                          const nextPlan = calculateCeilingRunPlan(p.mm, specs);
                          setCeilingMode(nextPlan.recommendedMode);
                        }}
                        className={`min-h-9 rounded border font-mono text-xs font-bold transition ${
                          active
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <DimensionInput
                  compact
                  label="Exact Measured Ceiling Height (Floor to Drywall)"
                  valueMm={ceilingMm}
                  unit={specs.unit}
                  minMm={2100}
                  maxMm={3800}
                  onChangeMm={setCeilingMm}
                />
              </div>

              {/* Editable Room Walls */}
              <div className="space-y-2.5 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                    Room Walls ({draftWalls.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddWall}
                    className="flex items-center gap-1 rounded border border-zinc-300 px-2 py-1 text-[10px] font-bold hover:border-zinc-900 dark:border-zinc-700"
                  >
                    <Plus className="h-3 w-3" />
                    Add Wall
                  </button>
                </div>

                <div className="space-y-2.5">
                  {draftWalls.map((w, idx) => (
                    <div
                      key={w.id}
                      className="space-y-2 rounded border border-zinc-200 bg-zinc-50/70 p-2.5 dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-zinc-500">
                            Wall Name
                          </label>
                          <input
                            type="text"
                            value={w.name}
                            onChange={(e) =>
                              setDraftWalls((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, name: e.target.value } : item,
                                ),
                              )
                            }
                            className="h-8 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        </div>
                        <DimensionInput
                          compact
                          label="Wall Length"
                          valueMm={w.lengthMm}
                          unit={specs.unit}
                          minMm={900}
                          maxMm={9000}
                          onChangeMm={(v) =>
                            setDraftWalls((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, lengthMm: v } : item)),
                            )
                          }
                        />
                      </div>
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                        <input
                          type="checkbox"
                          checked={Boolean(w.hasLedgestoneBacksplash)}
                          onChange={(e) =>
                            setDraftWalls((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, hasLedgestoneBacksplash: e.target.checked }
                                  : item,
                              ),
                            )
                          }
                          className="h-3.5 w-3.5 accent-zinc-900"
                        />
                        Natural stone ledgestone backsplash ({specs.backsplashAllowance}mm scribe)
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Crown Molding Profile + 1-Tap Run Cabinets to Ceiling */}
            <div className="space-y-4">
              {/* Architectural Crown Molding Studio */}
              <div className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  <Crown className="h-3.5 w-3.5 text-amber-600" />
                  Architectural Crown Molding (Live 3D + Cut List)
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
                        <div className={`mt-0.5 text-[9.5px] leading-tight ${active ? 'opacity-80' : 'text-zinc-500'}`}>
                          {opt.detail}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {(specs.crownMoldingStyle ?? 'none') !== 'none' && (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-4 gap-1">
                      {CROWN_HEIGHT_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => onUpdateSpecs?.({ crownMoldingHeightMm: p.mm })}
                          className={`min-h-7 rounded border font-mono text-[10px] font-bold ${
                            Math.abs((specs.crownMoldingHeightMm ?? 76) - p.mm) <= 5
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <DimensionInput
                      compact
                      label="Crown + Riser Height"
                      valueMm={specs.crownMoldingHeightMm ?? 76}
                      unit={specs.unit}
                      minMm={38}
                      maxMm={220}
                      onChangeMm={(v) => onUpdateSpecs?.({ crownMoldingHeightMm: v })}
                    />
                  </div>
                )}

                <label className="flex cursor-pointer items-center justify-between border-t border-zinc-200 pt-2.5 text-[11px] font-semibold dark:border-zinc-800">
                  <span>Add 1-1/8&quot; Under-Cabinet Light Rail Molding</span>
                  <input
                    type="checkbox"
                    checked={Boolean(specs.showUnderCabLightRail)}
                    onChange={(e) =>
                      onUpdateSpecs?.({ showUnderCabLightRail: e.target.checked })
                    }
                    className="h-4 w-4 accent-zinc-900"
                  />
                </label>
              </div>

              {/* 1-Tap Run Cabinets to Ceiling (Real-World 32mm Best Practices) */}
              <div className="space-y-3 rounded-lg border-2 border-zinc-900 bg-zinc-50 p-4 dark:border-zinc-500 dark:bg-zinc-950">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <ArrowUpToLine className="h-4 w-4" />
                    Run Cabinets to Ceiling ({formatDimension(ceilingMm, specs.unit, 0)})
                  </div>
                  <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200">
                    {upperCount} Upper · {tallCount} Tall
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCeilingMode('single_tall_upper')}
                    className={`rounded border p-2.5 text-left text-xs transition ${
                      ceilingMode === 'single_tall_upper'
                        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                        : 'border-zinc-300 bg-white hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>Single Tall Upper + Crown to Ceiling</span>
                      <span className="font-mono text-[10px]">
                        {formatDimension(plan.singleUpperHeightMm, specs.unit, 0)} H
                      </span>
                    </div>
                    <div className={`mt-0.5 text-[10px] ${ceilingMode === 'single_tall_upper' ? 'opacity-80' : 'text-zinc-500'}`}>
                      Best for 8&apos; ceilings — continuous doors snapped to 32mm grid + crown scribe
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCeilingMode('stacked_transom_uppers')}
                    className={`rounded border p-2.5 text-left text-xs transition ${
                      ceilingMode === 'stacked_transom_uppers'
                        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                        : 'border-zinc-300 bg-white hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>Stacked Double-Decker Uppers (Pro 9&apos;/10&apos;)</span>
                      <span className="font-mono text-[10px]">
                        {formatDimension(plan.stackedMainUpperHeightMm, specs.unit, 0)} +{' '}
                        {formatDimension(plan.stackedTransomHeightMm, specs.unit, 0)}
                      </span>
                    </div>
                    <div className={`mt-0.5 text-[10px] ${ceilingMode === 'stacked_transom_uppers' ? 'opacity-80' : 'text-zinc-500'}`}>
                      Prevents door warping on 9&apos;–10&apos; ceilings — ergonomic main upper + top transom box + crown
                    </div>
                  </button>
                </div>

                {ceilingMode === 'stacked_transom_uppers' && (
                  <label className="flex cursor-pointer items-center justify-between text-[11px] font-semibold">
                    <span>Make Stacked Transoms Glass-Front + Backlit LED</span>
                    <input
                      type="checkbox"
                      checked={glassTransoms}
                      onChange={(e) => setGlassTransoms(e.target.checked)}
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                )}

                <label className="flex cursor-pointer items-center justify-between text-[11px] font-semibold">
                  <span>Also Extend Tall / Pantry Cabinets to Match</span>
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
                  Run Cabinets to Ceiling &amp; Fit Crown
                </button>
              </div>
            </div>
          </div>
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
            onClick={() => void handleSaveDims()}
            className="min-h-9 rounded bg-zinc-900 px-5 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
          >
            Save Room Dimensions
          </button>
        </div>
      </div>
    </div>
  );
}
