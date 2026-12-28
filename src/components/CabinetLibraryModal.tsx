import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Layers, Plus, Sparkles, X } from 'lucide-react';
import type {
  Cabinet,
  CustomCabinetConfig,
  CustomCabinetShape,
  JoineryMethod,
  RoomWall,
} from '../types/cabinet';
import { JOINERY_OPTIONS, type ShopSpecs } from '../types/specs';
import { buildCabinet, getCustomGeometryMetrics } from '../engine/cabinetEngine';
import {
  buildCabinetFromCatalog,
  CABINET_CATALOG,
  CARCASS_MATERIAL_PRESETS,
  type CabinetCatalogPreset,
  type CatalogCategory,
  type DrawerPresetPattern,
  FRONT_MATERIAL_PRESETS,
} from '../engine/cabinetCatalog';
import { formatDimension } from '../utils/units';
import { DimensionInput } from './DimensionInput';

interface CabinetLibraryModalProps {
  open: boolean;
  onClose: () => void;
  roomId: string;
  walls: RoomWall[];
  defaultWallId: string;
  existingCabinets: Cabinet[];
  specs: ShopSpecs;
  onAddCabinet: (cabinet: Cabinet) => Promise<void>;
}

const CATEGORIES: { id: CatalogCategory; label: string }[] = [
  { id: 'base', label: 'Base Cabinets' },
  { id: 'drawers', label: 'Drawer Banks' },
  { id: 'sink_appliance', label: 'Sink & Appliances' },
  { id: 'wall', label: 'Wall Uppers' },
  { id: 'tall', label: 'Tall & Pantry' },
  { id: 'custom', label: 'Custom / Angled' },
];

const SHAPE_OPTIONS: { id: CustomCabinetShape; label: string }[] = [
  { id: 'rectangular', label: 'Rectangular' },
  { id: 'angled_left', label: 'Tapered Left' },
  { id: 'angled_right', label: 'Tapered Right' },
  { id: 'diagonal_corner', label: '45° Corner' },
];

const PATTERN_LABELS: Record<DrawerPresetPattern, string> = {
  none: 'Full-Height Door(s)',
  one_top_drawer: '1 Top Drawer + Door(s)',
  three_drawer: '3-Drawer (5U/9U/10U)',
  four_drawer: '4-Drawer (5U/5U/7U/7U)',
  two_deep: '2 Deep Pot Drawers',
  false_apron: 'False Sink Apron + Doors',
  induction_three: 'Airflow Front + 2 Deep',
  coffee_two_lower: '2 Lower Drawers + Cutout',
  microwave_bottom_drawer: 'Microwave Drawer + Bottom Drawer',
  feeding_niche: 'Dog Niche + Top Drawer',
};

export function CabinetLibraryModal({
  open,
  onClose,
  roomId,
  walls,
  defaultWallId,
  existingCabinets,
  specs,
  onAddCabinet,
}: CabinetLibraryModalProps) {
  const [category, setCategory] = useState<CatalogCategory>('base');
  const [selectedPreset, setSelectedPreset] = useState<CabinetCatalogPreset>(CABINET_CATALOG[0]);

  const [widthMm, setWidthMm] = useState(CABINET_CATALOG[0].defaultWidthMm);
  const [heightMm, setHeightMm] = useState(CABINET_CATALOG[0].defaultHeightMm);
  const [depthMm, setDepthMm] = useState(CABINET_CATALOG[0].defaultDepthMm);
  const [pattern, setPattern] = useState<DrawerPresetPattern>(
    CABINET_CATALOG[0].defaultDrawerPattern,
  );
  const [doorSwing, setDoorSwing] = useState<'left' | 'right'>('left');
  const [joineryMethod, setJoineryMethod] = useState<JoineryMethod>(
    specs.defaultJoineryMethod,
  );
  const [wallId, setWallId] = useState(defaultWallId);
  const [leftFiller, setLeftFiller] = useState(0);
  const [rightFiller, setRightFiller] = useState(0);
  const [carcassMat, setCarcassMat] = useState<string>(CARCASS_MATERIAL_PRESETS[0]);
  const [frontMat, setFrontMat] = useState<string>(FRONT_MATERIAL_PRESETS[0]);
  const [customShape, setCustomShape] = useState<CustomCabinetShape>('rectangular');
  const [leftSideDepthMm, setLeftSideDepthMm] = useState(610);
  const [rightSideDepthMm, setRightSideDepthMm] = useState(610);
  const [cornerReturnDepthMm, setCornerReturnDepthMm] = useState(610);
  const [doorCountOverride, setDoorCountOverride] = useState<0 | 1 | 2 | undefined>(undefined);
  const [shelfCountOverride, setShelfCountOverride] = useState<number | undefined>(undefined);
  const [customName, setCustomName] = useState('');
  const [customNotes, setCustomNotes] = useState('');
  const [crownMoldingChoice, setCrownMoldingChoice] = useState<boolean>(
    specs.crownMoldingStyle !== 'none',
  );
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (open) {
      setWallId(defaultWallId);
      setJoineryMethod(specs.defaultJoineryMethod);
      setCrownMoldingChoice(specs.crownMoldingStyle !== 'none');
    }
  }, [open, defaultWallId, specs.defaultJoineryMethod, specs.crownMoldingStyle]);

  const selectPreset = (preset: CabinetCatalogPreset) => {
    setSelectedPreset(preset);
    setWidthMm(preset.defaultWidthMm);
    setHeightMm(preset.defaultHeightMm);
    setDepthMm(preset.defaultDepthMm);
    setPattern(preset.defaultDrawerPattern);
    setLeftFiller(0);
    setRightFiller(0);
    const cfg = preset.extraConfig?.customConfig;
    setCustomShape(cfg?.shape ?? 'rectangular');
    setLeftSideDepthMm(cfg?.leftSideDepthMm ?? preset.defaultDepthMm);
    setRightSideDepthMm(cfg?.rightSideDepthMm ?? preset.defaultDepthMm);
    setCornerReturnDepthMm(
      cfg?.cornerReturnDepthMm ?? (preset.type === 'wall' ? 330 : 610),
    );
    setDoorCountOverride(undefined);
    setShelfCountOverride(undefined);
    setCustomName('');
    setCustomNotes('');
    // Smart default wall for island feeding niche
    if (preset.type === 'island_feeding_niche') {
      const island = walls.find((w) => w.name.toLowerCase().includes('island'));
      if (island) setWallId(island.id);
    }
  };

  const categoryPresets = useMemo(
    () => CABINET_CATALOG.filter((p) => p.category === category),
    [category],
  );

  // Build live preview cabinet + run deterministic cut-list engine in real time!
  const isCustomCategory = selectedPreset.category === 'custom';
  const activeCustomConfig: CustomCabinetConfig | undefined = useMemo(() => {
    if (!isCustomCategory && customShape === 'rectangular') return undefined;
    return {
      shape: customShape,
      leftSideDepthMm:
        customShape === 'angled_left' || customShape === 'angled_right'
          ? leftSideDepthMm
          : depthMm,
      rightSideDepthMm:
        customShape === 'angled_left' || customShape === 'angled_right'
          ? rightSideDepthMm
          : depthMm,
      cornerReturnDepthMm: customShape === 'diagonal_corner' ? cornerReturnDepthMm : undefined,
      explicitDoorCount: doorCountOverride,
      customGeometryNotes: customNotes.trim() || undefined,
    };
  }, [
    isCustomCategory,
    customShape,
    leftSideDepthMm,
    rightSideDepthMm,
    depthMm,
    cornerReturnDepthMm,
    doorCountOverride,
    customNotes,
  ]);

  const isCrownEligiblePreview =
    selectedPreset.type === 'tall' ||
    selectedPreset.type === 'wall' ||
    (selectedPreset.type === 'appliance_cabinet' && heightMm > 1100);

  const previewCabinet = useMemo(() => {
    const prefix = selectedPreset.code.replace(/\d+.*$/, '') || 'C';
    const nextNum =
      existingCabinets.filter((c) => c.label.startsWith(prefix)).length + 1;
    const built = buildCabinetFromCatalog({
      preset: selectedPreset,
      roomId,
      wallId: wallId || walls[0]?.id || 'wall-default',
      label: `${prefix}${nextNum}`,
      customName: customName.trim() || undefined,
      widthMm,
      heightMm,
      depthMm,
      drawerPattern: pattern,
      doorCountOverride,
      shelfCountOverride,
      doorSwing,
      joineryMethod,
      leftFillerWidth: leftFiller,
      rightFillerWidth: rightFiller,
      carcassMaterialNote: carcassMat,
      frontMaterialNote: frontMat,
      customConfig: activeCustomConfig,
      specs,
    });
    if (isCrownEligiblePreview) {
      return { ...built, crownMolding: crownMoldingChoice };
    }
    return built;
  }, [
    selectedPreset,
    existingCabinets,
    roomId,
    wallId,
    walls,
    customName,
    widthMm,
    heightMm,
    depthMm,
    pattern,
    doorCountOverride,
    shelfCountOverride,
    doorSwing,
    joineryMethod,
    leftFiller,
    rightFiller,
    carcassMat,
    frontMat,
    activeCustomConfig,
    specs,
    isCrownEligiblePreview,
    crownMoldingChoice,
  ]);

  const liveGeom = useMemo(() => getCustomGeometryMetrics(previewCabinet), [previewCabinet]);

  const liveBuild = useMemo(
    () => buildCabinet(previewCabinet, specs),
    [previewCabinet, specs],
  );

  if (!open) return null;

  const doorCalc = liveBuild.shakerFronts.find((f) => f.id === 'doors');
  const drawerFronts = liveBuild.shakerFronts.filter((f) => f.id !== 'doors');

  const handleConfirmAdd = async () => {
    setAdding(true);
    try {
      await onAddCabinet(previewCabinet);
      onClose();
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 backdrop-blur-xs sm:p-5">
      <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 bg-[#18181b] px-5 py-3.5 text-white dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 text-zinc-300" />
            <div>
              <h2 className="text-sm font-bold tracking-wider uppercase">
                Standard Kitchen Cabinet Library
              </h2>
              <p className="text-[11px] text-zinc-400">
                NKBA, System 32 &amp; Danny Proulx frameless standards · Auto-calculates doors, fronts &amp; Blum drawer boxes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cabinet Library"
            className="flex h-9 w-9 items-center justify-center rounded border border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category Strip */}
        <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-zinc-200 bg-zinc-50 px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900">
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategory(cat.id);
                  const first = CABINET_CATALOG.find((p) => p.category === cat.id);
                  if (first) selectPreset(first);
                }}
                className={`min-h-9 shrink-0 rounded border px-3 text-xs font-bold tracking-wide uppercase transition ${
                  active
                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                    : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Body: Left Preset Catalog + Right Live Customizer & Auto-Calc Preview */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800 md:grid-cols-12 md:divide-x md:divide-y-0">
          {/* Left: Preset List */}
          <div className="space-y-2 p-4 md:col-span-5 md:overflow-y-auto">
            <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
              Select Standard Cabinet ({categoryPresets.length})
            </div>
            {categoryPresets.map((preset) => {
              const active = selectedPreset.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectPreset(preset)}
                  className={`w-full rounded border p-3 text-left transition ${
                    active
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'border-zinc-200 bg-white hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-black ${
                          active
                            ? 'bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white'
                            : 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200'
                        }`}
                      >
                        {preset.code}
                      </span>
                      <span className="text-xs font-bold">{preset.name}</span>
                    </div>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </div>
                  <p
                    className={`mt-1 text-[11px] leading-snug ${
                      active ? 'opacity-80' : 'text-zinc-500'
                    }`}
                  >
                    {preset.subtitle}
                  </p>
                  <div
                    className={`mt-1.5 font-mono text-[10px] ${
                      active ? 'opacity-70' : 'text-zinc-400'
                    }`}
                  >
                    {preset.standardRef}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Live Customizer + Auto-Calculated Cut Preview */}
          <div className="space-y-4 p-4 md:col-span-7 md:overflow-y-auto">
            {/* Width Quick Picks + Custom */}
            <div className="space-y-2 rounded border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  1. Dimensions (Width × Height × Depth)
                </span>
                <span className="font-mono text-[10px] text-zinc-500">
                  Auto-updates doors &amp; 32mm stack
                </span>
              </div>

              <div>
                <div className="mb-1 text-[10px] font-semibold text-zinc-500">
                  Standard Widths (3&quot; NKBA Increments)
                </div>
                <div className="flex flex-wrap gap-1">
                  {selectedPreset.widthChoicesMm.map((w) => {
                    const active = Math.abs(widthMm - w) < 2;
                    return (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setWidthMm(w)}
                        className={`min-h-8 rounded border px-2.5 font-mono text-[11px] font-bold transition ${
                          active
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                        }`}
                      >
                        {Math.round(w / 25.4)}&quot;
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                    Standard Height Preset
                  </label>
                  <select
                    value={
                      selectedPreset.heightChoicesMm.some((h) => h.mm === heightMm)
                        ? heightMm
                        : 'custom'
                    }
                    onChange={(e) => {
                      if (e.target.value !== 'custom') setHeightMm(Number(e.target.value));
                    }}
                    className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  >
                    {selectedPreset.heightChoicesMm.map((h) => (
                      <option key={h.mm} value={h.mm}>
                        {h.label}
                      </option>
                    ))}
                    <option value="custom">Custom Height</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                    Standard Depth Preset
                  </label>
                  <select
                    value={
                      selectedPreset.depthChoicesMm.some((d) => d.mm === depthMm)
                        ? depthMm
                        : 'custom'
                    }
                    onChange={(e) => {
                      if (e.target.value !== 'custom') setDepthMm(Number(e.target.value));
                    }}
                    className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  >
                    {selectedPreset.depthChoicesMm.map((d) => (
                      <option key={d.mm} value={d.mm}>
                        {d.label}
                      </option>
                    ))}
                    <option value="custom">Custom Depth</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <DimensionInput
                  compact
                  label={customShape === 'diagonal_corner' ? 'Corner Wall Span' : 'Exact Width'}
                  valueMm={widthMm}
                  unit={specs.unit}
                  minMm={120}
                  maxMm={2000}
                  onChangeMm={setWidthMm}
                />
                <DimensionInput
                  compact
                  label="Exact Height"
                  valueMm={heightMm}
                  unit={specs.unit}
                  minMm={250}
                  maxMm={2600}
                  onChangeMm={setHeightMm}
                />
                <DimensionInput
                  compact
                  label="Exact Depth"
                  valueMm={depthMm}
                  unit={specs.unit}
                  minMm={150}
                  maxMm={1000}
                  onChangeMm={(v) => {
                    setDepthMm(v);
                    if (customShape === 'rectangular') {
                      setLeftSideDepthMm(v);
                      setRightSideDepthMm(v);
                    }
                  }}
                />
              </div>

              {/* Custom Shape, Angled Walls & 45° Corner Controls */}
              {isCustomCategory && (
                <div className="space-y-2.5 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                  <div>
                    <div className="mb-1 text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                      Cabinet Shape / Corner Angle
                    </div>
                    <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                      {SHAPE_OPTIONS.map((sh) => (
                        <button
                          key={sh.id}
                          type="button"
                          onClick={() => {
                            setCustomShape(sh.id);
                            if (sh.id === 'angled_left') {
                              setLeftSideDepthMm(Math.min(381, depthMm));
                              setRightSideDepthMm(depthMm);
                            } else if (sh.id === 'angled_right') {
                              setLeftSideDepthMm(depthMm);
                              setRightSideDepthMm(Math.min(381, depthMm));
                            } else if (sh.id === 'diagonal_corner') {
                              setCornerReturnDepthMm(
                                selectedPreset.type === 'wall' ? 330 : 610,
                              );
                            }
                          }}
                          className={`min-h-8 rounded border px-2 text-[10px] font-bold transition ${
                            customShape === sh.id
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                          }`}
                        >
                          {sh.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(customShape === 'angled_left' || customShape === 'angled_right') && (
                    <div className="space-y-2 rounded border border-zinc-300 bg-white p-2.5 dark:border-zinc-700 dark:bg-zinc-950">
                      <div className="grid grid-cols-2 gap-2">
                        <DimensionInput
                          compact
                          label="Left Side Depth"
                          valueMm={leftSideDepthMm}
                          unit={specs.unit}
                          minMm={150}
                          maxMm={1000}
                          onChangeMm={setLeftSideDepthMm}
                        />
                        <DimensionInput
                          compact
                          label="Right Side Depth"
                          valueMm={rightSideDepthMm}
                          unit={specs.unit}
                          minMm={150}
                          maxMm={1000}
                          onChangeMm={setRightSideDepthMm}
                        />
                      </div>
                      <div className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                        Auto Track-Saw Bevel: <strong>{liveGeom.frontAngleDeg}°</strong> · Angled
                        Front Face:{' '}
                        <strong>{formatDimension(liveGeom.frontFaceWidthMm, specs.unit)}</strong>
                      </div>
                    </div>
                  )}

                  {customShape === 'diagonal_corner' && (
                    <div className="space-y-2 rounded border border-zinc-300 bg-white p-2.5 dark:border-zinc-700 dark:bg-zinc-950">
                      <DimensionInput
                        compact
                        label="Return Leg Depth (Matches Adjacent Cabinets)"
                        valueMm={cornerReturnDepthMm}
                        unit={specs.unit}
                        minMm={200}
                        maxMm={Math.max(250, widthMm - 150)}
                        onChangeMm={setCornerReturnDepthMm}
                      />
                      <div className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                        45° Diagonal Opening:{' '}
                        <strong>{formatDimension(liveGeom.frontFaceWidthMm, specs.unit)}</strong> ·
                        Use Blum 45° angled corner hinges
                      </div>
                    </div>
                  )}

                  {/* Explicit Custom Doors, Shelves, Name & Notes */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                        Explicit Door Count
                      </label>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            [undefined, 'Auto'],
                            [0, '0 Open'],
                            [1, '1 Door'],
                            [2, '2 Doors'],
                          ] as const
                        ).map(([val, lbl]) => (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() => setDoorCountOverride(val)}
                            className={`h-8 rounded border text-[10px] font-bold ${
                              doorCountOverride === val
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                        Adjustable Shelves ({previewCabinet.shelfCount})
                      </label>
                      <div className="grid grid-cols-6 gap-1">
                        {[0, 1, 2, 3, 4, 5].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => setShelfCountOverride(cnt)}
                            className={`h-8 rounded border font-mono text-[11px] font-bold ${
                              previewCabinet.shelfCount === cnt
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="Custom name (e.g., Fireplace Angle Base)"
                      className="h-9 rounded border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                    />
                    <input
                      type="text"
                      value={customNotes}
                      onChange={(e) => setCustomNotes(e.target.value)}
                      placeholder="Shop angle/scribe note (printed on cut list)"
                      className="h-9 rounded border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Configuration: Drawer Layout, Swing, Joinery, Wall & Materials */}
            <div className="space-y-2.5 rounded border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                2. Front Layout, Joinery, Materials &amp; Wall
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {selectedPreset.allowedPatterns.length > 1 && (
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                      Drawer / Door Stack
                    </label>
                    <select
                      value={pattern}
                      onChange={(e) => setPattern(e.target.value as DrawerPresetPattern)}
                      className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                    >
                      {selectedPreset.allowedPatterns.map((p) => (
                        <option key={p} value={p}>
                          {PATTERN_LABELS[p]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                    Target Wall
                  </label>
                  <select
                    value={wallId}
                    onChange={(e) => setWallId(e.target.value)}
                    className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  >
                    {walls.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatDimension(w.lengthMm, specs.unit, 0)})
                      </option>
                    ))}
                  </select>
                </div>

                {previewCabinet.doorConfig.count === 1 && (
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                      Single-Door Hinge Swing
                    </label>
                    <div className="grid grid-cols-2 gap-1">
                      {(['left', 'right'] as const).map((sw) => (
                        <button
                          key={sw}
                          type="button"
                          onClick={() => setDoorSwing(sw)}
                          className={`h-9 rounded border text-xs font-bold uppercase ${
                            doorSwing === sw
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                          }`}
                        >
                          Hinge {sw}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Crown Molding Yes / No (Tall Pantries, Tall Appliance Towers & Wall Uppers) */}
              {isCrownEligiblePreview && (
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                    Crown Molding on Top
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCrownMoldingChoice(true)}
                      className={`h-9 rounded border text-xs font-bold transition ${
                        crownMoldingChoice
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                          : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                      }`}
                    >
                      Yes · Include Crown
                    </button>
                    <button
                      type="button"
                      onClick={() => setCrownMoldingChoice(false)}
                      className={`h-9 rounded border text-xs font-bold transition ${
                        !crownMoldingChoice
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                          : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                      }`}
                    >
                      No · Clean Flat Top
                    </button>
                  </div>
                </div>
              )}

              {/* Carcass Joinery */}
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                  Carcass Joinery
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {JOINERY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setJoineryMethod(opt.id)}
                      className={`h-9 rounded border px-2 text-[11px] font-bold transition ${
                        joineryMethod === opt.id
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                          : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Materials & Fillers */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                    Carcass Sheet Material
                  </label>
                  <select
                    value={carcassMat}
                    onChange={(e) => setCarcassMat(e.target.value)}
                    className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-[11px] font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  >
                    {CARCASS_MATERIAL_PRESETS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                    Shaker Front Wood Species
                  </label>
                  <select
                    value={frontMat}
                    onChange={(e) => setFrontMat(e.target.value)}
                    className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-[11px] font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  >
                    {FRONT_MATERIAL_PRESETS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <DimensionInput
                  compact
                  label="Left Scribe Filler"
                  valueMm={leftFiller}
                  unit={specs.unit}
                  minMm={0}
                  maxMm={150}
                  onChangeMm={setLeftFiller}
                />
                <DimensionInput
                  compact
                  label="Right Scribe Filler"
                  valueMm={rightFiller}
                  unit={specs.unit}
                  minMm={0}
                  maxMm={150}
                  onChangeMm={setRightFiller}
                />
              </div>
            </div>

            {/* LIVE AUTO-CALCULATED DOORS, FRONTS & BLUM DRAWER BOXES */}
            <div className="space-y-2 rounded border border-zinc-900 bg-white p-3.5 dark:border-zinc-600 dark:bg-zinc-900">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  <Sparkles className="h-3.5 w-3.5 text-zinc-900 dark:text-white" />
                  Live Auto-Calculated Cut Summary ({previewCabinet.label})
                </span>
                <span className="font-mono text-[10px] font-bold text-zinc-500">
                  {liveBuild.parts.length} parts · Opening{' '}
                  {formatDimension(liveBuild.openingWidth, specs.unit)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                {/* Doors */}
                <div className="rounded border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                    Shaker Doors ({previewCabinet.doorConfig.count})
                  </div>
                  {doorCalc ? (
                    <div className="mt-1 font-mono text-[11px] font-bold text-zinc-900 dark:text-white">
                      {previewCabinet.doorConfig.count}×{' '}
                      {formatDimension(doorCalc.frontWidth, specs.unit)} W ×{' '}
                      {formatDimension(doorCalc.frontHeight, specs.unit)} H
                      <div className="mt-0.5 font-sans text-[10px] font-normal text-zinc-500">
                        Overlay: {formatDimension(liveBuild.calculatedDoorOverlay, specs.unit, 2)} ·{' '}
                        {liveBuild.hardware.hingesCount} Blum hinges
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-[11px] text-zinc-400">No doors (drawer/open unit)</div>
                  )}
                </div>

                {/* Drawer Fronts & Blum Boxes */}
                <div className="rounded border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                    Drawer Fronts ({drawerFronts.length}) &amp; Blum Boxes ({liveBuild.drawers.length})
                  </div>
                  {drawerFronts.length > 0 ? (
                    <div className="mt-1 space-y-0.5 font-mono text-[10px] text-zinc-800 dark:text-zinc-200">
                      {drawerFronts.map((f, idx) => {
                        const box = liveBuild.drawers[idx];
                        return (
                          <div key={f.id} className="flex justify-between gap-1">
                            <span className="truncate font-sans text-zinc-500">
                              {f.label.replace(' Front', '')}
                            </span>
                            <span className="shrink-0 font-bold">
                              {formatDimension(f.frontHeight, specs.unit, 0)} H
                              {box ? ` · ${box.slideLength}mm slide` : ' (false)'}
                            </span>
                          </div>
                        );
                      })}
                      {liveBuild.drawers[0] && (
                        <div className="pt-0.5 font-sans text-[10px] text-zinc-500">
                          Maple Box Outside W:{' '}
                          <strong className="font-mono">
                            {formatDimension(liveBuild.drawers[0].outsideWidth, specs.unit)}
                          </strong>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-1 text-[11px] text-zinc-400">
                      {previewCabinet.shelfCount}× adjustable 32mm shelves
                    </div>
                  )}
                </div>
              </div>

              {liveBuild.issues.length > 0 && (
                <div className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                  <strong>Heads up:</strong> {liveBuild.issues[0].message}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Layers className="h-4 w-4 shrink-0" />
            <span>
              Adding <strong className="text-zinc-900 dark:text-white">{previewCabinet.label}</strong>{' '}
              — {previewCabinet.name} ({formatDimension(widthMm, specs.unit, 0)} W ×{' '}
              {formatDimension(heightMm, specs.unit, 0)} H ×{' '}
              {formatDimension(depthMm, specs.unit, 0)} D)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded border border-zinc-300 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={adding}
              onClick={() => void handleConfirmAdd()}
              className="flex h-10 items-center gap-1.5 rounded bg-zinc-900 px-5 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950"
            >
              <Plus className="h-4 w-4" />
              Add Cabinet to Room
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
