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
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  Copy,
  Eye,
  FlipHorizontal2,
  Focus,
  Grid2x2,
  Layers,
  Lightbulb,
  List,
  Mail,
  Mic,
  MoveHorizontal,
  Palette,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Redo2,
  Refrigerator,
  RotateCw,
  Rows3,
  Ruler,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import { db } from '../db/database';
import { useRoomUndoRedo } from '../hooks/useRoomUndoRedo';
import type {
  Cabinet,
  Room,
  RoomLayoutPreset,
  RoomWall,
  RoomWindow,
  UnderCabinetLedMode,
} from '../types/cabinet';
import {
  COUNTERTOP_MATERIAL_OPTIONS,
  CROWN_MOLDING_OPTIONS,
  DOOR_STYLE_OPTIONS,
  formatJoineryShort,
  PAINT_COLOR_PRESETS,
  type ShopSpecs,
  WOOD_SPECIES_OPTIONS,
} from '../types/specs';
import {
  buildCabinet,
  getCabinetEffectiveCrown,
} from '../engine/cabinetEngine';
import {
  buildRunToCeilingUpdates,
  calculateCeilingRunPlan,
} from '../engine/ceilingEngine';
import {
  analyzeRoomWalls,
  applyCabinetPatchCollisionFree,
  calculateDragDropX,
  calculateDragDropY,
  calculateWindowDragDrop,
  DEFAULT_RANGE_HOOD_ELEVATION_MM,
  DEFAULT_WALL_CABINET_ELEVATION_MM,
  detectWallCollisions,
  findNearestValidX,
  getCabinetLocalBox,
  getCabinetTotalWidthMm,
  getNormalizedRotationDeg,
  getWallInsideCornerReserves,
  isElevatedWallUnit,
  isIslandWall,
  optimizeWallRun,
} from '../engine/layoutEngine';
import {
  computeRoomCountertops,
  getIslandWrapBounds,
} from '../engine/countertopEngine';
import {
  analyzeRoomTrimAndEnds,
  type TrimRecommendation,
} from '../engine/trimAdvisor';
import {
  executeStudioCommands,
  type Studio3DCommand,
} from '../engine/studioCommandEngine';
import { validateRoomBuild } from '../engine/validator';
import {
  computeMeasurement,
  snapHitToCabinetEdge,
  snapHitToWallPoint,
  type MeasurePoint,
  type MeasureSpanMode,
  type WallFrameForMeasure,
} from '../engine/measureEngine';
import { formatDimension, roundMm } from '../utils/units';
import {
  dataUrlToFileSync,
  emailWithOptionalFile,
  shareImageDataUrl,
} from '../utils/ipadShare';
import { ApplianceModal } from './ApplianceModal';
import { ArchAndLightingModal, type ArchModalTab } from './ArchAndLightingModal';
import { Cabinet3DModel, type SelectedPartInfo } from './Cabinet3DModel';
import { CabinetLibraryModal } from './CabinetLibraryModal';
import {
  CountertopSegment3D,
  InsideCornerTrim3D,
  IslandDecorativeWrap3D,
} from './CountertopAndIslandWrap3D';
import { Elevations2DView } from './Elevations2DView';
import {
  RoomDimensionsModal,
  type RoomStudioTab,
} from './RoomDimensionsModal';
import { StudioRightInspector } from './StudioRightInspector';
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
  onOpenApiKeySettings?: () => void;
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
  capturePng: () => string;
}

const DEFAULT_ORBIT_TARGET: [number, number, number] = [0, 0.85, 0];

interface ActiveDragState {
  cabinetId: string;
  cabinetLabel: string;
  wallId: string;
  /** Live target wall ID when dragging a floating shelf / elevated unit across intersecting walls! */
  targetWallId: string;
  isIsland: boolean;
  isElevated: boolean;
  grabOffsetMm: number;
  grabOffsetYMm?: number;
  grabStartWorldZMm?: number;
  initialAisleMm?: number;
  previewX: number;
  previewY?: number;
  verticalSnapReason?: string;
  previewAisleMm?: number;
  aisleSnapLabel?: string;
  mode: 'place' | 'swap';
  snapReason?: string;
  swapTargetId?: string;
  swapTargetLabel?: string;
}

interface ActiveWindowDragState {
  wallId: string;
  windowId: string;
  label: string;
  name: string;
  grabOffsetXMm: number;
  grabOffsetYMm: number;
  previewXMm: number;
  previewSillYMm: number;
  snapReason?: string;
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
 * Projects a screen pointer coordinate (clientX, clientY) onto a wall's local X AND vertical Y axes (in mm).
 * Enables smooth left/right AND up/down dragging of wall uppers & floating shelves on perimeter walls!
 */
function projectPointerToWallLocalXYMm(
  clientX: number,
  clientY: number,
  wp: WallPlacement3D,
  cabCenterYMm: number,
  cabDepthMm: number,
  camera: THREE.Camera,
  domElement: HTMLCanvasElement,
): { xMm: number; yMm: number; hasVerticalHit: boolean } | null {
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
  let hasVerticalHit = false;

  if (facingDot >= 0.18) {
    // Intersect vertical plane passing through cabinet mid-depth
    const planePoint = origin.clone().addScaledVector(normalZ, (cabDepthMm / 2) * S);
    const verticalPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(normalZ, planePoint);
    if (!raycaster.ray.intersectPlane(verticalPlane, hit)) return null;
    hasVerticalHit = true;
  } else {
    // Top / steep angle fallback: intersect horizontal plane at cabinet vertical center
    const horizPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -cabCenterYMm * S);
    if (!raycaster.ray.intersectPlane(horizPlane, hit)) return null;
  }

  const yMm = roundMm(hit.y / S);
  return {
    xMm: roundMm(hit.sub(origin).dot(dirX) / S),
    yMm,
    hasVerticalHit,
  };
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
  orbitRef,
  renderTrigger,
}: {
  preset: CameraPreset;
  isolated: boolean;
  singleWall: boolean;
  onContextStatus: (lost: boolean) => void;
  sceneApiRef: MutableRefObject<SceneApi | null>;
  orbitRef: MutableRefObject<ComponentRef<typeof OrbitControls> | null>;
  renderTrigger: number;
}) {
  const { camera, gl, scene, invalidate } = useThree();

  useEffect(() => {
    sceneApiRef.current = {
      camera,
      domElement: gl.domElement,
      invalidate,
      capturePng: () => {
        gl.render(scene, camera);
        return gl.domElement.toDataURL('image/png');
      },
    };
    return () => {
      sceneApiRef.current = null;
    };
  }, [camera, gl, scene, invalidate, sceneApiRef]);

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
    if (orbitRef.current) {
      orbitRef.current.target.set(0, 0.85, 0);
      orbitRef.current.update();
    } else {
      camera.lookAt(0, 0.85, 0);
    }
    camera.updateProjectionMatrix();
    invalidate();
  }, [preset, isolated, singleWall, camera, orbitRef, invalidate]);

  useEffect(() => {
    invalidate();
  }, [renderTrigger, invalidate]);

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
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (gl.getContext().isContextLost()) {
          onContextStatus(true);
        } else {
          invalidate();
        }
      }
    };
    canvas.addEventListener('webglcontextlost', onLost, false);
    canvas.addEventListener('webglcontextrestored', onRestored, false);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [gl, invalidate, onContextStatus]);

  return null;
}

export function Viewer3DTab({
  room,
  cabinets,
  specs,
  geminiApiKey = '',
  forcedMode = '3d',
  onUpdateSpecs,
  onSendClayToRender,
  onOpenApiKeySettings,
}: Viewer3DTabProps) {
  const [selectedCabinetId, setSelectedCabinetId] = useState<string | null>(
    () => cabinets[0]?.id ?? null,
  );
  const [selectedWindowRef, setSelectedWindowRef] = useState<{
    wallId: string;
    windowId: string;
  } | null>(null);
  const [selectedPart, setSelectedPart] = useState<SelectedPartInfo | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'edit' | 'trim_light' | 'check' | 'ai'>('edit');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [itemsDrawerOpen, setItemsDrawerOpen] = useState(false);
  const [activeWallScope, setActiveWallScope] = useState<string>('all');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('3d');
  const [hideDoors, setHideDoors] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [isolated, setIsolated] = useState(false);
  const [clayMode, setClayMode] = useState(false);
  const [dragMode, setDragMode] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePointA, setMeasurePointA] = useState<MeasurePoint | null>(null);
  const [measurePointB, setMeasurePointB] = useState<MeasurePoint | null>(null);
  const [measureSpanMode, setMeasureSpanMode] = useState<MeasureSpanMode>('tapped');
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [activeWindowDrag, setActiveWindowDrag] = useState<ActiveWindowDragState | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [applianceModalOpen, setApplianceModalOpen] = useState(false);
  const [archModalOpen, setArchModalOpen] = useState(false);
  const [archModalTab, setArchModalTab] = useState<ArchModalTab>('windows');
  const [roomDimsOpen, setRoomDimsOpen] = useState(false);
  const [roomStudioTab, setRoomStudioTab] = useState<RoomStudioTab>('walls');
  const [previewedRec, setPreviewedRec] = useState<TrimRecommendation | null>(null);
  const [stylePopoverOpen, setStylePopoverOpen] = useState(false);
  const [stylePopoverTab, setStylePopoverTab] = useState<'cabinets' | 'countertops'>('cabinets');
  const [canvasKey, setCanvasKey] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [layoutToast, setLayoutToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const sceneApiRef = useRef<SceneApi | null>(null);
  const orbitRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const activeWindowDragRef = useRef<ActiveWindowDragState | null>(null);
  const activeGestureCleanupRef = useRef<(() => void) | null>(null);
  const justDraggedRef = useRef(false);
  const sceneRenderTickRef = useRef(0);
  sceneRenderTickRef.current += 1;

  // Guarantee cleanup if component unmounts mid-drag (never leaves orphaned listeners or timers)
  useEffect(() => {
    return () => {
      activeGestureCleanupRef.current?.();
      activeGestureCleanupRef.current = null;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setLayoutToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setLayoutToast(null), 5000);
  }, []);

  const {
    canUndo,
    canRedo,
    undoCount,
    lastUndoLabel,
    lastRedoLabel,
    pushUndoSnapshot,
    undo,
    redo,
  } = useRoomUndoRedo(room, cabinets, specs, showToast);

  const updateSpecsWithUndo = useCallback(
    (patch: Partial<ShopSpecs>, label = 'Update style / trim') => {
      pushUndoSnapshot(label);
      onUpdateSpecs?.(patch);
    },
    [pushUndoSnapshot, onUpdateSpecs],
  );

  useEffect(() => {
    setActiveWallScope('all');
    setSelectedPart(null);
    setSelectedWindowRef(null);
    setPreviewedRec(null);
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
  const countertopSummary = useMemo(
    () => computeRoomCountertops(room, cabinets, specs),
    [room, cabinets, specs],
  );

  useEffect(() => {
    if (previewedRec && !trimRecommendations.some((r) => r.id === previewedRec.id)) {
      setPreviewedRec(null);
    }
  }, [previewedRec, trimRecommendations]);
  const roomValidationIssues = useMemo(
    () => (room ? validateRoomBuild(room, builds, specs) : []),
    [room, builds, specs],
  );
  const urgentTrimCount = useMemo(
    () => trimRecommendations.filter((r) => r.severity === 'action' || r.severity === 'recommended').length,
    [trimRecommendations],
  );
  const validationAlertCount = useMemo(
    () => roomValidationIssues.filter((i) => i.severity === 'error' || i.severity === 'warning').length,
    [roomValidationIssues],
  );
  const totalCheckCount = urgentTrimCount + validationAlertCount;
  const allRoomWindows = useMemo(
    () => walls.flatMap((w) => (w.windows ?? []).map((win) => ({ wall: w, win }))),
    [walls],
  );
  const selectedWindow = useMemo(() => {
    if (!selectedWindowRef) return null;
    const found = allRoomWindows.find(
      (item) =>
        item.wall.id === selectedWindowRef.wallId &&
        item.win.id === selectedWindowRef.windowId,
    );
    return found ?? null;
  }, [allRoomWindows, selectedWindowRef]);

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
    const perimeterWalls = walls.filter((w) => !isIslandWall(w));
    const islandWalls = walls.filter((w) => isIslandWall(w));
    const primaryLen = perimeterWalls[0]?.lengthMm ?? walls[0]?.lengthMm ?? 3600;

    if (activeWallScope !== 'all') {
      const target = walls.find((w) => w.id === activeWallScope) ?? walls[0];
      const isIsland = isIslandWall(target);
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
    const layout: RoomLayoutPreset =
      room?.layoutPreset ??
      (perimeterWalls.length >= 3
        ? 'u_shape'
        : perimeterWalls.length === 2
          ? 'l_shape_right'
          : 'single_wall');

    // Join perimeter walls dead-flush at 90° architectural corners (ZERO unrealistic open corner gaps!)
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
        if (layout === 'l_shape_left') {
          // Left 90° return wall meets primary wall flush at (-primaryLen/2, backWallZ)
          placements.push({
            wall,
            trackLengthMm: wall.lengthMm,
            originXMm: -primaryLen / 2,
            originZMm: backWallZ + wall.lengthMm,
            rotationY: Math.PI / 2,
            isIsland: false,
          });
        } else if (layout === 'galley') {
          // Parallel opposite galley wall (610mm base + 1219mm 48" walkway + 610mm opposite base)
          placements.push({
            wall,
            trackLengthMm: wall.lengthMm,
            originXMm: wall.lengthMm / 2,
            originZMm: backWallZ + 1220 + 1219,
            rotationY: Math.PI,
            isIsland: false,
          });
        } else {
          // Right 90° return wall meets primary wall dead-flush at (+primaryLen/2, backWallZ)
          placements.push({
            wall,
            trackLengthMm: wall.lengthMm,
            originXMm: primaryLen / 2,
            originZMm: backWallZ,
            rotationY: -Math.PI / 2,
            isIsland: false,
          });
        }
      } else if (idx === 2) {
        // U-Shape left 90° return wall meets primary wall dead-flush at (-primaryLen/2, backWallZ)
        placements.push({
          wall,
          trackLengthMm: wall.lengthMm,
          originXMm: -primaryLen / 2,
          originZMm: backWallZ + wall.lengthMm,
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
  }, [walls, activeWallScope, room?.layoutPreset]);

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
    async (wallId: string, nextAisleMm: number, skipUndo = false) => {
      if (!room) return;
      if (!skipUndo) pushUndoSnapshot('Adjust island alleyway');
      const clamped = roundMm(
        Math.max(MIN_ISLAND_AISLE_MM, Math.min(MAX_ISLAND_AISLE_MM, nextAisleMm)),
      );
      const nextWalls = room.walls.map((w) =>
        w.id === wallId ? { ...w, islandAisleMm: clamped } : w,
      );
      await db.rooms.put({ ...room, walls: nextWalls, updatedAt: Date.now() });
    },
    [room, pushUndoSnapshot],
  );

  // Commit final drop (snapped X, vertical Y for wall uppers/shelves, perpendicular island alleyway Z, OR clean swap)
  const commitDragDrop = useCallback(
    async (drag: ActiveDragState) => {
      const draggedCab = cabinets.find((c) => c.id === drag.cabinetId);
      if (!draggedCab) return;

      const aisleChanged =
        drag.isIsland &&
        drag.previewAisleMm !== undefined &&
        drag.initialAisleMm !== undefined &&
        Math.abs(drag.previewAisleMm - drag.initialAisleMm) >= 1;
      const xChanged = Math.abs((draggedCab.position?.x ?? 0) - drag.previewX) >= 0.5;
      const curY = isElevatedWallUnit(draggedCab)
        ? draggedCab.position?.y > 0
          ? draggedCab.position.y
          : DEFAULT_WALL_CABINET_ELEVATION_MM
        : (draggedCab.position?.y ?? 0);
      const targetWallId = drag.targetWallId || drag.wallId;
      const wallChanged = targetWallId !== (draggedCab.wallId ?? walls[0].id);
      const yChanged =
        drag.isElevated &&
        drag.previewY !== undefined &&
        Math.abs(curY - drag.previewY) >= 0.5;
      const isSwap = drag.mode === 'swap' && Boolean(drag.swapTargetId) && !wallChanged;

      if (aisleChanged || xChanged || yChanged || wallChanged || isSwap) {
        pushUndoSnapshot(
          isSwap
            ? `Swap ${draggedCab.name} ⇄ ${drag.swapTargetLabel}`
            : wallChanged
              ? `Move ${draggedCab.name} to ${walls.find((w) => w.id === targetWallId)?.name ?? 'wall'}`
              : `Move ${draggedCab.name}`,
        );
      }

      if (aisleChanged && drag.previewAisleMm !== undefined) {
        await updateIslandAisleMm(drag.wallId, drag.previewAisleMm, true);
      }

      if (isSwap && drag.swapTargetId) {
        // Surgical 2-unit swap ONLY: NEVER reflow or shove any other cabinets/shelves on the wall!
        const targetCab = cabinets.find((c) => c.id === drag.swapTargetId);
        if (targetCab && targetCab.id !== draggedCab.id) {
          const aX = draggedCab.position?.x ?? 0;
          const bX = targetCab.position?.x ?? 0;
          const aW = getCabinetTotalWidthMm(draggedCab);
          const bW = getCabinetTotalWidthMm(targetCab);
          const leftStart = Math.min(aX, bX);
          const aWasLeft = aX <= bX;
          const nextA: Cabinet = {
            ...draggedCab,
            position: {
              ...draggedCab.position,
              x: roundMm(aWasLeft ? leftStart + bW : leftStart),
            },
          };
          const nextB: Cabinet = {
            ...targetCab,
            position: {
              ...targetCab.position,
              x: roundMm(aWasLeft ? leftStart : leftStart + aW),
            },
          };
          await db.cabinets.bulkPut([nextA, nextB]);
          showToast(`Swapped ${draggedCab.name} ⇄ ${drag.swapTargetLabel}`);
          return;
        }
      }

      // Standard collision-free snapped drop (saves targetWallId, X, and vertical Y elevation!)
      if (xChanged || yChanged || wallChanged) {
        await db.cabinets.put({
          ...draggedCab,
          wallId: targetWallId,
          position: {
            ...draggedCab.position,
            x: drag.previewX,
            y: drag.isElevated && drag.previewY !== undefined ? drag.previewY : draggedCab.position.y,
            rotationY: wallChanged ? 0 : draggedCab.position.rotationY,
          },
        });
      }

      if (xChanged || yChanged || aisleChanged || wallChanged) {
        const parts: string[] = [];
        if (wallChanged) {
          const destWallName = walls.find((w) => w.id === targetWallId)?.name ?? 'wall';
          parts.push(`Moved ${draggedCab.name} → ${destWallName}`);
        } else if (xChanged) {
          parts.push(
            `${draggedCab.name} → X:${formatDimension(drag.previewX, specs.unit, 0)}${
              drag.snapReason ? ` (${drag.snapReason})` : ''
            }`,
          );
        }
        if (yChanged && drag.previewY !== undefined) {
          parts.push(
            `Elev:${formatDimension(drag.previewY, specs.unit, 0)}${
              drag.verticalSnapReason ? ` (${drag.verticalSnapReason})` : ''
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
    [cabinets, walls, specs.unit, showToast, getWallTrackLengthMm, updateIslandAisleMm, pushUndoSnapshot],
  );

  // Stable memoized selection callbacks so React.memo on Cabinet3DModel prevents needless re-renders
  const handleSelectCabinet = useCallback((id: string) => {
    if (justDraggedRef.current) return;
    setSelectedWindowRef(null);
    setSelectedCabinetId(id);
  }, []);

  const handleSelectPart = useCallback((info: SelectedPartInfo) => {
    if (justDraggedRef.current) return;
    setSelectedWindowRef(null);
    setSelectedPart(info);
  }, []);

  const activeMeasurement = useMemo(
    () =>
      measurePointA && measurePointB
        ? computeMeasurement(measurePointA, measurePointB, measureSpanMode)
        : null,
    [measurePointA, measurePointB, measureSpanMode],
  );

  const commitMeasurePoint = useCallback(
    (pt: MeasurePoint) => {
      if (!measurePointA || measurePointB) {
        setMeasurePointA(pt);
        setMeasurePointB(null);
        setMeasureSpanMode('tapped');
      } else {
        setMeasurePointB(pt);
        setMeasureSpanMode('tapped');
      }
    },
    [measurePointA, measurePointB],
  );

  const toMeasureFrame = useCallback(
    (wp: WallPlacement3D): WallFrameForMeasure => ({
      wallId: wp.wall.id,
      wallName: wp.wall.name,
      isIsland: wp.isIsland,
      originXMm: wp.originXMm,
      originZMm: wp.originZMm,
      rotationY: wp.rotationY,
      wallLengthMm: wp.wall.lengthMm,
    }),
    [],
  );

  const handleMeasureClickCabinet = useCallback(
    (cabinetId: string, e: ThreeEvent<MouseEvent>) => {
      const cab = cabinets.find((c) => c.id === cabinetId);
      if (!cab) return;
      const wallId = cab.wallId ?? walls[0]?.id;
      const wp = wallPlacements.find((p) => p.wall.id === wallId) ?? wallPlacements[0];
      if (!wp) return;
      const hitWorldMm: [number, number, number] = [
        e.point.x / S,
        e.point.y / S,
        e.point.z / S,
      ];
      commitMeasurePoint(snapHitToCabinetEdge(hitWorldMm, cab, toMeasureFrame(wp)));
    },
    [cabinets, walls, wallPlacements, toMeasureFrame, commitMeasurePoint],
  );

  const handleMeasureClickWall = useCallback(
    (wp: WallPlacement3D, e: ThreeEvent<MouseEvent>) => {
      if (!measureMode) return;
      e.stopPropagation();
      const hitWorldMm: [number, number, number] = [
        e.point.x / S,
        e.point.y / S,
        e.point.z / S,
      ];
      commitMeasurePoint(snapHitToWallPoint(hitWorldMm, toMeasureFrame(wp)));
    },
    [measureMode, toMeasureFrame, commitMeasurePoint],
  );

  // Handle long-press (300ms hold) or immediate Drag-Mode pointer down on any 3D cabinet
  // Hardened against iPad multi-touch pinch-to-zoom races, orphaned timers, and OrbitControls pointer lockups!
  const handlePointerDownCabinet = useCallback(
    (cabinetId: string, e: ThreeEvent<PointerEvent>) => {
      if (isolated || exploded) return;
      if (e.nativeEvent.pointerType === 'mouse' && e.nativeEvent.button !== 0) return;
      // Ignore secondary touch fingers (e.g. 2-finger pinch-to-zoom or pan on iPad!)
      if (e.nativeEvent.isPrimary === false) {
        activeGestureCleanupRef.current?.();
        return;
      }

      const cab = cabinets.find((c) => c.id === cabinetId);
      if (!cab) return;
      const wallId = cab.wallId ?? walls[0].id;
      const wp = wallPlacements.find((p) => p.wall.id === wallId);
      if (!wp) return;

      // Always tear down any prior pending gesture BEFORE starting a new one (prevents orphaned timers!)
      activeGestureCleanupRef.current?.();
      setSelectedCabinetId(cabinetId);

      const startX = e.nativeEvent.clientX;
      const startY = e.nativeEvent.clientY;
      const activePointerId = e.nativeEvent.pointerId;
      let latestX = startX;
      let latestY = startY;
      let started = false;
      let cancelled = false;
      let localTimerId: number | null = null;
      let rafId: number | null = null;
      let pendingDragState: ActiveDragState | null = null;

      const elevated = isElevatedWallUnit(cab);
      const cabMinY = elevated
        ? cab.position?.y > 0
          ? cab.position.y
          : cab.type === 'range_hood'
            ? DEFAULT_RANGE_HOOD_ELEVATION_MM
            : DEFAULT_WALL_CABINET_ELEVATION_MM
        : 0;
      const cabCenterYMm = cabMinY + cab.height / 2;
      const peersOnWall = cabinets.filter(
        (c) => c.id !== cab.id && (c.wallId ?? walls[0].id) === wallId,
      );
      const ceilingMm = room?.ceilingHeightMm ?? 2743;
      const crownReserveMm =
        specs.crownMoldingStyle && specs.crownMoldingStyle !== 'none'
          ? Math.max(0, specs.crownMoldingHeightMm || 76)
          : 0;
      const counterTopMm = countertopSummary.finishedCounterHeightMm || 914;

      const flushPendingDrag = () => {
        rafId = null;
        if (cancelled || !pendingDragState) return;
        const next = pendingDragState;
        pendingDragState = null;
        setActiveDrag(next);
        sceneApiRef.current?.invalidate();
      };

      const startDragNow = (cx: number, cy: number) => {
        if (started || cancelled) return;
        const api = sceneApiRef.current;
        if (!api) return;

        let hitX: number | null = null;
        let hitY: number | null = null;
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
          const wallHit = projectPointerToWallLocalXYMm(
            cx,
            cy,
            wp,
            cabCenterYMm,
            cab.depth,
            api.camera,
            api.domElement,
          );
          if (wallHit) {
            hitX = wallHit.xMm;
            hitY = wallHit.hasVerticalHit ? wallHit.yMm : null;
          }
        }
        if (hitX === null) return;

        started = true;
        justDraggedRef.current = true;
        // Bubble pointercancel so OrbitControls's ownerDocument listener cleans up its internal _pointers array!
        try {
          api.domElement.dispatchEvent(
            new PointerEvent('pointercancel', {
              pointerId: activePointerId,
              bubbles: true,
              cancelable: true,
            }),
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
          cabinetLabel: cab.name,
          wallId,
          targetWallId: wallId,
          isIsland: wp.isIsland && activeWallScope === 'all',
          isElevated: elevated,
          grabOffsetMm: roundMm(hitX - (cab.position?.x ?? 0)),
          grabOffsetYMm: elevated && hitY !== null ? roundMm(hitY - cabMinY) : undefined,
          grabStartWorldZMm: startWorldZ,
          initialAisleMm: initAisle,
          previewX: roundMm(cab.position?.x ?? 0),
          previewY: elevated ? cabMinY : undefined,
          previewAisleMm: initAisle,
          mode: 'place',
          snapReason: wp.isIsland
            ? 'Slide left/right OR forward/back to adjust alleyway'
            : cab.type === 'floating_shelf'
              ? 'Slide left/right, up/down, OR across walls · Release to drop'
              : elevated
                ? 'Slide left/right OR up/down along wall · Release to drop'
                : 'Slide along wall · Release to drop',
        };
        activeDragRef.current = initialDrag;
        setActiveDrag(initialDrag);
        setSelectedPart(null);
        api.invalidate();
      };

      const onSecondPointerDown = (ev: PointerEvent) => {
        // Multi-touch detected (pinch-to-zoom / 2-finger pan) -> abort pending long-press or drag cleanly!
        if (ev.pointerId !== activePointerId) {
          abortDrag();
        }
      };

      const onMove = (ev: PointerEvent) => {
        if (cancelled || ev.pointerId !== activePointerId) return;
        latestX = ev.clientX;
        latestY = ev.clientY;

        if (!started) {
          if (Math.hypot(latestX - startX, latestY - startY) > LONG_PRESS_MOVE_TOLERANCE_PX) {
            cleanup();
          }
          return;
        }

        const currentDrag = activeDragRef.current;
        const api = sceneApiRef.current;
        if (!currentDrag || !api) return;

        let hitX: number | null = null;
        let hitY: number | null = null;
        let nextAisleMm = currentDrag.previewAisleMm;
        let nextAisleLabel: string | undefined;

        if (
          currentDrag.isIsland &&
          currentDrag.grabStartWorldZMm !== undefined &&
          currentDrag.initialAisleMm !== undefined
        ) {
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

        let activeWp =
          wallPlacements.find((p) => p.wall.id === currentDrag.targetWallId) ?? wp;

        // Cross-wall drag support for floating shelves (and elevated range hoods) when viewing All Room!
        const canCrossWalls =
          !currentDrag.isIsland &&
          activeWallScope === 'all' &&
          (cab.type === 'floating_shelf' || cab.type === 'range_hood');

        if (hitX === null) {
          const curHit = projectPointerToWallLocalXYMm(
            ev.clientX,
            ev.clientY,
            activeWp,
            cabCenterYMm,
            cab.depth,
            api.camera,
            api.domElement,
          );
          if (
            canCrossWalls &&
            (!curHit || curHit.xMm < -220 || curHit.xMm > activeWp.wall.lengthMm + 220)
          ) {
            const perimPlacements = wallPlacements.filter((p) => !p.isIsland);
            for (const candWp of perimPlacements) {
              if (candWp.wall.id === activeWp.wall.id) continue;
              const candHit = projectPointerToWallLocalXYMm(
                ev.clientX,
                ev.clientY,
                candWp,
                cabCenterYMm,
                cab.depth,
                api.camera,
                api.domElement,
              );
              if (candHit && candHit.xMm >= 20 && candHit.xMm <= candWp.wall.lengthMm - 20) {
                activeWp = candWp;
                hitX = candHit.xMm;
                hitY = candHit.hasVerticalHit ? candHit.yMm : null;
                break;
              }
            }
          }
          if (hitX === null && curHit) {
            hitX = curHit.xMm;
            hitY = curHit.hasVerticalHit ? curHit.yMm : null;
          }
        }
        if (hitX === null) return;

        const targetPeers =
          activeWp.wall.id === wallId
            ? peersOnWall
            : cabinets.filter(
                (c) => c.id !== cab.id && (c.wallId ?? walls[0].id) === activeWp.wall.id,
              );

        // Collect floating shelves on OTHER perimeter walls so two corner shelves snap dead-level & butt cleanly!
        const crossWallShelves =
          cab.type === 'floating_shelf'
            ? cabinets.filter(
                (c) =>
                  c.id !== cab.id &&
                  c.type === 'floating_shelf' &&
                  (c.wallId ?? walls[0].id) !== activeWp.wall.id,
              )
            : [];

        let nextY = currentDrag.previewY;
        let nextVerticalSnap: string | undefined;
        if (currentDrag.isElevated && hitY !== null && currentDrag.grabOffsetYMm !== undefined) {
          const rawTargetY = roundMm(hitY - currentDrag.grabOffsetYMm);
          const vDrop = calculateDragDropY(
            cab,
            rawTargetY,
            targetPeers,
            ceilingMm,
            crownReserveMm,
            counterTopMm,
            32,
            crossWallShelves,
          );
          nextY = vDrop.y;
          nextVerticalSnap = vDrop.snapReason;
        }

        const cabAtY: Cabinet =
          currentDrag.isElevated && nextY !== undefined
            ? { ...cab, wallId: activeWp.wall.id, position: { ...cab.position, y: nextY } }
            : { ...cab, wallId: activeWp.wall.id };

        // Seamless 90° corner butt-joint snap points for floating shelves meeting a perpendicular shelf!
        const cornerButtSnaps: { x: number; label: string }[] = [];
        if (cab.type === 'floating_shelf' && crossWallShelves.length > 0) {
          const shelfY = nextY ?? cabMinY;
          for (const adj of crossWallShelves) {
            const adjY = adj.position?.y > 0 ? adj.position.y : DEFAULT_WALL_CABINET_ELEVATION_MM;
            if (Math.abs(adjY - shelfY) <= 45) {
              cornerButtSnaps.push({
                x: roundMm(adj.depth),
                label: `Seamless corner butt to ${adj.name} (left)`,
              });
              cornerButtSnaps.push({
                x: roundMm(Math.max(0, activeWp.trackLengthMm - adj.depth - cab.width)),
                label: `Seamless corner butt to ${adj.name} (right)`,
              });
            }
          }
        }

        const effectiveGrabOffset =
          activeWp.wall.id === wallId ? currentDrag.grabOffsetMm : roundMm(cab.width / 2);
        const rawTargetX = roundMm(hitX - effectiveGrabOffset);
        const drop = calculateDragDropX(
          cabAtY,
          rawTargetX,
          targetPeers,
          activeWp.trackLengthMm,
          45,
          activeWp.wall.windows ?? [],
          cornerButtSnaps,
        );

        // Skip React re-render if snapped position & target wall didn't actually change!
        if (
          activeWp.wall.id === currentDrag.targetWallId &&
          drop.x === currentDrag.previewX &&
          nextY === currentDrag.previewY &&
          nextAisleMm === currentDrag.previewAisleMm &&
          drop.mode === currentDrag.mode &&
          drop.swapTargetId === currentDrag.swapTargetId
        ) {
          return;
        }

        const nextDrag: ActiveDragState = {
          ...currentDrag,
          targetWallId: activeWp.wall.id,
          previewX: drop.x,
          previewY: nextY,
          verticalSnapReason: nextVerticalSnap,
          previewAisleMm: nextAisleMm,
          aisleSnapLabel: nextAisleLabel,
          mode: activeWp.wall.id !== wallId ? 'place' : drop.mode,
          snapReason:
            activeWp.wall.id !== wallId
              ? `Moving to ${activeWp.wall.name}${drop.snapReason ? ` · ${drop.snapReason}` : ''}`
              : drop.snapReason,
          swapTargetId: activeWp.wall.id !== wallId ? undefined : drop.swapTargetId,
          swapTargetLabel: activeWp.wall.id !== wallId ? undefined : drop.swapTargetLabel,
        };
        activeDragRef.current = nextDrag;
        pendingDragState = nextDrag;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(flushPendingDrag);
        }
      };

      const finishAndRestoreOrbit = (commit: boolean) => {
        const finishedDrag = activeDragRef.current;
        cleanup();
        if (started) {
          activeDragRef.current = null;
          setActiveDrag(null);
          if (orbitRef.current) {
            orbitRef.current.enabled = true;
            orbitRef.current.update();
          }
          if (commit && finishedDrag) {
            void commitDragDrop(finishedDrag);
          }
          window.setTimeout(() => {
            justDraggedRef.current = false;
          }, 120);
        }
      };

      const abortDrag = () => finishAndRestoreOrbit(false);

      const onEnd = (ev: PointerEvent) => {
        if (ev.pointerId !== activePointerId) return;
        finishAndRestoreOrbit(true);
      };

      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId !== activePointerId) return;
        // Ignore our own synthetic pointercancel fired on startDragNow
        if (!ev.isTrusted && started) return;
        finishAndRestoreOrbit(false);
      };

      const onKeyEscape = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') abortDrag();
      };

      const onWindowBlur = () => abortDrag();

      const cleanup = () => {
        cancelled = true;
        if (localTimerId !== null) {
          window.clearTimeout(localTimerId);
          localTimerId = null;
        }
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        pendingDragState = null;
        window.removeEventListener('pointerdown', onSecondPointerDown);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('blur', onWindowBlur);
        window.removeEventListener('keydown', onKeyEscape);
        if (activeGestureCleanupRef.current === abortDrag) {
          activeGestureCleanupRef.current = null;
        }
      };

      activeGestureCleanupRef.current = abortDrag;
      window.addEventListener('pointerdown', onSecondPointerDown, { passive: true });
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('blur', onWindowBlur);
      window.addEventListener('keydown', onKeyEscape);

      if (dragMode) {
        startDragNow(startX, startY);
      } else {
        localTimerId = window.setTimeout(() => {
          localTimerId = null;
          startDragNow(latestX, latestY);
        }, LONG_PRESS_MS);
      }
    },
    [
      isolated,
      exploded,
      cabinets,
      walls,
      wallPlacements,
      dragMode,
      commitDragDrop,
      activeWallScope,
      room?.ceilingHeightMm,
      specs.crownMoldingStyle,
      specs.crownMoldingHeightMm,
      countertopSummary.finishedCounterHeightMm,
    ],
  );

  const handlePointerDownWindow = useCallback(
    (wallId: string, windowId: string, e: ThreeEvent<PointerEvent>) => {
      if (isolated || exploded) return;
      if (e.nativeEvent.pointerType === 'mouse' && e.nativeEvent.button !== 0) return;
      if (e.nativeEvent.isPrimary === false) {
        activeGestureCleanupRef.current?.();
        return;
      }

      const wp = wallPlacements.find((p) => p.wall.id === wallId && !p.isIsland);
      const win = wp?.wall.windows?.find((w) => w.id === windowId);
      if (!wp || !win) return;

      activeGestureCleanupRef.current?.();
      setSelectedWindowRef({ wallId, windowId });
      setSelectedPart(null);

      const startX = e.nativeEvent.clientX;
      const startY = e.nativeEvent.clientY;
      const activePointerId = e.nativeEvent.pointerId;
      let latestX = startX;
      let latestY = startY;
      let started = false;
      let cancelled = false;
      let localTimerId: number | null = null;
      let rafId: number | null = null;
      let pendingWinDrag: ActiveWindowDragState | null = null;
      const wallCabs = cabinets.filter((c) => (c.wallId ?? walls[0].id) === wallId);
      const ceilingMm = room?.ceilingHeightMm ?? 2743;

      const flushPending = () => {
        rafId = null;
        if (cancelled || !pendingWinDrag) return;
        const next = pendingWinDrag;
        pendingWinDrag = null;
        setActiveWindowDrag(next);
        sceneApiRef.current?.invalidate();
      };

      const startNow = (cx: number, cy: number) => {
        if (started || cancelled) return;
        const api = sceneApiRef.current;
        if (!api) return;

        const hit = projectPointerToWallLocalXYMm(
          cx,
          cy,
          wp,
          win.sillElevationMm + win.heightMm / 2,
          20,
          api.camera,
          api.domElement,
        );
        if (!hit) return;

        started = true;
        justDraggedRef.current = true;
        try {
          api.domElement.dispatchEvent(
            new PointerEvent('pointercancel', {
              pointerId: activePointerId,
              bubbles: true,
              cancelable: true,
            }),
          );
        } catch {
          // ignore
        }
        if (orbitRef.current) orbitRef.current.enabled = false;
        navigator.vibrate?.(15);

        const initial: ActiveWindowDragState = {
          wallId,
          windowId,
          label: win.label,
          name: win.name,
          grabOffsetXMm: roundMm(hit.xMm - win.xMm),
          grabOffsetYMm: hit.hasVerticalHit ? roundMm(hit.yMm - win.sillElevationMm) : 0,
          previewXMm: win.xMm,
          previewSillYMm: win.sillElevationMm,
          snapReason: 'Slide window left/right or up/down · Release to drop',
        };
        activeWindowDragRef.current = initial;
        setActiveWindowDrag(initial);
        api.invalidate();
      };

      const onSecondPointer = (ev: PointerEvent) => {
        if (ev.pointerId !== activePointerId) abort();
      };

      const onMove = (ev: PointerEvent) => {
        if (cancelled || ev.pointerId !== activePointerId) return;
        latestX = ev.clientX;
        latestY = ev.clientY;
        if (!started) {
          if (Math.hypot(latestX - startX, latestY - startY) > LONG_PRESS_MOVE_TOLERANCE_PX) {
            cleanup();
          }
          return;
        }
        const cur = activeWindowDragRef.current;
        const api = sceneApiRef.current;
        if (!cur || !api) return;

        const hit = projectPointerToWallLocalXYMm(
          ev.clientX,
          ev.clientY,
          wp,
          win.sillElevationMm + win.heightMm / 2,
          20,
          api.camera,
          api.domElement,
        );
        if (!hit) return;

        const rawX = roundMm(hit.xMm - cur.grabOffsetXMm);
        const rawY = hit.hasVerticalHit
          ? roundMm(hit.yMm - cur.grabOffsetYMm)
          : cur.previewSillYMm;
        const snapped = calculateWindowDragDrop(
          win,
          rawX,
          rawY,
          wp.wall,
          wallCabs,
          ceilingMm,
        );

        if (
          snapped.xMm === cur.previewXMm &&
          snapped.sillElevationMm === cur.previewSillYMm
        ) {
          return;
        }

        const next: ActiveWindowDragState = {
          ...cur,
          previewXMm: snapped.xMm,
          previewSillYMm: snapped.sillElevationMm,
          snapReason: snapped.snapReason,
        };
        activeWindowDragRef.current = next;
        pendingWinDrag = next;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(flushPending);
        }
      };

      const finish = (commit: boolean) => {
        const finished = activeWindowDragRef.current;
        cleanup();
        if (started) {
          activeWindowDragRef.current = null;
          setActiveWindowDrag(null);
          if (orbitRef.current) {
            orbitRef.current.enabled = true;
            orbitRef.current.update();
          }
          if (
            commit &&
            finished &&
            (Math.abs(finished.previewXMm - win.xMm) >= 1 ||
              Math.abs(finished.previewSillYMm - win.sillElevationMm) >= 1)
          ) {
            void handleUpdateWindow(finished.wallId, finished.windowId, {
              xMm: finished.previewXMm,
              sillElevationMm: finished.previewSillYMm,
            });
            showToast(
              `Moved ${finished.name} → X:${formatDimension(finished.previewXMm, specs.unit, 0)} · Sill:${formatDimension(finished.previewSillYMm, specs.unit, 0)}${
                finished.snapReason ? ` (${finished.snapReason})` : ''
              }`,
            );
          }
          window.setTimeout(() => {
            justDraggedRef.current = false;
          }, 120);
        }
      };

      const abort = () => finish(false);
      const onEnd = (ev: PointerEvent) => {
        if (ev.pointerId !== activePointerId) return;
        finish(true);
      };
      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId !== activePointerId) return;
        if (!ev.isTrusted && started) return;
        finish(false);
      };
      const onEsc = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') abort();
      };

      const cleanup = () => {
        cancelled = true;
        if (localTimerId !== null) {
          window.clearTimeout(localTimerId);
          localTimerId = null;
        }
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        pendingWinDrag = null;
        window.removeEventListener('pointerdown', onSecondPointer);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('blur', abort);
        window.removeEventListener('keydown', onEsc);
        if (activeGestureCleanupRef.current === abort) {
          activeGestureCleanupRef.current = null;
        }
      };

      activeGestureCleanupRef.current = abort;
      window.addEventListener('pointerdown', onSecondPointer, { passive: true });
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('blur', abort);
      window.addEventListener('keydown', onEsc);

      if (dragMode) {
        startNow(startX, startY);
      } else {
        localTimerId = window.setTimeout(() => {
          localTimerId = null;
          startNow(latestX, latestY);
        }, LONG_PRESS_MS);
      }
    },
    [isolated, exploded, wallPlacements, cabinets, walls, room?.ceilingHeightMm, dragMode, specs.unit, showToast],
  );

  const handleExportClayPng = async () => {
    const dataUrl =
      sceneApiRef.current?.capturePng() ??
      canvasWrapperRef.current?.querySelector('canvas')?.toDataURL('image/png');
    if (!dataUrl) return;
    const roomSlug = (room?.name ?? 'kitchen')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const filename = `shopcraft-${roomSlug}-${clayMode ? 'clay' : '3d'}-${new Date().toISOString().slice(0, 10)}.png`;
    const outcome = await shareImageDataUrl(dataUrl, filename, {
      title: `${room?.name ?? 'ShopCraft'} — 3D Cabinet View`,
      mode: 'photos',
    });
    if (outcome === 'shared') {
      showToast('Share Sheet ready — tap "Save Image" to save directly to iPad Photos');
    } else if (outcome === 'downloaded') {
      showToast(`Saved ${filename}`);
    }
  };

  const handleEmailSnapshot = async () => {
    const dataUrl =
      sceneApiRef.current?.capturePng() ??
      canvasWrapperRef.current?.querySelector('canvas')?.toDataURL('image/png');
    if (!dataUrl) return;
    const roomName = room?.name ?? 'Kitchen Design';
    const roomSlug = roomName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const filename = `shopcraft-${roomSlug}-3d-${new Date().toISOString().slice(0, 10)}.png`;
    const file = dataUrlToFileSync(dataUrl, filename, 'image/png');
    const summaryLines = [
      `ShopCraft 3D Design Snapshot — ${roomName}`,
      `Cabinets: ${cabinets.length} units · Countertops: ${countertopSummary.totalAreaSqFt} sq ft (${countertopSummary.heightLabel})`,
      `Style: ${specs.doorStyle.replace(/_/g, ' ')} · ${specs.finishType === 'painted' ? `Painted (${specs.paintColorHex})` : (specs.woodSpecies ?? 'rift_white_oak').replace(/_/g, ' ')}`,
      '',
      'Units included:',
      ...cabinets.map(
        (c) =>
          `• ${c.label} ${c.name} (${formatDimension(c.width, specs.unit, 0)} W × ${formatDimension(c.height, specs.unit, 0)} H × ${formatDimension(c.depth, specs.unit, 0)} D)`,
      ),
    ];
    const outcome = await emailWithOptionalFile({
      subject: `ShopCraft 3D Design — ${roomName}`,
      body: summaryLines.join('\n'),
      file,
    });
    if (outcome === 'shared') {
      showToast('Pick Mail or Gmail in Share Sheet — PNG snapshot is attached!');
    } else if (outcome === 'emailed') {
      showToast('Opened email draft and saved PNG snapshot for attachment');
    }
  };

  const handleSendToAiRender = () => {
    const dataUrl =
      sceneApiRef.current?.capturePng() ??
      canvasWrapperRef.current?.querySelector('canvas')?.toDataURL('image/png');
    if (!dataUrl) return;
    onSendClayToRender(dataUrl);
  };

  const updateSelectedCabinet = async (
    patch: Partial<Cabinet>,
    options?: { allowDirectX?: boolean; undoLabel?: string },
  ) => {
    if (!activeBuild) return;
    const current = activeBuild.cabinet;
    pushUndoSnapshot(options?.undoLabel ?? `Edit ${current.label}`);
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
    pushUndoSnapshot(`Move ${current.label} to ${targetWall.name}`);
    const peers = cabinets.filter(
      (c) => c.id !== current.id && (c.wallId ?? walls[0].id) === targetWallId,
    );

    const sameTierPeers = peers.filter(
      (p) => isElevatedWallUnit(p) === isElevatedWallUnit(current),
    );
    const reserves = getWallInsideCornerReserves(room, targetWall);
    const cornerStart = isElevatedWallUnit(current)
      ? reserves.startUpperMm
      : reserves.startBaseMm;
    const preferredStart = Math.max(
      cornerStart,
      sameTierPeers.reduce(
        (maxX, p) => Math.max(maxX, roundMm((p.position?.x ?? 0) + getCabinetTotalWidthMm(p))),
        0,
      ),
    );

    const candidate: Cabinet = {
      ...current,
      wallId: targetWallId,
      // Moving onto a perimeter wall always faces forward (0°); never backward into drywall!
      position: !isIslandWall(targetWall)
        ? { ...current.position, rotationY: 0 }
        : current.position,
    };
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
        {
          balanceEndFillers: false,
          startCornerBaseReserveMm: reserves.startBaseMm,
          startCornerUpperReserveMm: reserves.startUpperMm,
        },
      );
      const placed = opt.updatedCabinets.find((c) => c.id === current.id);
      if (placed) placedX = placed.position.x;
    }

    await db.cabinets.put({
      ...candidate,
      position: { ...candidate.position, x: placedX },
    });
    showToast(
      `Moved ${current.name} to ${targetWall.name} at ${formatDimension(placedX, specs.unit, 0)}.`,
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
    pushUndoSnapshot(`Optimize ${wallToOptimize.name}`);
    const reserves = getWallInsideCornerReserves(room, wallToOptimize);

    const result = optimizeWallRun(wallToOptimize, onWall, specs, {
      minWallScribeMm: 38,
      balanceEndFillers: true,
      maxEndFillerMm: 90,
      startCornerBaseReserveMm: reserves.startBaseMm,
      startCornerUpperReserveMm: reserves.startUpperMm,
      endCornerBaseReserveMm: reserves.endBaseMm,
      endCornerUpperReserveMm: reserves.endUpperMm,
      customFitWidths: true,
    });

    await db.cabinets.bulkPut(result.updatedCabinets);
    const summary =
      result.notes.length > 0
        ? result.notes.slice(0, 2).join(' · ')
        : `Custom-fitted ${wallToOptimize.name} flush with minimal scribes & zero collisions.`;
    showToast(summary);
  };

  const handleOptimizeAllCollisions = async () => {
    const affectedWallIds = new Set(allCollisions.map((c) => c.wallId));
    if (affectedWallIds.size > 0) pushUndoSnapshot('Auto-fix 3D collisions');
    const updates: Cabinet[] = [];
    for (const wall of walls) {
      if (!affectedWallIds.has(wall.id)) continue;
      const onWall = cabinets.filter((c) => (c.wallId ?? walls[0].id) === wall.id);
      const reserves = getWallInsideCornerReserves(room, wall);
      const res = optimizeWallRun(wall, onWall, specs, {
        minWallScribeMm: 38,
        balanceEndFillers: true,
        maxEndFillerMm: 90,
        startCornerBaseReserveMm: reserves.startBaseMm,
        startCornerUpperReserveMm: reserves.startUpperMm,
        endCornerBaseReserveMm: reserves.endBaseMm,
        endCornerUpperReserveMm: reserves.endUpperMm,
        customFitWidths: true,
      });
      updates.push(...res.updatedCabinets);
    }
    if (updates.length > 0) {
      await db.cabinets.bulkPut(updates);
      showToast(
        `Resolved all 3D collisions & balanced scribe/corner fillers across ${affectedWallIds.size} wall(s).`,
      );
    }
  };

  const handleAddFromLibrary = async (draftCab: Cabinet) => {
    if (!room?.id) return;
    pushUndoSnapshot(`Add ${draftCab.name}`);
    const targetWall = walls.find((w) => w.id === draftCab.wallId) ?? walls[0];
    const peers = cabinets.filter((c) => (c.wallId ?? walls[0].id) === targetWall.id);
    const sameTier = peers.filter(
      (p) => isElevatedWallUnit(p) === isElevatedWallUnit(draftCab),
    );
    const reserves = getWallInsideCornerReserves(room, targetWall);
    const cornerStart = isElevatedWallUnit(draftCab)
      ? reserves.startUpperMm
      : reserves.startBaseMm;
    const startX = Math.max(
      cornerStart,
      sameTier.reduce(
        (maxX, p) => Math.max(maxX, roundMm((p.position?.x ?? 0) + getCabinetTotalWidthMm(p))),
        0,
      ),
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
        startCornerBaseReserveMm: reserves.startBaseMm,
        startCornerUpperReserveMm: reserves.startUpperMm,
      });
      const safe = opt.updatedCabinets.find((c) => c.id === cabToSave.id);
      if (safe) cabToSave.position = safe.position;
    }

    await db.cabinets.put(cabToSave);
    setSelectedCabinetId(cabToSave.id);
    setSelectedPart(null);
    setInspectorTab('edit');
    setInspectorOpen(true);
    showToast(`Added ${cabToSave.name} to ${targetWall.name}.`);
  };

  const handleDuplicateCabinet = async (cabToClone: Cabinet) => {
    if (!room?.id) return;
    const prefix = cabToClone.label.replace(/\d+$/, '') || 'C';
    const nextNum = cabinets.length + 1;
    const cloned: Cabinet = {
      ...JSON.parse(JSON.stringify(cabToClone)),
      id: `cab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: `${prefix}${nextNum}`,
      name: `${cabToClone.name} (Copy)`,
    };
    await handleAddFromLibrary(cloned);
  };

  const handleApplyTrimQuickFix = async (
    cabinetId: string,
    patch: Partial<Cabinet>,
    actionLabel: string,
  ) => {
    const target = cabinets.find((c) => c.id === cabinetId);
    if (!target) return;
    pushUndoSnapshot(`${actionLabel} on ${target.name}`);

    const targetWallId = patch.wallId ?? target.wallId ?? walls[0]?.id;
    const targetWall = walls.find((w) => w.id === targetWallId) ?? walls[0];
    if (targetWall) {
      const wallCabs = cabinets.filter(
        (c) => (c.wallId ?? walls[0]?.id) === targetWall.id,
      );
      const reserves = getWallInsideCornerReserves(room, targetWall);
      const solved = applyCabinetPatchCollisionFree(
        targetWall,
        wallCabs,
        cabinetId,
        patch,
        reserves,
        getWallTrackLengthMm(targetWall),
      );
      if (solved.updatedCabinets.length > 0) {
        await db.cabinets.bulkPut(solved.updatedCabinets);
        setSelectedCabinetId(cabinetId);
        setPreviewedRec(null);
        showToast(
          solved.adjustedNeighborLabels.length > 0
            ? `Applied "${actionLabel}" to ${target.name} & adjusted ${solved.adjustedNeighborLabels.join(', ')} with zero collisions.`
            : `Applied "${actionLabel}" to ${target.name}.`,
        );
        return;
      }
    }

    await db.cabinets.put({ ...target, ...patch });
    setSelectedCabinetId(cabinetId);
    setPreviewedRec(null);
    showToast(`Applied "${actionLabel}" to ${target.name}.`);
  };

  const handleSaveWallWindows = async (wallId: string, nextWindows: RoomWindow[]) => {
    if (!room) return;
    pushUndoSnapshot('Update wall windows');
    const nextWalls = room.walls.map((w) =>
      w.id === wallId ? { ...w, windows: nextWindows } : w,
    );
    await db.rooms.put({ ...room, walls: nextWalls, updatedAt: Date.now() });
    showToast(`Updated windows (${nextWindows.length} on wall).`);
  };

  const handleUpdateWindow = async (
    wallId: string,
    windowId: string,
    patch: Partial<RoomWindow>,
    nextWallId?: string,
  ) => {
    if (!room) return;
    const srcWall = room.walls.find((w) => w.id === wallId);
    const existing = srcWall?.windows?.find((w) => w.id === windowId);
    if (!srcWall || !existing) return;
    pushUndoSnapshot(`Edit ${existing.label}`);
    const updatedWin: RoomWindow = { ...existing, ...patch };
    const targetWallId = nextWallId && nextWallId !== wallId ? nextWallId : wallId;
    const nextWalls = room.walls.map((w) => {
      if (targetWallId === wallId && w.id === wallId) {
        return {
          ...w,
          windows: (w.windows ?? []).map((item) => (item.id === windowId ? updatedWin : item)),
        };
      }
      if (w.id === wallId) {
        return { ...w, windows: (w.windows ?? []).filter((item) => item.id !== windowId) };
      }
      if (w.id === targetWallId) {
        return { ...w, windows: [...(w.windows ?? []), updatedWin] };
      }
      return w;
    });
    await db.rooms.put({ ...room, walls: nextWalls, updatedAt: Date.now() });
    if (targetWallId !== wallId) {
      setSelectedWindowRef({ wallId: targetWallId, windowId });
    }
  };

  const handleDuplicateWindow = async (wallId: string, win: RoomWindow) => {
    if (!room) return;
    const wall = room.walls.find((w) => w.id === wallId);
    if (!wall) return;
    pushUndoSnapshot(`Duplicate ${win.label}`);
    const nextNum = allRoomWindows.length + 1;
    const cloned: RoomWindow = {
      ...win,
      id: `win-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: `WIN${nextNum}`,
      name: `${win.name} (Copy)`,
      xMm: Math.min(Math.max(0, wall.lengthMm - win.widthMm), win.xMm + win.widthMm + 200),
    };
    const nextWalls = room.walls.map((w) =>
      w.id === wallId ? { ...w, windows: [...(w.windows ?? []), cloned] } : w,
    );
    await db.rooms.put({ ...room, walls: nextWalls, updatedAt: Date.now() });
    setSelectedWindowRef({ wallId, windowId: cloned.id });
    showToast(`Duplicated ${win.label} → ${cloned.label}`);
  };

  const handleDeleteWindow = async (wallId: string, win: RoomWindow) => {
    if (!room) return;
    pushUndoSnapshot(`Delete ${win.label}`);
    const nextWalls = room.walls.map((w) =>
      w.id === wallId
        ? { ...w, windows: (w.windows ?? []).filter((item) => item.id !== win.id) }
        : w,
    );
    await db.rooms.put({ ...room, walls: nextWalls, updatedAt: Date.now() });
    setSelectedWindowRef(null);
    showToast(`Deleted ${win.label} (${win.name}).`);
  };

  const handleBatchAddUnderCabLed = async () => {
    const wallUppers = cabinets.filter((c) => c.type === 'wall');
    if (wallUppers.length === 0) {
      showToast('Add at least one wall upper cabinet first.');
      return;
    }
    pushUndoSnapshot('Add under-cab LED to all uppers');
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

  const handleSaveRoomStructure = async (
    ceilingHeightMm: number,
    layoutPreset: RoomLayoutPreset,
    nextWalls: RoomWall[],
  ) => {
    if (!room) return;
    pushUndoSnapshot('Update room walls, layout & island');
    await db.rooms.put({
      ...room,
      ceilingHeightMm,
      layoutPreset,
      walls: nextWalls,
      updatedAt: Date.now(),
    });
    if (
      activeWallScope !== 'all' &&
      !nextWalls.some((w) => w.id === activeWallScope)
    ) {
      setActiveWallScope('all');
    }
    showToast(
      `Saved room structure (${nextWalls.length} zone${nextWalls.length === 1 ? '' : 's'} · Ceiling ${formatDimension(ceilingHeightMm, specs.unit, 0)}).`,
    );
  };

  const handleFlipAllIslandCabinets = async (targetDeg: 0 | 180) => {
    const islandWall = walls.find((w) => w.name.toLowerCase().includes('island'));
    if (!islandWall) return;
    const islandCabs = cabinets.filter(
      (c) => (c.wallId ?? walls[0].id) === islandWall.id && c.type !== 'floating_shelf',
    );
    if (islandCabs.length === 0) {
      showToast('No island cabinets to rotate yet.');
      return;
    }
    pushUndoSnapshot(`Flip all island cabinets to ${targetDeg}°`);
    await db.cabinets.bulkPut(
      islandCabs.map((c) => ({
        ...c,
        position: { ...c.position, rotationY: targetDeg },
      })),
    );
    showToast(
      targetDeg === 180
        ? `Flipped ${islandCabs.length} island cabinet(s) to face the kitchen work aisle (decorative seating paneling on room side).`
        : `Flipped ${islandCabs.length} island cabinet(s) to face the room side.`,
    );
  };

  const handleRunCabinetsToCeiling = async (options: {
    mode: 'single_tall_upper' | 'stacked_transom_uppers';
    glassBacklitTransoms: boolean;
    includeTallCabinets: boolean;
    ceilingHeightMm: number;
  }) => {
    if (!room) return;
    const roomWithCeiling: Room = { ...room, ceilingHeightMm: options.ceilingHeightMm };
    pushUndoSnapshot('Run cabinets to ceiling');
    const res = buildRunToCeilingUpdates({
      room: roomWithCeiling,
      cabinets,
      specs,
      mode: options.mode,
      glassBacklitTransoms: options.glassBacklitTransoms,
      includeTallCabinets: options.includeTallCabinets,
    });
    const toSave = [...res.updatedCabinets, ...res.newTransomCabinets];
    if (toSave.length > 0) {
      await db.cabinets.bulkPut(toSave);
    }
    if (specs.crownMoldingStyle === 'none') {
      onUpdateSpecs?.({
        crownMoldingStyle: 'shaker_fascia',
        crownMoldingHeightMm: res.recommendedCrownHeightMm,
      });
    } else {
      onUpdateSpecs?.({ crownMoldingHeightMm: res.recommendedCrownHeightMm });
    }
    showToast(
      options.mode === 'stacked_transom_uppers'
        ? `Stacked ${res.newTransomCabinets.length || res.updatedCabinets.length} upper(s) to ${formatDimension(options.ceilingHeightMm, specs.unit, 0)} ceiling + ${formatDimension(res.recommendedCrownHeightMm, specs.unit, 0)} crown.`
        : `Extended cabinets to ${formatDimension(options.ceilingHeightMm, specs.unit, 0)} ceiling + ${formatDimension(res.recommendedCrownHeightMm, specs.unit, 0)} crown.`,
    );
  };

  const handleExtendSingleToCeiling = async (cab: Cabinet) => {
    if (!room) return;
    const ceilingMm = room.ceilingHeightMm || 2743;
    const effectiveCrown = getCabinetEffectiveCrown(cab, specs);
    const plan = calculateCeilingRunPlan(
      ceilingMm,
      effectiveCrown.enabled
        ? {
            ...specs,
            crownMoldingStyle: effectiveCrown.style,
            crownMoldingHeightMm: effectiveCrown.heightMm,
          }
        : { ...specs, crownMoldingStyle: 'none' },
    );
    pushUndoSnapshot(`Extend ${cab.label} to ceiling`);
    if (cab.type === 'wall') {
      const mountY =
        cab.position?.y > 0 ? cab.position.y : DEFAULT_WALL_CABINET_ELEVATION_MM;
      const avail = Math.max(384, ceilingMm - plan.crownReserveMm - mountY);
      const grid = specs.systemGrid || 32;
      const nextH = Math.max(12, Math.floor(avail / grid)) * grid;
      await db.cabinets.put({
        ...cab,
        height: nextH,
        shelfCount: Math.max(cab.shelfCount, nextH >= 1000 ? 3 : 2),
      });
      showToast(
        `Extended ${cab.label} to ${formatDimension(nextH, specs.unit, 0)} H (leaves ${formatDimension(ceilingMm - mountY - nextH, specs.unit, 0)} for ${effectiveCrown.enabled ? 'crown' : 'ceiling scribe'}).`,
      );
    } else if (cab.type === 'tall' || cab.type === 'appliance_cabinet') {
      await db.cabinets.put({ ...cab, height: plan.tallCabinetHeightMm });
      showToast(
        `Extended ${cab.label} to ${formatDimension(plan.tallCabinetHeightMm, specs.unit, 0)} H to match ceiling run.`,
      );
    }
  };

  const handleBulkUpdateCrown = async (
    group: 'tall' | 'wall',
    enabled: boolean,
  ) => {
    const targets = cabinets.filter((c) => {
      const wall = walls.find((w) => w.id === (c.wallId ?? walls[0]?.id));
      if (wall && isIslandWall(wall)) return false;
      if (group === 'tall') {
        return c.type === 'tall' || (c.type === 'appliance_cabinet' && c.height > 1100);
      }
      return c.type === 'wall';
    });
    if (targets.length === 0) return;
    const label =
      group === 'tall'
        ? `${enabled ? 'Enable' : 'Remove'} crown on all tall cabinets`
        : `${enabled ? 'Enable' : 'Remove'} crown on all wall cabinets`;
    pushUndoSnapshot(label);
    await db.cabinets.bulkPut(
      targets.map((c) => ({ ...c, crownMolding: enabled })),
    );
    showToast(
      `Crown molding turned ${enabled ? 'ON' : 'OFF'} for ${targets.length} ${group === 'tall' ? 'tall' : 'wall'} cabinet${targets.length === 1 ? '' : 's'}.`,
    );
  };

  const handleExecuteAiCommands = async (
    commands: Studio3DCommand[],
    undoLabel: string,
  ): Promise<string[]> => {
    if (!room || commands.length === 0) return [];
    pushUndoSnapshot(undoLabel);

    const exec = executeStudioCommands({
      room,
      cabinets,
      specs,
      commands,
    });

    await db.transaction('rw', [db.rooms, db.cabinets], async () => {
      await db.rooms.put(exec.nextRoom);
      if (exec.deletedCabinetIds.length > 0) {
        await db.cabinets.bulkDelete(exec.deletedCabinetIds);
      }
      if (exec.nextCabinets.length > 0) {
        await db.cabinets.bulkPut(exec.nextCabinets);
      }
    });

    if (Object.keys(exec.specsPatch).length > 0) {
      onUpdateSpecs?.(exec.specsPatch);
    }
    if (exec.selectedWindowRef) {
      setSelectedWindowRef(exec.selectedWindowRef);
    } else if (exec.selectedCabinetId) {
      setSelectedWindowRef(null);
      setSelectedCabinetId(exec.selectedCabinetId);
    }
    if (exec.appliedSummaries.length > 0) {
      showToast(`AI applied: ${exec.appliedSummaries.join(' · ')}`);
    }
    return exec.appliedSummaries;
  };

  const handleDeleteCabinet = async (cabToDelete?: Cabinet) => {
    const target = cabToDelete ?? activeBuild?.cabinet;
    if (!target) return;
    pushUndoSnapshot(`Delete ${target.label}`);
    await db.cabinets.delete(target.id);
    if (selectedCabinetId === target.id) {
      const remaining = cabinets.filter((c) => c.id !== target.id);
      setSelectedCabinetId(remaining[0]?.id ?? null);
      setSelectedPart(null);
      setIsolated(false);
    }
    showToast(`Deleted ${target.label} (${target.name}).`);
  };

  // Keyboard Delete / Backspace removes the currently selected window or cabinet (instant Undo available!)
  const deleteKeyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  deleteKeyHandlerRef.current = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedWindow) {
        e.preventDefault();
        void handleDeleteWindow(selectedWindow.wall.id, selectedWindow.win);
      } else if (activeBuild && !libraryOpen && !applianceModalOpen && !archModalOpen && !roomDimsOpen) {
        e.preventDefault();
        void handleDeleteCabinet(activeBuild.cabinet);
      }
    }
  };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => deleteKeyHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  // FULL-BLEED ARCHITECTURAL 3D STUDIO WORKSPACE (Spatial CAD Triad: Left Rail · Center Viewport + Bottom Dock · Right Focused Inspector)
  return (
    <div className="flex h-full min-h-[540px] flex-col lg:flex-row">
      {/* LEFT VERTICAL CREATION & HISTORY RAIL (Horizontal strip on phones, slim vertical rail on iPad/Desktop) */}
      <nav
        aria-label="Creation and History Toolbar"
        className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-b border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-800 dark:bg-zinc-900 lg:w-[74px] lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:border-r lg:border-b-0 lg:px-1.5 lg:py-2.5"
      >
        {/* History: Undo / Redo */}
        <div className="flex shrink-0 items-center gap-1 lg:w-full lg:flex-col">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => void undo()}
            title={canUndo ? `Undo: ${lastUndoLabel} (Ctrl/⌘Z)` : 'Nothing to undo'}
            className={`relative flex min-h-11 min-w-13 flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1 text-[9px] font-bold tracking-wider uppercase transition lg:w-full ${
              canUndo
                ? 'border-zinc-300 bg-zinc-50 text-zinc-900 hover:border-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white'
                : 'cursor-not-allowed border-transparent text-zinc-300 dark:text-zinc-700'
            }`}
          >
            <Undo2 className="h-4 w-4" />
            <span>Undo</span>
            {undoCount > 0 && (
              <span className="absolute top-0.5 right-1 font-mono text-[8px] text-emerald-600 dark:text-emerald-400">
                {undoCount}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => void redo()}
            title={canRedo ? `Redo: ${lastRedoLabel} (Ctrl/⌘⇧Z)` : 'Nothing to redo'}
            className={`flex min-h-11 min-w-13 flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1 text-[9px] font-bold tracking-wider uppercase transition lg:w-full ${
              canRedo
                ? 'border-zinc-300 bg-zinc-50 text-zinc-900 hover:border-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white'
                : 'cursor-not-allowed border-transparent text-zinc-300 dark:text-zinc-700'
            }`}
          >
            <Redo2 className="h-4 w-4" />
            <span>Redo</span>
          </button>
        </div>

        <div className="mx-1 h-7 w-px shrink-0 bg-zinc-200 dark:bg-zinc-800 lg:my-1 lg:h-px lg:w-full" />

        {/* Obvious Creation Buttons (+ Add Anything) */}
        <div className="hidden w-full text-center text-[8px] font-black tracking-[0.16em] text-zinc-400 uppercase lg:block">
          Add
        </div>
        <div className="flex shrink-0 items-center gap-1 lg:w-full lg:flex-col">
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            title="Add Standard Base, Upper, Tall, or Custom/Angled Cabinet"
            className="flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg bg-zinc-900 px-1.5 py-1 text-[9px] font-bold tracking-wider text-white uppercase shadow-xs hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 lg:w-full"
          >
            <BookOpen className="h-4 w-4" />
            <span>+ Cab</span>
          </button>
          <button
            type="button"
            onClick={() => setApplianceModalOpen(true)}
            title="Add Appliance (Home Depot / Lowe's Auto-Lookup + Panel-Ready)"
            className="flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg border border-zinc-300 bg-white px-1.5 py-1 text-[9px] font-bold tracking-wider text-zinc-800 uppercase hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 lg:w-full"
          >
            <Refrigerator className="h-4 w-4" />
            <span>+ Appl</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setArchModalTab('windows');
              setArchModalOpen(true);
            }}
            title="Add or Edit Architectural Windows on Walls"
            className="flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg border border-zinc-300 bg-white px-1.5 py-1 text-[9px] font-bold tracking-wider text-zinc-800 uppercase hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 lg:w-full"
          >
            <Grid2x2 className="h-4 w-4" />
            <span>+ Win</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setArchModalTab('shelves');
              setArchModalOpen(true);
            }}
            title="Add Torsion-Box or Solid Floating Shelf with LED Groove"
            className="flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg border border-zinc-300 bg-white px-1.5 py-1 text-[9px] font-bold tracking-wider text-zinc-800 uppercase hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 lg:w-full"
          >
            <Rows3 className="h-4 w-4" />
            <span>+ Shelf</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setArchModalTab('lighting');
              setArchModalOpen(true);
            }}
            title="Open Recessed LED Groove Blueprint & 24V Lighting BOM"
            className="flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg border border-amber-400 bg-amber-50 px-1.5 py-1 text-[9px] font-bold tracking-wider text-amber-950 uppercase hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 lg:w-full"
          >
            <Lightbulb className="h-4 w-4" />
            <span>LED Plan</span>
          </button>
        </div>

        <div className="mx-1 h-7 w-px shrink-0 bg-zinc-200 dark:bg-zinc-800 lg:my-1 lg:h-px lg:w-full" />

        {/* Room Items List, Check Work & 1-Tap AI Talk Shortcut */}
        <div className="flex shrink-0 items-center gap-1 lg:mt-auto lg:w-full lg:flex-col">
          <button
            type="button"
            onClick={() => {
              setInspectorTab('ai');
              setInspectorOpen(true);
              setSelectedPart(null);
            }}
            title="Talk directly to Gemini to edit your 3D kitchen (flip island, add sink, windows, paint)"
            className={`relative flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1 text-[9px] font-bold tracking-wider uppercase transition lg:w-full ${
              inspectorOpen && inspectorTab === 'ai'
                ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                : 'border-sky-300 bg-sky-50 text-sky-900 hover:border-sky-600 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200'
            }`}
          >
            <Mic className="h-4 w-4" />
            <span>AI Talk</span>
            <span
              className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${
                geminiApiKey.trim() ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => {
              setRoomStudioTab('walls');
              setRoomDimsOpen(true);
            }}
            title="Structure Room Walls (L/U/Galley/Island), 36-inch Countertops, Island Paneling & Ceiling"
            className="flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg border border-zinc-300 bg-white px-1.5 py-1 text-[9px] font-bold tracking-wider text-zinc-700 uppercase hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 lg:w-full"
          >
            <Ruler className="h-4 w-4" />
            <span>Room</span>
          </button>
          <button
            type="button"
            onClick={() => setItemsDrawerOpen((v) => !v)}
            title="Browse, Duplicate, or Delete Room Cabinets, Shelves & Windows"
            className={`relative flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1 text-[9px] font-bold tracking-wider uppercase transition lg:w-full ${
              itemsDrawerOpen
                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
            }`}
          >
            <List className="h-4 w-4" />
            <span>Items</span>
            <span className="absolute top-0.5 right-1 font-mono text-[8px] opacity-75">
              {builds.length + allRoomWindows.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setInspectorTab('check');
              setInspectorOpen(true);
              setSelectedPart(null);
            }}
            title="Check My Work: Collisions, Windows, Trim, Exposed Ends & Blum Clearances"
            className={`relative flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1 text-[9px] font-bold tracking-wider uppercase transition lg:w-full ${
              inspectorOpen && inspectorTab === 'check'
                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                : totalCheckCount > 0
                  ? 'border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Check</span>
            <span
              className={`absolute top-0.5 right-1 rounded-full px-1 font-mono text-[8px] font-black ${
                totalCheckCount > 0
                  ? allCollisions.length > 0
                    ? 'bg-rose-600 text-white'
                    : 'bg-amber-500 text-zinc-950'
                  : 'bg-emerald-600 text-white'
              }`}
            >
              {totalCheckCount > 0 ? totalCheckCount : '✓'}
            </span>
          </button>
        </div>
      </nav>

      {/* CENTER: FULL-BLEED 3D VIEWPORT + MINIMAL TOP BAR + FLOATING ITEMS DRAWER + BOTTOM DOCK */}
      <div
        ref={canvasWrapperRef}
        className={`touch-canvas relative flex-1 select-none bg-[#f4f3ef] [-webkit-touch-callout:none] dark:bg-zinc-950 ${
          activeDrag ? 'cursor-grabbing' : dragMode ? 'cursor-grab' : ''
        }`}
      >
        {/* Slide-Out Floating Room Items Panel (keeps Right Inspector 100% calm & focused!) */}
        {itemsDrawerOpen && (
          <div className="pointer-events-auto absolute top-14 bottom-20 left-3 z-30 flex w-72 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white/97 text-zinc-900 shadow-2xl backdrop-blur-md dark:border-zinc-700 dark:bg-zinc-900/97 dark:text-zinc-100">
            <div className="flex items-center justify-between border-b border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800">
              <div>
                <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  Room Items ({builds.length} Units · {allRoomWindows.length} Win)
                </div>
                <div className="text-[11px] text-zinc-500">Tap to select, duplicate, or delete</div>
              </div>
              <button
                type="button"
                onClick={() => setItemsDrawerOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded border border-zinc-200 text-zinc-500 hover:bg-zinc-100 dark:border-zinc-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800">
              {builds.map((b) => {
                const active = activeBuild?.cabinet.id === b.cabinet.id;
                const isCol = collidingCabinetIds.has(b.cabinet.id);
                const wallName =
                  walls.find((w) => w.id === b.cabinet.wallId)?.name ?? walls[0].name;
                return (
                  <div
                    key={b.cabinet.id}
                    className={`flex items-center justify-between gap-1 px-3 py-2 text-xs transition ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : isCol
                          ? 'bg-rose-50 dark:bg-rose-950/40'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedWindowRef(null);
                        setSelectedCabinetId(b.cabinet.id);
                        setSelectedPart(null);
                        setInspectorTab('edit');
                        setInspectorOpen(true);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        {isCol && <AlertTriangle className="h-3 w-3 shrink-0 text-rose-500" />}
                        <span className="truncate font-bold">{b.cabinet.name}</span>
                        <span
                          className={`shrink-0 rounded px-1 py-0.5 font-mono text-[9px] font-semibold ${
                            active
                              ? 'bg-white/15 text-white/90 dark:bg-zinc-900/15 dark:text-zinc-900'
                              : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                          }`}
                        >
                          {b.cabinet.label}
                        </span>
                      </div>
                      <div className={`truncate text-[10px] ${active ? 'opacity-70' : 'text-zinc-400'}`}>
                        {wallName} · {formatDimension(b.cabinet.width, specs.unit, 0)} ·{' '}
                        {formatJoineryShort(b.cabinet.joineryMethod)}
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => void handleDuplicateCabinet(b.cabinet)}
                        title={`Duplicate ${b.cabinet.label}`}
                        className={`rounded p-1.5 ${
                          active
                            ? 'text-white/80 hover:bg-white/15 dark:text-zinc-900'
                            : 'text-zinc-400 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-700'
                        }`}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCabinet(b.cabinet)}
                        title={`Delete ${b.cabinet.label}`}
                        className={`rounded p-1.5 ${
                          active
                            ? 'text-rose-300 hover:bg-rose-600 hover:text-white'
                            : 'text-zinc-400 hover:bg-rose-50 hover:text-rose-600'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {allRoomWindows.length > 0 && (
                <div className="bg-zinc-50 px-3 py-1.5 text-[9px] font-bold tracking-[0.14em] text-zinc-500 uppercase dark:bg-zinc-950">
                  Windows ({allRoomWindows.length})
                </div>
              )}
              {allRoomWindows.map(({ wall, win }) => (
                <div
                  key={win.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWindowRef({ wallId: wall.id, windowId: win.id });
                      setSelectedPart(null);
                      setInspectorTab('edit');
                      setInspectorOpen(true);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <Grid2x2 className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                      <span className="font-mono font-bold">{win.label}</span>
                      <span className="truncate font-medium">{win.name}</span>
                    </div>
                    <div className="truncate text-[10px] text-zinc-400">
                      {wall.name} · {formatDimension(win.widthMm, specs.unit, 0)} ×{' '}
                      {formatDimension(win.heightMm, specs.unit, 0)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSaveWallWindows(
                        wall.id,
                        (wall.windows ?? []).filter((w) => w.id !== win.id),
                      )
                    }
                    title={`Delete ${win.label}`}
                    className="rounded p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Minimal Floating Top Bar: Wall Scope (Left) + Style/Export/Inspector Toggle (Right) */}
        <div className="pointer-events-none absolute top-3 right-3 left-3 z-10 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Wall Scope Pills */}
            <div className="no-scrollbar pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto">
              {!isolated && walls.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveWallScope('all')}
                    className={`min-h-8 shrink-0 rounded-md border px-2.5 text-[11px] font-semibold shadow-2xs transition ${
                      activeWallScope === 'all'
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : 'border-zinc-300 bg-white/95 text-zinc-700 hover:border-zinc-500'
                    }`}
                  >
                    All Room ({walls.length})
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
                        className={`flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-semibold shadow-2xs transition ${
                          active
                            ? 'border-zinc-900 bg-zinc-900 text-white'
                            : 'border-zinc-300 bg-white/95 text-zinc-700 hover:border-zinc-500'
                        }`}
                      >
                        {hasCol && <span className="h-2 w-2 rounded-full bg-rose-500" />}
                        <span>{w.name}</span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>

            {/* Right Top Utilities: Room / Countertops + Style/Crown + PNG + AI Render + Inspector Collapse */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRoomStudioTab('walls');
                  setRoomDimsOpen(true);
                }}
                title="Structure Room Walls (L/U/Galley), 36-inch Countertops, Island Wrap & Run to Ceiling"
                className="flex min-h-8 items-center gap-1.5 rounded-md border border-zinc-300 bg-white/95 px-2.5 text-xs font-semibold text-zinc-800 shadow-2xs hover:border-zinc-900"
              >
                <Ruler className="h-3.5 w-3.5 text-zinc-500" />
                <span>Room &amp; Tops</span>
                {specs.countertop?.enabled !== false && (
                  <span className="hidden rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-900 sm:inline">
                    {formatDimension(countertopSummary.finishedCounterHeightMm, specs.unit, 0)}
                  </span>
                )}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setStylePopoverOpen((v) => !v)}
                  title="Style Cabinets (Shaker / Inset / Wood / Paint Color) & Countertops (Quartz / Marble / Wood)"
                  className={`flex min-h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold shadow-2xs transition ${
                    stylePopoverOpen
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-zinc-300 bg-white/95 text-zinc-800 hover:border-zinc-500'
                  }`}
                >
                  <Palette className="h-3.5 w-3.5" />
                  <span>Finishes</span>
                  <span className="flex items-center -space-x-1">
                    <span
                      title="Cabinet Finish"
                      className="h-3.5 w-3.5 rounded-full border border-zinc-400"
                      style={{
                        backgroundColor:
                          specs.finishType === 'painted'
                            ? specs.paintColorHex || '#f3f1ea'
                            : WOOD_SPECIES_OPTIONS.find(
                                (w) => w.id === (specs.woodSpecies ?? 'rift_white_oak'),
                              )?.frameHex ?? '#d5ba92',
                      }}
                    />
                    <span
                      title="Countertop Material"
                      className="h-3.5 w-3.5 rounded-full border border-zinc-400"
                      style={{
                        backgroundColor:
                          specs.countertop?.customColorHex ||
                          COUNTERTOP_MATERIAL_OPTIONS.find(
                            (m) => m.id === (specs.countertop?.material ?? 'calacatta_marble'),
                          )?.hex ||
                          '#f7f6f3',
                      }}
                    />
                  </span>
                </button>

                {stylePopoverOpen && (
                  <div className="absolute top-10 right-0 z-40 max-h-[78vh] w-84 space-y-3 overflow-y-auto rounded-lg border border-zinc-200 bg-white p-3.5 text-zinc-900 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
                    {/* Quick Surface Tabs: Cabinets vs Countertops */}
                    <div className="grid grid-cols-2 gap-1 rounded-md bg-zinc-100 p-1 dark:bg-zinc-950">
                      <button
                        type="button"
                        onClick={() => setStylePopoverTab('cabinets')}
                        className={`min-h-7 rounded text-[11px] font-bold transition ${
                          stylePopoverTab === 'cabinets'
                            ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                            : 'text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        Cabinets &amp; Paint
                      </button>
                      <button
                        type="button"
                        onClick={() => setStylePopoverTab('countertops')}
                        className={`min-h-7 rounded text-[11px] font-bold transition ${
                          stylePopoverTab === 'countertops'
                            ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                            : 'text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        Countertops
                      </button>
                    </div>

                    {stylePopoverTab === 'cabinets' ? (
                      <>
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
                                  onClick={() =>
                                    updateSpecsWithUndo({ doorStyle: st.id }, `Style: ${st.shortLabel}`)
                                  }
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
                                  onClick={() =>
                                    updateSpecsWithUndo(
                                      { finishType: ft },
                                      ft === 'painted' ? 'Switch to Painted Cabinets' : 'Switch to Wood Grain',
                                    )
                                  }
                                  className={`rounded border px-2.5 py-0.5 text-[10px] font-bold ${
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
                                      updateSpecsWithUndo(
                                        { finishType: 'wood_grain', woodSpecies: sp.id },
                                        `Wood: ${sp.label}`,
                                      )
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
                            <div className="space-y-2.5">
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
                                        updateSpecsWithUndo(
                                          { finishType: 'painted', paintColorHex: sw.hex },
                                          `Paint: ${sw.name}`,
                                        )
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
                              <label className="flex items-center justify-between rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-950">
                                <div>
                                  <div className="text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
                                    Pick Any Paint Color
                                  </div>
                                  <div className="font-mono text-[10px] text-zinc-500">
                                    {(specs.paintColorHex ?? '#f3f1ea').toUpperCase()}
                                  </div>
                                </div>
                                <input
                                  type="color"
                                  value={specs.paintColorHex ?? '#f3f1ea'}
                                  onChange={(e) =>
                                    onUpdateSpecs?.({
                                      finishType: 'painted',
                                      paintColorHex: e.target.value,
                                    })
                                  }
                                  className="h-9 w-14 cursor-pointer rounded border border-zinc-300 bg-transparent"
                                />
                              </label>
                            </div>
                          )}
                        </div>

                        {/* Crown Molding Quick Switcher */}
                        <div className="border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                          <div className="mb-1.5 flex items-center justify-between">
                            <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                              Crown Molding
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setStylePopoverOpen(false);
                                setRoomStudioTab('walls');
                                setRoomDimsOpen(true);
                              }}
                              className="text-[10px] font-bold text-zinc-600 underline hover:text-zinc-950 dark:text-zinc-400"
                            >
                              Run to Ceiling
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            {CROWN_MOLDING_OPTIONS.map((cm) => {
                              const active = (specs.crownMoldingStyle ?? 'none') === cm.id;
                              return (
                                <button
                                  key={cm.id}
                                  type="button"
                                  onClick={() =>
                                    updateSpecsWithUndo(
                                      {
                                        crownMoldingStyle: cm.id,
                                        crownMoldingHeightMm:
                                          cm.id === 'none'
                                            ? 0
                                            : specs.crownMoldingHeightMm > 0
                                              ? specs.crownMoldingHeightMm
                                              : cm.defaultHeightMm,
                                      },
                                      `Crown: ${cm.shortLabel}`,
                                    )
                                  }
                                  className={`min-h-7 rounded border px-2 text-left text-[10px] font-bold transition ${
                                    active
                                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                      : 'border-zinc-300 bg-zinc-50 text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                                  }`}
                                >
                                  {cm.shortLabel}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    ) : (() => {
                      const ct = specs.countertop ?? {
                        enabled: true,
                        material: 'calacatta_marble' as const,
                        thicknessMm: 38,
                        frontOverhangMm: 38,
                        sideOverhangMm: 25,
                        includeBackSplashCurb: false,
                      };
                      return (
                        <div className="space-y-3">
                          <label className="flex cursor-pointer items-center justify-between rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-950">
                            <span className="text-[11px] font-bold">Show 3D Countertops</span>
                            <input
                              type="checkbox"
                              checked={ct.enabled}
                              onChange={(e) =>
                                updateSpecsWithUndo(
                                  { countertop: { ...ct, enabled: e.target.checked } },
                                  e.target.checked ? 'Show countertops' : 'Hide countertops',
                                )
                              }
                              className="h-4 w-4 accent-zinc-900"
                            />
                          </label>

                          {(
                            [
                              ['quartz', 'Engineered Quartz'],
                              ['marble_stone', 'Marble & Natural Stone'],
                              ['wood', 'Butcher Block'],
                            ] as const
                          ).map(([cat, heading]) => (
                            <div key={cat} className="space-y-1">
                              <div className="text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
                                {heading}
                              </div>
                              <div className="grid grid-cols-2 gap-1">
                                {COUNTERTOP_MATERIAL_OPTIONS.filter((m) => m.category === cat).map(
                                  (m) => {
                                    const active = !ct.customColorHex && ct.material === m.id;
                                    return (
                                      <button
                                        key={m.id}
                                        type="button"
                                        onClick={() =>
                                          updateSpecsWithUndo(
                                            {
                                              countertop: {
                                                ...ct,
                                                enabled: true,
                                                material: m.id,
                                                customColorHex: undefined,
                                              },
                                            },
                                            `Countertop: ${m.shortLabel}`,
                                          )
                                        }
                                        className={`flex items-center gap-1.5 rounded border px-2 py-1.5 text-left text-[10px] font-bold transition ${
                                          active
                                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                            : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                                        }`}
                                      >
                                        <span
                                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/20"
                                          style={{
                                            background: `linear-gradient(135deg, ${m.hex} 58%, ${m.veinHex} 100%)`,
                                          }}
                                        />
                                        <span className="truncate">{m.shortLabel}</span>
                                      </button>
                                    );
                                  },
                                )}
                              </div>
                            </div>
                          ))}

                          <label className="flex items-center justify-between rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-950">
                            <div>
                              <div className="text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
                                Custom Countertop Color
                              </div>
                              <div className="font-mono text-[10px] text-zinc-500">
                                {ct.customColorHex
                                  ? ct.customColorHex.toUpperCase()
                                  : 'Using natural stone pattern'}
                              </div>
                            </div>
                            <input
                              type="color"
                              value={
                                ct.customColorHex ||
                                COUNTERTOP_MATERIAL_OPTIONS.find((m) => m.id === ct.material)
                                  ?.hex ||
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
                          </label>

                          <button
                            type="button"
                            onClick={() => {
                              setStylePopoverOpen(false);
                              setRoomStudioTab('countertops');
                              setRoomDimsOpen(true);
                            }}
                            className="min-h-8 w-full rounded border border-zinc-300 bg-white text-[11px] font-bold text-zinc-800 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                          >
                            Open Full 36&quot; Countertop &amp; Overhang Studio →
                          </button>
                        </div>
                      );
                    })()}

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
                        Flush Inset Trim Ends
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
                onClick={() => void handleExportClayPng()}
                title="Save 3D Snapshot to iPad Photos or Share"
                className="flex min-h-8 items-center gap-1 rounded-md border border-zinc-300 bg-white/95 px-2.5 text-xs font-semibold text-zinc-800 shadow-2xs hover:border-zinc-500"
              >
                <Camera className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Photos</span>
              </button>
              <button
                type="button"
                onClick={() => void handleEmailSnapshot()}
                title="Email 3D Snapshot & Cabinet List"
                className="flex min-h-8 items-center gap-1 rounded-md border border-zinc-300 bg-white/95 px-2.5 text-xs font-semibold text-zinc-800 shadow-2xs hover:border-zinc-500"
              >
                <Mail className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Email</span>
              </button>
              <button
                type="button"
                onClick={handleSendToAiRender}
                className="flex min-h-8 items-center gap-1 rounded-md border border-zinc-900 bg-zinc-900 px-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-zinc-800"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">AI Render</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                title={inspectorOpen ? 'Hide Right Inspector for Full-Screen 3D' : 'Show Right Inspector'}
                className="flex min-h-8 items-center justify-center rounded-md border border-zinc-300 bg-white/95 px-2 text-zinc-800 shadow-2xs hover:border-zinc-900"
              >
                {inspectorOpen ? (
                  <PanelRightClose className="h-4 w-4" />
                ) : (
                  <PanelRightOpen className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* Live 3D Drag & Auto-Snap HUD */}
          {activeDrag && (
            <div className="flex items-center justify-center">
              <div
                className={`flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold text-white shadow-lg ${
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
                    {activeDrag.isElevated && activeDrag.previewY !== undefined
                      ? ` · Elev: ${formatDimension(activeDrag.previewY, specs.unit, 0)}${
                          activeDrag.verticalSnapReason ? ` (${activeDrag.verticalSnapReason})` : ''
                        }`
                      : ''}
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

          {/* Live 3D Tape Measure HUD (Edge-to-Edge, Island Length, Gap & Alleyway Planner!) */}
          {measureMode && !activeDrag && (
            <div className="pointer-events-auto flex items-center justify-center">
              <div className="flex max-w-full flex-col gap-1.5 rounded-xl border-2 border-sky-500 bg-white/95 px-3.5 py-2 text-xs text-zinc-900 shadow-lg backdrop-blur-md dark:border-sky-400 dark:bg-zinc-900/95 dark:text-zinc-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white">
                      <Ruler className="h-3.5 w-3.5" />
                    </span>
                    {activeMeasurement ? (
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-mono text-base font-black text-sky-700 dark:text-sky-300">
                          {activeMeasurement.feetInchesText}
                        </span>
                        <span className="font-mono text-xs font-bold text-zinc-700 dark:text-zinc-300">
                          ({activeMeasurement.inchesText})
                        </span>
                        <span className="font-mono text-xs font-semibold text-zinc-500">
                          · {activeMeasurement.mmText}
                        </span>
                      </div>
                    ) : measurePointA ? (
                      <span className="font-semibold">
                        <span className="font-bold text-sky-700 dark:text-sky-300">Start (A):</span>{' '}
                        {measurePointA.edgeLabel} — tap second edge or cabinet (B)
                      </span>
                    ) : (
                      <span className="font-semibold">
                        Tape Measure: tap any cabinet edge or wall corner to set Start (A)
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {(measurePointA || measurePointB) && (
                      <button
                        type="button"
                        onClick={() => {
                          setMeasurePointA(null);
                          setMeasurePointB(null);
                          setMeasureSpanMode('tapped');
                        }}
                        className="rounded border border-zinc-300 bg-white px-2 py-1 text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMeasureMode(false);
                        setMeasurePointA(null);
                        setMeasurePointB(null);
                      }}
                      className="rounded bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                    >
                      Done
                    </button>
                  </div>
                </div>

                {activeMeasurement && measurePointA && measurePointB && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-1.5 text-[10.5px] dark:border-zinc-800">
                    <span className="truncate text-zinc-600 dark:text-zinc-400">
                      <strong className="text-sky-700 dark:text-sky-300">A:</strong> {measurePointA.edgeLabel}{' '}
                      → <strong className="text-sky-700 dark:text-sky-300">B:</strong> {measurePointB.edgeLabel}
                      {!activeMeasurement.sameWallCabinetPair && (
                        <span className="ml-2 font-mono text-[10px] text-zinc-500">
                          (ΔX {formatDimension(activeMeasurement.dxMm, specs.unit, 0)} · ΔZ{' '}
                          {formatDimension(activeMeasurement.dzMm, specs.unit, 0)}
                          {activeMeasurement.dyMm > 10
                            ? ` · ΔY ${formatDimension(activeMeasurement.dyMm, specs.unit, 0)}`
                            : ''}
                          )
                        </span>
                      )}
                    </span>

                    {activeMeasurement.sameWallCabinetPair && (
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            ['tapped', 'Tapped Edges'],
                            ['outer_span', 'Outer ↔ Outer'],
                            ['inner_gap', 'Gap'],
                            ['center_to_center', 'Center ↔ Center'],
                          ] as const
                        ).map(([mKey, mLabel]) => (
                          <button
                            key={mKey}
                            type="button"
                            onClick={() => setMeasureSpanMode(mKey)}
                            className={`rounded px-2 py-0.5 text-[10px] font-bold transition ${
                              measureSpanMode === mKey
                                ? 'bg-sky-600 text-white'
                                : 'border border-zinc-300 bg-zinc-50 text-zinc-700 hover:border-sky-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                            }`}
                          >
                            {mLabel}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Live 3D Recommendation Preview Banner (Click any recommendation in Check Work to see it live!) */}
          {!activeDrag && previewedRec && (
            <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-sky-500 bg-sky-50/95 px-3 py-2 text-xs text-sky-950 shadow-md backdrop-blur-xs">
              <div className="flex min-w-0 items-center gap-2">
                <Eye className="h-4 w-4 shrink-0 text-sky-600" />
                <div className="min-w-0">
                  <div className="truncate font-bold">
                    3D Preview: {previewedRec.title}
                  </div>
                  <div className="truncate text-[11px] text-sky-800">
                    {previewedRec.preview3D?.changeSummary ?? previewedRec.recommendation}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {previewedRec.cabinetId &&
                  previewedRec.quickFixes &&
                  previewedRec.quickFixes.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleApplyTrimQuickFix(
                          previewedRec.cabinetId!,
                          previewedRec.quickFixes![0].patch,
                          previewedRec.quickFixes![0].label,
                        )
                      }
                      className="flex min-h-8 items-center gap-1 rounded bg-sky-600 px-3 text-[11px] font-bold text-white hover:bg-sky-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Apply: {previewedRec.quickFixes[0].label}
                    </button>
                  )}
                {previewedRec.kind === 'island_panel_wrap' && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoomStudioTab('island');
                      setRoomDimsOpen(true);
                    }}
                    className="flex min-h-8 items-center gap-1 rounded bg-sky-600 px-3 text-[11px] font-bold text-white hover:bg-sky-700"
                  >
                    Open Island Designer
                  </button>
                )}
                {previewedRec.kind === 'countertop_height' && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoomStudioTab('countertops');
                      setRoomDimsOpen(true);
                    }}
                    className="flex min-h-8 items-center gap-1 rounded bg-sky-600 px-3 text-[11px] font-bold text-white hover:bg-sky-700"
                  >
                    Adjust Countertop
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewedRec(null)}
                  className="flex min-h-8 items-center justify-center rounded border border-sky-300 bg-white px-2 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Active 3D Collision Alert Banner */}
          {!activeDrag && allCollisions.length > 0 && (
            <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-400 bg-rose-50/95 px-3 py-2 text-xs text-rose-900 shadow-sm backdrop-blur-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  <strong>Collision:</strong> {allCollisions[0].message}
                  {allCollisions.length > 1 ? ` (+${allCollisions.length - 1} more)` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleOptimizeAllCollisions()}
                className="flex min-h-8 items-center gap-1 rounded bg-rose-600 px-3 text-[11px] font-bold text-white uppercase hover:bg-rose-700"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Auto-Fix
              </button>
            </div>
          )}
        </div>

        {/* Three.js Canvas — Optimized for 60fps iPadOS Safari (no ContactShadows 5-pass loop, no preserveDrawingBuffer stalls) */}
        <CanvasErrorBoundary onReset={() => setCanvasKey((k) => k + 1)}>
          <Canvas
            key={canvasKey}
            frameloop="demand"
            shadows
            dpr={[1, 1.5]}
            gl={{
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
              orbitRef={orbitRef}
              renderTrigger={sceneRenderTickRef.current}
            />
            <color attach="background" args={['#f4f3ef']} />
            <ambientLight intensity={0.68} />
            <hemisphereLight args={['#ffffff', '#d6d3d1', 0.32]} />
            <directionalLight
              position={[4.5, 7, 5.5]}
              intensity={0.95}
              castShadow
              shadow-mapSize={[1024, 1024]}
              shadow-bias={-0.0004}
              shadow-radius={3}
              shadow-camera-left={-4.8}
              shadow-camera-right={4.8}
              shadow-camera-top={4.8}
              shadow-camera-bottom={-4.8}
              shadow-camera-near={0.5}
              shadow-camera-far={18}
            />
            <directionalLight position={[-4, 5, -3]} intensity={0.32} />

            {/* Warm Studio Floor Slab */}
            <mesh position={[0, -0.004, 0.35]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[8.5, 6.5]} />
              <meshStandardMaterial color={clayMode ? '#e4e4e7' : '#d6c19e'} roughness={0.92} />
            </mesh>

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
                onSelectCabinet={handleSelectCabinet}
                onSelectPart={handleSelectPart}
              />
            ) : (
              <>
              {/* Architectural 90° Inside-Corner Trim / Appliance Clearance Filler Posts on L-Shape & U-Shape Rooms */}
              {!exploded && activeWallScope === 'all' && (() => {
                const perims = wallPlacements.filter((p) => !p.isIsland);
                if (perims.length < 2) return null;
                const layout = room?.layoutPreset ?? (perims.length >= 3 ? 'u_shape' : 'l_shape_right');
                if (layout === 'single_wall' || layout === 'galley') return null;
                const primary = perims[0];
                const corners: { key: string; cx: number; cz: number; xDir: 1 | -1; zDir: 1 | -1; wallAId: string; wallBId: string }[] = [];

                if (layout === 'l_shape_right' || layout === 'u_shape') {
                  corners.push({
                    key: 'corner-right',
                    cx: primary.originXMm + primary.wall.lengthMm,
                    cz: primary.originZMm,
                    xDir: -1,
                    zDir: 1,
                    wallAId: primary.wall.id,
                    wallBId: perims[1].wall.id,
                  });
                }
                if (layout === 'l_shape_left' || (layout === 'u_shape' && perims.length >= 3)) {
                  const leftRet = layout === 'l_shape_left' ? perims[1] : perims[2];
                  corners.push({
                    key: 'corner-left',
                    cx: primary.originXMm,
                    cz: primary.originZMm,
                    xDir: 1,
                    zDir: 1,
                    wallAId: primary.wall.id,
                    wallBId: leftRet.wall.id,
                  });
                }

                return corners.map((c) => {
                  const wallA = walls.find((w) => w.id === c.wallAId);
                  const wallB = walls.find((w) => w.id === c.wallBId);
                  if (!wallA || !wallB) return null;

                  // Only inspect cabinets actually flanking THIS specific 90° corner!
                  const isLeftCorner = c.key === 'corner-left';
                  const aFloor = cabinets.filter(
                    (cab) => (cab.wallId ?? walls[0]?.id) === c.wallAId && !isElevatedWallUnit(cab),
                  );
                  const bFloor = cabinets.filter(
                    (cab) => (cab.wallId ?? walls[0]?.id) === c.wallBId && !isElevatedWallUnit(cab),
                  );

                  const aCornerBase = aFloor.find((cab) => {
                    const start = cab.position?.x ?? 0;
                    const end = start + getCabinetTotalWidthMm(cab);
                    return isLeftCorner ? start <= 920 : wallA.lengthMm - end <= 920;
                  });
                  const bCornerBase = bFloor.find((cab) => {
                    const start = cab.position?.x ?? 0;
                    const end = start + getCabinetTotalWidthMm(cab);
                    // Right return meets Back Wall at X=0; Left return meets Back Wall at X=wallB.lengthMm
                    return isLeftCorner ? wallB.lengthMm - end <= 920 : start <= 920;
                  });

                  const includeBase = Boolean(aCornerBase && bCornerBase);
                  if (!includeBase) return null;

                  const cornerBaseCabs = [aCornerBase, bCornerBase].filter(Boolean) as Cabinet[];
                  const hasAppAtCorner = cornerBaseCabs.some(
                    (cab) =>
                      cab.type === 'undercounter_appliance_opening' ||
                      cab.type === 'induction_cooktop_base' ||
                      cab.type === 'appliance_cabinet',
                  );

                  return (
                    <InsideCornerTrim3D
                      key={c.key}
                      cornerXMm={c.cx}
                      cornerZMm={c.cz}
                      xDir={c.xDir}
                      zDir={c.zDir}
                      baseClearanceMm={hasAppAtCorner ? 102 : 76}
                      includeBase={includeBase}
                      specs={specs}
                      clayMode={clayMode}
                    />
                  );
                });
              })()}
              {wallPlacements.map((wp) => {
                const wallBuilds = visibleBuilds.filter((b) => {
                  if (activeDrag?.cabinetId === b.cabinet.id) {
                    return activeDrag.targetWallId === wp.wall.id;
                  }
                  return (b.cabinet.wallId ?? walls[0].id) === wp.wall.id;
                });
                const isDragWall =
                  activeDrag?.targetWallId === wp.wall.id || activeWindowDrag?.wallId === wp.wall.id;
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
                    {/* Architectural Wall Plane at EXACT room.ceilingHeightMm + Ceiling Trim Guide */}
                    {!wp.isIsland ? (() => {
                      const ceilM = (room?.ceilingHeightMm ?? 2743) * S;
                      return (
                        <group>
                          <mesh
                            position={[(wp.wall.lengthMm / 2) * S, ceilM / 2, -0.015]}
                            receiveShadow
                            onClick={measureMode ? (e) => handleMeasureClickWall(wp, e) : undefined}
                          >
                            <planeGeometry args={[wp.wall.lengthMm * S, ceilM]} />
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
                          {/* Left & Right Wall Boundary Bars */}
                          <mesh position={[0, ceilM / 2, -0.006]}>
                            <boxGeometry args={[0.008, ceilM, 0.012]} />
                            <meshBasicMaterial color={isDragWall ? '#059669' : '#a1a1aa'} />
                          </mesh>
                          <mesh position={[wp.wall.lengthMm * S, ceilM / 2, -0.006]}>
                            <boxGeometry args={[0.008, ceilM, 0.012]} />
                            <meshBasicMaterial color={isDragWall ? '#059669' : '#a1a1aa'} />
                          </mesh>
                          {/* Crisp Architectural Ceiling Height Reference Line */}
                          <mesh position={[(wp.wall.lengthMm / 2) * S, ceilM, 0.14]}>
                            <boxGeometry args={[wp.wall.lengthMm * S, 0.012, 0.3]} />
                            <meshStandardMaterial
                              color="#e4e4e7"
                              transparent
                              opacity={0.45}
                              roughness={0.9}
                            />
                          </mesh>
                          <mesh position={[(wp.wall.lengthMm / 2) * S, ceilM, -0.005]}>
                            <boxGeometry args={[wp.wall.lengthMm * S, 0.01, 0.016]} />
                            <meshBasicMaterial color="#52525b" />
                          </mesh>
                          {/* Architectural Windows on this Perimeter Wall (Tap to Select or Drag & Drop!) */}
                          {(wp.wall.windows ?? []).map((win) => {
                            const isWinDragged =
                              activeWindowDrag?.wallId === wp.wall.id &&
                              activeWindowDrag?.windowId === win.id;
                            const renderWin = isWinDragged
                              ? {
                                  ...win,
                                  xMm: activeWindowDrag.previewXMm,
                                  sillElevationMm: activeWindowDrag.previewSillYMm,
                                }
                              : win;
                            return (
                              <Window3DModel
                                key={win.id}
                                win={renderWin}
                                wallId={wp.wall.id}
                                selected={selectedWindowRef?.windowId === win.id}
                                isDragging={isWinDragged}
                                clayMode={clayMode}
                                onPointerDownWindow={handlePointerDownWindow}
                                onSelect={() => {
                                  if (justDraggedRef.current) return;
                                  setSelectedWindowRef({ wallId: wp.wall.id, windowId: win.id });
                                  setSelectedPart(null);
                                  setInspectorTab('edit');
                                  setInspectorOpen(true);
                                }}
                              />
                            );
                          })}
                        </group>
                      );
                    })() : (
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
                      const liveYMmOverride =
                        isThisDragged && activeDrag.isElevated && activeDrag.previewY !== undefined
                          ? activeDrag.previewY
                          : undefined;

                      const thisStart = b.cabinet.position?.x ?? 0;
                      const thisSpanEnd = thisStart + getCabinetTotalWidthMm(b.cabinet);
                      const thisMinY =
                        b.cabinet.type === 'wall'
                          ? b.cabinet.position?.y > 0
                            ? b.cabinet.position.y
                            : DEFAULT_WALL_CABINET_ELEVATION_MM
                          : 0;
                      const thisTopY = thisMinY + b.cabinet.height;
                      const checkHasCabinetAbove = (targetCab: Cabinet) => {
                        if (targetCab.type !== 'wall') return false;
                        const tStart = targetCab.position?.x ?? 0;
                        const tEnd = tStart + getCabinetTotalWidthMm(targetCab);
                        const tMinY =
                          targetCab.position?.y > 0
                            ? targetCab.position.y
                            : DEFAULT_WALL_CABINET_ELEVATION_MM;
                        const tTopY = tMinY + targetCab.height;
                        return wallBuilds.some((other) => {
                          if (other.cabinet.id === targetCab.id || other.cabinet.type !== 'wall') {
                            return false;
                          }
                          const oY = other.cabinet.position?.y ?? 0;
                          const oStart = other.cabinet.position?.x ?? 0;
                          const oEnd = oStart + getCabinetTotalWidthMm(other.cabinet);
                          const overlapsX = oStart < tEnd - 10 && oEnd > tStart + 10;
                          return overlapsX && oY >= tTopY - 20;
                        });
                      };
                      const hasCabinetAbove = checkHasCabinetAbove(b.cabinet);
                      // Only suppress a crown side return when the adjacent neighbor ALSO has active crown molding
                      // at a matching top elevation and comparable depth (so a pantry next to a fridge without crown
                      // returns cleanly instead of chopping off open!).
                      const hasLeftNeighbor = wallBuilds.some((other) => {
                        if (other.cabinet.id === b.cabinet.id) return false;
                        if (!getCabinetEffectiveCrown(other.cabinet, specs).enabled) return false;
                        if (checkHasCabinetAbove(other.cabinet)) return false;
                        if (other.cabinet.depth < b.cabinet.depth - 50) return false;
                        const oStart = other.cabinet.position?.x ?? 0;
                        const oEnd = oStart + getCabinetTotalWidthMm(other.cabinet);
                        const oTopY =
                          (other.cabinet.type === 'wall'
                            ? other.cabinet.position?.y > 0
                              ? other.cabinet.position.y
                              : DEFAULT_WALL_CABINET_ELEVATION_MM
                            : 0) + other.cabinet.height;
                        return Math.abs(oEnd - thisStart) <= 18 && Math.abs(oTopY - thisTopY) <= 40;
                      });
                      const hasRightNeighbor = wallBuilds.some((other) => {
                        if (other.cabinet.id === b.cabinet.id) return false;
                        if (!getCabinetEffectiveCrown(other.cabinet, specs).enabled) return false;
                        if (checkHasCabinetAbove(other.cabinet)) return false;
                        if (other.cabinet.depth < b.cabinet.depth - 50) return false;
                        const oStart = other.cabinet.position?.x ?? 0;
                        const oTopY =
                          (other.cabinet.type === 'wall'
                            ? other.cabinet.position?.y > 0
                              ? other.cabinet.position.y
                              : DEFAULT_WALL_CABINET_ELEVATION_MM
                            : 0) + other.cabinet.height;
                        return Math.abs(oStart - thisSpanEnd) <= 18 && Math.abs(oTopY - thisTopY) <= 40;
                      });

                      return (
                        <Cabinet3DModel
                          key={b.cabinet.id}
                          build={b}
                          specs={specs}
                          worldXMm={liveXMm}
                          worldYMmOverride={liveYMmOverride}
                          worldZMm={0}
                          rotationY={0}
                          isColliding={collidingCabinetIds.has(b.cabinet.id)}
                          isDragging={isThisDragged}
                          isSwapTarget={isThisSwapTarget}
                          hasCabinetAbove={hasCabinetAbove}
                          hasLeftNeighbor={hasLeftNeighbor}
                          hasRightNeighbor={hasRightNeighbor}
                          selected={activeBuild?.cabinet.id === b.cabinet.id}
                          selectedPartId={selectedPart?.partId ?? null}
                          hideDoors={hideDoors}
                          exploded={exploded}
                          clayMode={clayMode}
                          onPointerDownCabinet={handlePointerDownCabinet}
                          onSelectCabinet={handleSelectCabinet}
                          onSelectPart={handleSelectPart}
                          onMeasureClickCabinet={measureMode ? handleMeasureClickCabinet : undefined}
                        />
                      );
                    })}

                    {/* 3D Countertop Slabs (Continuous across base runs + 90° corner bridging + Island 12" Overhang) */}
                    {!exploded &&
                      countertopSummary.segments
                        .filter((seg) => seg.wallId === wp.wall.id)
                        .map((seg) => (
                          <CountertopSegment3D
                            key={seg.id}
                            segment={seg}
                            specs={specs}
                            clayMode={clayMode}
                          />
                        ))}

                    {/* 3D Decorative Island Back Paneling & Bar-Stool Overhang Support Columns */}
                    {!exploded &&
                      wp.isIsland &&
                      wp.wall.islandDesign &&
                      wp.wall.islandDesign.panelStyle !== 'none' &&
                      (() => {
                        const wrapBounds = getIslandWrapBounds(wp.wall, cabinets);
                        if (!wrapBounds) return null;
                        return (
                          <IslandDecorativeWrap3D
                            bounds={wrapBounds}
                            design={wp.wall.islandDesign}
                            specs={specs}
                            clayMode={clayMode}
                          />
                        );
                      })()}

                    {/* Interactive Glowing 3D Preview Ghost for the Clicked Design Recommendation! */}
                    {previewedRec?.preview3D &&
                      previewedRec.preview3D.wallId === wp.wall.id &&
                      (() => {
                        const p = previewedRec.preview3D;
                        if (p.visualKind === 'island_wrap') {
                          const wb = getIslandWrapBounds(wp.wall, cabinets);
                          if (!wb) return null;
                          const panelZ =
                            wb.seatingSideZ === 'positive' ? wb.depthMm + 24 : -24;
                          return (
                            <mesh
                              position={[
                                ((wb.minX + wb.maxX) / 2) * S,
                                (wb.boxHeightMm / 2) * S,
                                panelZ * S,
                              ]}
                            >
                              <boxGeometry
                                args={[
                                  (wb.spanWidthMm + 20) * S,
                                  wb.boxHeightMm * S,
                                  36 * S,
                                ]}
                              />
                              <meshStandardMaterial
                                color="#0ea5e9"
                                emissive="#0284c7"
                                emissiveIntensity={0.45}
                                transparent
                                opacity={0.58}
                              />
                            </mesh>
                          );
                        }

                        if (p.visualKind === 'corner_clearance') {
                          const clearW = p.previewWidthMm ?? 686;
                          return (
                            <group>
                              <mesh
                                position={[(clearW / 2) * S, 434 * S, 305 * S]}
                              >
                                <boxGeometry args={[clearW * S, 868 * S, 610 * S]} />
                                <meshStandardMaterial
                                  color="#f59e0b"
                                  emissive="#d97706"
                                  emissiveIntensity={0.35}
                                  transparent
                                  opacity={0.35}
                                />
                              </mesh>
                              {/* Proposed 3" (76mm) Inside-Corner Clearance Filler Strip */}
                              <mesh
                                position={[(clearW - 38) * S, 434 * S, 600 * S]}
                              >
                                <boxGeometry args={[76 * S, 868 * S, 24 * S]} />
                                <meshStandardMaterial
                                  color="#0ea5e9"
                                  emissive="#0284c7"
                                  emissiveIntensity={0.55}
                                  transparent
                                  opacity={0.78}
                                />
                              </mesh>
                            </group>
                          );
                        }

                        if (!p.cabinetId) return null;
                        const targetCab = cabinets.find((c) => c.id === p.cabinetId);
                        if (!targetCab) return null;
                        const box = getCabinetLocalBox(targetCab);
                        const boxH = Math.max(120, box.maxY - box.minY);
                        const boxD = Math.max(120, box.maxZ - box.minZ);
                        const centerY = (box.minY + box.maxY) / 2;
                        const centerZ = (box.minZ + box.maxZ) / 2;
                        const ghostW = Math.max(19, p.previewWidthMm ?? 38);
                        const ghostColor =
                          p.visualKind === 'remove_conflict' ||
                          p.visualKind === 'swing_clash' ||
                          p.visualKind === 'tall_corner_trap'
                            ? '#f43f5e'
                            : p.visualKind === 'handle_clearance'
                              ? '#f59e0b'
                              : p.visualKind === 'add_scribe_filler'
                                ? '#10b981'
                                : '#0ea5e9';
                        const ghostEmissive =
                          p.visualKind === 'remove_conflict' ||
                          p.visualKind === 'swing_clash' ||
                          p.visualKind === 'tall_corner_trap'
                            ? '#e11d48'
                            : p.visualKind === 'handle_clearance'
                              ? '#d97706'
                              : p.visualKind === 'add_scribe_filler'
                                ? '#059669'
                                : '#0284c7';

                        if (p.visualKind === 'tall_corner_trap') {
                          return (
                            <mesh
                              position={[
                                ((box.minX + box.maxX) / 2) * S,
                                centerY * S,
                                centerZ * S,
                              ]}
                            >
                              <boxGeometry
                                args={[
                                  (box.maxX - box.minX + 28) * S,
                                  (boxH + 28) * S,
                                  (boxD + 32) * S,
                                ]}
                              />
                              <meshStandardMaterial
                                color="#f43f5e"
                                emissive="#e11d48"
                                emissiveIntensity={0.55}
                                transparent
                                opacity={0.42}
                              />
                            </mesh>
                          );
                        }

                        const sideX =
                          p.side === 'left'
                            ? p.visualKind === 'remove_conflict'
                              ? box.minX + ghostW / 2
                              : box.minX - ghostW / 2
                            : p.visualKind === 'remove_conflict'
                              ? box.maxX - ghostW / 2
                              : box.maxX + ghostW / 2;

                        return (
                          <group>
                            {/* Subtle highlight shell around the affected cabinet */}
                            <mesh
                              position={[
                                ((box.minX + box.maxX) / 2) * S,
                                centerY * S,
                                centerZ * S,
                              ]}
                            >
                              <boxGeometry
                                args={[
                                  (box.maxX - box.minX + 16) * S,
                                  (boxH + 16) * S,
                                  (boxD + 20) * S,
                                ]}
                              />
                              <meshStandardMaterial
                                color={ghostColor}
                                transparent
                                opacity={0.14}
                                wireframe
                              />
                            </mesh>
                            {/* Crisp Glowing Proposed Trim / Filler / End Panel Ghost */}
                            <mesh
                              position={[
                                sideX * S,
                                centerY * S,
                                (centerZ + 6) * S,
                              ]}
                            >
                              <boxGeometry
                                args={[
                                  ghostW * S,
                                  (boxH + 8) * S,
                                  (boxD + 26) * S,
                                ]}
                              />
                              <meshStandardMaterial
                                color={ghostColor}
                                emissive={ghostEmissive}
                                emissiveIntensity={0.55}
                                transparent
                                opacity={0.72}
                              />
                            </mesh>
                          </group>
                        );
                      })()}
                  </group>
                );
              })}

              {/* 3D Tape Measure Markers & Dimension Bar between Point A and Point B */}
              {measureMode && (measurePointA || activeMeasurement) && (() => {
                const ptA = activeMeasurement ? activeMeasurement.pointAMm : measurePointA!.worldMm;
                const ptB = activeMeasurement ? activeMeasurement.pointBMm : null;
                const aVec = new THREE.Vector3(ptA[0] * S, ptA[1] * S, ptA[2] * S);
                const bVec = ptB ? new THREE.Vector3(ptB[0] * S, ptB[1] * S, ptB[2] * S) : null;
                let barPos: [number, number, number] | null = null;
                let barQuat: THREE.Quaternion | null = null;
                let barLen = 0;

                if (bVec) {
                  const diff = bVec.clone().sub(aVec);
                  barLen = diff.length();
                  if (barLen > 0.002) {
                    const mid = aVec.clone().add(bVec).multiplyScalar(0.5);
                    barPos = [mid.x, mid.y, mid.z];
                    barQuat = new THREE.Quaternion().setFromUnitVectors(
                      new THREE.Vector3(0, 1, 0),
                      diff.clone().normalize(),
                    );
                  }
                }

                return (
                  <group>
                    {/* Start Marker (A) */}
                    <mesh position={[aVec.x, aVec.y, aVec.z]}>
                      <sphereGeometry args={[0.026, 16, 16]} />
                      <meshStandardMaterial color="#0284c7" emissive="#0ea5e9" emissiveIntensity={0.65} />
                    </mesh>
                    {/* End Marker (B) + Crisp Connecting Tape Bar */}
                    {bVec && (
                      <mesh position={[bVec.x, bVec.y, bVec.z]}>
                        <sphereGeometry args={[0.026, 16, 16]} />
                        <meshStandardMaterial color="#0284c7" emissive="#0ea5e9" emissiveIntensity={0.65} />
                      </mesh>
                    )}
                    {barPos && barQuat && barLen > 0.002 && (
                      <mesh position={barPos} quaternion={barQuat}>
                        <cylinderGeometry args={[0.009, 0.009, barLen, 10]} />
                        <meshStandardMaterial color="#0ea5e9" emissive="#0284c7" emissiveIntensity={0.55} />
                      </mesh>
                    )}
                  </group>
                );
              })()}
              </>
            )}

            <OrbitControls
              ref={orbitRef}
              makeDefault
              enabled={!activeDrag && !activeWindowDrag}
              enableDamping
              dampingFactor={0.08}
              minDistance={0.75}
              maxDistance={11}
              maxPolarAngle={Math.PI / 2 - 0.01}
              target={DEFAULT_ORBIT_TARGET}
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

        {/* Action Toast with 1-Tap Inline Undo */}
        {layoutToast && (
          <div className="pointer-events-none absolute right-3 bottom-28 left-3 z-20 flex justify-center">
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-zinc-800 bg-zinc-900/95 px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur-xs">
              <span>{layoutToast}</span>
              {canUndo && (
                <button
                  type="button"
                  onClick={() => void undo()}
                  className="flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-black text-zinc-950 uppercase hover:bg-zinc-200"
                >
                  <Undo2 className="h-3 w-3" />
                  Undo
                </button>
              )}
            </div>
          </div>
        )}

        {/* BOTTOM FLOATING COMMAND DOCK ("Mode Island") + CONTEXTUAL SELECTION BAR */}
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-10 flex flex-col items-center gap-1.5">
          {/* Quick-Action Pill for Selected Window OR Selected Cabinet (Every Selected Item Has Clear Edit & Remove!) */}
          {selectedWindow && !activeDrag ? (
            <div className="pointer-events-auto flex max-w-full items-center gap-1.5 rounded-full border border-sky-400 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-zinc-900 shadow-md backdrop-blur-md dark:border-sky-700 dark:bg-zinc-900/95 dark:text-zinc-100">
              <span className="flex items-center gap-1 rounded-full bg-sky-600 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                <Grid2x2 className="h-2.5 w-2.5" />
                {selectedWindow.win.label}
              </span>
              <span className="hidden max-w-36 truncate sm:inline">{selectedWindow.win.name}</span>
              <span className="h-3.5 w-px bg-zinc-300 dark:bg-zinc-700" />
              <button
                type="button"
                onClick={() => {
                  setInspectorTab('edit');
                  setInspectorOpen(true);
                }}
                className="flex min-h-7 items-center gap-1 rounded-full bg-zinc-900 px-2.5 text-[10px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
              >
                <Pencil className="h-3 w-3" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDuplicateWindow(selectedWindow.wall.id, selectedWindow.win)}
                className="flex min-h-7 items-center gap-1 rounded-full px-2 text-[10px] font-bold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Copy className="h-3 w-3" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteWindow(selectedWindow.wall.id, selectedWindow.win)}
                className="flex min-h-7 items-center gap-1 rounded-full bg-rose-50 px-2.5 text-[10px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white dark:bg-rose-950/50 dark:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                <span>Remove</span>
              </button>
            </div>
          ) : activeBuild && !activeDrag ? (
            <div className="pointer-events-auto flex max-w-full items-center gap-1.5 rounded-full border border-zinc-300/90 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-zinc-900 shadow-md backdrop-blur-md dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-100">
              <span className="max-w-40 truncate font-bold">{activeBuild.cabinet.name}</span>
              <span
                className={`hidden rounded-full px-1.5 py-0.5 text-[9px] font-bold sm:inline ${
                  isIslandWall(activeCabinetWall)
                    ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                }`}
              >
                {isIslandWall(activeCabinetWall) ? 'Island' : 'Wall'}
              </span>
              <span className="h-3.5 w-px bg-zinc-300 dark:bg-zinc-700" />
              <button
                type="button"
                onClick={() => {
                  setInspectorTab('edit');
                  setInspectorOpen(true);
                  setSelectedPart(null);
                }}
                className="flex min-h-7 items-center gap-1 rounded-full bg-zinc-900 px-2.5 text-[10px] font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
              >
                <Pencil className="h-3 w-3" />
                <span>Edit</span>
              </button>
              {/* Flip 180° & Rotate 90° ONLY appear for Freestanding Island cabinets — NEVER for perimeter wall cabinets! */}
              {isIslandWall(activeCabinetWall) && activeBuild.cabinet.type !== 'floating_shelf' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = getNormalizedRotationDeg(activeBuild.cabinet);
                      const next = ((cur + 180) % 360) as 0 | 90 | 180 | 270;
                      void updateSelectedCabinet(
                        { position: { ...activeBuild.cabinet.position, rotationY: next } },
                        { undoLabel: `Flip ${activeBuild.cabinet.name} 180°` },
                      );
                    }}
                    title="Flip island cabinet 180° (face kitchen work aisle vs. room side)"
                    className="flex min-h-7 items-center gap-1 rounded-full px-2 text-[10px] font-bold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <FlipHorizontal2 className="h-3 w-3" />
                    <span>Flip</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = getNormalizedRotationDeg(activeBuild.cabinet);
                      const next = ((cur + 90) % 360) as 0 | 90 | 180 | 270;
                      void updateSelectedCabinet(
                        { position: { ...activeBuild.cabinet.position, rotationY: next } },
                        { undoLabel: `Rotate ${activeBuild.cabinet.name} 90°` },
                      );
                    }}
                    title="Rotate island cabinet 90° (end-cap orientation)"
                    className="flex min-h-7 items-center gap-1 rounded-full px-2 text-[10px] font-bold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>90°</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void handleDuplicateCabinet(activeBuild.cabinet)}
                className="flex min-h-7 items-center gap-1 rounded-full px-2 text-[10px] font-bold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Copy className="h-3 w-3" />
                <span className="hidden sm:inline">Copy</span>
              </button>
              <button
                type="button"
                onClick={() => setIsolated((v) => !v)}
                className={`flex min-h-7 items-center gap-1 rounded-full px-2 text-[10px] font-bold transition ${
                  isolated
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                <Focus className="h-3 w-3" />
                <span className="hidden sm:inline">{isolated ? 'All' : 'Isolate'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteCabinet(activeBuild.cabinet)}
                className="flex min-h-7 items-center gap-1 rounded-full bg-rose-50 px-2.5 text-[10px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white dark:bg-rose-950/50 dark:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                <span>Remove</span>
              </button>
            </div>
          ) : null}

          {/* Main Centered Bottom Mode Island (Camera Views + Interaction & Display Toggles) */}
          <div className="no-scrollbar pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-zinc-300/90 bg-white/95 p-1 shadow-xl backdrop-blur-md dark:border-zinc-700 dark:bg-zinc-900/95">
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
                className={`min-h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-bold transition ${
                  cameraPreset === key
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                {label}
              </button>
            ))}

            <span className="mx-0.5 h-5 w-px shrink-0 bg-zinc-300 dark:bg-zinc-700" />

            <button
              type="button"
              onClick={() => {
                setDragMode((v) => {
                  const next = !v;
                  if (next) {
                    setMeasureMode(false);
                    setMeasurePointA(null);
                    setMeasurePointB(null);
                  }
                  return next;
                });
              }}
              title="Instant Drag Mode (or long-press any cabinet anytime)"
              className={`flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                dragMode
                  ? 'bg-emerald-700 text-white'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <MoveHorizontal className="h-3.5 w-3.5" />
              <span>{dragMode ? 'Drag: ON' : 'Drag'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMeasureMode((v) => {
                  const next = !v;
                  if (next) {
                    setDragMode(false);
                    setPreviewedRec(null);
                  } else {
                    setMeasurePointA(null);
                    setMeasurePointB(null);
                  }
                  return next;
                });
              }}
              title="Measure Edge-to-Edge, Island Length, Cabinet Gaps & Alleyways"
              className={`flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                measureMode
                  ? 'bg-sky-600 text-white'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
              <span>{measureMode ? 'Measure: ON' : 'Measure'}</span>
            </button>

            <button
              type="button"
              onClick={() => setHideDoors((v) => !v)}
              title="Toggle Doors/Fronts to inspect 1/2-inch Maple drawers & 32mm holes"
              className={`min-h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-bold transition ${
                !hideDoors
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              Fronts
            </button>

            <button
              type="button"
              onClick={() => setExploded((v) => !v)}
              className={`flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                exploded
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Explode</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateSpecs?.({ ledPreviewOn: specs.ledPreviewOn === false ? true : false })
              }
              title="Toggle Live 3D Cabinet LED Lighting Preview"
              className={`flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                specs.ledPreviewOn !== false
                  ? 'bg-amber-400 text-zinc-950'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>Lights</span>
            </button>

            <button
              type="button"
              onClick={() => setClayMode((v) => !v)}
              className={`min-h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-bold transition ${
                clayMode
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              Clay
            </button>

            <span className="mx-0.5 h-5 w-px shrink-0 bg-zinc-300 dark:bg-zinc-700" />

            <button
              type="button"
              onClick={() => {
                setInspectorTab('ai');
                setInspectorOpen(true);
                setSelectedPart(null);
              }}
              title="Talk directly to your 3D model with Gemini"
              className={`flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                inspectorOpen && inspectorTab === 'ai'
                  ? 'bg-sky-600 text-white'
                  : 'bg-sky-50 text-sky-900 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-200'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              <span>AI Talk</span>
            </button>
          </div>
        </div>
      </div>

      {/* FOCUSED, COLLAPSIBLE RIGHT INSPECTOR (4 Calm Tabs: Edit | Trim | Check | AI Talk) */}
      {inspectorOpen && (
        <StudioRightInspector
          room={room}
          allCabinets={cabinets}
          geminiApiKey={geminiApiKey}
          canUndo={canUndo}
          onUndo={undo}
          onPushUndoSnapshot={pushUndoSnapshot}
          onExecuteAiCommands={handleExecuteAiCommands}
          onOpenApiKeySettings={onOpenApiKeySettings}
          activeBuild={activeBuild}
          selectedWindow={selectedWindow}
          selectedPart={selectedPart}
          inspectorTab={inspectorTab}
          specs={specs}
          walls={walls}
          activeCabinetWall={activeCabinetWall}
          activeWallMetric={activeWallMetric}
          trimRecommendations={trimRecommendations}
          previewedRecId={previewedRec?.id ?? null}
          roomValidationIssues={roomValidationIssues}
          totalCheckCount={totalCheckCount}
          getWallTrackLengthMm={getWallTrackLengthMm}
          onChangeTab={setInspectorTab}
          onClearSelectedPart={() => setSelectedPart(null)}
          onSelectCabinet={(id) => {
            setSelectedWindowRef(null);
            setSelectedCabinetId(id);
            setSelectedPart(null);
          }}
          onPreviewRecommendation={(rec) => {
            setPreviewedRec(rec);
            if (rec?.cabinetId) {
              setSelectedWindowRef(null);
              setSelectedCabinetId(rec.cabinetId);
            }
          }}
          onUpdateCabinet={updateSelectedCabinet}
          onUpdateWindow={handleUpdateWindow}
          onDuplicateWindow={handleDuplicateWindow}
          onDeleteWindow={handleDeleteWindow}
          onMoveToWall={handleMoveToWall}
          onUpdateIslandAisleMm={updateIslandAisleMm}
          onDuplicateCabinet={handleDuplicateCabinet}
          onDeleteCabinet={handleDeleteCabinet}
          onOptimizeWall={handleOptimizeWall}
          onApplyTrimQuickFix={handleApplyTrimQuickFix}
          onExtendToCeiling={handleExtendSingleToCeiling}
          onBulkUpdateCrown={handleBulkUpdateCrown}
          onOpenRoomDimensions={(tab = 'walls') => {
            setRoomStudioTab(tab);
            setRoomDimsOpen(true);
          }}
          onOpenLightingBlueprint={() => {
            setArchModalTab('lighting');
            setArchModalOpen(true);
          }}
        />
      )}

      {/* Full NKBA / System 32 / Danny Proulx Standard Cabinet Library & Auto-Customizer */}
      {room && (
        <CabinetLibraryModal
          open={libraryOpen}
          onClose={() => setLibraryOpen(false)}
          roomId={room.id}
          walls={walls}
          defaultWallId={
            activeWallScope !== 'all'
              ? activeWallScope
              : (selectedWindow?.wall.id ?? activeBuild?.cabinet.wallId ?? walls[0].id)
          }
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
          defaultWallId={
            activeWallScope !== 'all'
              ? activeWallScope
              : (selectedWindow?.wall.id ?? activeBuild?.cabinet.wallId ?? walls[0].id)
          }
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
          defaultWallId={
            activeWallScope !== 'all'
              ? activeWallScope
              : (selectedWindow?.wall.id ?? activeBuild?.cabinet.wallId ?? walls[0].id)
          }
          cabinets={cabinets}
          specs={specs}
          onUpdateSpecs={onUpdateSpecs}
          onSaveWallWindows={handleSaveWallWindows}
          onAddFloatingShelf={handleAddFromLibrary}
          onBatchAddUnderCabLed={handleBatchAddUnderCabLed}
        />
      )}

      {/* Room Structure, 36" Countertops, Island Wrap & Run-to-Ceiling Studio */}
      {room && (
        <RoomDimensionsModal
          open={roomDimsOpen}
          initialTab={roomStudioTab}
          onClose={() => setRoomDimsOpen(false)}
          room={room}
          cabinets={cabinets}
          specs={specs}
          onUpdateSpecs={onUpdateSpecs}
          onSaveRoomStructure={handleSaveRoomStructure}
          onFlipAllIslandCabinets={handleFlipAllIslandCabinets}
          onRunToCeiling={handleRunCabinetsToCeiling}
        />
      )}
    </div>
  );
}
