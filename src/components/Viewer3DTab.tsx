import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import {
  Camera,
  Focus,
  Layers,
  Plus,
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

type CameraPreset = '3d' | 'front' | 'side' | 'top';

interface Viewer3DTabProps {
  roomId: string | undefined;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  forcedMode?: '3d' | 'elevations';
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
        <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#f4f3ef] p-6 text-center text-zinc-700">
          <p className="text-sm font-semibold">3D WebGL context paused by iPadOS Safari.</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onReset();
            }}
            className="min-h-10 rounded bg-zinc-900 px-4 text-xs font-bold tracking-wider text-white uppercase"
          >
            Reload 3D Studio
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function StudioCameraRig({
  preset,
  isolated,
  onContextStatus,
  depsKey,
}: {
  preset: CameraPreset;
  isolated: boolean;
  onContextStatus: (lost: boolean) => void;
  depsKey: string;
}) {
  const { camera, gl, invalidate } = useThree();

  useEffect(() => {
    const d = isolated ? 1.8 : 3.2;
    if (preset === 'front') {
      camera.position.set(0, 1.05, d);
    } else if (preset === 'side') {
      camera.position.set(d, 1.05, 0.01);
    } else if (preset === 'top') {
      camera.position.set(0, d + 1.4, 0.25);
    } else {
      camera.position.set(d * 0.68, d * 0.56, d * 0.96);
    }
    camera.lookAt(0, 0.85, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [preset, isolated, camera, invalidate]);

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
  forcedMode = '3d',
  onSendClayToRender,
}: Viewer3DTabProps) {
  const [selectedCabinetId, setSelectedCabinetId] = useState<string | null>(
    () => cabinets[0]?.id ?? null,
  );
  const [selectedPart, setSelectedPart] = useState<SelectedPartInfo | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('3d');
  const [hideDoors, setHideDoors] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [isolated, setIsolated] = useState(false);
  const [clayMode, setClayMode] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);

  const builds = useMemo(
    () => cabinets.map((c) => buildCabinet(c, specs)),
    [cabinets, specs],
  );

  const activeBuild =
    builds.find((b) => b.cabinet.id === selectedCabinetId) ?? builds[0];

  const visibleBuilds = useMemo(() => {
    if (isolated && activeBuild) return [activeBuild];
    return builds;
  }, [builds, isolated, activeBuild]);

  const layoutOffsets = useMemo(() => {
    const offsets = new Map<string, number>();
    if (isolated && activeBuild) {
      offsets.set(activeBuild.cabinet.id, -activeBuild.cabinet.width / 2);
      return offsets;
    }
    let floorX = 0;
    let wallX = 0;
    const gap = exploded ? 260 : 32;

    for (const b of visibleBuilds) {
      if (b.cabinet.type === 'wall') {
        offsets.set(b.cabinet.id, wallX);
        wallX += b.cabinet.width + gap;
      } else {
        offsets.set(b.cabinet.id, floorX);
        floorX += b.cabinet.width + gap;
      }
    }
    const centerShift = Math.max(floorX, wallX) / 2;
    for (const [id, x] of offsets.entries()) {
      offsets.set(id, x - centerShift);
    }
    return offsets;
  }, [visibleBuilds, exploded, isolated, activeBuild]);

  const handleExportClayPng = () => {
    const canvas = canvasWrapperRef.current?.querySelector('canvas');
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `shopcraft-3d-${clayMode ? 'clay' : 'studio'}-${new Date().toISOString().slice(0, 10)}.png`;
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
    setIsolated(false);
  };

  // PLANS & ELEVATIONS VIEW
  if (forcedMode === 'elevations') {
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        {/* Clean Cabinet Selector Strip */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-200 pb-3 dark:border-zinc-800">
          {builds.map((b) => {
            const active = activeBuild?.cabinet.id === b.cabinet.id;
            return (
              <button
                key={b.cabinet.id}
                type="button"
                onClick={() => setSelectedCabinetId(b.cabinet.id)}
                className={`min-h-9 rounded border px-3 text-xs font-semibold transition ${
                  active
                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                    : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                }`}
              >
                <span className="font-mono font-bold">{b.cabinet.label}</span> · {b.cabinet.name}
              </button>
            );
          })}
        </div>
        {activeBuild && <Elevations2DView build={activeBuild} specs={specs} />}
      </div>
    );
  }

  // FULL-BLEED ARCHITECTURAL 3D STUDIO WORKSPACE (Josh CabShopOS Style!)
  return (
    <div className="flex h-full min-h-[540px] flex-col lg:flex-row">
      {/* Left/Center: Full-Bleed Architectural 3D Viewport */}
      <div
        ref={canvasWrapperRef}
        className="touch-canvas relative flex-1 bg-[#f4f3ef] dark:bg-zinc-950"
      >
        {/* Floating Minimal Top-Left Viewport Control Bar (Matches Josh's exact white/black strip!) */}
        <div className="pointer-events-auto absolute top-3 right-3 left-3 z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['3d', '3D'],
                ['front', 'Front'],
                ['side', 'Side'],
                ['top', 'Top'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCameraPreset(key)}
                className={`min-h-9 rounded border px-3 text-xs font-semibold shadow-2xs transition ${
                  cameraPreset === key
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-300 bg-white/95 text-zinc-800 hover:border-zinc-500'
                }`}
              >
                {label}
              </button>
            ))}

            <span className="mx-1 hidden h-5 w-px bg-zinc-300 sm:inline-block" />

            <button
              type="button"
              onClick={() => setHideDoors((v) => !v)}
              className={`min-h-9 rounded border px-3 text-xs font-semibold shadow-2xs transition ${
                !hideDoors
                  ? 'border-zinc-900 bg-zinc-900 text-white'
                  : 'border-zinc-300 bg-white/95 text-zinc-800 hover:border-zinc-500'
              }`}
            >
              Fronts
            </button>

            <button
              type="button"
              onClick={() => setExploded((v) => !v)}
              className={`flex min-h-9 items-center gap-1 rounded border px-3 text-xs font-semibold shadow-2xs transition ${
                exploded
                  ? 'border-zinc-900 bg-zinc-900 text-white'
                  : 'border-zinc-300 bg-white/95 text-zinc-800 hover:border-zinc-500'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Explode
            </button>

            <button
              type="button"
              onClick={() => setIsolated((v) => !v)}
              className={`flex min-h-9 items-center gap-1 rounded border px-3 text-xs font-semibold shadow-2xs transition ${
                isolated
                  ? 'border-zinc-900 bg-zinc-900 text-white'
                  : 'border-zinc-300 bg-white/95 text-zinc-800 hover:border-zinc-500'
              }`}
            >
              <Focus className="h-3.5 w-3.5" />
              {isolated ? 'All Cabinets' : 'Isolate'}
            </button>

            <button
              type="button"
              onClick={() => setClayMode((v) => !v)}
              className={`min-h-9 rounded border px-3 text-xs font-semibold shadow-2xs transition ${
                clayMode
                  ? 'border-zinc-900 bg-zinc-900 text-white'
                  : 'border-zinc-300 bg-white/95 text-zinc-800 hover:border-zinc-500'
              }`}
            >
              Clay
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportClayPng}
              className="flex min-h-9 items-center gap-1.5 rounded border border-zinc-300 bg-white/95 px-3 text-xs font-semibold text-zinc-800 shadow-2xs hover:border-zinc-500"
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">PNG</span>
            </button>
            <button
              type="button"
              onClick={handleSendToAiRender}
              className="flex min-h-9 items-center gap-1.5 rounded border border-zinc-900 bg-zinc-900 px-3 text-xs font-semibold text-white shadow-2xs hover:bg-zinc-800"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Render</span>
            </button>
          </div>
        </div>

        {/* Three.js Canvas */}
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
            camera={{ position: [2.2, 1.8, 3.1], fov: 38 }}
          >
            <StudioCameraRig
              preset={cameraPreset}
              isolated={isolated}
              onContextStatus={setContextLost}
              depsKey={`${visibleBuilds.length}-${hideDoors}-${exploded}-${clayMode}-${selectedPart?.partId ?? ''}-${activeBuild?.cabinet.id ?? ''}-${specs.carcassThickness}-${specs.blumSlideSeries}`}
            />
            <color attach="background" args={['#f4f3ef']} />
            <ambientLight intensity={0.82} />
            <directionalLight
              position={[4.5, 7, 5.5]}
              intensity={0.95}
              castShadow
              shadow-mapSize={[1024, 1024]}
            />
            <directionalLight position={[-4, 5, -3]} intensity={0.35} />

            {/* Warm Studio Floor Slab */}
            <mesh position={[0, -0.004, 0.35]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[6.5, 3.8]} />
              <meshStandardMaterial color={clayMode ? '#e4e4e7' : '#d6c19e'} roughness={0.92} />
            </mesh>

            {/* Clean Architectural Back Wall */}
            {!isolated && (
              <mesh position={[0, 1.35, -0.36]} receiveShadow>
                <planeGeometry args={[6.5, 2.7]} />
                <meshStandardMaterial color="#ecebe6" roughness={0.95} />
              </mesh>
            )}

            <ContactShadows
              position={[0, 0.002, 0]}
              opacity={0.28}
              scale={8}
              blur={2.2}
              far={2.8}
            />

            {visibleBuilds.map((b) => (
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
              minDistance={0.75}
              maxDistance={9}
              maxPolarAngle={Math.PI / 2 - 0.01}
              target={[0, 0.85, 0]}
            />
          </Canvas>
        </CanvasErrorBoundary>

        {contextLost && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#f4f3ef]/95 p-4 text-center">
            <p className="text-sm font-semibold text-zinc-800">
              WebGL paused while iPad slept — tap to restore 3D Studio.
            </p>
            <button
              type="button"
              onClick={() => {
                setContextLost(false);
                setCanvasKey((k) => k + 1);
              }}
              className="min-h-10 rounded bg-zinc-900 px-4 text-xs font-bold tracking-wider text-white uppercase"
            >
              Restore 3D Scene
            </button>
          </div>
        )}

        <div className="pointer-events-none absolute bottom-3 left-3 rounded border border-zinc-300/80 bg-white/85 px-2.5 py-1 text-[11px] font-medium text-zinc-600 backdrop-blur-xs">
          Drag to orbit · Pinch to zoom · Tap any panel to inspect dimensions
        </div>
      </div>

      {/* Right Docked Crisp White Inspector & Cabinet Tree (Matches Josh's Right Panel!) */}
      <aside className="flex w-full shrink-0 flex-col border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 lg:w-80 lg:border-t-0 lg:border-l">
        {/* Top Header: Room Cabinets + Add Button */}
        <div className="relative flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <div>
            <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
              Room Cabinets ({builds.length})
            </div>
            <div className="text-xs text-zinc-500">Tap to select · Double-tap to isolate</div>
          </div>

          <button
            type="button"
            onClick={() => setShowAddMenu((v) => !v)}
            className="flex h-9 items-center gap-1 rounded bg-zinc-900 px-2.5 text-[11px] font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>

          {showAddMenu && (
            <div className="absolute top-14 right-3 z-40 w-72 rounded-md border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
              <div className="px-2.5 py-1.5 text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
                Standard &amp; Specialized Cabinets
              </div>
              {CABINET_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.type}
                  type="button"
                  onClick={() => void handleAddCabinet(tpl)}
                  className="flex min-h-10 w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <span>{tpl.name}</span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {formatDimension(tpl.width, specs.unit, 0)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Cabinet List */}
        <div className="max-h-56 divide-y divide-zinc-100 overflow-y-auto border-b border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800 lg:max-h-64">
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
                onDoubleClick={() => {
                  setSelectedCabinetId(b.cabinet.id);
                  setIsolated((v) => !v);
                }}
                className={`flex w-full items-center justify-between px-4 py-2.5 text-left transition ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold">{b.cabinet.label}</span>
                    <span className="truncate text-xs font-medium">{b.cabinet.name}</span>
                  </div>
                </div>
                <span
                  className={`shrink-0 font-mono text-[11px] ${
                    active ? 'opacity-80' : 'text-zinc-400'
                  }`}
                >
                  {formatDimension(b.cabinet.width, specs.unit, 0)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Technical Part / Cabinet Inspector */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
              {selectedPart ? 'Selected Part Specs' : 'Cabinet Specs'}
            </span>
            {activeBuild && (
              <button
                type="button"
                onClick={() => void handleDeleteSelected()}
                className="flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>

          {selectedPart ? (
            <div className="space-y-3 text-xs">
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
                  <div className="font-bold">
                    {formatDimension(selectedPart.lengthMm, specs.unit)}
                  </div>
                </div>
                <div className="p-2">
                  <div className="text-[9px] text-zinc-400 uppercase">Wid</div>
                  <div className="font-bold">
                    {formatDimension(selectedPart.widthMm, specs.unit)}
                  </div>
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
                  <span className="font-medium text-right">{selectedPart.materialLabel}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-zinc-500">Edge Banding</span>
                  <span className="font-medium">{selectedPart.edgeBandingText}</span>
                </div>
              </div>

              {selectedPart.millingNotes.length > 0 && (
                <div className="rounded border border-zinc-200 bg-zinc-50 p-2.5 text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                  <div className="mb-1 text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                    Milling &amp; Joinery Notes
                  </div>
                  <ul className="list-disc space-y-1 pl-4">
                    {selectedPart.millingNotes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : activeBuild ? (
            <div className="space-y-3 text-xs">
              <div className="border-l-2 border-zinc-900 pl-3 dark:border-white">
                <div className="font-mono text-[11px] font-bold text-zinc-500">
                  {activeBuild.cabinet.label}
                </div>
                <div className="text-sm font-bold text-zinc-950 dark:text-white">
                  {activeBuild.cabinet.name}
                </div>
              </div>

              <div className="divide-y divide-zinc-100 border-t border-b border-zinc-100 font-mono text-[11px] dark:divide-zinc-800 dark:border-zinc-800">
                <div className="flex justify-between py-1.5">
                  <span className="font-sans text-zinc-500">Overall W × H × D</span>
                  <span>
                    {formatDimension(activeBuild.cabinet.width, specs.unit, 0)} ×{' '}
                    {formatDimension(activeBuild.cabinet.height, specs.unit, 0)} ×{' '}
                    {formatDimension(activeBuild.cabinet.depth, specs.unit, 0)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="font-sans text-zinc-500">Opening Width</span>
                  <span>{formatDimension(activeBuild.openingWidth, specs.unit)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="font-sans text-zinc-500">Interior Depth</span>
                  <span>{formatDimension(activeBuild.interiorDepth, specs.unit)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="font-sans text-zinc-500">Door Overlay</span>
                  <span>{formatDimension(activeBuild.calculatedDoorOverlay, specs.unit, 2)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="font-sans text-zinc-500">Blum Drawer Boxes</span>
                  <span>{activeBuild.drawers.length}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="font-sans text-zinc-500">Cut Line Items</span>
                  <span>{activeBuild.parts.length}</span>
                </div>
              </div>
              <p className="text-[11px] text-zinc-400">
                Tap any 3D carcass side, drawer box, or Shaker door to inspect individual part specs.
              </p>
            </div>
          ) : (
            <p className="text-xs text-zinc-400">Add a cabinet to inspect its 3D model.</p>
          )}
        </div>
      </aside>
    </div>
  );
}
