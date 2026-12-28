import { useEffect, useMemo, useState } from 'react';
import {
  Grid2x2,
  Layers,
  Lightbulb,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Cabinet,
  FloatingShelfBracket,
  FloatingShelfConstruction,
  Room,
  RoomWall,
  RoomWindow,
  ShelfLedZone,
  WindowStyle,
} from '../types/cabinet';
import {
  LED_CHANNEL_PROFILES,
  type LedChannelProfile,
  type LedColorTempK,
  type ShopSpecs,
} from '../types/specs';
import { calculateProjectLightingBom } from '../engine/lightingEngine';
import { findNearestValidX } from '../engine/layoutEngine';
import { formatDimension, roundMm } from '../utils/units';
import { DimensionInput } from './DimensionInput';

export type ArchModalTab = 'windows' | 'shelves' | 'lighting';

interface ArchAndLightingModalProps {
  open: boolean;
  initialTab?: ArchModalTab;
  onClose: () => void;
  room: Room;
  walls: RoomWall[];
  defaultWallId: string;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  onUpdateSpecs?: (patch: Partial<ShopSpecs>) => void;
  onSaveWallWindows: (wallId: string, windows: RoomWindow[]) => Promise<void>;
  onAddFloatingShelf: (cab: Cabinet) => Promise<void>;
  onBatchAddUnderCabLed: () => Promise<void>;
}

const WINDOW_PRESETS: {
  name: string;
  widthMm: number;
  heightMm: number;
  sillElevationMm: number;
  casingWidthMm: number;
  style: WindowStyle;
}[] = [
  {
    name: '48" × 48" Sink Window',
    widthMm: 1219,
    heightMm: 1219,
    sillElevationMm: 1067,
    casingWidthMm: 89,
    style: 'casement_pair',
  },
  {
    name: '72" × 48" Lakeview Picture',
    widthMm: 1829,
    heightMm: 1219,
    sillElevationMm: 1067,
    casingWidthMm: 89,
    style: 'picture',
  },
  {
    name: '36" × 48" Double-Hung',
    widthMm: 914,
    heightMm: 1219,
    sillElevationMm: 1067,
    casingWidthMm: 89,
    style: 'double_hung',
  },
  {
    name: '60" × 42" Wide Counter Window',
    widthMm: 1524,
    heightMm: 1067,
    sillElevationMm: 1016,
    casingWidthMm: 76,
    style: 'picture',
  },
];

const SHELF_PRESETS: {
  name: string;
  widthMm: number;
  depthMm: number;
  thicknessMm: number;
  elevationMm: number;
  construction: FloatingShelfConstruction;
  lightingZone: ShelfLedZone;
  shape?: 'straight' | 'l_corner';
  returnLegLengthMm?: number;
  cornerSide?: 'left' | 'right';
}[] = [
  {
    name: '36" × 10" × 2" Under-Lit Shelf',
    widthMm: 914,
    depthMm: 254,
    thicknessMm: 50,
    elevationMm: 1473,
    construction: 'torsion_box',
    lightingZone: 'under_front_task',
    shape: 'straight',
  },
  {
    name: '48" × 12" × 2" Stone Wall-Wash Shelf',
    widthMm: 1219,
    depthMm: 305,
    thicknessMm: 50,
    elevationMm: 1473,
    construction: 'torsion_box',
    lightingZone: 'under_back_wash',
    shape: 'straight',
  },
  {
    name: '90° L-Corner Floating Shelf (36" × 24")',
    widthMm: 914,
    depthMm: 279,
    thicknessMm: 50,
    elevationMm: 1473,
    construction: 'torsion_box',
    lightingZone: 'under_back_wash',
    shape: 'l_corner',
    returnLegLengthMm: 610,
    cornerSide: 'right',
  },
  {
    name: '60" × 11" × 2.5" Solid Timber Beam',
    widthMm: 1524,
    depthMm: 279,
    thicknessMm: 64,
    elevationMm: 1524,
    construction: 'solid_slab',
    lightingZone: 'top_and_under',
    shape: 'straight',
  },
];

export function ArchAndLightingModal({
  open,
  initialTab = 'windows',
  onClose,
  room,
  walls,
  defaultWallId,
  cabinets,
  specs,
  onUpdateSpecs,
  onSaveWallWindows,
  onAddFloatingShelf,
  onBatchAddUnderCabLed,
}: ArchAndLightingModalProps) {
  const perimeterWalls = useMemo(
    () => walls.filter((w) => !w.name.toLowerCase().includes('island')),
    [walls],
  );
  const firstWallId = perimeterWalls[0]?.id ?? walls[0]?.id ?? '';

  const [tab, setTab] = useState<ArchModalTab>(initialTab);
  const [targetWallId, setTargetWallId] = useState(
    perimeterWalls.some((w) => w.id === defaultWallId) ? defaultWallId : firstWallId,
  );

  // Window builder state
  const [winName, setWinName] = useState('Sink Window');
  const [winXMm, setWinXMm] = useState(900);
  const [winWidthMm, setWinWidthMm] = useState(1219);
  const [winHeightMm, setWinHeightMm] = useState(1219);
  const [winSillMm, setWinSillMm] = useState(1067);
  const [winCasingMm, setWinCasingMm] = useState(89);
  const [winStyle, setWinStyle] = useState<WindowStyle>('casement_pair');

  // Floating shelf builder state
  const [shelfName, setShelfName] = useState('Floating Display Shelf');
  const [shelfWidthMm, setShelfWidthMm] = useState(914);
  const [shelfDepthMm, setShelfDepthMm] = useState(254);
  const [shelfThicknessMm, setShelfThicknessMm] = useState(50);
  const [shelfElevationMm, setShelfElevationMm] = useState(1473);
  const [shelfConstruction, setShelfConstruction] =
    useState<FloatingShelfConstruction>('torsion_box');
  const [shelfBracket, setShelfBracket] =
    useState<FloatingShelfBracket>('hidden_steel_rods');
  const [shelfLedZone, setShelfLedZone] = useState<ShelfLedZone>('under_back_wash');
  const [shelfShape, setShelfShape] = useState<'straight' | 'l_corner'>('straight');
  const [shelfReturnLenMm, setShelfReturnLenMm] = useState(610);
  const [shelfCornerSide, setShelfCornerSide] = useState<'left' | 'right'>('right');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (perimeterWalls.some((w) => w.id === defaultWallId)) {
        setTargetWallId(defaultWallId);
      } else if (firstWallId) {
        setTargetWallId(firstWallId);
      }
    }
  }, [open, initialTab, defaultWallId, perimeterWalls, firstWallId]);

  const activeWall = walls.find((w) => w.id === targetWallId) ?? walls[0];
  const lightingBom = useMemo(
    () => calculateProjectLightingBom(cabinets, specs, walls),
    [cabinets, specs, walls],
  );

  if (!open) return null;

  const allRoomWindows = walls.flatMap((w) =>
    (w.windows ?? []).map((win) => ({ wall: w, win })),
  );

  const handleAddWindow = async () => {
    if (!activeWall) return;
    const count = allRoomWindows.length + 1;
    const clampedX = roundMm(
      Math.max(
        winCasingMm,
        Math.min(activeWall.lengthMm - winWidthMm - winCasingMm, winXMm),
      ),
    );
    const nextWin: RoomWindow = {
      id: `win-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: `WIN${count}`,
      name: winName.trim() || `Window ${count}`,
      xMm: Math.max(0, clampedX),
      widthMm: winWidthMm,
      heightMm: winHeightMm,
      sillElevationMm: winSillMm,
      casingWidthMm: winCasingMm,
      style: winStyle,
    };
    const nextList = [...(activeWall.windows ?? []), nextWin];
    await onSaveWallWindows(activeWall.id, nextList);
  };

  const handleDeleteWindow = async (wall: RoomWall, winId: string) => {
    const nextList = (wall.windows ?? []).filter((w) => w.id !== winId);
    await onSaveWallWindows(wall.id, nextList);
  };

  const handleAddShelf = async () => {
    if (!activeWall) return;
    const shelfCount = cabinets.filter((c) => c.type === 'floating_shelf').length + 1;
    const wallPeers = cabinets.filter((c) => (c.wallId ?? walls[0].id) === activeWall.id);
    const draft: Cabinet = {
      id: `cab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      roomId: room.id,
      wallId: activeWall.id,
      label: `FS${shelfCount}`,
      name: shelfName.trim() || `Floating Shelf ${shelfCount}`,
      type: 'floating_shelf',
      width: shelfWidthMm,
      height: shelfThicknessMm,
      depth: shelfDepthMm,
      position: { x: 0, y: shelfElevationMm, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [],
      shelfCount: 0,
      joineryMethod: specs.defaultJoineryMethod,
      floatingShelfConfig: {
        construction: shelfConstruction,
        bracketType: shelfBracket,
        shelfThicknessMm,
        lightingZone: shelfLedZone,
        shape: shelfShape,
        ...(shelfShape === 'l_corner'
          ? { returnLegLengthMm: shelfReturnLenMm, cornerSide: shelfCornerSide }
          : {}),
      },
    };
    const validPos = findNearestValidX(
      draft,
      0,
      wallPeers,
      activeWall.lengthMm,
      activeWall.windows ?? [],
    );
    draft.position.x = validPos.x;
    await onAddFloatingShelf(draft);
    onClose();
  };

  const handleSelectProfile = (profileId: LedChannelProfile) => {
    const meta = LED_CHANNEL_PROFILES.find((p) => p.id === profileId);
    if (!meta) return;
    onUpdateSpecs?.({
      ledChannelProfile: profileId,
      ledGrooveWidthMm: meta.grooveWidthMm,
      ledGrooveDepthMm: meta.grooveDepthMm,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div>
            <div className="text-[10px] font-bold tracking-[0.16em] text-zinc-500 uppercase">
              Architectural Openings, Shelves &amp; Millwork Lighting
            </div>
            <h2 className="text-base font-bold">
              Windows, Floating Shelves &amp; Recessed LED Studio
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Mode Tabs */}
        <div className="grid grid-cols-3 border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
          {(
            [
              { id: 'windows', label: 'Windows', icon: Grid2x2, badge: allRoomWindows.length },
              { id: 'shelves', label: 'Floating Shelves', icon: Layers },
              {
                id: 'lighting',
                label: 'LED Grooves & Plan',
                icon: Lightbulb,
                badge: lightingBom.grooves.length,
              },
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
                <span>{item.label}</span>
                {'badge' in item && item.badge > 0 && (
                  <span className="rounded-full bg-zinc-900 px-1.5 py-0.5 font-mono text-[9px] text-white dark:bg-white dark:text-zinc-950">
                    {item.badge}
                  </span>
                )}
                {active && (
                  <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-zinc-950 dark:bg-white" />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'windows' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-3.5">
                <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  Quick Architectural Presets
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {WINDOW_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => {
                        setWinName(p.name);
                        setWinWidthMm(p.widthMm);
                        setWinHeightMm(p.heightMm);
                        setWinSillMm(p.sillElevationMm);
                        setWinCasingMm(p.casingWidthMm);
                        setWinStyle(p.style);
                      }}
                      className="rounded border border-zinc-200 bg-zinc-50 p-2 text-left text-[11px] font-semibold hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <div className="font-bold">{p.name}</div>
                      <div className="font-mono text-[10px] text-zinc-500">
                        Sill {formatDimension(p.sillElevationMm, specs.unit, 0)} · Trim{' '}
                        {formatDimension(p.casingWidthMm, specs.unit, 0)}
                      </div>
                    </button>
                  ))}
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                    Wall &amp; Window Label
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={targetWallId}
                      onChange={(e) => setTargetWallId(e.target.value)}
                      className="h-9 rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      {perimeterWalls.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({formatDimension(w.lengthMm, specs.unit, 0)})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={winName}
                      onChange={(e) => setWinName(e.target.value)}
                      placeholder="Sink Window"
                      className="h-9 rounded border border-zinc-300 bg-white px-2.5 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                      Shelf Shape
                    </label>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['straight', 'Straight'],
                          ['l_corner', '90° L-Corner'],
                        ] as const
                      ).map(([sh, lbl]) => (
                        <button
                          key={sh}
                          type="button"
                          onClick={() => setShelfShape(sh)}
                          className={`h-9 rounded border text-[11px] font-bold ${
                            shelfShape === sh
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  {shelfShape === 'l_corner' ? (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                        Corner Turn Side
                      </label>
                      <div className="grid grid-cols-2 gap-1">
                        {(['left', 'right'] as const).map((cs) => (
                          <button
                            key={cs}
                            type="button"
                            onClick={() => setShelfCornerSide(cs)}
                            className={`h-9 rounded border text-[11px] font-bold uppercase ${
                              shelfCornerSide === cs
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                            }`}
                          >
                            {cs} 90°
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-end pb-1 text-[10px] text-zinc-500">
                      Tip: Drag any shelf across walls or up/down directly in 3D.
                    </div>
                  )}
                </div>

                {shelfShape === 'l_corner' && (
                  <DimensionInput
                    compact
                    label="90° Corner Return Leg Length"
                    valueMm={shelfReturnLenMm}
                    unit={specs.unit}
                    minMm={250}
                    maxMm={1800}
                    onChangeMm={setShelfReturnLenMm}
                  />
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <DimensionInput
                    compact
                    label="X From Wall Left"
                    valueMm={winXMm}
                    unit={specs.unit}
                    minMm={0}
                    maxMm={activeWall?.lengthMm ?? 4500}
                    onChangeMm={setWinXMm}
                  />
                  <DimensionInput
                    compact
                    label="Window Width"
                    valueMm={winWidthMm}
                    unit={specs.unit}
                    minMm={450}
                    maxMm={3000}
                    onChangeMm={setWinWidthMm}
                  />
                  <DimensionInput
                    compact
                    label="Window Height"
                    valueMm={winHeightMm}
                    unit={specs.unit}
                    minMm={450}
                    maxMm={2200}
                    onChangeMm={setWinHeightMm}
                  />
                  <DimensionInput
                    compact
                    label="Sill Height (From Floor)"
                    valueMm={winSillMm}
                    unit={specs.unit}
                    minMm={600}
                    maxMm={1800}
                    onChangeMm={setWinSillMm}
                  />
                  <DimensionInput
                    compact
                    label="Casing Trim Width"
                    valueMm={winCasingMm}
                    unit={specs.unit}
                    minMm={0}
                    maxMm={160}
                    onChangeMm={setWinCasingMm}
                  />
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Window Style
                    </label>
                    <select
                      value={winStyle}
                      onChange={(e) => setWinStyle(e.target.value as WindowStyle)}
                      className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="casement_pair">Casement Pair</option>
                      <option value="double_hung">Double-Hung</option>
                      <option value="picture">Picture Window</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleAddWindow()}
                  className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded bg-zinc-900 px-4 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                >
                  <Plus className="h-4 w-4" />
                  Add Window to {activeWall?.name}
                </button>
              </div>

              {/* Active Windows List */}
              <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  Room Windows ({allRoomWindows.length}) · Auto-Collision Protected
                </div>
                <p className="text-[11px] text-zinc-500">
                  Upper cabinets, tall units, and floating shelves automatically snap to window
                  casing edges and flag collisions if they overlap trim or glass.
                </p>
                {allRoomWindows.length === 0 ? (
                  <div className="rounded border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-400 dark:border-zinc-700">
                    No windows on this room yet. Add a Sink or Lakeview window on the left.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {allRoomWindows.map(({ wall, win }) => (
                      <div
                        key={win.id}
                        className="flex items-center justify-between rounded border border-zinc-200 bg-white px-3 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900"
                      >
                        <div>
                          <div className="font-bold">
                            <span className="mr-1.5 font-mono text-zinc-500">{win.label}</span>
                            {win.name}
                          </div>
                          <div className="font-mono text-[10px] text-zinc-500">
                            {wall.name} · X {formatDimension(win.xMm, specs.unit, 0)} ·{' '}
                            {formatDimension(win.widthMm, specs.unit, 0)} W ×{' '}
                            {formatDimension(win.heightMm, specs.unit, 0)} H · Sill{' '}
                            {formatDimension(win.sillElevationMm, specs.unit, 0)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteWindow(wall, win.id)}
                          className="rounded p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'shelves' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-3.5">
                <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  Floating Shelf Presets
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SHELF_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => {
                        setShelfName(p.name);
                        setShelfWidthMm(p.widthMm);
                        setShelfDepthMm(p.depthMm);
                        setShelfThicknessMm(p.thicknessMm);
                        setShelfElevationMm(p.elevationMm);
                        setShelfConstruction(p.construction);
                        setShelfLedZone(p.lightingZone);
                        setShelfShape(p.shape ?? 'straight');
                        if (p.returnLegLengthMm) setShelfReturnLenMm(p.returnLegLengthMm);
                        if (p.cornerSide) setShelfCornerSide(p.cornerSide);
                      }}
                      className="rounded border border-zinc-200 bg-zinc-50 p-2 text-left text-[11px] font-semibold hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <div className="font-bold">{p.name}</div>
                      <div className="font-mono text-[10px] text-zinc-500">
                        {p.construction === 'torsion_box' ? 'Torsion Box' : 'Solid Slab'} ·{' '}
                        {p.lightingZone === 'none' ? 'Unlit' : 'Recessed LED'}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                      Assigned Wall
                    </label>
                    <select
                      value={targetWallId}
                      onChange={(e) => setTargetWallId(e.target.value)}
                      className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      {perimeterWalls.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                      Shelf Name
                    </label>
                    <input
                      type="text"
                      value={shelfName}
                      onChange={(e) => setShelfName(e.target.value)}
                      className="h-9 w-full rounded border border-zinc-300 bg-white px-2.5 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                      Shelf Shape
                    </label>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['straight', 'Straight'],
                          ['l_corner', '90° L-Corner'],
                        ] as const
                      ).map(([sh, lbl]) => (
                        <button
                          key={sh}
                          type="button"
                          onClick={() => setShelfShape(sh)}
                          className={`h-9 rounded border text-[11px] font-bold ${
                            shelfShape === sh
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  {shelfShape === 'l_corner' ? (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                        Corner Turn Side
                      </label>
                      <div className="grid grid-cols-2 gap-1">
                        {(['left', 'right'] as const).map((cs) => (
                          <button
                            key={cs}
                            type="button"
                            onClick={() => setShelfCornerSide(cs)}
                            className={`h-9 rounded border text-[11px] font-bold uppercase ${
                              shelfCornerSide === cs
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                            }`}
                          >
                            {cs} 90°
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-end pb-1 text-[10px] text-zinc-500">
                      Tip: Drag any shelf across walls or up/down directly in 3D.
                    </div>
                  )}
                </div>

                {shelfShape === 'l_corner' && (
                  <DimensionInput
                    compact
                    label="90° Corner Return Leg Length"
                    valueMm={shelfReturnLenMm}
                    unit={specs.unit}
                    minMm={250}
                    maxMm={1800}
                    onChangeMm={setShelfReturnLenMm}
                  />
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <DimensionInput
                    compact
                    label="Shelf Width"
                    valueMm={shelfWidthMm}
                    unit={specs.unit}
                    minMm={300}
                    maxMm={2400}
                    onChangeMm={setShelfWidthMm}
                  />
                  <DimensionInput
                    compact
                    label="Shelf Depth"
                    valueMm={shelfDepthMm}
                    unit={specs.unit}
                    minMm={150}
                    maxMm={400}
                    onChangeMm={setShelfDepthMm}
                  />
                  <DimensionInput
                    compact
                    label="Slab Thickness"
                    valueMm={shelfThicknessMm}
                    unit={specs.unit}
                    minMm={35}
                    maxMm={90}
                    onChangeMm={setShelfThicknessMm}
                  />
                  <DimensionInput
                    compact
                    label="Mount Elevation (Floor to Bottom)"
                    valueMm={shelfElevationMm}
                    unit={specs.unit}
                    minMm={1000}
                    maxMm={2300}
                    onChangeMm={setShelfElevationMm}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                      Shop Construction
                    </label>
                    <select
                      value={shelfConstruction}
                      onChange={(e) =>
                        setShelfConstruction(e.target.value as FloatingShelfConstruction)
                      }
                      className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="torsion_box">Torsion Box (Hollow LED Wire Chase)</option>
                      <option value="solid_slab">Solid 8/4 Hardwood Slab</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                      Hidden Bracket
                    </label>
                    <select
                      value={shelfBracket}
                      onChange={(e) => setShelfBracket(e.target.value as FloatingShelfBracket)}
                      className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="hidden_steel_rods">1/2&quot; Hidden Steel Rods</option>
                      <option value="hovr_cleat">Hovr Interlocking Bracket</option>
                      <option value="french_cleat">Recessed 45° French Cleat</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                    Integrated Recessed LED Groove
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['under_back_wash', 'Under Back-Wall Wash (22mm)'],
                        ['under_front_task', 'Under Front Task (55mm)'],
                        ['top_and_under', 'Top + Under Dual Glow'],
                        ['none', 'No Lighting'],
                      ] as const
                    ).map(([zid, lbl]) => (
                      <button
                        key={zid}
                        type="button"
                        onClick={() => setShelfLedZone(zid)}
                        className={`min-h-8 rounded border px-2 text-left text-[11px] font-bold ${
                          shelfLedZone === zid
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleAddShelf()}
                  className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded bg-zinc-900 px-4 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                >
                  <Plus className="h-4 w-4" />
                  Add Floating Shelf to 3D &amp; Cut List
                </button>
              </div>

              {/* Shop Build Preview for Floating Shelf */}
              <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  Garage Shop Construction &amp; Wire Routing
                </div>
                <ul className="list-disc space-y-2 pl-4 text-[11px] text-zinc-700 dark:text-zinc-300">
                  <li>
                    <strong>Torsion Box Advantage:</strong> Uses 1/2&quot; top/bottom veneer skins
                    over a 3/4&quot; internal cleat &amp; ribs with a mitered solid hardwood front/end
                    wrap — stays dead flat and creates a hollow cavity to conceal 18/2 low-voltage LED
                    wiring cleanly.
                  </li>
                  <li>
                    <strong>Stopped LED Groove (No CNC):</strong> Route a{' '}
                    <strong>
                      {specs.ledGrooveWidthMm ?? 17.5}mm W × {specs.ledGrooveDepthMm ?? 8.5}mm D
                    </strong>{' '}
                    stopped dado on your DeWalt router table using clamped start/stop blocks{' '}
                    <strong>25mm</strong> from each exposed end (or plunge router on Festool guide
                    rail).
                  </li>
                  <li>
                    <strong>Pre-Drywall Rough-In:</strong> Stub an 18/2 CL2 low-voltage whip out of
                    the wall centered directly behind the mounting bracket so zero wires show once the
                    shelf slides onto the rods!
                  </li>
                </ul>
              </div>
            </div>
          )}

          {tab === 'lighting' && (
            <div className="space-y-5">
              {/* Interactive Recessed Groove Blueprint SVG */}
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                      Recessed LED Groove Cross-Section Blueprint (No CNC)
                    </div>
                    <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Exact placement for Upper Task, Backlit Interior Display &amp; Floating Shelf
                      Channels
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onBatchAddUnderCabLed()}
                    className="flex min-h-8 items-center gap-1.5 rounded bg-amber-500 px-3 text-[11px] font-bold text-zinc-950 hover:bg-amber-400"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Add Under-Cab LED to All Uppers
                  </button>
                </div>

                <svg
                  viewBox="0 0 760 220"
                  className="w-full rounded border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                >
                  {/* Panel 1: Upper Under-Cabinet Bottom Deck */}
                  <g transform="translate(15, 16)">
                    <text x="0" y="12" fontSize="11" fontWeight="700" fill="#18181b">
                      1. Upper Bottom Deck (Underside)
                    </text>
                    <text x="0" y="25" fontSize="9.5" fill="#71717a">
                      Table Saw Dado Stack BEFORE Assembly
                    </text>
                    {/* Back Wall */}
                    <rect x="8" y="38" width="12" height="125" fill="#e4e4e7" stroke="#a1a1aa" />
                    {/* Back Panel */}
                    <rect x="20" y="42" width="16" height="90" fill="#d4b88c" stroke="#52525b" />
                    {/* Bottom Deck 18.5mm */}
                    <rect x="20" y="114" width="175" height="22" fill="#e5cfa8" stroke="#27272a" />
                    {/* Door Front */}
                    <rect x="197" y="42" width="16" height="96" fill="#c7a572" stroke="#27272a" />
                    {/* Back-set groove (30mm) */}
                    <rect x="52" y="125" width="18" height="11" fill="#fde68a" stroke="#d97706" />
                    <text x="38" y="156" fontSize="8.5" fill="#b45309" fontWeight="700">
                      Wall-Wash (30mm)
                    </text>
                    {/* Front-set groove (60mm) */}
                    <rect x="132" y="125" width="18" height="11" fill="#fbbf24" stroke="#b45309" />
                    <text x="112" y="156" fontSize="8.5" fill="#18181b" fontWeight="700">
                      Task (60mm fr. front)
                    </text>
                    {/* Wire exit bore */}
                    <line
                      x1="44"
                      y1="130"
                      x2="26"
                      y2="130"
                      stroke="#ef4444"
                      strokeWidth="1.5"
                      strokeDasharray="3,2"
                    />
                    <text x="24" y="176" fontSize="8.5" fill="#dc2626">
                      Ø10mm wire bore → up behind back to crown 24V driver
                    </text>
                  </g>

                  {/* Panel 2: Backlit Display Upper (Plan View) */}
                  <g transform="translate(268, 16)">
                    <text x="0" y="12" fontSize="11" fontWeight="700" fill="#18181b">
                      2. Backlit Interior Cabinet (Top Plan)
                    </text>
                    <text x="0" y="25" fontSize="9.5" fill="#71717a">
                      Vertical Side Grooves + −20mm Shelf Gap
                    </text>
                    {/* Carcass U-shape */}
                    <rect x="10" y="42" width="18" height="118" fill="#e5cfa8" stroke="#27272a" />
                    <rect x="192" y="42" width="18" height="118" fill="#e5cfa8" stroke="#27272a" />
                    <rect x="28" y="42" width="164" height="16" fill="#d4b88c" stroke="#27272a" />
                    {/* Left & Right Rear Vertical LED Grooves */}
                    <rect x="20" y="66" width="8" height="18" fill="#fbbf24" stroke="#b45309" />
                    <rect x="192" y="66" width="8" height="18" fill="#fbbf24" stroke="#b45309" />
                    {/* Adjustable Shelf trimmed -20mm from back! */}
                    <rect
                      x="32"
                      y="90"
                      width="156"
                      height="52"
                      fill="#f3e8d2"
                      stroke="#71717a"
                      strokeDasharray="4,2"
                    />
                    <text x="64" y="118" fontSize="9" fill="#52525b" fontWeight="600">
                      Shelf (−20mm back gap)
                    </text>
                    {/* Glass Frame Door */}
                    <rect x="10" y="162" width="44" height="12" fill="#c7a572" stroke="#27272a" />
                    <rect x="166" y="162" width="44" height="12" fill="#c7a572" stroke="#27272a" />
                    <rect
                      x="54"
                      y="165"
                      width="112"
                      height="6"
                      fill="#bae6fd"
                      stroke="#0284c7"
                    />
                    <text x="48" y="79" fontSize="8.5" fill="#b45309" fontWeight="700">
                      ← Light washes behind shelves →
                    </text>
                    <text x="58" y="188" fontSize="8.5" fill="#0369a1" fontWeight="700">
                      Tempered Glass Shaker Frame
                    </text>
                  </g>

                  {/* Panel 3: Floating Shelf Torsion Box */}
                  <g transform="translate(520, 16)">
                    <text x="0" y="12" fontSize="11" fontWeight="700" fill="#18181b">
                      3. Floating Shelf (Side Section)
                    </text>
                    <text x="0" y="25" fontSize="9.5" fill="#71717a">
                      Stopped Dado (25mm stops) + Hollow Chase
                    </text>
                    {/* Wall */}
                    <rect x="8" y="38" width="14" height="130" fill="#e4e4e7" stroke="#a1a1aa" />
                    {/* Wall Cleat */}
                    <rect x="22" y="76" width="18" height="32" fill="#d4b88c" stroke="#52525b" />
                    {/* Top & Bottom Skins */}
                    <rect x="22" y="64" width="178" height="12" fill="#e5cfa8" stroke="#27272a" />
                    <rect x="22" y="108" width="178" height="12" fill="#e5cfa8" stroke="#27272a" />
                    {/* Solid Front Band */}
                    <rect x="200" y="64" width="16" height="56" fill="#c7a572" stroke="#27272a" />
                    {/* Stopped Underside LED Groove */}
                    <rect x="46" y="111" width="18" height="9" fill="#fbbf24" stroke="#b45309" />
                    {/* Wire path through hollow core into wall whip */}
                    <path
                      d="M 55 111 L 55 92 L 15 92"
                      fill="none"
                      stroke="#dc2626"
                      strokeWidth="1.8"
                      strokeDasharray="3,2"
                    />
                    <text x="68" y="95" fontSize="8.5" fill="#71717a" fontWeight="600">
                      Hollow 18/2 Wire Bay
                    </text>
                    <text x="26" y="142" fontSize="8.5" fill="#b45309" fontWeight="700">
                      Stopped groove (25mm fr. ends)
                    </text>
                    <text x="26" y="158" fontSize="8.5" fill="#dc2626">
                      Pre-wire 18/2 whip before drywall!
                    </text>
                  </g>
                </svg>
              </div>

              {/* Global LED Channel Profile & Color Temp Settings */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                  <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                    Recessed Aluminum Channel &amp; Groove Spec
                  </div>
                  <div className="space-y-1.5">
                    {LED_CHANNEL_PROFILES.map((prof) => {
                      const active = (specs.ledChannelProfile ?? 'standard_17x8') === prof.id;
                      return (
                        <button
                          key={prof.id}
                          type="button"
                          onClick={() => handleSelectProfile(prof.id)}
                          className={`w-full rounded border p-2.5 text-left transition ${
                            active
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-200 bg-zinc-50 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950'
                          }`}
                        >
                          <div className="text-xs font-bold">{prof.label}</div>
                          <div
                            className={`mt-0.5 text-[10px] ${
                              active ? 'opacity-80' : 'text-zinc-500'
                            }`}
                          >
                            {prof.detail}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {specs.ledChannelProfile !== 'corner_45' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <DimensionInput
                        compact
                        label="Groove Width (Dado)"
                        valueMm={specs.ledGrooveWidthMm ?? 17.5}
                        unit={specs.unit}
                        minMm={8}
                        maxMm={25}
                        onChangeMm={(v) => onUpdateSpecs?.({ ledGrooveWidthMm: v })}
                      />
                      <DimensionInput
                        compact
                        label="Groove Depth (Max 9mm)"
                        valueMm={specs.ledGrooveDepthMm ?? 8.5}
                        unit={specs.unit}
                        minMm={5}
                        maxMm={12}
                        onChangeMm={(v) => onUpdateSpecs?.({ ledGrooveDepthMm: v })}
                      />
                    </div>
                  )}

                  <div>
                    <div className="mb-1 text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                      24V COB LED Color Temperature
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          [2700, '2700K Warm'],
                          [3000, '3000K Neutral'],
                          [4000, '4000K Crisp'],
                        ] as [LedColorTempK, string][]
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => onUpdateSpecs?.({ ledColorTempK: k })}
                          className={`min-h-8 rounded border text-[11px] font-bold ${
                            (specs.ledColorTempK ?? 3000) === k
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Live Room Lighting Hardware BOM & Rough-In Checklist */}
                <div className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                      Live Room Lighting BOM
                    </span>
                    <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      Est. ${lightingBom.estimatedLightingCostUsd.toFixed(0)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                    <div>
                      <div className="text-[9px] text-zinc-500 uppercase">Total Channel Run</div>
                      <div className="font-bold">
                        {lightingBom.totalChannelLinearFt} ft (
                        {roundMm(lightingBom.totalChannelLinearMm / 1000, 2)} m)
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] text-zinc-500 uppercase">Total 24V Load</div>
                      <div className="font-bold">{lightingBom.totalWatts} W</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-zinc-500 uppercase">2m Extrusion Sticks</div>
                      <div className="font-bold">{lightingBom.aluminumSticks2mNeeded} sticks</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-zinc-500 uppercase">24V COB 5m Reels</div>
                      <div className="font-bold">{lightingBom.cobTapeReels5mNeeded} reels</div>
                    </div>
                  </div>

                  <div className="rounded border border-zinc-200 bg-white p-2.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="font-bold text-zinc-900 dark:text-white">
                      Driver: {lightingBom.recommendedDriverSpec}
                    </div>
                    {lightingBom.wire18_2LinearFt > 0 && (
                      <div className="mt-0.5 text-zinc-500">
                        Low-Voltage Wire: ~{lightingBom.wire18_2LinearFt} ft of 18/2 CL2 in-wall
                        wire
                      </div>
                    )}
                  </div>

                  {lightingBom.roughInChecklist.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold tracking-wider text-amber-700 uppercase dark:text-amber-400">
                        Electrical &amp; Shop Rough-In Notes
                      </div>
                      <ul className="list-disc space-y-1 pl-4 text-[11px] text-zinc-600 dark:text-zinc-300">
                        {lightingBom.roughInChecklist.map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* Per-Cabinet Recessed Groove Milling Schedule */}
              <div className="space-y-2">
                <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  Active Recessed Groove Milling Schedule ({lightingBom.grooves.length} runs)
                </div>
                {lightingBom.grooves.length === 0 ? (
                  <div className="rounded border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-500 dark:border-zinc-700">
                    No LED zones enabled yet. Click &quot;Add Under-Cab LED to All Uppers&quot;
                    above, or select any cabinet in 3D and turn on Under-Cabinet, Backlit Interior,
                    Glass Door, or Toe-Kick Glow in the Inspector!
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-200 rounded border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                    {lightingBom.grooves.map((g) => (
                      <div key={g.id} className="space-y-1 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold">
                            <span className="mr-1.5 font-mono text-zinc-500">{g.cabinetLabel}</span>
                            {g.zoneLabel} ·{' '}
                            <span className="text-zinc-500">{g.targetPart}</span>
                          </div>
                          <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                            {g.quantity}× {formatDimension(g.lengthMm, specs.unit, 0)} ·{' '}
                            {g.grooveWidthMm > 0
                              ? `${g.grooveWidthMm}×${g.grooveDepthMm}mm dado`
                              : '45° corner'}{' '}
                            · {g.watts}W
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                          <strong>Setup:</strong> {g.shopMethod}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          <strong>Wiring:</strong> {g.wireExitCallout}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
