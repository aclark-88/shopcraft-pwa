import {
  Component,
  type ComponentRef,
  type MutableRefObject,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Canvas, type ThreeEvent, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Camera,
  CheckCircle2,
  Focus,
  Grid2x2,
  Layers,
  Lightbulb,
  MoveHorizontal,
  Palette,
  Refrigerator,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { db } from '../db/database';
import type {
  AppliancePanelLayout,
  Cabinet,
  ExposedEndTreatment,
  InteriorBacklitMode,
  Room,
  RoomWall,
  RoomWindow,
  ShelfLedZone,
  UnderCabinetLedMode,
} from '../types/cabinet';
import {
  DOOR_STYLE_OPTIONS,
  formatJoineryShort,
  JOINERY_OPTIONS,
  PAINT_COLOR_PRESETS,
  type ShopSpecs,
  WOOD_SPECIES_OPTIONS,
} from '../types/specs';
import { buildCabinet } from '../engine/cabinetEngine';
import {
  analyzeRoomWalls,
  calculateDragDropX,
  DEFAULT_WALL_CABINET_ELEVATION_MM,
  detectWallCollisions,
  findNearestValidX,
  getCabinetTotalWidthMm,
  isElevatedWallUnit,
  optimizeWallRun,
} from '../engine/layoutEngine';
import { getCabinetLedGrooves } from '../engine/lightingEngine';
import { analyzeRoomTrimAndEnds } from '../engine/trimAdvisor';
import { formatDimension, roundMm } from '../utils/units';
import { ApplianceModal } from './ApplianceModal';
import { ArchAndLightingModal, type ArchModalTab } from './ArchAndLightingModal';
import { Cabinet3DModel, type SelectedPartInfo } from './Cabinet3DModel';
import { CabinetLibraryModal } from './CabinetLibraryModal';
import { Elevations2DView } from './Elevations2DView';
import { DimensionInput } from './DimensionInput';
import { Window3DModel } from './Window3DModel';

type CameraPreset = '3d' | 'front' | 'side' | 'top';

interface Viewer3DTabProps {
  room: Room | undefined;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  geminiApiKey?: string;
  forcedMode?: '3d' | 'elevations';
  onUpdateSpecs?: (patch: Partial<ShopSpecs>) => void;
  onSendClayToRender: (pngDataUrl: string) => void;
}

interface WallPlacement3D {
  wall: RoomWall;
  /** Usable horizontal track length in 3D (for islands, spans at least the full parallel primary wall) */
  trackLengthMm: number;
  originXMm: number;
  originZMm: number;
  /** For islands: clear perpendicular walkway (mm) from back perimeter base cabinet fronts */
  aisleMm?: number;
  rotationY: number;
  isIsland: boolean;
}

interface SceneApi {
  camera: THREE.Camera;
  domElement: HTMLCanvasElement;
  invalidate: () => void;
}

interface ActiveDragState {
  cabinetId: string;
  cabinetLabel: string;
  wallId: string;
  isIsland: boolean;
  grabOffsetMm: number;
  grabStartWorldZMm?: number;
  initialAisleMm?: number;
  previewX: number;
  previewAisleMm?: number;
  aisleSnapLabel?: string;
  mode: 'place' | 'swap';
  snapReason?: string;
  swapTargetId?: string;
  swapTargetLabel?: string;
}

const S = 0.001; // mm -> meters
const LONG_PRESS_MS = 300;
const LONG_PRESS_MOVE_TOLERANCE_PX = 12;
const DEFAULT_ISLAND_AISLE_MM = 1140; // ~45" clear walkway
const MIN_ISLAND_AISLE_MM = 762; // 30"
const MAX_ISLAND_AISLE_MM = 2438; // 96"
const NKBA_AISLE_PRESETS = [
  { label: '36"', mm: 914, note: 'Min' },
  { label: '42"', mm: 1067, note: '1-Cook' },
  { label: '48"', mm: 1219, note: '2-Cook' },
  { label: '54"', mm: 1372, note: 'Wide' },
  { label: '60"', mm: 1524, note: 'Open' },
] as const;

function snapIslandAisleMm(
  rawAisleMm: number,
  initialAisleMm: number,
): { aisleMm: number; label?: string } {
  const clamped = roundMm(
    Math.max(MIN_ISLAND_AISLE_MM, Math.min(MAX_ISLAND_AISLE_MM, rawAisleMm)),
  );
  // Keep alleyway rock-steady during pure left/right drags unless intentionally pulled >38mm
  if (Math.abs(clamped - initialAisleMm) < 38) {
    return { aisleMm: initialAisleMm };
  }
  for (const preset of NKBA_AISLE_PRESETS) {
    if (Math.abs(clamped - preset.mm) <= 25) {
      return { aisleMm: preset.mm, label: `NKBA ${preset.label} (${preset.note})` };
    }
  }
  return { aisleMm: clamped };
}

/**
 * Projects a screen pointer coordinate onto a horizontal XZ plane at `planeYMm`.
 * Used for 2-axis (parallel X + perpendicular alleyway Z) island dragging.
 */
function projectPointerToHorizontalXZMm(
  clientX: number,
  clientY: number,
  planeYMm: number,
  camera: THREE.Camera,
  domElement: HTMLCanvasElement,
): { xMm: number; zMm: number } | null {
  const rect = domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);

  const horizPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeYMm * S);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(horizPlane, hit)) return null;
  return { xMm: roundMm(hit.x / S), zMm: roundMm(hit.z / S) };
}

/**
 * Projects a screen pointer coordinate (clientX, clientY) onto a wall's local X axis (in mm).
 * Automatically falls back to a horizontal plane when viewing from steep overhead (Top view).
 */
function projectPointerToWallLocalXMm(
  clientX: number,
  clientY: number,
  wp: WallPlacement3D,
  cabCenterYMm: number,
  cabDepthMm: number,
  camera: THREE.Camera,
  domElement: HTMLCanvasElement,
): number | null {
  const rect = domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);

  const origin = new THREE.Vector3(wp.originXMm * S, 0, wp.originZMm * S);
  const dirX = new THREE.Vector3(Math.cos(wp.rotationY), 0, -Math.sin(wp.rotationY));
  const normalZ = new THREE.Vector3(Math.sin(wp.rotationY), 0, Math.cos(wp.rotationY));

  const hit = new THREE.Vector3();
  const facingDot = Math.abs(raycaster.ray.direction.dot(normalZ));

  if (facingDot >= 0.18) {
    // Intersect vertical plane passing through cabinet mid-depth
    const planePoint = origin.clone().addScaledVector(normalZ, (cabDepthMm / 2) * S);
    const verticalPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(normalZ, planePoint);
    if (!raycaster.ray.intersectPlane(verticalPlane, hit)) return null;
  } else {
    // Top / steep angle fallback: intersect horizontal plane at cabinet vertical center
    const horizPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -cabCenterYMm * S);
    if (!raycaster.ray.intersectPlane(horizPlane, hit)) return null;
  }

  return roundMm(hit.sub(origin).dot(dirX) / S);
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
  singleWall,
  onContextStatus,
  sceneApiRef,
  depsKey,
}: {
  preset: CameraPreset;
  isolated: boolean;
  singleWall: boolean;
  onContextStatus: (lost: boolean) => void;
  sceneApiRef: MutableRefObject<SceneApi | null>;
  depsKey: string;
}) {
  const { camera, gl, invalidate } = useThree();

  useEffect(() => {
    sceneApiRef.current = { camera, domElement: gl.domElement, invalidate };
    return () => {
      sceneApiRef.current = null;
    };
  }, [camera, gl, invalidate, sceneApiRef]);

  useEffect(() => {
    const d = isolated ? 1.85 : singleWall ? 3.5 : 4.5;
    if (preset === 'front') {
      camera.position.set(0, 1.15, d);
    } else if (preset === 'side') {
      camera.position.set(-d, 1.2, 0.35);
    } else if (preset === 'top') {
      camera.position.set(0, d + 1.8, 0.45);
    } else {
      camera.position.set(-d * 0.58, d * 0.54, d * 0.88);
    }
    camera.lookAt(0, 0.85, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [preset, isolated, singleWall, camera, invalidate]);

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

const END_TREATMENT_OPTIONS: { id: ExposedEndTreatment; label: string }[] = [
  { id: 'raw', label: 'Raw / Hidden' },
  { id: 'applied_shaker_panel', label: '3/4" Shaker End Panel' },
  { id: 'veneer_skin', label: '1/4" Veneer Skin' },
  { id: 'finished_veneer', label: 'Finished Veneer Side' },
];

export function Viewer3DTab({
  room,
  cabinets,
  specs,
  geminiApiKey = '',
  forcedMode = '3d',
  onUpdateSpecs,
  onSendClayToRender,
}: Viewer3DTabProps) {
  const [selectedCabinetId, setSelectedCabinetId] = useState<string | null>(
    () => cabinets[0]?.id ?? null,
  );
  const [selectedPart, setSelectedPart] = useState<SelectedPartInfo | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'cabinet' | 'trim'>('cabinet');
  const [activeWallScope, setActiveWallScope] = useState<string>('all');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('3d');
  const [hideDoors, setHideDoors] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [isolated, setIsolated] = useState(false);
  const [clayMode, setClayMode] = useState(false);
  const [dragMode, setDragMode] = useState(false);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [applianceModalOpen, setApplianceModalOpen] = useState(false);
  const [archModalOpen, setArchModalOpen] = useState(false);
  const [archModalTab, setArchModalTab] = useState<ArchModalTab>('windows');
  const [stylePopoverOpen, setStylePopoverOpen] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [layoutToast, setLayoutToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const sceneApiRef = useRef<SceneApi | null>(null);
  const orbitRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const justDraggedRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setLayoutToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setLayoutToast(null), 4200);
  }, []);

  useEffect(() => {
    setActiveWallScope('all');
    setSelectedPart(null);
    setIsolated(false);
  }, [room?.id]);

  const walls: RoomWall[] = useMemo(() => {
    if (room?.walls && room.walls.length > 0) return room.walls;
    return [{ id: 'wall-default', name: 'Main Wall', lengthMm: 3600, hasLedgestoneBacksplash: false }];
  }, [room]);

  const builds = useMemo(
    () => cabinets.map((c) => buildCabinet(c, specs)),
    [cabinets, specs],
  );

  const wallMetrics = useMemo(
    () => analyzeRoomWalls(room, cabinets, specs),
    [room, cabinets, specs],
  );

  const windowsByWallMap = useMemo(() => {
    const map = new Map<string, RoomWindow[]>();
    for (const w of walls) {
      if (w.windows && w.windows.length > 0) map.set(w.id, w.windows);
    }
    return map;
  }, [walls]);

  const allCollisions = useMemo(
    () => detectWallCollisions(cabinets, windowsByWallMap),
    [cabinets, windowsByWallMap],
  );

  const trimRecommendations = useMemo(
    () => analyzeRoomTrimAndEnds(room, cabinets, specs),
    [room, cabinets, specs],
  );
  const urgentTrimCount = useMemo(
    () => trimRecommendations.filter((r) => r.severity === 'action' || r.severity === 'recommended').length,
    [trimRecommendations],
  );

  const collidingCabinetIds = useMemo(() => {
    const ids = new Set<string>();
    for (const col of allCollisions) {
      ids.add(col.cabinetAId);
      ids.add(col.cabinetBId);
    }
    return ids;
  }, [allCollisions]);

  const activeBuild =
    builds.find((b) => b.cabinet.id === selectedCabinetId) ?? builds[0];

  const visibleBuilds = useMemo(() => {
    if (isolated && activeBuild) return [activeBuild];
    if (activeWallScope !== 'all') {
      return builds.filter((b) => (b.cabinet.wallId ?? walls[0].id) === activeWallScope);
    }
    return builds;
  }, [builds, isolated, activeBuild, activeWallScope, walls]);

  const wallPlacements = useMemo<WallPlacement3D[]>(() => {
    const perimeterWalls = walls.filter((w) => !w.name.toLowerCase().includes('island'));
    const islandWalls = walls.filter((w) => w.name.toLowerCase().includes('island'));
    const primaryLen = perimeterWalls[0]?.lengthMm ?? walls[0]?.lengthMm ?? 3600;

    if (activeWallScope !== 'all') {
      const target = walls.find((w) => w.id === activeWallScope) ?? walls[0];
      const isIsland = target.name.toLowerCase().includes('island');
      const trackLengthMm = isIsland ? Math.max(target.lengthMm, primaryLen) : target.lengthMm;
      return [
        {
          wall: target,
          trackLengthMm,
          originXMm: -trackLengthMm / 2,
          originZMm: -350,
          rotationY: 0,
          isIsland,
        },
      ];
    }

    const placements: WallPlacement3D[] = [];
    const backWallZ = islandWalls.length > 0 || perimeterWalls.length > 1 ? -1150 : -350;

    perimeterWalls.forEach((wall, idx) => {
      if (idx === 0) {
        placements.push({
          wall,
          trackLengthMm: wall.lengthMm,
          originXMm: -wall.lengthMm / 2,
          originZMm: backWallZ,
          rotationY: 0,
          isIsland: false,
        });
      } else if (idx === 1) {
        placements.push({
          wall,
          trackLengthMm: wall.lengthMm,
          originXMm: primaryLen / 2,
          originZMm: backWallZ + 680,
          rotationY: -Math.PI / 2,
          isIsland: false,
        });
      } else if (idx === 2) {
        placements.push({
          wall,
          trackLengthMm: wall.lengthMm,
          originXMm: -primaryLen / 2,
          originZMm: backWallZ + 680 + wall.lengthMm,
          rotationY: Math.PI / 2,
          isIsland: false,
        });
      } else {
        placements.push({
          wall,
          trackLengthMm: wall.lengthMm,
          originXMm: -wall.lengthMm / 2,
          originZMm: backWallZ - idx * 900,
          rotationY: 0,
          isIsland: false,
        });
      }
    });

    // Island runs parallel to the full primary back wall with configurable perpendicular alleyway clearance!
    islandWalls.forEach((wall, idx) => {
      const trackLengthMm = Math.max(wall.lengthMm, primaryLen);
      const aisleMm = wall.islandAisleMm ?? DEFAULT_ISLAND_AISLE_MM;
      placements.push({
        wall,
        trackLengthMm,
        originXMm: -trackLengthMm / 2,
        // Perimeter base cabinets protrude 610mm from backWallZ -> clear alleyway = aisleMm
        originZMm: backWallZ + 610 + aisleMm + idx * 1200,
        aisleMm,
        rotationY: 0,
        isIsland: true,
      });
    });

    return placements;
  }, [walls, activeWallScope]);

  const getWallTrackLengthMm = useCallback(
    (wall: RoomWall) => {
      const wp = wallPlacements.find((p) => p.wall.id === wall.id);
      if (wp) return wp.trackLengthMm;
      const isIsland = wall.name.toLowerCase().includes('island');
      if (!isIsland) return wall.lengthMm;
      const primaryLen =
        walls.find((w) => !w.name.toLowerCase().includes('island'))?.lengthMm ?? wall.lengthMm;
      return Math.max(wall.lengthMm, primaryLen);
    },
    [wallPlacements, walls],
  );

  const activeCabinetWall = useMemo(() => {
    if (!activeBuild) return walls[0];
    return walls.find((w) => w.id === activeBuild.cabinet.wallId) ?? walls[0];
  }, [activeBuild, walls]);

  const activeWallMetric = useMemo(
    () => wallMetrics.find((m) => m.wall.id === activeCabinetWall.id),
    [wallMetrics, activeCabinetWall.id],
  );

  const updateIslandAisleMm = useCallback(
    async (wallId: string, nextAisleMm: number) => {
      if (!room) return;
      const clamped = roundMm(
        Math.max(MIN_ISLAND_AISLE_MM, Math.min(MAX_ISLAND_AISLE_MM, nextAisleMm)),
      );
      const nextWalls = room.walls.map((w) =>
        w.id === wallId ? { ...w, islandAisleMm: clamped } : w,
      );
      await db.rooms.put({ ...room, walls: nextWalls, updatedAt: Date.now() });
    },
    [room],
  );

  // Commit final drop (either snapped X placement, perpendicular island alleyway Z, OR clean same-tier swap)
  const commitDragDrop = useCallback(
    async (drag: ActiveDragState) => {
      const draggedCab = cabinets.find((c) => c.id === drag.cabinetId);
      if (!draggedCab) return;
      const wall = walls.find((w) => w.id === drag.wallId) ?? walls[0];

      // Save updated perpendicular alleyway clearance if island was moved forward/back
      const aisleChanged =
        drag.isIsland &&
        drag.previewAisleMm !== undefined &&
        drag.initialAisleMm !== undefined &&
        Math.abs(drag.previewAisleMm - drag.initialAisleMm) >= 1;
      if (aisleChanged && drag.previewAisleMm !== undefined) {
        await updateIslandAisleMm(drag.wallId, drag.previewAisleMm);
      }

      if (drag.mode === 'swap' && drag.swapTargetId) {
        const isWallType = draggedCab.type === 'wall';
        const sameTier = cabinets
          .filter(
            (c) =>
              (c.wallId ?? walls[0].id) === drag.wallId &&
              (c.type === 'wall') === isWallType,
          )
          .sort((a, b) => (a.position?.x ?? 0) - (b.position?.x ?? 0));

        const idxA = sameTier.findIndex((c) => c.id === draggedCab.id);
        const idxB = sameTier.findIndex((c) => c.id === drag.swapTargetId);
        if (idxA >= 0 && idxB >= 0 && idxA !== idxB) {
          const reordered = [...sameTier];
          const tmp = reordered[idxA];
          reordered[idxA] = reordered[idxB];
          reordered[idxB] = tmp;

          let cursorX = Math.min(...sameTier.map((c) => c.position?.x ?? 0));
          const otherTier = cabinets.filter(
            (c) =>
              (c.wallId ?? walls[0].id) === drag.wallId &&
              (c.type === 'wall') !== isWallType,
          );
          const updatedTier: Cabinet[] = [];
          for (const cab of reordered) {
            const check = findNearestValidX(
              cab,
              cursorX,
              [...otherTier, ...updatedTier],
              getWallTrackLengthMm(wall),
            );
            const placed: Cabinet = {
              ...cab,
              position: { ...cab.position, x: check.x },
            };
            updatedTier.push(placed);
            cursorX = roundMm(check.x + getCabinetTotalWidthMm(placed));
          }
          await db.cabinets.bulkPut(updatedTier);
          showToast(`Swapped ${draggedCab.label} ⇄ ${drag.swapTargetLabel}`);
          return;
        }
      }

      // Standard collision-free snapped drop
      const xChanged = Math.abs((draggedCab.position?.x ?? 0) - drag.previewX) >= 0.5;
      if (xChanged) {
        await db.cabinets.put({
          ...draggedCab,
          position: { ...draggedCab.position, x: drag.previewX },
        });
      }

      if (xChanged || aisleChanged) {
        const parts: string[] = [];
        if (xChanged) {
          parts.push(
            `${draggedCab.label} → ${formatDimension(drag.previewX, specs.unit, 0)}${
              drag.snapReason ? ` (${drag.snapReason})` : ''
            }`,
          );
        }
        if (aisleChanged && drag.previewAisleMm !== undefined) {
          parts.push(
            `Alleyway → ${formatDimension(drag.previewAisleMm, specs.unit, 0)}${
              drag.aisleSnapLabel ? ` (${drag.aisleSnapLabel})` : ''
            }`,
          );
        }
        showToast(parts.join(' · '));
      }
    },
    [cabinets, walls, specs.unit, showToast, getWallTrackLengthMm, updateIslandAisleMm],
  );

  // Handle long-press (300ms hold) or immediate Drag-Mode pointer down on any 3D cabinet
  const handlePointerDownCabinet = useCallback(
    (cabinetId: string, e: ThreeEvent<PointerEvent>) => {
      if (isolated || exploded) return;
      if (e.nativeEvent.pointerType === 'mouse' && e.nativeEvent.button !== 0) return;

      const cab = cabinets.find((c) => c.id === cabinetId);
      if (!cab) return;
      const wallId = cab.wallId ?? walls[0].id;
      const wp = wallPlacements.find((p) => p.wall.id === wallId);
      if (!wp) return;

      setSelectedCabinetId(cabinetId);

      const startX = e.nativeEvent.clientX;
      const startY = e.nativeEvent.clientY;
      const activePointerId = e.nativeEvent.pointerId;
      let latestX = startX;
      let latestY = startY;
      let started = false;

      const cabMinY = isElevatedWallUnit(cab)
        ? cab.position?.y > 0
          ? cab.position.y
          : DEFAULT_WALL_CABINET_ELEVATION_MM
        : 0;
      const cabCenterYMm = cabMinY + cab.height / 2;
      const peersOnWall = cabinets.filter(
        (c) => c.id !== cab.id && (c.wallId ?? walls[0].id) === wallId,
      );

      const startDragNow = (cx: number, cy: number) => {
        if (started) return;
        const api = sceneApiRef.current;
        if (!api) return;

        let hitX: number | null = null;
        let startWorldZ: number | undefined;

        if (wp.isIsland && activeWallScope === 'all') {
          const horizHit = projectPointerToHorizontalXZMm(
            cx,
            cy,
            cabCenterYMm,
            api.camera,
            api.domElement,
          );
          if (horizHit) {
            hitX = roundMm(horizHit.xMm - wp.originXMm);
            startWorldZ = horizHit.zMm;
          }
        }
        if (hitX === null) {
          hitX = projectPointerToWallLocalXMm(
            cx,
            cy,
            wp,
            cabCenterYMm,
            cab.depth,
            api.camera,
            api.domElement,
          );
        }
        if (hitX === null) return;

        started = true;
        justDraggedRef.current = true;
        // Cleanly abort OrbitControls' active pointer tracking so iPad touch never gets stuck
        try {
          api.domElement.dispatchEvent(
            new PointerEvent('pointercancel', { pointerId: activePointerId, bubbles: false }),
          );
        } catch {
          // ignore on older browsers
        }
        if (orbitRef.current) orbitRef.current.enabled = false;
        navigator.vibrate?.(15);

        const initAisle = wp.isIsland
          ? (wp.aisleMm ?? wp.wall.islandAisleMm ?? DEFAULT_ISLAND_AISLE_MM)
          : undefined;

        const initialDrag: ActiveDragState = {
          cabinetId: cab.id,
          cabinetLabel: cab.label,
          wallId,
          isIsland: wp.isIsland && activeWallScope === 'all',
          grabOffsetMm: roundMm(hitX - (cab.position?.x ?? 0)),
          grabStartWorldZMm: startWorldZ,
          initialAisleMm: initAisle,
          previewX: roundMm(cab.position?.x ?? 0),
          previewAisleMm: initAisle,
          mode: 'place',
          snapReason: wp.isIsland
            ? 'Slide left/right OR forward/back to adjust alleyway'
            : 'Slide along wall · Release to drop',
        };
        activeDragRef.current = initialDrag;
        setActiveDrag(initialDrag);
        setSelectedPart(null);
        api.invalidate();
      };

      const onMove = (ev: PointerEvent) => {
        latestX = ev.clientX;
        latestY = ev.clientY;

        if (!started) {
          // If pointer moved significantly before 300ms hold completes -> user wants to orbit camera!
          if (Math.hypot(latestX - startX, latestY - startY) > LONG_PRESS_MOVE_TOLERANCE_PX) {
            cleanup();
          }
          return;
        }

        const currentDrag = activeDragRef.current;
        const api = sceneApiRef.current;
        if (!currentDrag || !api) return;

        let hitX: number | null = null;
        let nextAisleMm = currentDrag.previewAisleMm;
        let nextAisleLabel: string | undefined;

        if (currentDrag.isIsland && currentDrag.grabStartWorldZMm !== undefined && currentDrag.initialAisleMm !== undefined) {
          const horizHit = projectPointerToHorizontalXZMm(
            ev.clientX,
            ev.clientY,
            cabCenterYMm,
            api.camera,
            api.domElement,
          );
          if (horizHit) {
            hitX = roundMm(horizHit.xMm - wp.originXMm);
            const deltaZ = horizHit.zMm - currentDrag.grabStartWorldZMm;
            const snappedAisle = snapIslandAisleMm(
              currentDrag.initialAisleMm + deltaZ,
              currentDrag.initialAisleMm,
            );
            nextAisleMm = snappedAisle.aisleMm;
            nextAisleLabel = snappedAisle.label;
          }
        }

        if (hitX === null) {
          hitX = projectPointerToWallLocalXMm(
            ev.clientX,
            ev.clientY,
            wp,
            cabCenterYMm,
            cab.depth,
            api.camera,
            api.domElement,
          );
        }
        if (hitX === null) return;

        const rawTargetX = roundMm(hitX - currentDrag.grabOffsetMm);
        const drop = calculateDragDropX(
          cab,
          rawTargetX,
          peersOnWall,
          wp.trackLengthMm,
          45,
          wp.wall.windows ?? [],
        );

        const nextDrag: ActiveDragState = {
          ...currentDrag,
          previewX: drop.x,
          previewAisleMm: nextAisleMm,
          aisleSnapLabel: nextAisleLabel,
          mode: drop.mode,
          snapReason: drop.snapReason,
          swapTargetId: drop.swapTargetId,
          swapTargetLabel: drop.swapTargetLabel,
        };
        activeDragRef.current = nextDrag;
        setActiveDrag(nextDrag);
        api.invalidate();
      };

      const onEnd = () => {
        const finishedDrag = activeDragRef.current;
        cleanup();
        if (started && finishedDrag) {
          activeDragRef.current = null;
          setActiveDrag(null);
          if (orbitRef.current) orbitRef.current.enabled = true;
          void commitDragDrop(finishedDrag);
          window.setTimeout(() => {
            justDraggedRef.current = false;
          }, 120);
        }
      };

      const cleanup = () => {
        if (longPressTimerRef.current) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
      };

      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);

      if (dragMode) {
        startDragNow(startX, startY);
      } else {
        longPressTimerRef.current = window.setTimeout(() => {
          startDragNow(latestX, latestY);
        }, LONG_PRESS_MS);
      }
    },
    [isolated, exploded, cabinets, walls, wallPlacements, dragMode, commitDragDrop, activeWallScope],
  );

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

  const updateSelectedCabinet = async (
    patch: Partial<Cabinet>,
    options?: { allowDirectX?: boolean },
  ) => {
    if (!activeBuild) return;
    const current = activeBuild.cabinet;
    const targetWallId = patch.wallId ?? current.wallId ?? walls[0].id;
    const targetWall = walls.find((w) => w.id === targetWallId) ?? walls[0];
    const peersOnTargetWall = cabinets.filter(
      (c) => c.id !== current.id && (c.wallId ?? walls[0].id) === targetWallId,
    );

    const candidate: Cabinet = {
      ...current,
      ...patch,
      wallId: targetWallId,
      position: {
        ...current.position,
        ...(patch.position ?? {}),
      },
    };

    if (!options?.allowDirectX) {
      const check = findNearestValidX(
        candidate,
        candidate.position.x,
        peersOnTargetWall,
        getWallTrackLengthMm(targetWall),
        targetWall.windows ?? [],
      );
      if (check.blocked) {
        candidate.position = { ...candidate.position, x: check.x };
        showToast(
          `Blocked by ${check.blockedBy ?? 'adjacent cabinet'} — snapped flush at ${formatDimension(check.x, specs.unit, 0)}.`,
        );
      } else {
        candidate.position = { ...candidate.position, x: check.x };
      }
    }

    await db.cabinets.put(candidate);
  };

  const handleMoveToWall = async (targetWallId: string) => {
    if (!activeBuild) return;
    const current = activeBuild.cabinet;
    const targetWall = walls.find((w) => w.id === targetWallId) ?? walls[0];
    const peers = cabinets.filter(
      (c) => c.id !== current.id && (c.wallId ?? walls[0].id) === targetWallId,
    );

    const sameTierPeers = peers.filter(
      (p) => isElevatedWallUnit(p) === isElevatedWallUnit(current),
    );
    const preferredStart = sameTierPeers.reduce(
      (maxX, p) => Math.max(maxX, roundMm((p.position?.x ?? 0) + getCabinetTotalWidthMm(p))),
      0,
    );

    const candidate: Cabinet = { ...current, wallId: targetWallId };
    let placedX = findNearestValidX(
      candidate,
      preferredStart,
      peers,
      getWallTrackLengthMm(targetWall),
      targetWall.windows ?? [],
    ).x;

    const testCollision = detectWallCollisions(
      [...peers, { ...candidate, position: { ...candidate.position, x: placedX } }],
      windowsByWallMap,
    );
    if (testCollision.length > 0) {
      const opt = optimizeWallRun(
        targetWall,
        [...peers, candidate],
        specs,
        { balanceEndFillers: false },
      );
      const placed = opt.updatedCabinets.find((c) => c.id === current.id);
      if (placed) placedX = placed.position.x;
    }

    await db.cabinets.put({
      ...candidate,
      position: { ...candidate.position, x: placedX },
    });
    showToast(
      `Moved ${current.label} to ${targetWall.name} at ${formatDimension(placedX, specs.unit, 0)}.`,
    );
  };

  const handleOptimizeWall = async (wallToOptimize: RoomWall) => {
    const onWall = cabinets.filter(
      (c) => (c.wallId ?? walls[0].id) === wallToOptimize.id,
    );
    if (onWall.length === 0) {
      showToast(`No cabinets on ${wallToOptimize.name} to optimize.`);
      return;
    }

    const result = optimizeWallRun(wallToOptimize, onWall, specs, {
      minWallScribeMm: 38,
      balanceEndFillers: true,
      maxEndFillerMm: 90,
    });

    await db.cabinets.bulkPut(result.updatedCabinets);
    const summary =
      result.notes.length > 0
        ? result.notes[0]
        : `Packed ${wallToOptimize.name} flush with scribe fillers (0 collisions).`;
    showToast(summary);
  };

  const handleOptimizeAllCollisions = async () => {
    const affectedWallIds = new Set(allCollisions.map((c) => c.wallId));
    const updates: Cabinet[] = [];
    for (const wall of walls) {
      if (!affectedWallIds.has(wall.id)) continue;
      const onWall = cabinets.filter((c) => (c.wallId ?? walls[0].id) === wall.id);
      const res = optimizeWallRun(wall, onWall, specs, {
        minWallScribeMm: 38,
        balanceEndFillers: true,
        maxEndFillerMm: 90,
      });
      updates.push(...res.updatedCabinets);
    }
    if (updates.length > 0) {
      await db.cabinets.bulkPut(updates);
      showToast(
        `Resolved all 3D collisions & balanced scribe fillers across ${affectedWallIds.size} wall(s).`,
      );
    }
  };

  const handleAddFromLibrary = async (draftCab: Cabinet) => {
    if (!room?.id) return;
    const targetWall = walls.find((w) => w.id === draftCab.wallId) ?? walls[0];
    const peers = cabinets.filter((c) => (c.wallId ?? walls[0].id) === targetWall.id);
    const sameTier = peers.filter(
      (p) => isElevatedWallUnit(p) === isElevatedWallUnit(draftCab),
    );
    const startX = sameTier.reduce(
      (maxX, p) => Math.max(maxX, roundMm((p.position?.x ?? 0) + getCabinetTotalWidthMm(p))),
      0,
    );

    const placedCheck = findNearestValidX(
      draftCab,
      startX,
      peers,
      getWallTrackLengthMm(targetWall),
      targetWall.windows ?? [],
    );
    const cabToSave: Cabinet = {
      ...draftCab,
      roomId: room.id,
      wallId: targetWall.id,
      position: { ...draftCab.position, x: placedCheck.x },
    };

    const checkCol = detectWallCollisions([...peers, cabToSave], windowsByWallMap);
    if (checkCol.length > 0) {
      const opt = optimizeWallRun(targetWall, [...peers, cabToSave], specs, {
        balanceEndFillers: false,
      });
      const safe = opt.updatedCabinets.find((c) => c.id === cabToSave.id);
      if (safe) cabToSave.position = safe.position;
    }

    await db.cabinets.put(cabToSave);
    setSelectedCabinetId(cabToSave.id);
    setSelectedPart(null);
    setInspectorTab('cabinet');
    showToast(`Added ${cabToSave.label} (${cabToSave.name}) to ${targetWall.name}.`);
  };

  const handleApplyTrimQuickFix = async (
    cabinetId: string,
    patch: Partial<Cabinet>,
    actionLabel: string,
  ) => {
    const target = cabinets.find((c) => c.id === cabinetId);
    if (!target) return;
    await db.cabinets.put({ ...target, ...patch });
    setSelectedCabinetId(cabinetId);
    showToast(`Applied "${actionLabel}" to ${target.label}.`);
  };

  const handleSaveWallWindows = async (wallId: string, nextWindows: RoomWindow[]) => {
    if (!room) return;
    const nextWalls = room.walls.map((w) =>
      w.id === wallId ? { ...w, windows: nextWindows } : w,
    );
    await db.rooms.put({ ...room, walls: nextWalls, updatedAt: Date.now() });
    showToast(`Updated windows (${nextWindows.length} on wall).`);
  };

  const handleBatchAddUnderCabLed = async () => {
    const wallUppers = cabinets.filter((c) => c.type === 'wall');
    if (wallUppers.length === 0) {
      showToast('Add at least one wall upper cabinet first.');
      return;
    }
    const updated = wallUppers.map((c) => ({
      ...c,
      lightingConfig: {
        ...(c.lightingConfig ?? {}),
        underCabinet: 'front_task' as UnderCabinetLedMode,
      },
    }));
    await db.cabinets.bulkPut(updated);
    onUpdateSpecs?.({ ledPreviewOn: true });
    showToast(`Added recessed under-cabinet LED groove to ${updated.length} upper cabinet(s).`);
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

  // FULL-BLEED ARCHITECTURAL 3D STUDIO WORKSPACE
  return (
    <div className="flex h-full min-h-[540px] flex-col lg:flex-row">
      {/* Left/Center: Full-Bleed Architectural 3D Viewport */}
      <div
        ref={canvasWrapperRef}
        className={`touch-canvas relative flex-1 select-none bg-[#f4f3ef] [-webkit-touch-callout:none] dark:bg-zinc-950 ${
          activeDrag ? 'cursor-grabbing' : dragMode ? 'cursor-grab' : ''
        }`}
      >
        {/* Floating Minimal Top Viewport Control Bar */}
        <div className="pointer-events-auto absolute top-3 right-3 left-3 z-10 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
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
                onClick={() => setDragMode((v) => !v)}
                title="Instant Drag Mode (or simply long-press any cabinet for 0.3s anytime)"
                className={`flex min-h-9 items-center gap-1 rounded border px-3 text-xs font-semibold shadow-2xs transition ${
                  dragMode
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-zinc-300 bg-white/95 text-zinc-800 hover:border-zinc-500'
                }`}
              >
                <MoveHorizontal className="h-3.5 w-3.5" />
                {dragMode ? 'Drag: ON' : 'Drag'}
              </button>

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
                {isolated ? 'All' : 'Isolate'}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setStylePopoverOpen((v) => !v)}
                  title="Switch Door Style (Shaker / Inset / Beaded Inset / Flat Slab) & Finish (Wood Grain vs Painted)"
                  className={`flex min-h-9 items-center gap-1.5 rounded border px-3 text-xs font-semibold shadow-2xs transition ${
                    stylePopoverOpen
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-zinc-300 bg-white/95 text-zinc-800 hover:border-zinc-500'
                  }`}
                >
                  <Palette className="h-3.5 w-3.5" />
                  <span>
                    {DOOR_STYLE_OPTIONS.find((d) => d.id === (specs.doorStyle ?? 'shaker'))
                      ?.shortLabel ?? 'Shaker'}
                  </span>
                  <span
                    className="h-3 w-3 rounded-full border border-zinc-400"
                    style={{
                      backgroundColor:
                        specs.finishType === 'painted'
                          ? specs.paintColorHex || '#f3f1ea'
                          : WOOD_SPECIES_OPTIONS.find(
                              (w) => w.id === (specs.woodSpecies ?? 'rift_white_oak'),
                            )?.frameHex ?? '#d5ba92',
                    }}
                  />
                </button>

                {stylePopoverOpen && (
                  <div className="absolute top-11 left-0 z-40 w-80 space-y-3 rounded-lg border border-zinc-200 bg-white p-3.5 text-zinc-900 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
                    <div>
                      <div className="mb-1.5 text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                        Door &amp; Drawer Style
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {DOOR_STYLE_OPTIONS.map((st) => {
                          const active = (specs.doorStyle ?? 'shaker') === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => onUpdateSpecs?.({ doorStyle: st.id })}
                              className={`min-h-8 rounded border px-2 text-left text-[11px] font-bold transition ${
                                active
                                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                  : 'border-zinc-300 bg-zinc-50 text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                              }`}
                            >
                              {st.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                          Cabinet Finish
                        </span>
                        <div className="flex gap-1">
                          {(
                            [
                              ['wood_grain', 'Wood Grain'],
                              ['painted', 'Painted'],
                            ] as const
                          ).map(([ft, lbl]) => (
                            <button
                              key={ft}
                              type="button"
                              onClick={() => onUpdateSpecs?.({ finishType: ft })}
                              className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                                (specs.finishType ?? 'wood_grain') === ft
                                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                  : 'border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(specs.finishType ?? 'wood_grain') === 'wood_grain' ? (
                        <div className="grid grid-cols-2 gap-1.5">
                          {WOOD_SPECIES_OPTIONS.map((sp) => {
                            const active = (specs.woodSpecies ?? 'rift_white_oak') === sp.id;
                            return (
                              <button
                                key={sp.id}
                                type="button"
                                onClick={() =>
                                  onUpdateSpecs?.({ finishType: 'wood_grain', woodSpecies: sp.id })
                                }
                                className={`flex items-center gap-2 rounded border px-2 py-1.5 text-[11px] font-semibold ${
                                  active
                                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                    : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                                }`}
                              >
                                <span
                                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/20"
                                  style={{ backgroundColor: sp.frameHex }}
                                />
                                <span className="truncate">{sp.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid grid-cols-3 gap-1.5">
                            {PAINT_COLOR_PRESETS.map((sw) => {
                              const active =
                                (specs.paintColorHex ?? '#f3f1ea').toLowerCase() ===
                                sw.hex.toLowerCase();
                              return (
                                <button
                                  key={sw.hex}
                                  type="button"
                                  onClick={() =>
                                    onUpdateSpecs?.({
                                      finishType: 'painted',
                                      paintColorHex: sw.hex,
                                    })
                                  }
                                  className={`flex items-center gap-1.5 rounded border px-2 py-1.5 text-[10px] font-semibold ${
                                    active
                                      ? 'border-zinc-900 ring-1 ring-zinc-900 dark:border-white dark:ring-white'
                                      : 'border-zinc-300 dark:border-zinc-700'
                                  }`}
                                >
                                  <span
                                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/20"
                                    style={{ backgroundColor: sw.hex }}
                                  />
                                  <span className="truncate">{sw.name}</span>
                                </button>
                              );
                            })}
                          </div>
                          <label className="flex items-center justify-between text-[10px] font-semibold text-zinc-500">
                            <span>Custom Paint Color</span>
                            <input
                              type="color"
                              value={specs.paintColorHex ?? '#f3f1ea'}
                              onChange={(e) =>
                                onUpdateSpecs?.({
                                  finishType: 'painted',
                                  paintColorHex: e.target.value,
                                })
                              }
                              className="h-7 w-12 cursor-pointer rounded border border-zinc-300"
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-zinc-200 pt-2 dark:border-zinc-800">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold">
                        <input
                          type="checkbox"
                          checked={Boolean(specs.fauxInsetMode)}
                          onChange={(e) =>
                            onUpdateSpecs?.({ fauxInsetMode: e.target.checked })
                          }
                          className="h-4 w-4 accent-zinc-900"
                        />
                        Faux-Inset Flush Trim
                      </label>
                      <button
                        type="button"
                        onClick={() => setStylePopoverOpen(false)}
                        className="rounded bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-white uppercase dark:bg-white dark:text-zinc-950"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  onUpdateSpecs?.({ ledPreviewOn: specs.ledPreviewOn === false ? true : false })
                }
                title="Toggle Live 3D Cabinet LED Lighting Preview"
                className={`flex min-h-9 items-center gap-1 rounded border px-2.5 text-xs font-semibold shadow-2xs transition ${
                  specs.ledPreviewOn !== false
                    ? 'border-amber-500 bg-amber-400 text-zinc-950'
                    : 'border-zinc-300 bg-white/95 text-zinc-700 hover:border-zinc-500'
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Lights</span>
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

          {/* Wall Scope Strip */}
          {!isolated && walls.length > 1 && (
            <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveWallScope('all')}
                className={`min-h-8 shrink-0 rounded border px-2.5 text-[11px] font-semibold transition ${
                  activeWallScope === 'all'
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-300 bg-white/90 text-zinc-700 hover:border-zinc-500'
                }`}
              >
                All Room ({walls.length} Walls)
              </button>
              {walls.map((w) => {
                const metric = wallMetrics.find((m) => m.wall.id === w.id);
                const hasCol = (metric?.collisions.length ?? 0) > 0;
                const active = activeWallScope === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setActiveWallScope(w.id)}
                    className={`flex min-h-8 shrink-0 items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold transition ${
                      active
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : 'border-zinc-300 bg-white/90 text-zinc-700 hover:border-zinc-500'
                    }`}
                  >
                    {hasCol && <span className="h-2 w-2 rounded-full bg-rose-500" />}
                    <span>{w.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Live 3D Drag & Auto-Snap HUD */}
          {activeDrag && (
            <div className="flex items-center justify-center">
              <div
                className={`flex items-center gap-2 rounded border px-3.5 py-2 text-xs font-bold text-white shadow-lg ${
                  activeDrag.mode === 'swap'
                    ? 'border-amber-600 bg-amber-600'
                    : 'border-emerald-700 bg-emerald-700'
                }`}
              >
                <MoveHorizontal className="h-4 w-4 shrink-0" />
                {activeDrag.mode === 'swap' ? (
                  <span>
                    Swap {activeDrag.cabinetLabel} ⇄ {activeDrag.swapTargetLabel} · Release to swap
                  </span>
                ) : (
                  <span>
                    Moving {activeDrag.cabinetLabel} · X:{' '}
                    {formatDimension(activeDrag.previewX, specs.unit, 0)}
                    {activeDrag.isIsland && activeDrag.previewAisleMm !== undefined
                      ? ` · Alleyway: ${formatDimension(activeDrag.previewAisleMm, specs.unit, 0)}${
                          activeDrag.aisleSnapLabel ? ` (${activeDrag.aisleSnapLabel})` : ''
                        }`
                      : ''}
                    {activeDrag.snapReason ? ` · ${activeDrag.snapReason}` : ''}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Active 3D Collision Alert Banner */}
          {!activeDrag && allCollisions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-rose-400 bg-rose-50/95 px-3 py-2 text-xs text-rose-900 shadow-sm backdrop-blur-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  <strong>3D Collision Detected:</strong> {allCollisions[0].message}
                  {allCollisions.length > 1 ? ` (+${allCollisions.length - 1} more)` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleOptimizeAllCollisions()}
                className="flex min-h-8 items-center gap-1 rounded bg-rose-600 px-3 text-[11px] font-bold text-white uppercase hover:bg-rose-700"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Auto-Fix Collisions
              </button>
            </div>
          )}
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
            camera={{ position: [-2.6, 2.4, 4.0], fov: 38 }}
          >
            <StudioCameraRig
              preset={cameraPreset}
              isolated={isolated}
              singleWall={activeWallScope !== 'all'}
              onContextStatus={setContextLost}
              sceneApiRef={sceneApiRef}
              depsKey={`${visibleBuilds.map((b) => `${b.cabinet.id}:${b.cabinet.wallId}:${b.cabinet.position.x}:${b.cabinet.position.y}:${b.cabinet.width}:${b.cabinet.height}:${b.cabinet.depth}:${b.cabinet.leftFillerWidth ?? 0}:${b.cabinet.rightFillerWidth ?? 0}:${b.cabinet.leftEndTreatment ?? 'raw'}:${b.cabinet.rightEndTreatment ?? 'raw'}:${b.cabinet.undercounterConfig?.panelReady ?? false}:${b.cabinet.undercounterConfig?.panelLayout ?? ''}:${b.cabinet.applianceConfig?.panelReady ?? false}:${b.cabinet.lightingConfig?.underCabinet ?? ''}:${b.cabinet.lightingConfig?.interiorBacklit ?? ''}:${b.cabinet.lightingConfig?.glassDoorInsert ?? false}:${b.cabinet.lightingConfig?.toeKickAccent ?? false}:${b.cabinet.floatingShelfConfig?.lightingZone ?? ''}`).join('|')}-${walls.map((w) => `${w.id}:${w.lengthMm}:${w.islandAisleMm ?? ''}:${(w.windows ?? []).map((win) => `${win.id}:${win.xMm}:${win.widthMm}:${win.heightMm}`).join(',')}`).join('|')}-${activeDrag ? `${activeDrag.cabinetId}:${activeDrag.previewX}:${activeDrag.previewAisleMm ?? ''}:${activeDrag.mode}:${activeDrag.swapTargetId ?? ''}` : 'nodrag'}-${hideDoors}-${exploded}-${clayMode}-${isolated}-${activeWallScope}-${selectedPart?.partId ?? ''}-${activeBuild?.cabinet.id ?? ''}-${specs.carcassThickness}-${specs.blumSlideSeries}-${specs.fauxInsetMode}-${specs.doorStyle}-${specs.finishType}-${specs.woodSpecies}-${specs.paintColorHex}-${specs.ledPreviewOn}-${specs.ledColorTempK}-${specs.ledChannelProfile}`}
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
              <planeGeometry args={[8.5, 6.5]} />
              <meshStandardMaterial color={clayMode ? '#e4e4e7' : '#d6c19e'} roughness={0.92} />
            </mesh>

            <ContactShadows
              position={[0, 0.002, 0]}
              opacity={0.26}
              scale={10}
              blur={2.2}
              far={3.2}
            />

            {isolated && activeBuild ? (
              <Cabinet3DModel
                build={activeBuild}
                specs={specs}
                worldXMm={-getCabinetTotalWidthMm(activeBuild.cabinet) / 2}
                worldZMm={-activeBuild.cabinet.depth / 2}
                rotationY={0}
                isColliding={collidingCabinetIds.has(activeBuild.cabinet.id)}
                selected
                selectedPartId={selectedPart?.partId ?? null}
                hideDoors={hideDoors}
                exploded={exploded}
                clayMode={clayMode}
                onSelectCabinet={(id) => setSelectedCabinetId(id)}
                onSelectPart={(info) => setSelectedPart(info)}
              />
            ) : (
              wallPlacements.map((wp) => {
                const wallBuilds = visibleBuilds.filter(
                  (b) => (b.cabinet.wallId ?? walls[0].id) === wp.wall.id,
                );
                const isDragWall = activeDrag?.wallId === wp.wall.id;
                const liveAisleMm =
                  wp.isIsland && isDragWall && activeDrag?.previewAisleMm !== undefined
                    ? activeDrag.previewAisleMm
                    : (wp.aisleMm ?? wp.wall.islandAisleMm ?? DEFAULT_ISLAND_AISLE_MM);
                const aisleDeltaMm =
                  wp.isIsland && isDragWall && activeDrag?.previewAisleMm !== undefined && activeDrag?.initialAisleMm !== undefined
                    ? activeDrag.previewAisleMm - activeDrag.initialAisleMm
                    : 0;
                const liveOriginZMm = wp.originZMm + aisleDeltaMm;

                return (
                  <group
                    key={wp.wall.id}
                    position={[wp.originXMm * S, 0, liveOriginZMm * S]}
                    rotation={[0, wp.rotationY, 0]}
                  >
                    {/* Architectural Wall Plane & End-of-Wall Guides (or Parallel Island Track + Perpendicular Alleyway Guide) */}
                    {!wp.isIsland ? (
                      <group>
                        <mesh
                          position={[(wp.wall.lengthMm / 2) * S, 1.35, -0.015]}
                          receiveShadow
                        >
                          <planeGeometry args={[wp.wall.lengthMm * S, 2.7]} />
                          <meshStandardMaterial
                            color={
                              isDragWall
                                ? '#e9eee9'
                                : activeCabinetWall.id === wp.wall.id
                                  ? '#ecebe6'
                                  : '#e5e4de'
                            }
                            roughness={0.95}
                          />
                        </mesh>
                        <mesh position={[0, 1.35, -0.006]}>
                          <boxGeometry args={[0.008, 2.7, 0.012]} />
                          <meshBasicMaterial color={isDragWall ? '#059669' : '#a1a1aa'} />
                        </mesh>
                        <mesh position={[wp.wall.lengthMm * S, 1.35, -0.006]}>
                          <boxGeometry args={[0.008, 2.7, 0.012]} />
                          <meshBasicMaterial color={isDragWall ? '#059669' : '#a1a1aa'} />
                        </mesh>
                        {/* Architectural Windows on this Perimeter Wall */}
                        {(wp.wall.windows ?? []).map((win) => (
                          <Window3DModel
                            key={win.id}
                            win={win}
                            clayMode={clayMode}
                            onSelect={() => {
                              setArchModalTab('windows');
                              setArchModalOpen(true);
                            }}
                          />
                        ))}
                      </group>
                    ) : (
                      <group>
                        {/* Parallel Island Floor Runway Track */}
                        <mesh
                          position={[(wp.trackLengthMm / 2) * S, 0.003, 0.305]}
                          rotation={[-Math.PI / 2, 0, 0]}
                        >
                          <planeGeometry args={[wp.trackLengthMm * S, 0.64]} />
                          <meshBasicMaterial
                            color={isDragWall ? '#059669' : '#71717a'}
                            transparent
                            opacity={isDragWall ? 0.16 : 0.07}
                          />
                        </mesh>
                        <mesh position={[0, 0.006, 0.305]}>
                          <boxGeometry args={[0.01, 0.008, 0.64]} />
                          <meshBasicMaterial color={isDragWall ? '#059669' : '#a1a1aa'} />
                        </mesh>
                        <mesh position={[wp.trackLengthMm * S, 0.006, 0.305]}>
                          <boxGeometry args={[0.01, 0.008, 0.64]} />
                          <meshBasicMaterial color={isDragWall ? '#059669' : '#a1a1aa'} />
                        </mesh>
                        {/* Perpendicular Alleyway Clearance Guide Line (connects perimeter base front to island back) */}
                        {activeWallScope === 'all' && (
                          <group>
                            <mesh position={[(wp.trackLengthMm / 2) * S, 0.007, -(liveAisleMm / 2) * S]}>
                              <boxGeometry args={[0.012, 0.006, liveAisleMm * S]} />
                              <meshBasicMaterial
                                color={
                                  liveAisleMm < 914
                                    ? '#dc2626'
                                    : isDragWall || activeCabinetWall.id === wp.wall.id
                                      ? '#059669'
                                      : '#a1a1aa'
                                }
                              />
                            </mesh>
                            <mesh position={[(wp.trackLengthMm / 2) * S, 0.007, -liveAisleMm * S]}>
                              <boxGeometry args={[0.24, 0.006, 0.012]} />
                              <meshBasicMaterial
                                color={
                                  liveAisleMm < 914
                                    ? '#dc2626'
                                    : isDragWall || activeCabinetWall.id === wp.wall.id
                                      ? '#059669'
                                      : '#a1a1aa'
                                }
                              />
                            </mesh>
                            <mesh position={[(wp.trackLengthMm / 2) * S, 0.007, 0]}>
                              <boxGeometry args={[0.24, 0.006, 0.012]} />
                              <meshBasicMaterial
                                color={
                                  liveAisleMm < 914
                                    ? '#dc2626'
                                    : isDragWall || activeCabinetWall.id === wp.wall.id
                                      ? '#059669'
                                      : '#a1a1aa'
                                }
                              />
                            </mesh>
                          </group>
                        )}
                      </group>
                    )}

                    {/* Live Cabinet Models (Dragged cabinet moves smoothly to calculated snap preview!) */}
                    {wallBuilds.map((b, idx) => {
                      const isThisDragged = activeDrag?.cabinetId === b.cabinet.id;
                      const isThisSwapTarget =
                        activeDrag?.mode === 'swap' &&
                        activeDrag.swapTargetId === b.cabinet.id;
                      const liveXMm =
                        isThisDragged && activeDrag.mode === 'place'
                          ? activeDrag.previewX
                          : (b.cabinet.position?.x ?? 0) + (exploded ? idx * 140 : 0);

                      return (
                        <Cabinet3DModel
                          key={b.cabinet.id}
                          build={b}
                          specs={specs}
                          worldXMm={liveXMm}
                          worldZMm={0}
                          rotationY={0}
                          isColliding={collidingCabinetIds.has(b.cabinet.id)}
                          isDragging={isThisDragged}
                          isSwapTarget={isThisSwapTarget}
                          selected={activeBuild?.cabinet.id === b.cabinet.id}
                          selectedPartId={selectedPart?.partId ?? null}
                          hideDoors={hideDoors}
                          exploded={exploded}
                          clayMode={clayMode}
                          onPointerDownCabinet={handlePointerDownCabinet}
                          onSelectCabinet={(id) => {
                            if (justDraggedRef.current) return;
                            setSelectedCabinetId(id);
                          }}
                          onSelectPart={(info) => {
                            if (justDraggedRef.current) return;
                            setSelectedPart(info);
                          }}
                        />
                      );
                    })}
                  </group>
                );
              })
            )}

            <OrbitControls
              ref={orbitRef}
              makeDefault
              enabled={!activeDrag}
              enableDamping
              dampingFactor={0.08}
              minDistance={0.75}
              maxDistance={11}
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

        {layoutToast && (
          <div className="pointer-events-none absolute right-3 bottom-12 left-3 z-20 flex justify-center">
            <div className="rounded border border-zinc-900 bg-zinc-900/95 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
              {layoutToast}
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute bottom-3 left-3 rounded border border-zinc-300/80 bg-white/85 px-2.5 py-1 text-[11px] font-medium text-zinc-600 backdrop-blur-xs">
          {dragMode
            ? 'Drag Mode ON: Drag any cabinet to slide, snap flush, or drop onto a neighbor to swap'
            : 'Hold (long-press) any cabinet to drag & snap · Drag background to orbit · Tap panel for cut specs'}
        </div>
      </div>

      {/* Right Docked Crisp White Inspector & Wall Optimizer */}
      <aside className="flex w-full shrink-0 flex-col border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 lg:w-88 lg:border-t-0 lg:border-l">
        {/* Top Header: Room Cabinets + Standard Cabinet Library Button */}
        <div className="relative flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <div>
            <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
              Room Cabinets ({builds.length})
            </div>
            <div className="text-xs text-zinc-500">Long-press in 3D to drag &amp; snap</div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => {
                setArchModalTab('windows');
                setArchModalOpen(true);
              }}
              title="Add Windows, Floating Shelves, or Recessed LED Lighting Plan"
              className="flex h-8 items-center gap-1 rounded border border-amber-600 bg-amber-50 px-2 text-[10px] font-bold tracking-wider text-amber-950 uppercase hover:bg-amber-100 dark:border-amber-500 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <Grid2x2 className="h-3 w-3" />
              Win / Shelf / LED
            </button>
            <button
              type="button"
              onClick={() => setApplianceModalOpen(true)}
              className="flex h-8 items-center gap-1 rounded border border-zinc-900 bg-white px-2 text-[10px] font-bold tracking-wider text-zinc-900 uppercase hover:bg-zinc-100 dark:border-zinc-500 dark:bg-zinc-900 dark:text-white"
            >
              <Refrigerator className="h-3 w-3" />
              + Appl.
            </button>
            <button
              type="button"
              onClick={() => setLibraryOpen(true)}
              className="flex h-8 items-center gap-1 rounded bg-zinc-900 px-2 text-[10px] font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
            >
              <BookOpen className="h-3 w-3" />
              + Library
            </button>
          </div>
        </div>

        {/* Cabinet List */}
        <div className="max-h-44 divide-y divide-zinc-100 overflow-y-auto border-b border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800 lg:max-h-52">
          {builds.map((b) => {
            const active = activeBuild?.cabinet.id === b.cabinet.id;
            const isCol = collidingCabinetIds.has(b.cabinet.id);
            const wallName =
              walls.find((w) => w.id === b.cabinet.wallId)?.name ?? walls[0].name;
            const fillersTotal =
              (b.cabinet.leftFillerWidth ?? 0) + (b.cabinet.rightFillerWidth ?? 0);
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
                className={`flex w-full items-center justify-between px-4 py-2 text-left transition ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : isCol
                      ? 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40'
                      : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5">
                    {isCol && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" />}
                    <span className="font-mono text-xs font-bold">{b.cabinet.label}</span>
                    <span className="truncate text-xs font-medium">{b.cabinet.name}</span>
                  </div>
                  <div
                    className={`truncate text-[10px] ${
                      active ? 'opacity-70' : 'text-zinc-400'
                    }`}
                  >
                    {wallName} · {formatJoineryShort(b.cabinet.joineryMethod)}
                    {fillersTotal > 0
                      ? ` · +${formatDimension(fillersTotal, specs.unit, 0)} scribe`
                      : ''}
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

        {/* Inspector Mode Switch: Cabinet Specs vs Trim & Exposed End Advisor */}
        <div className="grid shrink-0 grid-cols-2 border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => setInspectorTab('cabinet')}
            className={`relative py-2.5 text-[11px] font-bold tracking-wider uppercase transition ${
              inspectorTab === 'cabinet'
                ? 'bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white'
                : 'text-zinc-500 hover:text-zinc-800'
            }`}
          >
            Cabinet Specs
            {inspectorTab === 'cabinet' && (
              <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-zinc-950 dark:bg-white" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setInspectorTab('trim');
              setSelectedPart(null);
            }}
            className={`relative flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-bold tracking-wider uppercase transition ${
              inspectorTab === 'trim'
                ? 'bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white'
                : 'text-zinc-500 hover:text-zinc-800'
            }`}
          >
            <span>Trim &amp; Ends</span>
            {urgentTrimCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 font-mono text-[9px] font-black text-zinc-950">
                {urgentTrimCount}
              </span>
            )}
            {inspectorTab === 'trim' && (
              <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-zinc-950 dark:bg-white" />
            )}
          </button>
        </div>

        {/* Technical Inspector: Trim Advisor OR Selected Part Specs OR Selected Cabinet */}
        <div className="flex-1 overflow-y-auto p-4">
          {inspectorTab === 'trim' ? (
            <div className="space-y-3 text-xs">
              <div className="text-[11px] text-zinc-500">
                Automatic NKBA &amp; Danny Proulx audit for exposed screw/staple gables, scribe fillers, crown molding, light rail, and toe-kick skins.
              </div>
              {trimRecommendations.length === 0 ? (
                <div className="flex items-center gap-2 rounded border border-emerald-300 bg-emerald-50 p-3 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>All exposed ends, fillers, and trim checks look clean!</span>
                </div>
              ) : (
                trimRecommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className={`space-y-1.5 rounded border p-3 ${
                      rec.severity === 'action'
                        ? 'border-rose-300 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30'
                        : rec.severity === 'recommended'
                          ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30'
                          : 'border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-zinc-900 dark:text-white">{rec.title}</div>
                      {rec.cabinetId && (
                        <button
                          type="button"
                          onClick={() => setSelectedCabinetId(rec.cabinetId!)}
                          className="shrink-0 rounded border border-zinc-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                        >
                          {rec.cabinetLabel}
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-600 dark:text-zinc-400">
                      {rec.reason}
                    </p>
                    <p className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200">
                      {rec.recommendation}
                    </p>
                    {rec.quickFixes && rec.cabinetId && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {rec.quickFixes.map((fix) => (
                          <button
                            key={fix.label}
                            type="button"
                            onClick={() =>
                              void handleApplyTrimQuickFix(rec.cabinetId!, fix.patch, fix.label)
                            }
                            className="rounded bg-zinc-900 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                          >
                            {fix.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : selectedPart ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setSelectedPart(null)}
                  className="flex items-center gap-1 text-[11px] font-bold text-zinc-700 hover:text-zinc-950 dark:text-zinc-300"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Cabinet &amp; Fillers
                </button>
                <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-400 uppercase">
                  Part Specs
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
            <div className="space-y-4 text-xs">
              {/* Cabinet Header + Remove */}
              <div className="flex items-start justify-between gap-2">
                <div className="border-l-2 border-zinc-900 pl-3 dark:border-white">
                  <div className="font-mono text-[11px] font-bold text-zinc-500">
                    {activeBuild.cabinet.label} ·{' '}
                    {formatDimension(activeBuild.cabinet.width, specs.unit, 0)} ×{' '}
                    {formatDimension(activeBuild.cabinet.height, specs.unit, 0)} ×{' '}
                    {formatDimension(activeBuild.cabinet.depth, specs.unit, 0)}
                  </div>
                  <div className="text-sm font-bold text-zinc-950 dark:text-white">
                    {activeBuild.cabinet.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteSelected()}
                  className="flex h-8 items-center gap-1 rounded px-2 text-[11px] font-semibold text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* PLACEMENT & DIMENSIONS */}
              <div className="space-y-2.5 rounded border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                    Placement &amp; Size
                  </span>
                  <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                    Hold in 3D to Drag
                  </span>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    Assigned Wall
                  </label>
                  <select
                    value={activeBuild.cabinet.wallId ?? walls[0].id}
                    onChange={(e) => void handleMoveToWall(e.target.value)}
                    className="h-9 w-full rounded border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                  >
                    {walls.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatDimension(w.lengthMm, specs.unit, 0)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <DimensionInput
                    compact
                    label="X From Wall Left"
                    valueMm={activeBuild.cabinet.position?.x ?? 0}
                    unit={specs.unit}
                    minMm={0}
                    maxMm={getWallTrackLengthMm(activeCabinetWall)}
                    onChangeMm={(v) =>
                      void updateSelectedCabinet({
                        position: { ...activeBuild.cabinet.position, x: v },
                      })
                    }
                  />
                  <DimensionInput
                    compact
                    label="Carcass Width"
                    valueMm={activeBuild.cabinet.width}
                    unit={specs.unit}
                    minMm={200}
                    maxMm={1500}
                    onChangeMm={(v) => void updateSelectedCabinet({ width: v })}
                  />
                  <DimensionInput
                    compact
                    label="Total Height"
                    valueMm={activeBuild.cabinet.height}
                    unit={specs.unit}
                    minMm={300}
                    maxMm={2600}
                    onChangeMm={(v) =>
                      void updateSelectedCabinet({ height: v }, { allowDirectX: true })
                    }
                  />
                  <DimensionInput
                    compact
                    label="Box Depth"
                    valueMm={activeBuild.cabinet.depth}
                    unit={specs.unit}
                    minMm={200}
                    maxMm={900}
                    onChangeMm={(v) =>
                      void updateSelectedCabinet({ depth: v }, { allowDirectX: true })
                    }
                  />
                </div>

                {(activeBuild.cabinet.type === 'wall' ||
                  activeBuild.cabinet.type === 'floating_shelf') && (
                  <DimensionInput
                    compact
                    label={
                      activeBuild.cabinet.type === 'floating_shelf'
                        ? 'Shelf Elevation (Floor to Bottom)'
                        : 'Wall Mount Elevation (Floor to Bottom)'
                    }
                    valueMm={
                      activeBuild.cabinet.position?.y > 0
                        ? activeBuild.cabinet.position.y
                        : DEFAULT_WALL_CABINET_ELEVATION_MM
                    }
                    unit={specs.unit}
                    minMm={1000}
                    maxMm={2300}
                    onChangeMm={(v) =>
                      void updateSelectedCabinet({
                        position: { ...activeBuild.cabinet.position, y: v },
                      })
                    }
                  />
                )}

                {/* Custom Recessed LED Lighting & Backlit Glass Display Controls */}
                {activeBuild.cabinet.type !== 'undercounter_appliance_opening' && (() => {
                  const cab = activeBuild.cabinet;
                  const lCfg = cab.lightingConfig ?? {};
                  const grooves = getCabinetLedGrooves(cab, specs);

                  if (cab.type === 'floating_shelf' && cab.floatingShelfConfig) {
                    const fCfg = cab.floatingShelfConfig;
                    return (
                      <div className="space-y-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold tracking-wider text-amber-700 uppercase dark:text-amber-400">
                            Floating Shelf LED Groove
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setArchModalTab('lighting');
                              setArchModalOpen(true);
                            }}
                            className="text-[10px] font-bold text-zinc-600 underline hover:text-zinc-950 dark:text-zinc-400"
                          >
                            Groove Plan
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
                                void updateSelectedCabinet(
                                  {
                                    floatingShelfConfig: { ...fCfg, lightingZone: zid },
                                  },
                                  { allowDirectX: true },
                                )
                              }
                              className={`h-7 rounded border text-[10px] font-bold ${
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
                    <div className="space-y-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold tracking-wider text-amber-700 uppercase dark:text-amber-400">
                          Custom LED Lighting &amp; Grooves
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setArchModalTab('lighting');
                            setArchModalOpen(true);
                          }}
                          className="text-[10px] font-bold text-zinc-600 underline hover:text-zinc-950 dark:text-zinc-400"
                        >
                          Blueprint &amp; BOM
                        </button>
                      </div>

                      {cab.type === 'wall' && (
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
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
                                  void updateSelectedCabinet(
                                    { lightingConfig: { ...lCfg, underCabinet: mid } },
                                    { allowDirectX: true },
                                  )
                                }
                                className={`h-7 rounded border text-[10px] font-bold ${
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
                            <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                              Backlit Interior Channels
                            </label>
                            <select
                              value={lCfg.interiorBacklit ?? 'none'}
                              onChange={(e) =>
                                void updateSelectedCabinet(
                                  {
                                    lightingConfig: {
                                      ...lCfg,
                                      interiorBacklit: e.target.value as InteriorBacklitMode,
                                    },
                                  },
                                  { allowDirectX: true },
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
                              <option value="top_rear_wash">
                                Top-Rear Downward Wall Wash
                              </option>
                            </select>
                          </div>

                          {cab.doorConfig.count > 0 && (
                            <label className="flex cursor-pointer items-center justify-between text-[11px] font-semibold">
                              <span>Glass Display Door Insert (Clear Pane)</span>
                              <input
                                type="checkbox"
                                checked={Boolean(lCfg.glassDoorInsert)}
                                onChange={(e) =>
                                  void updateSelectedCabinet(
                                    {
                                      lightingConfig: {
                                        ...lCfg,
                                        glassDoorInsert: e.target.checked,
                                      },
                                    },
                                    { allowDirectX: true },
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
                              void updateSelectedCabinet(
                                {
                                  lightingConfig: {
                                    ...lCfg,
                                    toeKickAccent: e.target.checked,
                                  },
                                },
                                { allowDirectX: true },
                              )
                            }
                            className="h-4 w-4 accent-amber-500"
                          />
                        </label>
                      )}

                      {grooves.length > 0 && (
                        <div className="rounded bg-amber-50 p-2 text-[10px] text-amber-950 dark:bg-amber-950/40 dark:text-amber-200">
                          <strong>Active Groove:</strong>{' '}
                          {grooves.map((g) => `${g.zoneLabel} (${g.grooveWidthMm}×${g.grooveDepthMm}mm @ ${g.setbackMm}mm)`).join(' · ')}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Perpendicular Island Alleyway Clearance Control (shown whenever an island cabinet is selected) */}
                {activeCabinetWall.name.toLowerCase().includes('island') && (() => {
                  const curAisle = activeCabinetWall.islandAisleMm ?? DEFAULT_ISLAND_AISLE_MM;
                  const statusColor =
                    curAisle < 914
                      ? 'text-rose-600'
                      : curAisle < 1067
                        ? 'text-amber-600'
                        : 'text-emerald-700 dark:text-emerald-400';
                  const statusLabel =
                    curAisle < 914
                      ? 'Tight (<36" NKBA min)'
                      : curAisle < 1067
                        ? 'Compact (36"–41")'
                        : curAisle >= 1219
                          ? 'NKBA 2-Cook Optimal (≥48")'
                          : 'NKBA 1-Cook Optimal (42"+)';
                  return (
                    <div className="space-y-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                          Island Alleyway (Perpendicular Axis)
                        </span>
                        <span className={`font-mono text-[10px] font-bold ${statusColor}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <DimensionInput
                        compact
                        label="Clear Walkway to Back Cabinets"
                        valueMm={curAisle}
                        unit={specs.unit}
                        minMm={MIN_ISLAND_AISLE_MM}
                        maxMm={MAX_ISLAND_AISLE_MM}
                        onChangeMm={(v) => void updateIslandAisleMm(activeCabinetWall.id, v)}
                      />
                      <div className="grid grid-cols-5 gap-1">
                        {NKBA_AISLE_PRESETS.map((p) => {
                          const active = Math.abs(curAisle - p.mm) <= 8;
                          return (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => void updateIslandAisleMm(activeCabinetWall.id, p.mm)}
                              className={`min-h-8 rounded border font-mono text-[10px] font-bold transition ${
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
                    </div>
                  );
                })()}

                {/* Panel-Ready Toggle (Available on EVERY Appliance Unit!) */}
                {(activeBuild.cabinet.type === 'undercounter_appliance_opening' ||
                  activeBuild.cabinet.type === 'appliance_cabinet') && (() => {
                  const isOpening =
                    activeBuild.cabinet.type === 'undercounter_appliance_opening';
                  const isPaneled = isOpening
                    ? Boolean(activeBuild.cabinet.undercounterConfig?.panelReady)
                    : Boolean(activeBuild.cabinet.applianceConfig?.panelReady);
                  const curLayout: AppliancePanelLayout =
                    (isOpening
                      ? activeBuild.cabinet.undercounterConfig?.panelLayout
                      : activeBuild.cabinet.applianceConfig?.panelLayout) ?? 'single';

                  const togglePanel = (next: boolean) => {
                    if (isOpening && activeBuild.cabinet.undercounterConfig) {
                      void updateSelectedCabinet(
                        {
                          undercounterConfig: {
                            ...activeBuild.cabinet.undercounterConfig,
                            panelReady: next,
                          },
                        },
                        { allowDirectX: true },
                      );
                    } else if (activeBuild.cabinet.applianceConfig) {
                      void updateSelectedCabinet(
                        {
                          applianceConfig: {
                            ...activeBuild.cabinet.applianceConfig,
                            panelReady: next,
                          },
                        },
                        { allowDirectX: true },
                      );
                    }
                  };

                  const setLayout = (nextLayout: AppliancePanelLayout) => {
                    if (isOpening && activeBuild.cabinet.undercounterConfig) {
                      void updateSelectedCabinet(
                        {
                          undercounterConfig: {
                            ...activeBuild.cabinet.undercounterConfig,
                            panelReady: true,
                            panelLayout: nextLayout,
                          },
                        },
                        { allowDirectX: true },
                      );
                    }
                  };

                  return (
                    <div className="space-y-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                      <label className="flex cursor-pointer items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-bold text-zinc-900 dark:text-white">
                            Panel-Ready Custom Front
                          </div>
                          <div className="text-[10px] text-zinc-500">
                            Matches active Door Style &amp; Finish + adds cut parts
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={isPaneled}
                          onChange={(e) => togglePanel(e.target.checked)}
                          className="h-4 w-4 accent-emerald-600"
                        />
                      </label>
                      {isOpening && isPaneled && (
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
                              onClick={() => setLayout(lid)}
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

                {/* Per-Cabinet Joinery Method Selector */}
                <div className="pt-1">
                  <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    Carcass Joinery
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {JOINERY_OPTIONS.map((opt) => {
                      const active = activeBuild.cabinet.joineryMethod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            void updateSelectedCabinet(
                              { joineryMethod: opt.id },
                              { allowDirectX: true },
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
                </div>
              </div>

              {/* FILLERS & SCRIBE STRIPS */}
              <div className="space-y-2.5 rounded border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                    Fillers &amp; Scribe Strips
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    Total:{' '}
                    {formatDimension(
                      getCabinetTotalWidthMm(activeBuild.cabinet),
                      specs.unit,
                      0,
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <DimensionInput
                    compact
                    label="Left Scribe"
                    valueMm={activeBuild.cabinet.leftFillerWidth ?? 0}
                    unit={specs.unit}
                    minMm={0}
                    maxMm={200}
                    onChangeMm={(v) => void updateSelectedCabinet({ leftFillerWidth: v })}
                  />
                  <DimensionInput
                    compact
                    label="Right Scribe"
                    valueMm={activeBuild.cabinet.rightFillerWidth ?? 0}
                    unit={specs.unit}
                    minMm={0}
                    maxMm={200}
                    onChangeMm={(v) => void updateSelectedCabinet({ rightFillerWidth: v })}
                  />
                </div>

                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => void updateSelectedCabinet({ leftFillerWidth: 19 })}
                    className="rounded border border-zinc-300 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  >
                    +19mm (3/4&quot;) Stile L
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateSelectedCabinet({ rightFillerWidth: 19 })}
                    className="rounded border border-zinc-300 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  >
                    +19mm (3/4&quot;) Stile R
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateSelectedCabinet({ leftFillerWidth: 38 })}
                    className="rounded border border-zinc-300 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  >
                    +38mm Wall L
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateSelectedCabinet({ rightFillerWidth: 38 })}
                    className="rounded border border-zinc-300 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  >
                    +38mm Wall R
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateSelectedCabinet({ leftFillerWidth: 0, rightFillerWidth: 0 })
                    }
                    className="rounded border border-zinc-300 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-500 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
                  >
                    Clear
                  </button>
                </div>

                {/* Exposed End Panel Treatments (Rendered in 3D + Added to Cut List!) */}
                <div className="grid grid-cols-2 gap-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                      Left End Panel
                    </label>
                    <select
                      value={activeBuild.cabinet.leftEndTreatment ?? 'raw'}
                      onChange={(e) =>
                        void updateSelectedCabinet(
                          { leftEndTreatment: e.target.value as ExposedEndTreatment },
                          { allowDirectX: true },
                        )
                      }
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
                      value={activeBuild.cabinet.rightEndTreatment ?? 'raw'}
                      onChange={(e) =>
                        void updateSelectedCabinet(
                          { rightEndTreatment: e.target.value as ExposedEndTreatment },
                          { allowDirectX: true },
                        )
                      }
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
              </div>

              {/* WALL RUN METER & ONE-TAP OPTIMIZE */}
              <div className="space-y-2 rounded border border-zinc-900 bg-white p-3 dark:border-zinc-600 dark:bg-zinc-900">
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
                        className={
                          activeWallMetric.floorRemainingMm < 0
                            ? 'font-bold text-rose-600'
                            : ''
                        }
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
                  onClick={() => void handleOptimizeWall(activeCabinetWall)}
                  className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded bg-zinc-900 px-3 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Optimize Wall &amp; Fillers
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                <span>Tap any 3D panel or filler strip to inspect exact cut specs.</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-zinc-400">Add a cabinet to inspect its 3D model.</p>
          )}
        </div>
      </aside>

      {/* Full NKBA / System 32 / Danny Proulx Standard Cabinet Library & Auto-Customizer */}
      {room && (
        <CabinetLibraryModal
          open={libraryOpen}
          onClose={() => setLibraryOpen(false)}
          roomId={room.id}
          walls={walls}
          defaultWallId={activeWallScope !== 'all' ? activeWallScope : walls[0].id}
          existingCabinets={cabinets}
          specs={specs}
          onAddCabinet={handleAddFromLibrary}
        />
      )}

      {/* Appliance Studio + Home Depot / Lowe's Auto-Spec Lookup + Panel-Ready Configurator */}
      {room && (
        <ApplianceModal
          open={applianceModalOpen}
          onClose={() => setApplianceModalOpen(false)}
          roomId={room.id}
          walls={walls}
          defaultWallId={activeWallScope !== 'all' ? activeWallScope : walls[0].id}
          existingCabinets={cabinets}
          specs={specs}
          geminiApiKey={geminiApiKey}
          onAddAppliance={handleAddFromLibrary}
        />
      )}

      {/* Architectural Windows, Floating Shelves & Recessed LED Lighting Blueprint Studio */}
      {room && (
        <ArchAndLightingModal
          open={archModalOpen}
          initialTab={archModalTab}
          onClose={() => setArchModalOpen(false)}
          room={room}
          walls={walls}
          defaultWallId={activeWallScope !== 'all' ? activeWallScope : walls[0].id}
          cabinets={cabinets}
          specs={specs}
          onUpdateSpecs={onUpdateSpecs}
          onSaveWallWindows={handleSaveWallWindows}
          onAddFloatingShelf={handleAddFromLibrary}
          onBatchAddUnderCabLed={handleBatchAddUnderCabLed}
        />
      )}
    </div>
  );
}
