import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei';
import {
  Camera,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Ruler,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { db } from '../db/database';
import type { Cabinet, CabinetType } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { buildCabinet } from '../engine/cabinetEngine';
import { formatDimension } from '../utils/units';
import { Cabinet3DModel, type SelectedPartInfo } from './Cabinet3DModel';
import { Elevations2DView } from './Elevations2DView';

interface Viewer3DTabProps {
  roomId: string | undefined;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  onSendClayToRender: (pngDataUrl: string) => void;
}

class CanvasErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-slate-300">
          <p className="text-sm font-bold">3D WebGL context interrupted by iPadOS Safari.</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onReset();
            }}
            className="min-h-11 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950"
          >
            Reload 3D Viewport
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function WebGLContextGuard({
  onContextStatus,
  depsKey,
}: {
  onContextStatus: (lost: boolean) => void;
  depsKey: string;
}) {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    invalidate();
  }, [depsKey, invalidate]);

  useEffect(() => {
    const canvas = gl.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
      onContextStatus(true);
    };
    const onRestored = () => {
      onContextStatus(false);
      invalidate();
    };
    canvas.addEventListener('webglcontextlost', onLost, false);
    canvas.addEventListener('webglcontextrestored', onRestored, false);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [gl, invalidate, onContextStatus]);

  return null;
}

const CABINET_TEMPLATES: {
  type: CabinetType;
  labelPrefix: string;
  name: string;
  width: number;
  height: number;
  depth: number;
  build: () => Partial<Cabinet>;
}[] = [
  {
    type: 'base_drawer_bank',
    labelPrefix: 'DB',
    name: '30" 3-Drawer Base Bank',
    width: 762,
    height: 868,
    depth: 610,
    build: () => ({
      doorConfig: { count: 0 },
      drawerStack: [
        { id: `s-${Date.now()}-1`, moduleUnits32mm: 5, slotType: 'drawer', label: 'Top Drawer' },
        { id: `s-${Date.now()}-2`, moduleUnits32mm: 9, slotType: 'drawer', label: 'Mid Drawer' },
        { id: `s-${Date.now()}-3`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Deep Drawer' },
      ],
      shelfCount: 0,
    }),
  },
  {
    type: 'base_door',
    labelPrefix: 'B',
    name: '24" Base Door + Top Drawer',
    width: 610,
    height: 868,
    depth: 610,
    build: () => ({
      doorConfig: { count: 1, swing: 'left' },
      drawerStack: [
        { id: `s-${Date.now()}-1`, moduleUnits32mm: 5, slotType: 'drawer', label: 'Top Drawer' },
      ],
      shelfCount: 1,
    }),
  },
  {
    type: 'wall',
    labelPrefix: 'W',
    name: '30" Shaker Wall Upper',
    width: 762,
    height: 928,
    depth: 330,
    build: () => ({
      doorConfig: { count: 2, swing: 'pair' },
      drawerStack: [],
      shelfCount: 2,
      adjacentToBacksplash: true,
    }),
  },
  {
    type: 'induction_cooktop_base',
    labelPrefix: 'IC',
    name: '36" Induction Cooktop Base',
    width: 914,
    height: 868,
    depth: 610,
    build: () => ({
      doorConfig: { count: 0 },
      drawerStack: [
        { id: `s-${Date.now()}-1`, moduleUnits32mm: 5, slotType: 'false_front', label: 'Induction Airflow' },
        { id: `s-${Date.now()}-2`, moduleUnits32mm: 9, slotType: 'drawer', label: 'Pan Drawer' },
        { id: `s-${Date.now()}-3`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Pot Drawer' },
      ],
      inductionConfig: { topZoneType: 'false_front', airflowClearanceHeight: 140 },
    }),
  },
  {
    type: 'appliance_cabinet',
    labelPrefix: 'APP',
    name: 'Built-In Coffee / Microwave Tall',
    width: 660,
    height: 2148,
    depth: 610,
    build: () => ({
      doorConfig: { count: 2, swing: 'pair' },
      drawerStack: [
        { id: `s-${Date.now()}-1`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Lower Drawer 1' },
        { id: `s-${Date.now()}-2`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Lower Drawer 2' },
      ],
      applianceConfig: {
        applianceName: 'Built-In Coffee Machine',
        cutoutWidth: 560,
        cutoutHeight: 450,
        cutoutElevationFromBottom: 640,
        ventilatedBack: true,
        reinforcedShelf: true,
      },
    }),
  },
  {
    type: 'island_feeding_niche',
    labelPrefix: 'FN',
    name: 'Island Dog Feeding Station Niche',
    width: 610,
    height: 868,
    depth: 610,
    build: () => ({
      doorConfig: { count: 0 },
      drawerStack: [
        { id: `s-${Date.now()}-1`, moduleUnits32mm: 6, slotType: 'drawer', label: 'Treat Drawer' },
      ],
      feedingNicheConfig: {
        nicheHeight: 460,
        recessedToeKick: true,
        moistureResistantFinish: true,
        topDrawerUnits32mm: 6,
      },
    }),
  },
  {
    type: 'undercounter_appliance_opening',
    labelPrefix: 'FR',
    name: '24" Bar Fridge Opening',
    width: 616,
    height: 868,
    depth: 610,
    build: () => ({
      doorConfig: { count: 0 },
      drawerStack: [],
      undercounterConfig: {
        applianceName: '24" Beverage Fridge',
        leftEndPanel: true,
        rightEndPanel: true,
      },
    }),
  },
];

export function Viewer3DTab({
  roomId,
  cabinets,
  specs,
  onSendClayToRender,
}: Viewer3DTabProps) {
  const [viewMode, setViewMode] = useState<'3d' | 'elevations'>('3d');
  const [selectedCabinetId, setSelectedCabinetId] = useState<string | null>(
    () => cabinets[0]?.id ?? null,
  );
  const [selectedPart, setSelectedPart] = useState<SelectedPartInfo | null>(null);
  const [hideDoors, setHideDoors] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [clayMode, setClayMode] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);

  const builds = useMemo(
    () => cabinets.map((c) => buildCabinet(c, specs)),
    [cabinets, specs],
  );

  // Arrange floor cabinets linearly along X with small spacing; wall cabinets aligned above
  const layoutOffsets = useMemo(() => {
    const offsets = new Map<string, number>();
    let floorX = 0;
    let wallX = 0;
    const gap = exploded ? 260 : 60;

    for (const cab of cabinets) {
      if (cab.type === 'wall') {
        offsets.set(cab.id, wallX);
        wallX += cab.width + gap;
      } else {
        offsets.set(cab.id, floorX);
        floorX += cab.width + gap;
      }
    }
    const centerShift = Math.max(floorX, wallX) / 2;
    for (const [id, x] of offsets.entries()) {
      offsets.set(id, x - centerShift);
    }
    return offsets;
  }, [cabinets, exploded]);

  const activeBuild =
    builds.find((b) => b.cabinet.id === selectedCabinetId) ?? builds[0];

  const handleExportClayPng = () => {
    const canvas = canvasWrapperRef.current?.querySelector('canvas');
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `shopcraft-3d-${clayMode ? 'clay' : 'cad'}-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
  };

  const handleSendToAiRender = () => {
    const canvas = canvasWrapperRef.current?.querySelector('canvas');
    if (!canvas) return;
    onSendClayToRender(canvas.toDataURL('image/png'));
  };

  const handleAddCabinet = async (tpl: (typeof CABINET_TEMPLATES)[number]) => {
    if (!roomId) return;
    const count = cabinets.filter((c) => c.type === tpl.type).length + 1;
    const newCab: Cabinet = {
      id: `cab-${Date.now()}`,
      roomId,
      label: `${tpl.labelPrefix}${count}`,
      name: tpl.name,
      type: tpl.type,
      width: tpl.width,
      height: tpl.height,
      depth: tpl.depth,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [],
      shelfCount: 0,
      joineryMethod: 'domino',
      ...tpl.build(),
    };
    await db.cabinets.put(newCab);
    setSelectedCabinetId(newCab.id);
    setShowAddMenu(false);
  };

  const handleDeleteSelected = async () => {
    if (!activeBuild) return;
    await db.cabinets.delete(activeBuild.cabinet.id);
    setSelectedCabinetId(null);
    setSelectedPart(null);
  };

  return (
    <div className="space-y-4">
      {/* Top 3D / Elevation Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`min-h-10 rounded-lg px-3.5 text-xs font-bold ${
                viewMode === '3d'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Interactive 3D
            </button>
            <button
              type="button"
              onClick={() => setViewMode('elevations')}
              className={`flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold ${
                viewMode === 'elevations'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
              2D Elevations &amp; Section
            </button>
          </div>

          {viewMode === '3d' && (
            <>
              <button
                type="button"
                onClick={() => setHideDoors((v) => !v)}
                className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                  hideDoors
                    ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {hideDoors ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {hideDoors ? 'Doors Hidden (Inside View)' : 'Hide Doors/Fronts'}
              </button>

              <button
                type="button"
                onClick={() => setExploded((v) => !v)}
                className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                  exploded
                    ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <Layers className="h-4 w-4" />
                Exploded View
              </button>

              <button
                type="button"
                onClick={() => setClayMode((v) => !v)}
                className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                  clayMode
                    ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    : 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                Clay Shading
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === '3d' && (
            <>
              <button
                type="button"
                onClick={handleExportClayPng}
                className="flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Camera className="h-4 w-4" />
                Save Clay PNG
              </button>
              <button
                type="button"
                onClick={handleSendToAiRender}
                className="flex min-h-11 items-center gap-1.5 rounded-xl border border-violet-500/50 bg-violet-500/15 px-3 text-xs font-bold text-violet-700 hover:bg-violet-500/25 dark:text-violet-300"
              >
                <Sparkles className="h-4 w-4" />
                Send to AI Render
              </button>
            </>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAddMenu((v) => !v)}
              className="flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-slate-950"
            >
              <Plus className="h-4 w-4" />
              Add Cabinet
            </button>
            {showAddMenu && (
              <div className="absolute right-0 z-40 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
                <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Add Standard or Specialized Cabinet
                </div>
                {CABINET_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.type}
                    type="button"
                    onClick={() => void handleAddCabinet(tpl)}
                    className="flex min-h-11 w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-amber-500/15 dark:text-slate-100"
                  >
                    <span>{tpl.name}</span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {tpl.width}mm
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Cabinet Selector Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {builds.map((b) => {
            const active = activeBuild?.cabinet.id === b.cabinet.id;
            return (
              <button
                key={b.cabinet.id}
                type="button"
                onClick={() => {
                  setSelectedCabinetId(b.cabinet.id);
                  setSelectedPart(null);
                }}
                className={`min-h-10 rounded-xl border px-3 text-xs font-bold transition ${
                  active
                    ? 'border-amber-500 bg-amber-500 text-slate-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {b.cabinet.label} · {b.cabinet.name}
              </button>
            );
          })}
        </div>

        {activeBuild && (
          <button
            type="button"
            onClick={() => void handleDeleteSelected()}
            className="flex min-h-10 items-center gap-1 rounded-xl border border-rose-300 px-3 text-xs font-semibold text-rose-600 hover:bg-rose-500/10 dark:border-rose-900 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove {activeBuild.cabinet.label}
          </button>
        )}
      </div>

      {/* 3D VIEWER CANVAS + PART INSPECTOR */}
      {viewMode === '3d' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
          <div
            ref={canvasWrapperRef}
            className="touch-canvas relative h-[460px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 lg:col-span-3 lg:h-[560px] dark:border-slate-800"
          >
            <CanvasErrorBoundary onReset={() => setCanvasKey((k) => k + 1)}>
              <Canvas
                key={canvasKey}
                frameloop="demand"
                shadows
                dpr={[1, 2]}
                gl={{
                  preserveDrawingBuffer: true,
                  antialias: true,
                  powerPreference: 'default',
                }}
                camera={{ position: [2.2, 1.8, 3.2], fov: 42 }}
              >
                <WebGLContextGuard
                  onContextStatus={setContextLost}
                  depsKey={`${builds.length}-${hideDoors}-${exploded}-${clayMode}-${selectedPart?.partId ?? ''}-${activeBuild?.cabinet.id ?? ''}-${specs.carcassThickness}-${specs.blumSlideSeries}`}
                />
                <color attach="background" args={[clayMode ? '#f1f5f9' : '#0f172a']} />
              <ambientLight intensity={clayMode ? 0.85 : 0.65} />
              <directionalLight
                position={[4, 7, 5]}
                intensity={1.1}
                castShadow
                shadow-mapSize={[1024, 1024]}
              />
              <directionalLight position={[-4, 4, -3]} intensity={0.4} />

              <Grid
                args={[12, 12]}
                cellSize={0.3048}
                cellThickness={0.5}
                cellColor={clayMode ? '#cbd5e1' : '#1e293b'}
                sectionSize={1.2192}
                sectionThickness={1}
                sectionColor={clayMode ? '#94a3b8' : '#334155'}
                fadeDistance={10}
                position={[0, 0.001, 0]}
              />

              <ContactShadows
                position={[0, 0.002, 0]}
                opacity={0.35}
                scale={10}
                blur={2}
                far={3}
              />

              {builds.map((b) => (
                <Cabinet3DModel
                  key={b.cabinet.id}
                  build={b}
                  specs={specs}
                  offsetXMm={layoutOffsets.get(b.cabinet.id) ?? 0}
                  selected={activeBuild?.cabinet.id === b.cabinet.id}
                  selectedPartId={selectedPart?.partId ?? null}
                  hideDoors={hideDoors}
                  exploded={exploded}
                  clayMode={clayMode}
                  onSelectCabinet={(id) => setSelectedCabinetId(id)}
                  onSelectPart={(info) => setSelectedPart(info)}
                />
              ))}

              <OrbitControls
                makeDefault
                enableDamping
                dampingFactor={0.08}
                minDistance={0.8}
                maxDistance={9}
                maxPolarAngle={Math.PI / 2 - 0.02}
                target={[0, 0.85, 0]}
              />
              </Canvas>
            </CanvasErrorBoundary>

            {contextLost && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/85 p-4 text-center">
                <p className="text-sm font-bold text-amber-300">
                  WebGL paused while iPad slept — tap to restore 3D view.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setContextLost(false);
                    setCanvasKey((k) => k + 1);
                  }}
                  className="min-h-11 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950"
                >
                  Restore 3D Scene
                </button>
              </div>
            )}

            <div className="pointer-events-none absolute bottom-3 left-3 rounded-xl bg-slate-950/75 px-3 py-1.5 text-[11px] font-medium text-slate-200 backdrop-blur-xs">
              1-finger drag to orbit · Pinch to zoom · Tap any panel to inspect dimensions
            </div>
          </div>

          {/* Part Inspector Sidebar */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Part &amp; Cabinet Inspector
            </h3>

            {selectedPart ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                  <div className="font-mono text-xs font-black text-amber-700 dark:text-amber-300">
                    [{selectedPart.cabinetLabel}] {selectedPart.cabinetName}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                    {selectedPart.partName}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs">
                  <div className="rounded-lg bg-slate-100 p-2 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">Length</div>
                    <div className="font-bold">
                      {formatDimension(selectedPart.lengthMm, specs.unit)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-100 p-2 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">Width</div>
                    <div className="font-bold">
                      {formatDimension(selectedPart.widthMm, specs.unit)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-100 p-2 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">Thick</div>
                    <div className="font-bold">
                      {formatDimension(selectedPart.thicknessMm, specs.unit, 2)}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div>
                    <span className="font-semibold text-slate-500">Material:</span>{' '}
                    <span className="text-slate-900 dark:text-white">
                      {selectedPart.materialLabel}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-500">Edge Banding:</span>{' '}
                    <span className="text-slate-900 dark:text-white">
                      {selectedPart.edgeBandingText}
                    </span>
                  </div>
                  {selectedPart.millingNotes.length > 0 && (
                    <div className="rounded-lg bg-slate-100 p-2.5 text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                      <div className="mb-1 font-bold text-slate-500">Milling Notes:</div>
                      <ul className="list-disc space-y-1 pl-4">
                        {selectedPart.millingNotes.map((n, idx) => (
                          <li key={idx}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            ) : activeBuild ? (
              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl bg-slate-100 p-3 dark:bg-slate-950">
                  <div className="font-mono font-black text-amber-600 dark:text-amber-400">
                    [{activeBuild.cabinet.label}]
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {activeBuild.cabinet.name}
                  </div>
                  <div className="mt-1 font-mono text-slate-500">
                    {formatDimension(activeBuild.cabinet.width, specs.unit)} W ×{' '}
                    {formatDimension(activeBuild.cabinet.height, specs.unit)} H ×{' '}
                    {formatDimension(activeBuild.cabinet.depth, specs.unit)} D
                  </div>
                </div>
                <div className="space-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  <div>Opening W: {formatDimension(activeBuild.openingWidth, specs.unit)}</div>
                  <div>Interior D: {formatDimension(activeBuild.interiorDepth, specs.unit)}</div>
                  <div>Door Overlay: {formatDimension(activeBuild.calculatedDoorOverlay, specs.unit, 2)}</div>
                  <div>Parts Count: {activeBuild.parts.length} line items</div>
                  <div>Drawers: {activeBuild.drawers.length} Blum boxes</div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Tap any 3D carcass side, maple drawer box, or Shaker door to inspect exact cut specs.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Add a cabinet to inspect its 3D geometry and parts.
              </p>
            )}
          </div>
        </div>
      )}

      {/* 2D DIMENSIONED ELEVATIONS & SIDE CROSS-SECTION */}
      {viewMode === 'elevations' && activeBuild && (
        <Elevations2DView build={activeBuild} specs={specs} />
      )}
    </div>
  );
}
