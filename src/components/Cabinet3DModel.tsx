import { memo, useEffect, useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { CabinetBuildResult, CutPart } from '../types/cabinet';
import {
  type DoorStyle,
  type ShopSpecs,
  WOOD_SPECIES_OPTIONS,
  type WoodSpecies,
} from '../types/specs';
import {
  getCabinetEffectiveCrown,
  getCustomGeometryMetrics,
} from '../engine/cabinetEngine';
import { getNormalizedRotationDeg } from '../engine/layoutEngine';
import { getLedColorHex } from '../engine/lightingEngine';
import {
  getCachedBasicMaterial,
  getCachedEdgeMaterial,
  getCachedStandardMaterial,
  NOOP_RAYCAST,
  SharedBoxMm,
  UNIT_CYLINDER_GEO,
} from '../utils/threeShared';

const woodTextureCache = new Map<string, THREE.CanvasTexture>();
let cachedMantelWoodTex: THREE.CanvasTexture | null = null;

function getHorizontalMantelWoodTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedMantelWoodTex) return cachedMantelWoodTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#9c6c3f';
  ctx.fillRect(0, 0, 256, 256);

  // Warm horizontal timber grain streaks (matches the thick oak/pine hood mantel beam!)
  ctx.strokeStyle = '#6d4520';
  for (let i = 0; i < 90; i++) {
    const y = (i * 256) / 90 + Math.sin(i * 1.4) * 2.0;
    ctx.globalAlpha = 0.08 + ((i * 29) % 10) * 0.018;
    ctx.lineWidth = i % 5 === 0 ? 1.8 : 0.9;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      85,
      y + Math.sin(i) * 3.5,
      170,
      y - Math.cos(i * 0.8) * 3.5,
      256,
      y,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedMantelWoodTex = tex;
  return tex;
}

function getWoodGrainTexture(species: WoodSpecies): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = woodTextureCache.get(species);
  if (cached) return cached;

  const meta =
    WOOD_SPECIES_OPTIONS.find((w) => w.id === species) ?? WOOD_SPECIES_OPTIONS[0];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = meta.frameHex;
  ctx.fillRect(0, 0, 256, 256);

  // Clean architectural rift/quarter-sawn grain lines
  ctx.strokeStyle = meta.grainHex;
  for (let i = 0; i < 95; i++) {
    const x = (i * 256) / 95 + Math.sin(i * 1.7) * 2.2;
    ctx.globalAlpha = 0.08 + ((i * 37) % 10) * 0.018;
    ctx.lineWidth = i % 5 === 0 ? 1.6 : 0.8;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(
      x + Math.sin(i) * 2.5,
      85,
      x - Math.cos(i) * 2.5,
      170,
      x + Math.sin(i * 0.6) * 1.8,
      256,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  woodTextureCache.set(species, tex);
  return tex;
}

function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, v));
  const r = clamp(((num >> 16) & 255) + amount);
  const g = clamp(((num >> 8) & 255) + amount);
  const b = clamp((num & 255) + amount);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export interface SelectedPartInfo {
  cabinetLabel: string;
  cabinetName: string;
  partName: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  materialLabel: string;
  edgeBandingText: string;
  millingNotes: string[];
  partId?: string;
}

interface Cabinet3DModelProps {
  build: CabinetBuildResult;
  specs: ShopSpecs;
  /** World X position (mm) of the cabinet's left outer edge (including left filler) in its wall frame */
  worldXMm: number;
  /** Optional live vertical elevation override (mm from floor) while dragging a wall upper / floating shelf up or down */
  worldYMmOverride?: number;
  /** World Z position (mm) of the cabinet's back face (flush against wall) */
  worldZMm?: number;
  /** Wall rotation around Y axis in radians */
  rotationY?: number;
  /** True when this cabinet overlaps another cabinet on the same wall */
  isColliding?: boolean;
  /** True while this cabinet is actively picked up via long-press / drag mode */
  isDragging?: boolean;
  /** True when another dragged cabinet is hovering this cabinet to swap places */
  isSwapTarget?: boolean;
  /** True when another cabinet (e.g. a stacked transom upper) sits directly on top of this unit */
  hasCabinetAbove?: boolean;
  /** True when a flush neighbor cabinet sits immediately on the left (suppresses redundant crown side return) */
  hasLeftNeighbor?: boolean;
  /** True when a flush neighbor cabinet sits immediately on the right (suppresses redundant crown side return) */
  hasRightNeighbor?: boolean;
  selected: boolean;
  selectedPartId: string | null;
  hideDoors: boolean;
  exploded: boolean;
  clayMode: boolean;
  onSelectCabinet: (cabinetId: string) => void;
  onSelectPart: (info: SelectedPartInfo) => void;
  onPointerDownCabinet?: (cabinetId: string, e: ThreeEvent<PointerEvent>) => void;
  onMeasureClickCabinet?: (cabinetId: string, e: ThreeEvent<MouseEvent>) => void;
}

const S = 0.001; // mm -> meters

function formatEdgeSides(part?: CutPart): string {
  if (!part) return 'Front edge';
  const sides: string[] = [];
  if (part.edgeBanding.length1) sides.push('Front (L1)');
  if (part.edgeBanding.length2) sides.push('Back (L2)');
  if (part.edgeBanding.width1) sides.push('End 1 (W1)');
  if (part.edgeBanding.width2) sides.push('End 2 (W2)');
  return sides.length > 0 ? sides.join(', ') : 'None';
}

interface BoxPartProps {
  id: string;
  pos: [number, number, number];
  size: [number, number, number];
  color: string;
  /** True when another cabinet (e.g. a stacked transom upper) sits directly on top of this unit */
  hasCabinetAbove?: boolean;
  /** True when a flush neighbor cabinet sits immediately on the left (suppresses redundant crown side return) */
  hasLeftNeighbor?: boolean;
  /** True when a flush neighbor cabinet sits immediately on the right (suppresses redundant crown side return) */
  hasRightNeighbor?: boolean;
  selected: boolean;
  edgeColor?: string | null;
  map?: THREE.Texture | null;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  transparent?: boolean;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}

function BoxPart({
  pos,
  size,
  color,
  selected,
  edgeColor,
  map = null,
  roughness = 0.72,
  metalness = 0.02,
  opacity = 1,
  transparent = false,
  onClick,
}: BoxPartProps) {
  return (
    <SharedBoxMm
      posMm={pos}
      sizeMm={size}
      color={selected ? '#18181b' : color}
      map={selected ? null : map}
      roughness={roughness}
      metalness={metalness}
      opacity={opacity}
      transparent={transparent}
      edgeColor={transparent ? null : selected ? '#ffffff' : edgeColor === null ? null : (edgeColor ?? '#3f3f46')}
      onClick={onClick}
    />
  );
}

function PolygonSlab({
  pointsXZ,
  yBottomMm,
  thicknessMm,
  color,
  selected,
  edgeColor,
  onClick,
}: {
  pointsXZ: [number, number][];
  yBottomMm: number;
  thicknessMm: number;
  color: string;
  /** True when another cabinet (e.g. a stacked transom upper) sits directly on top of this unit */
  hasCabinetAbove?: boolean;
  /** True when a flush neighbor cabinet sits immediately on the left (suppresses redundant crown side return) */
  hasLeftNeighbor?: boolean;
  /** True when a flush neighbor cabinet sits immediately on the right (suppresses redundant crown side return) */
  hasRightNeighbor?: boolean;
  selected: boolean;
  edgeColor?: string;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const ptsKey = pointsXZ.map(([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`).join(';');
  const { geom, edgesGeom } = useMemo(() => {
    const shape = new THREE.Shape();
    pointsXZ.forEach(([x, z], idx) => {
      const sx = x * S;
      const sy = -z * S;
      if (idx === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    });
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: thicknessMm * S,
      bevelEnabled: false,
    });
    const eg = new THREE.EdgesGeometry(g, 15);
    return { geom: g, edgesGeom: eg };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ptsKey, thicknessMm]);

  useEffect(() => {
    return () => {
      geom.dispose();
      edgesGeom.dispose();
    };
  }, [geom, edgesGeom]);

  const material = getCachedStandardMaterial({
    color: selected ? '#18181b' : color,
    roughness: 0.74,
    metalness: 0.02,
  });
  const lineMat = getCachedEdgeMaterial(selected ? '#ffffff' : (edgeColor ?? '#3f3f46'));

  return (
    <mesh
      geometry={geom}
      material={material}
      position={[0, yBottomMm * S, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      castShadow
      receiveShadow
      onClick={onClick}
    >
      <lineSegments geometry={edgesGeom} material={lineMat} raycast={NOOP_RAYCAST} />
    </mesh>
  );
}

interface ShakerPanel3DProps {
  idPrefix: string;
  centerX: number;
  centerY: number;
  centerZ: number;
  width: number;
  height: number;
  thickness: number;
  stileWidth: number;
  railWidth: number;
  panelThickness: number;
  colorFrame: string;
  colorPanel: string;
  doorStyle?: DoorStyle;
  woodMap?: THREE.Texture | null;
  roughness?: number;
  glassInsert?: boolean;
  selectedPartId: string | null;
  onSelect: (e: ThreeEvent<MouseEvent>) => void;
}

/**
 * Multi-style door/drawer front geometry:
 * - 'shaker': 5-piece stiles/rails + recessed 1/4" center panel
 * - 'inset': flush-framed 5-piece Shaker with crisp shadow perimeter
 * - 'beaded_inset': flush inset Shaker + 3D inner quarter-round bead molding
 * - 'flat_panel': clean 1-piece modern European slab front
 */
function ShakerPanel3D({
  idPrefix,
  centerX,
  centerY,
  centerZ,
  width,
  height,
  thickness,
  stileWidth,
  railWidth,
  panelThickness,
  colorFrame,
  colorPanel,
  doorStyle = 'shaker',
  woodMap = null,
  roughness = 0.65,
  glassInsert = false,
  selectedPartId,
  onSelect,
}: ShakerPanel3DProps) {
  const isSel = selectedPartId === idPrefix;

  // Modern Flat Slab Door / Drawer Front (unless Glass Display Insert is toggled on!)
  if (doorStyle === 'flat_panel' && !glassInsert) {
    return (
      <BoxPart
        id={`${idPrefix}-slab`}
        pos={[centerX, centerY, centerZ]}
        size={[width, height, thickness]}
        color={colorFrame}
        map={woodMap}
        roughness={roughness}
        selected={isSel}
        onClick={onSelect}
      />
    );
  }

  const isInsetLike = doorStyle === 'inset' || doorStyle === 'beaded_inset';
  const doorW = Math.max(40, width);
  const doorH = Math.max(40, height);
  const effStile = Math.min(stileWidth, doorW * 0.32);
  const effRail = Math.min(railWidth, doorH * 0.32);
  const innerW = Math.max(10, doorW - 2 * effStile);
  const innerH = Math.max(10, doorH - 2 * effRail);
  // Real inset doors sit cleanly recessed 2mm back inside the flush carcass/end-panel plane — NEVER wrapped in a fake per-door picture frame!
  const doorZ = isInsetLike ? centerZ - 2.5 : centerZ;

  return (
    <group>
      {/* Subtle 3D Quarter-Round Inner Bead Profile on Beaded Inset doors (real beaded inner edge, no fake outer box!) */}
      {doorStyle === 'beaded_inset' && (
        <group>
          <BoxPart
            id={`${idPrefix}-bead-l`}
            pos={[centerX - innerW / 2 + 2.5, centerY, doorZ + thickness / 2 - 2.5]}
            size={[5, innerH, 5]}
            color={colorPanel}
            roughness={roughness}
            selected={isSel}
            onClick={onSelect}
          />
          <BoxPart
            id={`${idPrefix}-bead-r`}
            pos={[centerX + innerW / 2 - 2.5, centerY, doorZ + thickness / 2 - 2.5]}
            size={[5, innerH, 5]}
            color={colorPanel}
            roughness={roughness}
            selected={isSel}
            onClick={onSelect}
          />
          <BoxPart
            id={`${idPrefix}-bead-t`}
            pos={[centerX, centerY + innerH / 2 - 2.5, doorZ + thickness / 2 - 2.5]}
            size={[innerW, 5, 5]}
            color={colorPanel}
            roughness={roughness}
            selected={isSel}
            onClick={onSelect}
          />
          <BoxPart
            id={`${idPrefix}-bead-b`}
            pos={[centerX, centerY - innerH / 2 + 2.5, doorZ + thickness / 2 - 2.5]}
            size={[innerW, 5, 5]}
            color={colorPanel}
            roughness={roughness}
            selected={isSel}
            onClick={onSelect}
          />
        </group>
      )}

      {/* Left Stile */}
      <BoxPart
        id={`${idPrefix}-ls`}
        pos={[centerX - doorW / 2 + effStile / 2, centerY, doorZ]}
        size={[effStile, doorH, thickness]}
        color={colorFrame}
        map={woodMap}
        roughness={roughness}
        selected={isSel}
        onClick={onSelect}
      />
      {/* Right Stile */}
      <BoxPart
        id={`${idPrefix}-rs`}
        pos={[centerX + doorW / 2 - effStile / 2, centerY, doorZ]}
        size={[effStile, doorH, thickness]}
        color={colorFrame}
        map={woodMap}
        roughness={roughness}
        selected={isSel}
        onClick={onSelect}
      />
      {/* Top Rail */}
      <BoxPart
        id={`${idPrefix}-tr`}
        pos={[centerX, centerY + doorH / 2 - effRail / 2, doorZ]}
        size={[innerW, effRail, thickness]}
        color={colorFrame}
        map={woodMap}
        roughness={roughness}
        selected={isSel}
        onClick={onSelect}
      />
      {/* Bottom Rail */}
      <BoxPart
        id={`${idPrefix}-br`}
        pos={[centerX, centerY - doorH / 2 + effRail / 2, doorZ]}
        size={[innerW, effRail, thickness]}
        color={colorFrame}
        map={woodMap}
        roughness={roughness}
        selected={isSel}
        onClick={onSelect}
      />
      {/* Recessed Center Panel (Wood/Painted OR Clear Tempered Glass Insert for Backlit Display!) */}
      {glassInsert ? (
        <mesh
          position={[centerX * S, centerY * S, (doorZ - (thickness - panelThickness) / 4) * S]}
          onClick={onSelect}
        >
          <boxGeometry args={[(innerW + 2) * S, (innerH + 2) * S, 4 * S]} />
          <meshStandardMaterial
            color="#dbeafe"
            roughness={0.08}
            metalness={0.18}
            transparent
            opacity={0.24}
          />
        </mesh>
      ) : (
        <BoxPart
          id={`${idPrefix}-cp`}
          pos={[centerX, centerY, doorZ - (thickness - panelThickness) / 4]}
          size={[innerW + 2, innerH + 2, panelThickness]}
          color={colorPanel}
          map={woodMap}
          roughness={roughness + 0.04}
          selected={isSel}
          onClick={onSelect}
        />
      )}
    </group>
  );
}

export const Cabinet3DModel = memo(function Cabinet3DModel({
  build,
  specs,
  worldXMm,
  worldYMmOverride,
  worldZMm = 0,
  rotationY = 0,
  isColliding = false,
  isDragging = false,
  isSwapTarget = false,
  hasCabinetAbove = false,
  hasLeftNeighbor = false,
  hasRightNeighbor = false,
  selected,
  selectedPartId,
  hideDoors,
  exploded,
  clayMode,
  onSelectCabinet,
  onSelectPart,
  onPointerDownCabinet,
  onMeasureClickCabinet,
}: Cabinet3DModelProps) {
  const { cabinet } = build;
  const T = specs.carcassThickness;
  const W = cabinet.width;
  const H = cabinet.height;
  const D = cabinet.depth;
  const leftFiller = cabinet.leftFillerWidth ?? 0;
  const rightFiller = cabinet.rightFillerWidth ?? 0;
  const totalSpanW = W + leftFiller + rightFiller;
  const ex = exploded ? 95 : 0;
  const dragLiftY = isDragging && worldYMmOverride === undefined ? 22 : 0;

  // Live Studio Material & Finish Palette (Wood Grain Species vs Painted Enamel vs Pure Clay)
  const activeDoorStyle: DoorStyle = specs.doorStyle ?? 'shaker';
  const isPainted = specs.finishType === 'painted';
  const activeWoodMeta =
    WOOD_SPECIES_OPTIONS.find((w) => w.id === (specs.woodSpecies ?? 'rift_white_oak')) ??
    WOOD_SPECIES_OPTIONS[0];
  const basePaintHex = specs.paintColorHex || '#f3f1ea';
  const frontWoodMap = useMemo(
    () =>
      !clayMode && !isPainted && !isColliding && !isDragging && !isSwapTarget
        ? getWoodGrainTexture(specs.woodSpecies ?? 'rift_white_oak')
        : null,
    [clayMode, isPainted, isColliding, isDragging, isSwapTarget, specs.woodSpecies],
  );
  const frontRoughness = isPainted ? 0.56 : 0.72;

  const baseFrameHex = isPainted ? basePaintHex : activeWoodMeta.frameHex;
  const basePanelHex = isPainted ? shadeHex(basePaintHex, -12) : activeWoodMeta.panelHex;

  const plyColor = isColliding
    ? '#fecaca'
    : isSwapTarget
      ? '#fde68a'
      : isDragging
        ? '#bbf7d0'
        : clayMode
          ? '#f1f0ec'
          : '#dfc8a4';
  const backColor = isColliding
    ? '#fca5a5'
    : isSwapTarget
      ? '#fcd34d'
      : clayMode
        ? '#e5e3dd'
        : '#d2b78e';
  const mapleColor = clayMode ? '#f7f6f2' : '#ecd9b9';
  const mapleBottomColor = clayMode ? '#e9e7e1' : '#dec59c';
  const shakerFrameColor = isColliding
    ? '#fca5a5'
    : isSwapTarget
      ? '#fbbf24'
      : isDragging
        ? '#86efac'
        : clayMode
          ? '#faf9f7'
          : selected
            ? shadeHex(baseFrameHex, -14)
            : baseFrameHex;
  const shakerPanelColor = isColliding
    ? '#f87171'
    : isSwapTarget
      ? '#f59e0b'
      : isDragging
        ? '#4ade80'
        : clayMode
          ? '#eceae4'
          : selected
            ? shadeHex(basePanelHex, -14)
            : basePanelHex;
  const fillerColor = isColliding
    ? '#ef4444'
    : isDragging
      ? '#34d399'
      : clayMode
        ? '#e4e2dc'
        : baseFrameHex;
  const toeKickColor = clayMode ? '#d4d4d8' : '#78716c';
  const nicheLinerColor = clayMode ? '#e4e4e7' : '#d6d3d1';
  const edgeTint = isColliding
    ? '#dc2626'
    : isSwapTarget
      ? '#b45309'
      : isDragging
        ? '#047857'
        : '#3f3f46';

  const handleGroupPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!onPointerDownCabinet || onMeasureClickCabinet) return;
    e.stopPropagation();
    onPointerDownCabinet(cabinet.id, e);
  };

  const handleCabinetOnlyClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (onMeasureClickCabinet) {
      onMeasureClickCabinet(cabinet.id, e);
      return;
    }
    onSelectCabinet(cabinet.id);
  };

  const makeClick =
    (partId: string, fallbackName: string, l: number, w: number, t: number) =>
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (onMeasureClickCabinet) {
        onMeasureClickCabinet(cabinet.id, e);
        return;
      }
      onSelectCabinet(cabinet.id);
      const found = build.parts.find((p) => p.id === partId);
      onSelectPart({
        cabinetLabel: cabinet.label,
        cabinetName: cabinet.name,
        partId,
        partName: found?.name ?? fallbackName,
        lengthMm: found?.length ?? l,
        widthMm: found?.width ?? w,
        thicknessMm: found?.thickness ?? t,
        materialLabel: found?.materialLabel ?? `3/4" Carcass Ply (${T}mm)`,
        edgeBandingText: formatEdgeSides(found),
        millingNotes: found?.millingNotes ?? [],
      });
    };

  const isWall =
    cabinet.type === 'wall' ||
    cabinet.type === 'floating_shelf' ||
    cabinet.type === 'range_hood';
  const baseElevationY =
    worldYMmOverride !== undefined
      ? worldYMmOverride
      : isWall
        ? cabinet.position?.y > 0
          ? cabinet.position.y
          : cabinet.type === 'range_hood'
            ? 1676
            : 1372
        : Math.max(0, cabinet.position?.y ?? 0);

  const ledOn = specs.ledPreviewOn !== false && !clayMode;
  const ledGlowHex = getLedColorHex(specs.ledColorTempK);
  const grooveW = specs.ledChannelProfile === 'corner_45' ? 14 : (specs.ledGrooveWidthMm ?? 17.5);

  // Outer wall-aligned group: local origin (0, 0, 0) = left outer edge flush at back wall/island line.
  // Exact 90° increment rotation (0° Room | 180° Kitchen Work Side | 90° Right End | 270° Left End)
  // pivots around the exact footprint center so cabinets stay dead-aligned on islands!
  const cabRotDeg = getNormalizedRotationDeg(cabinet);
  const cabRotRad = (cabRotDeg * Math.PI) / 180;
  const isQuarterTurn = cabRotDeg === 90 || cabRotDeg === 270;
  const footprintX = isQuarterTurn ? D : totalSpanW;
  const footprintZ = isQuarterTurn ? totalSpanW : D;
  const spanOffsetX = (rightFiller - leftFiller) / 2;
  const carcassCenterX = leftFiller + W / 2;
  const carcassCenterZ = D / 2;

  // Architectural Range Vent Hood (Warm Wood-Mantel + Clean Plaster Box, Brushed Stainless Chimney, OR Under-Cabinet Insert)
  if (cabinet.type === 'range_hood') {
    const hCfg = cabinet.rangeHoodConfig ?? {
      style: 'custom_wood_shaker',
      finish: 'plaster_warm',
      chimneyToCeiling: true,
      insertCfm: 600,
    };
    const isCustomMantelBox = hCfg.style === 'custom_wood_shaker';
    const isUnderCab = hCfg.style === 'under_cabinet_insert';
    // Warm honey-oak horizontal timber grain texture (matches the bold wood mantel beam in modern lakehouse plaster hoods!)
    const mantelWoodMap = clayMode ? null : getHorizontalMantelWoodTexture();
    const isPlasterUpper =
      isCustomMantelBox &&
      (hCfg.finish === 'plaster_warm' || !hCfg.finish || hCfg.finish === 'matching_cabinet');
    const useMatchCabUpper = isCustomMantelBox && hCfg.finish === 'matching_cabinet' && false;
    // Note: default existing hoods (previously saved as 'matching_cabinet' before plaster_warm existed)
    // render in the clean warm creamy plaster upper + warm natural wood beam look; users can explicitly
    // pick "Match Cabinets" ('stainless' isn't used on custom mantel, we check explicit toggle below).
    const upperBoxColor = clayMode
      ? '#f4f4f5'
      : isCustomMantelBox
        ? hCfg.finish === 'matte_black'
          ? '#27272a'
          : hCfg.finish === 'stainless'
            ? shakerFrameColor // "Match Cabinets" mode when selected on mantel hood
            : '#ebe6dc' // Warm creamy architectural plaster upper box!
        : hCfg.finish === 'matte_black'
          ? '#27272a'
          : '#cbd5e1';
    const upperBoxMap =
      !clayMode && isCustomMantelBox && hCfg.finish === 'stainless' && !isPainted
        ? frontWoodMap
        : null;
    const upperMetal = clayMode || isCustomMantelBox ? 0.02 : 0.72;
    const upperRough = clayMode
      ? 0.75
      : isCustomMantelBox
        ? isPlasterUpper && !useMatchCabUpper
          ? 0.88
          : frontRoughness
        : 0.28;

    // Clean modern plaster-box + thick warm wood mantel beam proportions (zero wedding-cake pyramid!)
    if (isCustomMantelBox) {
      const beamH = Math.min(185, Math.max(145, Math.round(H * 0.2)));
      const sideInset = Math.min(44, Math.max(28, Math.round(W * 0.042)));
      const frontOverhang = Math.min(48, Math.max(32, Math.round(D * 0.08)));
      const upperW = Math.max(300, W - sideInset * 2);
      const upperD = Math.max(260, D - frontOverhang);
      const upperH = Math.max(120, H - beamH);
      const upperCenterZ = -(D - upperD) / 2; // flush against back wall so wood beam projects proudly forward!

      return (
        <group
          position={[worldXMm * S, dragLiftY * S, worldZMm * S]}
          rotation={[0, rotationY, 0]}
          onPointerDown={handleGroupPointerDown}
        >
          <group position={[carcassCenterX * S, 0, carcassCenterZ * S]}>
            {/* Bold Thick Warm Natural Wood Mantel Beam at Bottom (projects proud on front & both sides!) */}
            <BoxPart
              id={`${cabinet.id}-hood-apron`}
              pos={[0, baseElevationY + beamH / 2, 0]}
              size={[W, beamH, D]}
              color={clayMode ? '#e4e2dc' : '#9d6d3f'}
              map={mantelWoodMap}
              roughness={clayMode ? 0.75 : 0.58}
              metalness={0.02}
              edgeColor={clayMode ? '#71717a' : '#6b4423'}
              selected={selectedPartId === `${cabinet.id}-hood-apron`}
              onClick={makeClick(
                `${cabinet.id}-hood-apron`,
                'Warm Wood Hood Mantel Beam',
                W,
                beamH,
                D,
              )}
            />

            {/* Clean Straight Vertical Architectural Plaster Upper Box Chimney (flush to wall, running cleanly to ceiling!) */}
            <BoxPart
              id={`${cabinet.id}-hood-chimney`}
              pos={[0, baseElevationY + beamH + upperH / 2, upperCenterZ]}
              size={[upperW, upperH, upperD]}
              color={upperBoxColor}
              map={upperBoxMap}
              roughness={upperRough}
              metalness={upperMetal}
              edgeColor={clayMode ? '#71717a' : '#d6d1c6'}
              selected={selectedPartId === `${cabinet.id}-hood-chimney`}
              onClick={makeClick(
                `${cabinet.id}-hood-chimney`,
                'Plaster Box Hood Chimney Chase',
                upperH,
                upperW,
                upperD,
              )}
            />

            {/* Slim Dark Recessed Blower Liner & Baffle Shadow Lip Tucked Cleanly Under Wood Beam */}
            <BoxPart
              id={`${cabinet.id}-hood-liner`}
              pos={[0, baseElevationY - 4, -8]}
              size={[Math.max(240, W - 96), 14, Math.max(220, D - 90)]}
              color={clayMode ? '#a1a1aa' : '#1f2937'}
              roughness={0.42}
              metalness={0.62}
              edgeColor="#111827"
              selected={false}
              onClick={handleCabinetOnlyClick}
            />

            {/* Twin Warm LED Cooktop Task Puck Lights Under Hood */}
            {[-W * 0.28, W * 0.28].map((lx, i) => (
              <mesh
                key={`hood-led-${i}`}
                geometry={UNIT_CYLINDER_GEO}
                material={getCachedStandardMaterial({
                  color: ledOn ? ledGlowHex : '#e2e8f0',
                  emissive: ledOn ? ledGlowHex : '#000000',
                  emissiveIntensity: ledOn ? 2.4 : 0,
                  roughness: 0.25,
                })}
                position={[lx * S, (baseElevationY - 12) * S, (D * 0.14) * S]}
                scale={[24 * S, 4 * S, 24 * S]}
                raycast={NOOP_RAYCAST}
              />
            ))}
          </group>
        </group>
      );
    }

    // Stainless Chimney OR Under-Cabinet Pro Insert Styles
    const canopyH = isUnderCab ? Math.min(180, H) : 82;
    const taperH = isUnderCab ? 0 : Math.min(120, H * 0.16);
    const chimneyH = isUnderCab ? 0 : Math.max(80, H - canopyH - taperH);
    const chimneyW = Math.max(260, W * 0.36);
    const chimneyD = Math.max(240, D * 0.54);

    return (
      <group
        position={[worldXMm * S, dragLiftY * S, worldZMm * S]}
        rotation={[0, rotationY, 0]}
        onPointerDown={handleGroupPointerDown}
      >
        <group position={[carcassCenterX * S, 0, carcassCenterZ * S]}>
          {/* Lower Main Hood Apron / Canopy */}
          <BoxPart
            id={`${cabinet.id}-hood-apron`}
            pos={[0, baseElevationY + canopyH / 2, 0]}
            size={[W, canopyH, D]}
            color={upperBoxColor}
            map={null}
            roughness={upperRough}
            metalness={upperMetal}
            edgeColor={edgeTint}
            selected={selectedPartId === `${cabinet.id}-hood-apron`}
            onClick={makeClick(
              `${cabinet.id}-hood-apron`,
              'Range Hood Canopy',
              W,
              canopyH,
              D,
            )}
          />

          {/* Mid Tapered Section */}
          {taperH > 0 && (
            <BoxPart
              id={`${cabinet.id}-hood-sides`}
              pos={[0, baseElevationY + canopyH + taperH / 2, -(D - (D + chimneyD) / 2) / 2]}
              size={[(W + chimneyW) / 2, taperH, (D + chimneyD) / 2]}
              color={upperBoxColor}
              map={null}
              roughness={upperRough}
              metalness={upperMetal}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-hood-sides`}
              onClick={makeClick(`${cabinet.id}-hood-sides`, 'Hood Transition Mantle', W, taperH, D)}
            />
          )}

          {/* Upper Chimney Chase */}
          {chimneyH > 0 && (
            <BoxPart
              id={`${cabinet.id}-hood-chimney`}
              pos={[0, baseElevationY + canopyH + taperH + chimneyH / 2, -(D - chimneyD) / 2]}
              size={[chimneyW, chimneyH, chimneyD]}
              color={upperBoxColor}
              map={null}
              roughness={upperRough}
              metalness={upperMetal}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-hood-chimney`}
              onClick={makeClick(`${cabinet.id}-hood-chimney`, 'Hood Chimney Chase', chimneyH, chimneyW, chimneyD)}
            />
          )}

          {/* Recessed Brushed Stainless Blower Liner + Baffle Filters Underneath */}
          <BoxPart
            id={`${cabinet.id}-hood-liner`}
            pos={[0, baseElevationY + 12, 0]}
            size={[Math.max(200, W - 76), 16, Math.max(200, D - 76)]}
            color="#94a3b8"
            roughness={0.32}
            metalness={0.78}
            edgeColor="#52525b"
            selected={false}
            onClick={handleCabinetOnlyClick}
          />

          {/* Twin Warm LED Cooktop Task Puck Lights Under Hood */}
          {[-W * 0.28, W * 0.28].map((lx, i) => (
            <mesh
              key={`hood-led-${i}`}
              geometry={UNIT_CYLINDER_GEO}
              material={getCachedStandardMaterial({
                color: ledOn ? ledGlowHex : '#e2e8f0',
                emissive: ledOn ? ledGlowHex : '#000000',
                emissiveIntensity: ledOn ? 2.4 : 0,
                roughness: 0.2,
              })}
              position={[lx * S, (baseElevationY + 2) * S, (D * 0.26) * S]}
              scale={[26 * S, 4 * S, 26 * S]}
              raycast={NOOP_RAYCAST}
            />
          ))}
        </group>
      </group>
    );
  }

  // Architectural Floating Shelf (Straight OR 90° Mitered L-Corner · Torsion Box or Solid Slab + LED Channel)
  if (cabinet.type === 'floating_shelf') {
    const fCfg = cabinet.floatingShelfConfig ?? {
      construction: 'torsion_box',
      bracketType: 'hidden_steel_rods',
      shelfThicknessMm: H || 50,
      lightingZone: 'none',
    };
    const slabH = Math.max(32, fCfg.shelfThicknessMm || H || 50);
    const hasUnderLed = fCfg.lightingZone !== 'none';
    const hasTopLed = fCfg.lightingZone === 'top_and_under';
    const isBackWash = fCfg.lightingZone === 'under_back_wash';
    const setback = fCfg.grooveSetbackMm ?? (isBackWash ? 22 : 55);
    const ledLocalZ = isBackWash ? -D / 2 + setback : D / 2 - setback;
    const stripLen = Math.max(80, W - 50);
    const isLCorner = fCfg.shape === 'l_corner';
    const returnLen = isLCorner ? Math.max(250, fCfg.returnLegLengthMm ?? 610) : 0;
    const cornerAtLeft = fCfg.cornerSide === 'left';
    const returnCenterX = cornerAtLeft ? -W / 2 + D / 2 : W / 2 - D / 2;
    const returnCenterZ = D / 2 + returnLen / 2;

    return (
      <group
        position={[worldXMm * S, dragLiftY * S, worldZMm * S]}
        rotation={[0, rotationY, 0]}
        onPointerDown={handleGroupPointerDown}
      >
        <group position={[carcassCenterX * S, 0, carcassCenterZ * S]}>
          {/* Main Thick Floating Shelf Slab */}
          <BoxPart
            id={fCfg.construction === 'torsion_box' ? `${cabinet.id}-fs-skins` : `${cabinet.id}-fs-solid-slab`}
            pos={[0, baseElevationY + slabH / 2, 0]}
            size={[W, slabH, D]}
            color={shakerFrameColor}
            map={frontWoodMap}
            roughness={frontRoughness}
            edgeColor={edgeTint}
            selected={
              selectedPartId === `${cabinet.id}-fs-skins` ||
              selectedPartId === `${cabinet.id}-fs-solid-slab`
            }
            onClick={makeClick(
              fCfg.construction === 'torsion_box'
                ? `${cabinet.id}-fs-skins`
                : `${cabinet.id}-fs-solid-slab`,
              isLCorner ? '90° Corner Floating Shelf (Primary Leg)' : 'Floating Shelf Slab',
              W,
              D,
              slabH,
            )}
          />

          {/* 90° Mitered L-Corner Return Leg */}
          {isLCorner && returnLen > 0 && (
            <BoxPart
              id={`${cabinet.id}-fs-corner-return-skins`}
              pos={[returnCenterX, baseElevationY + slabH / 2, returnCenterZ]}
              size={[D, slabH, returnLen]}
              color={shakerFrameColor}
              map={frontWoodMap}
              roughness={frontRoughness}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-fs-corner-return-skins`}
              onClick={makeClick(
                `${cabinet.id}-fs-corner-return-skins`,
                '90° Corner Floating Shelf (Return Leg)',
                returnLen,
                D,
                slabH,
              )}
            />
          )}

          {/* Recessed Aluminum LED Channel + Diffuser on Underside (Primary + Optional Corner Return) */}
          {hasUnderLed && (
            <group position={[0, (baseElevationY - 0.8) * S, ledLocalZ * S]}>
              <mesh>
                <boxGeometry args={[stripLen * S, 2.5 * S, grooveW * S]} />
                <meshStandardMaterial
                  color={ledOn ? ledGlowHex : '#cbd5e1'}
                  emissive={ledOn ? ledGlowHex : '#000000'}
                  emissiveIntensity={ledOn ? 2.4 : 0}
                  roughness={0.25}
                />
              </mesh>
              {ledOn && (
                <mesh position={[0, -0.028, 0]}>
                  <boxGeometry args={[(stripLen - 20) * S, 45 * S, (grooveW + 26) * S]} />
                  <meshBasicMaterial color={ledGlowHex} transparent opacity={0.14} depthWrite={false} />
                </mesh>
              )}
            </group>
          )}
          {hasUnderLed && isLCorner && returnLen > 80 && (
            <mesh
              position={[returnCenterX * S, (baseElevationY - 0.8) * S, returnCenterZ * S]}
            >
              <boxGeometry args={[grooveW * S, 2.5 * S, Math.max(60, returnLen - 40) * S]} />
              <meshStandardMaterial
                color={ledOn ? ledGlowHex : '#cbd5e1'}
                emissive={ledOn ? ledGlowHex : '#000000'}
                emissiveIntensity={ledOn ? 2.4 : 0}
                roughness={0.25}
              />
            </mesh>
          )}

          {/* Optional Top-Glow Recessed Channel */}
          {hasTopLed && (
            <group position={[0, (baseElevationY + slabH + 0.8) * S, (-D / 2 + 24) * S]}>
              <mesh>
                <boxGeometry args={[stripLen * S, 2.5 * S, grooveW * S]} />
                <meshStandardMaterial
                  color={ledOn ? ledGlowHex : '#cbd5e1'}
                  emissive={ledOn ? ledGlowHex : '#000000'}
                  emissiveIntensity={ledOn ? 2.2 : 0}
                  roughness={0.25}
                />
              </mesh>
              {ledOn && (
                <mesh position={[0, 0.032, 0]}>
                  <boxGeometry args={[(stripLen - 20) * S, 55 * S, (grooveW + 26) * S]} />
                  <meshBasicMaterial color={ledGlowHex} transparent opacity={0.13} depthWrite={false} />
                </mesh>
              )}
            </group>
          )}
        </group>
      </group>
    );
  }

  // Zero-Carcass Appliance Opening (Dishwasher, Integrated Fridge, Wine Cooler, Slide-In Range — Stainless OR Panel-Ready!)
  if (!build.hasCarcassBox) {
    const cfg = cabinet.undercounterConfig;
    const isPanelReady = Boolean(cfg?.panelReady);
    const panelLayout = cfg?.panelLayout ?? 'single';
    const appFinish = cfg?.applianceFinish ?? 'stainless';
    const metalColor =
      appFinish === 'matte_black'
        ? '#27272a'
        : appFinish === 'black_stainless'
          ? '#3f3f46'
          : '#cbd5e1';
    const bumper = specs.doorBumperGap ?? 2;
    const panelH = Math.max(200, H - specs.toeKickHeight - specs.revealGap);
    const panelBottomY = specs.toeKickHeight + specs.revealGap / 2;
    const panelFrontZ = D / 2 + specs.shakerThickness / 2 + bumper + ex * 1.4;
    const fullW = Math.max(200, W - specs.revealGap);

    return (
      <group
        position={[worldXMm * S, dragLiftY * S, worldZMm * S]}
        rotation={[0, rotationY, 0]}
        onPointerDown={handleGroupPointerDown}
      >
        <group position={[(footprintX / 2) * S, 0, (footprintZ / 2) * S]} rotation={[0, cabRotRad, 0]}>
        <group position={[-spanOffsetX * S, 0, 0]}>
          {/* Left End Panel: True 5-Piece Decorative Shaker End Panel OR Flat Veneer Flanking Gable */}
          {(() => {
            const leftTreat = cabinet.leftEndTreatment ?? 'raw';
            const endExt = specs.fauxInsetMode ? specs.shakerThickness + bumper : specs.shakerThickness;
            const panelD = D + endExt;
            const panelZ = endExt / 2;

            if (leftTreat === 'applied_shaker_panel') {
              return (
                <group
                  position={[(-W / 2 - specs.shakerThickness / 2 - ex * 1.25) * S, 0, panelZ * S]}
                  rotation={[0, -Math.PI / 2, 0]}
                >
                  <ShakerPanel3D
                    idPrefix={`${cabinet.id}-end-shaker-left-stiles`}
                    centerX={0}
                    centerY={H / 2}
                    centerZ={0}
                    width={panelD}
                    height={H}
                    thickness={specs.shakerThickness}
                    stileWidth={specs.shakerStileWidth}
                    railWidth={specs.shakerRailWidth}
                    panelThickness={specs.shakerPanelThickness}
                    colorFrame={shakerFrameColor}
                    colorPanel={shakerPanelColor}
                    doorStyle={activeDoorStyle}
                    woodMap={frontWoodMap}
                    roughness={frontRoughness}
                    selectedPartId={selectedPartId}
                    onSelect={makeClick(
                      `${cabinet.id}-end-shaker-left-stiles`,
                      'Left Decorative Shaker Fridge/Appliance End Panel',
                      H,
                      panelD,
                      specs.shakerThickness,
                    )}
                  />
                </group>
              );
            }

            if (cfg?.leftEndPanel || leftTreat === 'veneer_skin' || leftTreat === 'finished_veneer') {
              return (
                <BoxPart
                  id={`${cabinet.id}-end-panel-left`}
                  pos={[-W / 2 - T / 2 - ex, H / 2, specs.fauxInsetMode ? (specs.shakerThickness + bumper) / 2 : 0]}
                  size={[T, H, specs.fauxInsetMode ? D + specs.shakerThickness + bumper : D]}
                  color={shakerFrameColor}
                  map={frontWoodMap}
                  roughness={frontRoughness}
                  edgeColor={edgeTint}
                  selected={selectedPartId === `${cabinet.id}-end-panel-left`}
                  onClick={makeClick(`${cabinet.id}-end-panel-left`, 'Left Flanking End Panel', H, D, T)}
                />
              );
            }
            return null;
          })()}

          {/* Right End Panel: True 5-Piece Decorative Shaker End Panel OR Flat Veneer Flanking Gable */}
          {(() => {
            const rightTreat = cabinet.rightEndTreatment ?? 'raw';
            const endExt = specs.fauxInsetMode ? specs.shakerThickness + bumper : specs.shakerThickness;
            const panelD = D + endExt;
            const panelZ = endExt / 2;

            if (rightTreat === 'applied_shaker_panel') {
              return (
                <group
                  position={[(W / 2 + specs.shakerThickness / 2 + ex * 1.25) * S, 0, panelZ * S]}
                  rotation={[0, Math.PI / 2, 0]}
                >
                  <ShakerPanel3D
                    idPrefix={`${cabinet.id}-end-shaker-right-stiles`}
                    centerX={0}
                    centerY={H / 2}
                    centerZ={0}
                    width={panelD}
                    height={H}
                    thickness={specs.shakerThickness}
                    stileWidth={specs.shakerStileWidth}
                    railWidth={specs.shakerRailWidth}
                    panelThickness={specs.shakerPanelThickness}
                    colorFrame={shakerFrameColor}
                    colorPanel={shakerPanelColor}
                    doorStyle={activeDoorStyle}
                    woodMap={frontWoodMap}
                    roughness={frontRoughness}
                    selectedPartId={selectedPartId}
                    onSelect={makeClick(
                      `${cabinet.id}-end-shaker-right-stiles`,
                      'Right Decorative Shaker Fridge/Appliance End Panel',
                      H,
                      panelD,
                      specs.shakerThickness,
                    )}
                  />
                </group>
              );
            }

            if (cfg?.rightEndPanel || rightTreat === 'veneer_skin' || rightTreat === 'finished_veneer') {
              return (
                <BoxPart
                  id={`${cabinet.id}-end-panel-right`}
                  pos={[W / 2 + T / 2 + ex, H / 2, specs.fauxInsetMode ? (specs.shakerThickness + bumper) / 2 : 0]}
                  size={[T, H, specs.fauxInsetMode ? D + specs.shakerThickness + bumper : D]}
                  color={shakerFrameColor}
                  map={frontWoodMap}
                  roughness={frontRoughness}
                  edgeColor={edgeTint}
                  selected={selectedPartId === `${cabinet.id}-end-panel-right`}
                  onClick={makeClick(`${cabinet.id}-end-panel-right`, 'Right Flanking End Panel', H, D, T)}
                />
              );
            }
            return null;
          })()}
          {leftFiller > 0 && (
            <BoxPart
              id={`${cabinet.id}-filler-left`}
              pos={[-W / 2 - leftFiller / 2 - ex * 0.6, H / 2, D / 2 + (specs.fauxInsetMode ? bumper + specs.shakerThickness / 2 : -specs.shakerThickness / 2)]}
              size={[leftFiller, H, specs.shakerThickness]}
              color={fillerColor}
              map={frontWoodMap}
              roughness={frontRoughness}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-filler-left`}
              onClick={makeClick(`${cabinet.id}-filler-left`, 'Left Wall/Scribe Filler', H, leftFiller, specs.shakerThickness)}
            />
          )}
          {rightFiller > 0 && (
            <BoxPart
              id={`${cabinet.id}-filler-right`}
              pos={[W / 2 + rightFiller / 2 + ex * 0.6, H / 2, D / 2 + (specs.fauxInsetMode ? bumper + specs.shakerThickness / 2 : -specs.shakerThickness / 2)]}
              size={[rightFiller, H, specs.shakerThickness]}
              color={fillerColor}
              map={frontWoodMap}
              roughness={frontRoughness}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-filler-right`}
              onClick={makeClick(`${cabinet.id}-filler-right`, 'Right Wall/Scribe Filler', H, rightFiller, specs.shakerThickness)}
            />
          )}

          {/* Appliance Chassis Body */}
          <BoxPart
            id={`${cabinet.id}-appliance-chassis`}
            pos={[0, (H - specs.toeKickHeight) / 2 + specs.toeKickHeight, -16]}
            size={[W - 10, Math.max(200, H - specs.toeKickHeight - 6), D - 32]}
            color={isColliding ? '#ef4444' : isPanelReady ? '#3f3f46' : metalColor}
            roughness={isPanelReady ? 0.7 : 0.34}
            metalness={isPanelReady ? 0.1 : 0.55}
            selected={false}
            onClick={handleCabinetOnlyClick}
          />
          {/* Appliance Toe-Kick Grille */}
          <BoxPart
            id={`${cabinet.id}-appliance-tk`}
            pos={[0, specs.toeKickHeight / 2, D / 2 - specs.toeKickDepth]}
            size={[W - 8, specs.toeKickHeight, 24]}
            color="#27272a"
            selected={false}
            onClick={handleCabinetOnlyClick}
          />

          {/* Panel-Ready Custom Matching Cabinet Doors OR Stainless/Glass Appliance Face */}
          {!hideDoors && isPanelReady ? (
            <group>
              {panelLayout === 'french_door' ? (
                <>
                  {(() => {
                    const upperH = panelH * 0.67 - specs.revealGap / 2;
                    const lowerH = panelH - upperH - specs.revealGap;
                    const halfW = (W - specs.revealGap * 2) / 2;
                    const halfShift = halfW / 2 + specs.revealGap / 2;
                    return (
                      <>
                        <ShakerPanel3D
                          idPrefix={`${cabinet.id}-appliance-panel-upper-stiles`}
                          centerX={-halfShift}
                          centerY={panelBottomY + lowerH + specs.revealGap + upperH / 2}
                          centerZ={panelFrontZ}
                          width={halfW}
                          height={upperH}
                          thickness={specs.shakerThickness}
                          stileWidth={specs.shakerStileWidth}
                          railWidth={specs.shakerRailWidth}
                          panelThickness={specs.shakerPanelThickness}
                          colorFrame={shakerFrameColor}
                          colorPanel={shakerPanelColor}
                          doorStyle={activeDoorStyle}
                          woodMap={frontWoodMap}
                          roughness={frontRoughness}
                          selectedPartId={selectedPartId}
                          onSelect={makeClick(`${cabinet.id}-appliance-panel-upper-stiles`, 'Upper French Door Panel (L)', upperH, halfW, specs.shakerThickness)}
                        />
                        <ShakerPanel3D
                          idPrefix={`${cabinet.id}-appliance-panel-upper-stiles`}
                          centerX={halfShift}
                          centerY={panelBottomY + lowerH + specs.revealGap + upperH / 2}
                          centerZ={panelFrontZ}
                          width={halfW}
                          height={upperH}
                          thickness={specs.shakerThickness}
                          stileWidth={specs.shakerStileWidth}
                          railWidth={specs.shakerRailWidth}
                          panelThickness={specs.shakerPanelThickness}
                          colorFrame={shakerFrameColor}
                          colorPanel={shakerPanelColor}
                          doorStyle={activeDoorStyle}
                          woodMap={frontWoodMap}
                          roughness={frontRoughness}
                          selectedPartId={selectedPartId}
                          onSelect={makeClick(`${cabinet.id}-appliance-panel-upper-stiles`, 'Upper French Door Panel (R)', upperH, halfW, specs.shakerThickness)}
                        />
                        <ShakerPanel3D
                          idPrefix={`${cabinet.id}-appliance-panel-lower-stiles`}
                          centerX={0}
                          centerY={panelBottomY + lowerH / 2}
                          centerZ={panelFrontZ}
                          width={fullW}
                          height={lowerH}
                          thickness={specs.shakerThickness}
                          stileWidth={specs.shakerStileWidth}
                          railWidth={specs.shakerRailWidth}
                          panelThickness={specs.shakerPanelThickness}
                          colorFrame={shakerFrameColor}
                          colorPanel={shakerPanelColor}
                          doorStyle={activeDoorStyle}
                          woodMap={frontWoodMap}
                          roughness={frontRoughness}
                          selectedPartId={selectedPartId}
                          onSelect={makeClick(`${cabinet.id}-appliance-panel-lower-stiles`, 'Bottom Freezer Panel', lowerH, fullW, specs.shakerThickness)}
                        />
                      </>
                    );
                  })()}
                </>
              ) : panelLayout === 'bottom_freezer' ? (
                (() => {
                  const upperH = panelH * 0.67 - specs.revealGap / 2;
                  const lowerH = panelH - upperH - specs.revealGap;
                  return (
                    <>
                      <ShakerPanel3D
                        idPrefix={`${cabinet.id}-appliance-panel-upper-stiles`}
                        centerX={0}
                        centerY={panelBottomY + lowerH + specs.revealGap + upperH / 2}
                        centerZ={panelFrontZ}
                        width={fullW}
                        height={upperH}
                        thickness={specs.shakerThickness}
                        stileWidth={specs.shakerStileWidth}
                        railWidth={specs.shakerRailWidth}
                        panelThickness={specs.shakerPanelThickness}
                        colorFrame={shakerFrameColor}
                        colorPanel={shakerPanelColor}
                        doorStyle={activeDoorStyle}
                        woodMap={frontWoodMap}
                        roughness={frontRoughness}
                        selectedPartId={selectedPartId}
                        onSelect={makeClick(`${cabinet.id}-appliance-panel-upper-stiles`, 'Upper Appliance Door Panel', upperH, fullW, specs.shakerThickness)}
                      />
                      <ShakerPanel3D
                        idPrefix={`${cabinet.id}-appliance-panel-lower-stiles`}
                        centerX={0}
                        centerY={panelBottomY + lowerH / 2}
                        centerZ={panelFrontZ}
                        width={fullW}
                        height={lowerH}
                        thickness={specs.shakerThickness}
                        stileWidth={specs.shakerStileWidth}
                        railWidth={specs.shakerRailWidth}
                        panelThickness={specs.shakerPanelThickness}
                        colorFrame={shakerFrameColor}
                        colorPanel={shakerPanelColor}
                        doorStyle={activeDoorStyle}
                        woodMap={frontWoodMap}
                        roughness={frontRoughness}
                        selectedPartId={selectedPartId}
                        onSelect={makeClick(`${cabinet.id}-appliance-panel-lower-stiles`, 'Bottom Freezer Panel', lowerH, fullW, specs.shakerThickness)}
                      />
                    </>
                  );
                })()
              ) : panelLayout === 'drawer_split' ? (
                (() => {
                  const eachH = (panelH - specs.revealGap) / 2;
                  return (
                    <>
                      <ShakerPanel3D
                        idPrefix={`${cabinet.id}-appliance-panel-drawers-stiles`}
                        centerX={0}
                        centerY={panelBottomY + eachH + specs.revealGap + eachH / 2}
                        centerZ={panelFrontZ}
                        width={fullW}
                        height={eachH}
                        thickness={specs.shakerThickness}
                        stileWidth={specs.shakerStileWidth}
                        railWidth={specs.shakerRailWidth}
                        panelThickness={specs.shakerPanelThickness}
                        colorFrame={shakerFrameColor}
                        colorPanel={shakerPanelColor}
                        doorStyle={activeDoorStyle}
                        woodMap={frontWoodMap}
                        roughness={frontRoughness}
                        selectedPartId={selectedPartId}
                        onSelect={makeClick(`${cabinet.id}-appliance-panel-drawers-stiles`, 'Top Appliance Drawer Panel', eachH, fullW, specs.shakerThickness)}
                      />
                      <ShakerPanel3D
                        idPrefix={`${cabinet.id}-appliance-panel-drawers-stiles`}
                        centerX={0}
                        centerY={panelBottomY + eachH / 2}
                        centerZ={panelFrontZ}
                        width={fullW}
                        height={eachH}
                        thickness={specs.shakerThickness}
                        stileWidth={specs.shakerStileWidth}
                        railWidth={specs.shakerRailWidth}
                        panelThickness={specs.shakerPanelThickness}
                        colorFrame={shakerFrameColor}
                        colorPanel={shakerPanelColor}
                        doorStyle={activeDoorStyle}
                        woodMap={frontWoodMap}
                        roughness={frontRoughness}
                        selectedPartId={selectedPartId}
                        onSelect={makeClick(`${cabinet.id}-appliance-panel-drawers-stiles`, 'Bottom Appliance Drawer Panel', eachH, fullW, specs.shakerThickness)}
                      />
                    </>
                  );
                })()
              ) : (
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-appliance-panel-single-stiles`}
                  centerX={0}
                  centerY={panelBottomY + panelH / 2}
                  centerZ={panelFrontZ}
                  width={fullW}
                  height={panelH}
                  thickness={specs.shakerThickness}
                  stileWidth={specs.shakerStileWidth}
                  railWidth={specs.shakerRailWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  doorStyle={activeDoorStyle}
                  woodMap={frontWoodMap}
                  roughness={frontRoughness}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(`${cabinet.id}-appliance-panel-single-stiles`, 'Custom Appliance Overlay Panel', panelH, fullW, specs.shakerThickness)}
                />
              )}
            </group>
          ) : (
            /* Non-Panel Stainless / Glass Architectural Appliance Front */
            <group>
              {cfg?.applianceCategory === 'wine_fridge' ? (
                <>
                  {/* Dark Tinted Glass Wine Door Frame */}
                  <BoxPart
                    id={`${cabinet.id}-wine-glass`}
                    pos={[0, panelBottomY + panelH / 2, D / 2 + 6]}
                    size={[fullW - 24, panelH - 24, 14]}
                    color="#0f172a"
                    opacity={0.72}
                    transparent
                    selected={false}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCabinet(cabinet.id);
                    }}
                  />
                  {/* Horizontal Bar Pull */}
                  <BoxPart
                    id={`${cabinet.id}-app-handle`}
                    pos={[fullW / 2 - 36, panelBottomY + panelH / 2, D / 2 + 26]}
                    size={[14, Math.min(360, panelH * 0.55), 18]}
                    color="#e2e8f0"
                    roughness={0.25}
                    metalness={0.8}
                    selected={false}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCabinet(cabinet.id);
                    }}
                  />
                </>
              ) : (
                <>
                  {/* Stainless / Matte Black Appliance Door Face + Bar Pull */}
                  <BoxPart
                    id={`${cabinet.id}-app-face`}
                    pos={[0, panelBottomY + panelH / 2, D / 2 + 6]}
                    size={[fullW, panelH, 18]}
                    color={metalColor}
                    roughness={0.3}
                    metalness={0.62}
                    selected={false}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCabinet(cabinet.id);
                    }}
                  />
                  <BoxPart
                    id={`${cabinet.id}-app-handle`}
                    pos={[0, panelBottomY + panelH - 72, D / 2 + 28]}
                    size={[Math.min(480, fullW * 0.72), 14, 18]}
                    color="#f1f5f9"
                    roughness={0.22}
                    metalness={0.85}
                    selected={false}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCabinet(cabinet.id);
                    }}
                  />
                </>
              )}
            </group>
          )}
        </group>
        </group>
      </group>
    );
  }

  const tkH = isWall ? 0 : specs.toeKickHeight;
  const boxH = build.boxHeight;
  const boxBottomY = baseElevationY + tkH;
  const boxCenterY = boxBottomY + boxH / 2;
  const openingW = build.openingWidth;
  const backT =
    specs.backStyle === 'full_inset' ? specs.fullBackThickness : specs.thinBackThickness;
  const backGrooveD =
    specs.backStyle === 'captured_nailers' ? Math.max(0, specs.backGrooveDepthMm ?? 6) : 0;
  const backNailerInset =
    specs.backStyle === 'captured_nailers' ? Math.max(T, specs.backNailerInsetMm ?? T) : 0;
  const backRecess = Math.max(0, specs.backRecessMm ?? 0);
  const isIntegratedToeKick = !isWall && specs.toeKickStyle === 'integrated_notched';
  const isSidesOnBottom =
    !isWall &&
    !isIntegratedToeKick &&
    (specs.bottomStyle ?? 'between_sides') === 'sides_on_bottom';
  const sideRenderH = isSidesOnBottom ? boxH - T : boxH;
  const sideRenderCenterY = isSidesOnBottom ? boxBottomY + T + sideRenderH / 2 : boxCenterY;
  const bottomRenderW = isSidesOnBottom ? W : openingW;
  const usesFullTop =
    isWall ||
    cabinet.type === 'tall' ||
    (cabinet.type === 'appliance_cabinet' && cabinet.height > 1100);

  // Compute drawer vertical center positions top-to-bottom (Tall pantries NEVER render exterior sky-high drawers!)
  let cursorTopY = boxBottomY + boxH;
  const visibleDrawerStack = cabinet.type === 'tall' ? [] : cabinet.drawerStack;
  const drawerVisuals = visibleDrawerStack.map((slot, idx) => {
    const slotH = slot.moduleUnits32mm * specs.systemGrid;
    const centerY = cursorTopY - slotH / 2;
    cursorTopY -= slotH;
    const drawerCalc = build.drawers.find((d) => d.slotId === slot.id);
    const shakerCalc = build.shakerFronts.find((f) => f.id === `${slot.id}-front`);
    return { slot, idx, slotH, centerY, drawerCalc, shakerCalc };
  });

  const doorShaker = build.shakerFronts.find((f) => f.id === 'doors');
  const customGeom = getCustomGeometryMetrics(cabinet);

  // --- Custom Angled-Wall (Tapered Depth) & 45° Diagonal Corner 3D Rendering ---
  if (customGeom.shape !== 'rectangular') {
    const bumper = specs.doorBumperGap ?? 2;
    const isDiag = customGeom.shape === 'diagonal_corner';
    const dL = customGeom.leftDepthMm;
    const dR = customGeom.rightDepthMm;
    const leg = customGeom.returnLegDepthMm;

    const slabPts: [number, number][] = isDiag
      ? [
          [0, 0],
          [W, 0],
          [W, leg],
          [leg, W],
          [0, W],
        ]
      : [
          [0, 0],
          [W, 0],
          [W, dR],
          [0, dL],
        ];

    const tkPts: [number, number][] = isDiag
      ? [
          [10, 10],
          [W - 10, 10],
          [W - 10, Math.max(60, leg - specs.toeKickDepth)],
          [Math.max(60, leg - specs.toeKickDepth), W - 10],
          [10, W - 10],
        ]
      : [
          [10, 10],
          [W - 10, 10],
          [W - 10, Math.max(60, dR - specs.toeKickDepth)],
          [10, Math.max(60, dL - specs.toeKickDepth)],
        ];

    const frontMidX = isDiag ? (leg + W) / 2 : W / 2;
    const frontMidZ = isDiag ? (leg + W) / 2 : (dL + dR) / 2;
    const frontRotY = isDiag ? Math.PI / 4 : Math.atan2(dL - dR, W);
    const doorCenterY =
      doorShaker ? boxBottomY + doorShaker.frontHeight / 2 + specs.revealGap / 2 : boxCenterY;

    return (
      <group
        position={[(worldXMm + leftFiller) * S, dragLiftY * S, worldZMm * S]}
        rotation={[0, rotationY, 0]}
        onPointerDown={handleGroupPointerDown}
      >
        {/* Recessed Toe-Kick */}
        {!isWall && (
          <PolygonSlab
            pointsXZ={tkPts}
            yBottomMm={0}
            thicknessMm={tkH}
            color={toeKickColor}
            selected={selectedPartId === `${cabinet.id}-tk-rails`}
            edgeColor={edgeTint}
            onClick={makeClick(`${cabinet.id}-tk-rails`, 'Angled Toe-Kick Base', W, tkH, T)}
          />
        )}

        {/* Bottom Deck & Top Deck (True Polygon) */}
        <PolygonSlab
          pointsXZ={slabPts}
          yBottomMm={boxBottomY}
          thicknessMm={T}
          color={plyColor}
          selected={selectedPartId === `${cabinet.id}-bottom`}
          edgeColor={edgeTint}
          onClick={makeClick(`${cabinet.id}-bottom`, 'Custom Angled Bottom Deck', W, customGeom.maxDepthMm, T)}
        />
        <PolygonSlab
          pointsXZ={slabPts}
          yBottomMm={boxBottomY + boxH - T + ex * 0.35}
          thicknessMm={T}
          color={plyColor}
          selected={selectedPartId === `${cabinet.id}-top`}
          edgeColor={edgeTint}
          onClick={makeClick(`${cabinet.id}-top`, 'Custom Angled Top Deck', W, customGeom.maxDepthMm, T)}
        />

        {/* Adjustable Interior Shelves */}
        {cabinet.shelfCount > 0 &&
          Array.from({ length: cabinet.shelfCount }).map((_, idx) => {
            const shelfY =
              boxBottomY + T + (build.interiorHeight / (cabinet.shelfCount + 1)) * (idx + 1);
            return (
              <PolygonSlab
                key={`cshelf-${idx}`}
                pointsXZ={slabPts.map(([x, z]) => [
                  Math.max(T + 2, Math.min(W - T - 2, x)),
                  Math.max(backT + 2, z - 25),
                ])}
                yBottomMm={shelfY}
                thicknessMm={T}
                color={plyColor}
                selected={selectedPartId === `${cabinet.id}-adjustable-shelves`}
                edgeColor={edgeTint}
                onClick={makeClick(
                  `${cabinet.id}-adjustable-shelves`,
                  'Custom Angled Shelf',
                  W,
                  customGeom.maxDepthMm,
                  T,
                )}
              />
            );
          })}

        {/* Rear Back Panel(s) */}
        <BoxPart
          id={`${cabinet.id}-back-full`}
          pos={[W / 2, boxCenterY, backT / 2]}
          size={[W, boxH, backT]}
          color={backColor}
          edgeColor={edgeTint}
          selected={selectedPartId === `${cabinet.id}-back-full`}
          onClick={makeClick(`${cabinet.id}-back-full`, 'Rear Back Panel', boxH, W, backT)}
        />
        {isDiag && (
          <BoxPart
            id={`${cabinet.id}-back-left`}
            pos={[backT / 2, boxCenterY, W / 2]}
            size={[backT, boxH, W]}
            color={backColor}
            edgeColor={edgeTint}
            selected={selectedPartId === `${cabinet.id}-back-full`}
            onClick={makeClick(`${cabinet.id}-back-full`, 'Corner Left Back Panel', boxH, W, backT)}
          />
        )}

        {/* Side Gables */}
        {isDiag ? (
          <>
            <BoxPart
              id={`${cabinet.id}-sides`}
              pos={[W - T / 2, boxCenterY, leg / 2]}
              size={[T, boxH, leg]}
              color={plyColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-sides`}
              onClick={makeClick(`${cabinet.id}-sides`, '45° Corner Right Return Side', boxH, leg, T)}
            />
            <BoxPart
              id={`${cabinet.id}-sides-frontleft`}
              pos={[leg / 2, boxCenterY, W - T / 2]}
              size={[leg, boxH, T]}
              color={plyColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-sides`}
              onClick={makeClick(`${cabinet.id}-sides`, '45° Corner Front-Left Return Side', boxH, leg, T)}
            />
          </>
        ) : (
          <>
            <BoxPart
              id={`${cabinet.id}-side-left`}
              pos={[T / 2 - ex, boxCenterY, dL / 2]}
              size={[T, boxH, dL]}
              color={plyColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-side-left`}
              onClick={makeClick(`${cabinet.id}-side-left`, 'Tapered Left Side', boxH, dL, T)}
            />
            <BoxPart
              id={`${cabinet.id}-side-right`}
              pos={[W - T / 2 + ex, boxCenterY, dR / 2]}
              size={[T, boxH, dR]}
              color={plyColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-side-right`}
              onClick={makeClick(`${cabinet.id}-side-right`, 'Tapered Right Side', boxH, dR, T)}
            />
          </>
        )}

        {/* Angled 5-Piece Shaker Door(s) aligned flush to the diagonal/tapered front face */}
        {!hideDoors && doorShaker && cabinet.doorConfig.count > 0 && (
          <group
            position={[frontMidX * S, 0, frontMidZ * S]}
            rotation={[0, frontRotY, 0]}
          >
            {cabinet.doorConfig.count === 1 ? (
              <ShakerPanel3D
                idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                centerX={0}
                centerY={doorCenterY}
                centerZ={specs.shakerThickness / 2 + bumper + ex * 1.4}
                width={doorShaker.frontWidth}
                height={doorShaker.frontHeight}
                thickness={specs.shakerThickness}
                stileWidth={doorShaker.stileWidth}
                railWidth={doorShaker.railWidth}
                panelThickness={specs.shakerPanelThickness}
                colorFrame={shakerFrameColor}
                colorPanel={shakerPanelColor}
                doorStyle={activeDoorStyle}
                woodMap={frontWoodMap}
                roughness={frontRoughness}
                selectedPartId={selectedPartId}
                onSelect={makeClick(
                  `${cabinet.id}-${doorShaker.id}-stiles`,
                  isDiag ? '45° Diagonal Shaker Door' : 'Angled Shaker Door',
                  doorShaker.frontHeight,
                  doorShaker.frontWidth,
                  specs.shakerThickness,
                )}
              />
            ) : (
              <>
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={-(doorShaker.frontWidth / 2 + specs.revealGap / 2)}
                  centerY={doorCenterY}
                  centerZ={specs.shakerThickness / 2 + bumper + ex * 1.4}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  doorStyle={activeDoorStyle}
                  woodMap={frontWoodMap}
                  roughness={frontRoughness}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    'Angled Shaker Door (Left)',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={doorShaker.frontWidth / 2 + specs.revealGap / 2}
                  centerY={doorCenterY}
                  centerZ={specs.shakerThickness / 2 + bumper + ex * 1.4}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  doorStyle={activeDoorStyle}
                  woodMap={frontWoodMap}
                  roughness={frontRoughness}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    'Angled Shaker Door (Right)',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
              </>
            )}
          </group>
        )}
      </group>
    );
  }

  return (
    <group
      position={[worldXMm * S, dragLiftY * S, worldZMm * S]}
      rotation={[0, rotationY, 0]}
      onPointerDown={handleGroupPointerDown}
    >
      <group position={[(footprintX / 2) * S, 0, (footprintZ / 2) * S]} rotation={[0, cabRotRad, 0]}>
      <group position={[-spanOffsetX * S, 0, 0]}>
        {/* Subtle Architectural Selection Outline + Front-Facing Direction Indicator on Floor */}
        {(selected || isColliding || isDragging || isSwapTarget) && (
          <group>
            <mesh
              position={[(rightFiller - leftFiller) / 2 * S, (baseElevationY - dragLiftY + 2) * S, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[(totalSpanW + 28) * S, (D + 28) * S]} />
              <meshBasicMaterial
                color={
                  isColliding
                    ? '#dc2626'
                    : isSwapTarget
                      ? '#d97706'
                      : isDragging
                        ? '#059669'
                        : '#18181b'
                }
                transparent
                opacity={isColliding || isDragging || isSwapTarget ? 0.3 : 0.1}
              />
            </mesh>
            {/* Front-Door Facing Indicator Bar (Shows door opening side clearly on islands & top view!) */}
            {!isWall && (
              <mesh position={[0, (baseElevationY - dragLiftY + 4) * S, (D / 2 + 42) * S]}>
                <boxGeometry args={[Math.min(260, W * 0.45) * S, 0.004, 0.028]} />
                <meshBasicMaterial
                  color={isDragging ? '#059669' : '#18181b'}
                  transparent
                  opacity={0.55}
                />
              </mesh>
            )}
          </group>
        )}

        {/* 3D Left Wall / Scribe Filler / Faux-Inset Vertical Stile */}
        {(() => {
          const bumper = specs.doorBumperGap ?? 2;
          const faux = Boolean(specs.fauxInsetMode);
          const fillerZ = hideDoors
            ? D / 2 - specs.shakerThickness / 2
            : faux
              ? D / 2 + bumper + specs.shakerThickness / 2
              : D / 2 + specs.shakerThickness / 2;
          const flushTrimColor = faux ? shakerFrameColor : fillerColor;
          const endForwardExt = faux ? specs.shakerThickness + bumper : specs.shakerThickness;
          const skinDepth = faux ? D + specs.shakerThickness + bumper : D;
          const skinZShift = faux ? (specs.shakerThickness + bumper) / 2 : 0;
          const railFrontZ = D / 2 + specs.shakerThickness / 2 + bumper + ex * 1.65;
          const spanCenterX = (rightFiller - leftFiller) / 2;
          const effectiveCrown = getCabinetEffectiveCrown(cabinet, specs);
          const crownStyle = effectiveCrown.style;
          const crownH = effectiveCrown.heightMm;
          const showCrown =
            !hideDoors &&
            !hasCabinetAbove &&
            effectiveCrown.enabled &&
            crownStyle !== 'none' &&
            crownH > 0;
          const crownTopY = boxBottomY + boxH + ex * 0.55;
          const crownSideDepth = D + specs.shakerThickness + bumper;

          return (
            <>
              {leftFiller > 0 && (
                <group>
                  <BoxPart
                    id={`${cabinet.id}-filler-left`}
                    pos={[-W / 2 - leftFiller / 2 - ex * 0.65, boxCenterY, fillerZ]}
                    size={[leftFiller, boxH, specs.shakerThickness]}
                    color={flushTrimColor}
                    edgeColor={edgeTint}
                    selected={selectedPartId === `${cabinet.id}-filler-left`}
                    onClick={makeClick(
                      `${cabinet.id}-filler-left`,
                      faux ? 'Left Flush Faux-Inset Stile / Scribe' : 'Left Wall/Scribe Filler',
                      boxH,
                      leftFiller,
                      specs.shakerThickness,
                    )}
                  />
                  {/* Recessed filler return cleat */}
                  <BoxPart
                    id={`${cabinet.id}-filler-left-return`}
                    pos={[-W / 2 - leftFiller / 2 - ex * 0.65, boxCenterY, D / 2 - 42]}
                    size={[Math.max(4, leftFiller - 2), boxH - 4, 65]}
                    color={plyColor}
                    edgeColor={edgeTint}
                    selected={selectedPartId === `${cabinet.id}-filler-left`}
                    onClick={makeClick(
                      `${cabinet.id}-filler-left`,
                      'Left Wall/Scribe Filler',
                      boxH,
                      leftFiller,
                      specs.shakerThickness,
                    )}
                  />
                  {!isWall && (
                    <BoxPart
                      id={`${cabinet.id}-filler-left-tk`}
                      pos={[-W / 2 - leftFiller / 2, tkH / 2, D / 2 - specs.toeKickDepth - T / 2]}
                      size={[leftFiller, tkH, T]}
                      color={toeKickColor}
                      selected={false}
                      onClick={makeClick(
                        `${cabinet.id}-filler-left`,
                        'Left Wall/Scribe Filler',
                        boxH,
                        leftFiller,
                        specs.shakerThickness,
                      )}
                    />
                  )}
                </group>
              )}

              {rightFiller > 0 && (
                <group>
                  <BoxPart
                    id={`${cabinet.id}-filler-right`}
                    pos={[W / 2 + rightFiller / 2 + ex * 0.65, boxCenterY, fillerZ]}
                    size={[rightFiller, boxH, specs.shakerThickness]}
                    color={flushTrimColor}
                    edgeColor={edgeTint}
                    selected={selectedPartId === `${cabinet.id}-filler-right`}
                    onClick={makeClick(
                      `${cabinet.id}-filler-right`,
                      faux ? 'Right Flush Faux-Inset Stile / Scribe' : 'Right Wall/Scribe Filler',
                      boxH,
                      rightFiller,
                      specs.shakerThickness,
                    )}
                  />
                  <BoxPart
                    id={`${cabinet.id}-filler-right-return`}
                    pos={[W / 2 + rightFiller / 2 + ex * 0.65, boxCenterY, D / 2 - 42]}
                    size={[Math.max(4, rightFiller - 2), boxH - 4, 65]}
                    color={plyColor}
                    edgeColor={edgeTint}
                    selected={selectedPartId === `${cabinet.id}-filler-right`}
                    onClick={makeClick(
                      `${cabinet.id}-filler-right`,
                      'Right Wall/Scribe Filler',
                      boxH,
                      rightFiller,
                      specs.shakerThickness,
                    )}
                  />
                  {!isWall && (
                    <BoxPart
                      id={`${cabinet.id}-filler-right-tk`}
                      pos={[W / 2 + rightFiller / 2, tkH / 2, D / 2 - specs.toeKickDepth - T / 2]}
                      size={[rightFiller, tkH, T]}
                      color={toeKickColor}
                      selected={false}
                      onClick={makeClick(
                        `${cabinet.id}-filler-right`,
                        'Right Wall/Scribe Filler',
                        boxH,
                        rightFiller,
                        specs.shakerThickness,
                      )}
                    />
                  )}
                </group>
              )}

              {/* Real-World 3D Architectural Crown Molding (Top of Upper & Tall Cabinets Only!) */}
              {showCrown && (() => {
                const riserH =
                  crownStyle === 'shaker_fascia'
                    ? crownH
                    : Math.min(48, Math.max(24, crownH * 0.34));
                const moldingH = Math.max(24, crownH - riserH);
                const proj =
                  crownStyle === 'traditional_stepped'
                    ? 66
                    : crownStyle === 'modern_cove'
                      ? 46
                      : 14;
                const crownLeftX = -W / 2 - leftFiller;
                const crownRightX = W / 2 + rightFiller;

                return (
                  <group>
                    {/* Flush Starter Riser / Ceiling Fascia (Clears Door Swing!) */}
                    <BoxPart
                      id={`${cabinet.id}-crown-riser`}
                      pos={[spanCenterX, crownTopY + riserH / 2, railFrontZ]}
                      size={[totalSpanW, riserH, specs.shakerThickness]}
                      color={shakerFrameColor}
                      map={frontWoodMap}
                      roughness={frontRoughness}
                      edgeColor={edgeTint}
                      selected={selectedPartId === `${cabinet.id}-crown-riser`}
                      onClick={makeClick(
                        `${cabinet.id}-crown-riser`,
                        crownStyle === 'shaker_fascia'
                          ? 'Shaker Ceiling Fascia / Riser'
                          : 'Crown Starter Riser Cleat',
                        totalSpanW,
                        riserH,
                        specs.shakerThickness,
                      )}
                    />
                    {/* Side Return Risers (ONLY on exposed ends without a flush neighbor!) */}
                    {!hasLeftNeighbor && (
                      <BoxPart
                        id={`${cabinet.id}-crown-riser-side-l`}
                        pos={[crownLeftX + specs.shakerThickness / 2, crownTopY + riserH / 2, (specs.shakerThickness + bumper) / 2]}
                        size={[specs.shakerThickness, riserH, crownSideDepth]}
                        color={shakerFrameColor}
                        map={frontWoodMap}
                        roughness={frontRoughness}
                        edgeColor={edgeTint}
                        selected={selectedPartId === `${cabinet.id}-crown-riser`}
                        onClick={makeClick(`${cabinet.id}-crown-riser`, 'Crown Side Return (L)', crownSideDepth, riserH, specs.shakerThickness)}
                      />
                    )}
                    {!hasRightNeighbor && (
                      <BoxPart
                        id={`${cabinet.id}-crown-riser-side-r`}
                        pos={[crownRightX - specs.shakerThickness / 2, crownTopY + riserH / 2, (specs.shakerThickness + bumper) / 2]}
                        size={[specs.shakerThickness, riserH, crownSideDepth]}
                        color={shakerFrameColor}
                        map={frontWoodMap}
                        roughness={frontRoughness}
                        edgeColor={edgeTint}
                        selected={selectedPartId === `${cabinet.id}-crown-riser`}
                        onClick={makeClick(`${cabinet.id}-crown-riser`, 'Crown Side Return (R)', crownSideDepth, riserH, specs.shakerThickness)}
                      />
                    )}

                    {/* Shaker Fascia Subtle Architectural Top Cap */}
                    {crownStyle === 'shaker_fascia' && (
                      <BoxPart
                        id={`${cabinet.id}-crown-cap`}
                        pos={[spanCenterX, crownTopY + crownH - 9, railFrontZ + proj / 2]}
                        size={[
                          totalSpanW + (hasLeftNeighbor ? 0 : 3) + (hasRightNeighbor ? 0 : 3),
                          18,
                          specs.shakerThickness + proj,
                        ]}
                        color={shakerFrameColor}
                        map={frontWoodMap}
                        roughness={frontRoughness}
                        edgeColor={edgeTint}
                        selected={selectedPartId === `${cabinet.id}-crown-riser`}
                        onClick={makeClick(`${cabinet.id}-crown-riser`, 'Shaker Crown Cap Molding', totalSpanW, 18, specs.shakerThickness + proj)}
                      />
                    )}

                    {/* Modern Cove & Traditional 3-Piece Stepped Angled Crown Profiles */}
                    {(crownStyle === 'modern_cove' || crownStyle === 'traditional_stepped') && (
                      <>
                        {/* Lower Step / Cove Bed Molding */}
                        <BoxPart
                          id={`${cabinet.id}-crown-bed`}
                          pos={[
                            spanCenterX + (hasLeftNeighbor ? proj * 0.1 : 0) - (hasRightNeighbor ? proj * 0.1 : 0),
                            crownTopY + riserH + moldingH * 0.28,
                            railFrontZ + proj * 0.35,
                          ]}
                          size={[
                            totalSpanW + (hasLeftNeighbor ? 0 : proj * 0.2) + (hasRightNeighbor ? 0 : proj * 0.2),
                            moldingH * 0.56,
                            specs.shakerThickness + proj * 0.55,
                          ]}
                          color={shakerFrameColor}
                          map={frontWoodMap}
                          roughness={frontRoughness}
                          edgeColor={edgeTint}
                          selected={selectedPartId === `${cabinet.id}-crown-riser`}
                          onClick={makeClick(`${cabinet.id}-crown-riser`, 'Crown Cove Molding', totalSpanW, crownH, proj)}
                        />
                        {/* Upper Projecting Architectural Crown Cap */}
                        <BoxPart
                          id={`${cabinet.id}-crown-upper`}
                          pos={[
                            spanCenterX + (hasLeftNeighbor ? proj * 0.21 : 0) - (hasRightNeighbor ? proj * 0.21 : 0),
                            crownTopY + riserH + moldingH * 0.78,
                            railFrontZ + proj * 0.62,
                          ]}
                          size={[
                            totalSpanW + (hasLeftNeighbor ? 0 : proj * 0.42) + (hasRightNeighbor ? 0 : proj * 0.42),
                            moldingH * 0.44,
                            specs.shakerThickness + proj * 0.75,
                          ]}
                          color={shakerFrameColor}
                          map={frontWoodMap}
                          roughness={frontRoughness}
                          edgeColor={edgeTint}
                          selected={selectedPartId === `${cabinet.id}-crown-riser`}
                          onClick={makeClick(`${cabinet.id}-crown-riser`, 'Crown Top Cap', totalSpanW, crownH, proj)}
                        />
                        {/* Mitered Left & Right Side Crown Returns (ONLY on exposed ends!) */}
                        {!hasLeftNeighbor && (
                          <BoxPart
                            id={`${cabinet.id}-crown-ret-l`}
                            pos={[crownLeftX - proj * 0.22, crownTopY + riserH + moldingH / 2, (specs.shakerThickness + bumper + proj * 0.5) / 2]}
                            size={[proj * 0.65, moldingH, crownSideDepth + proj * 0.6]}
                            color={shakerFrameColor}
                            map={frontWoodMap}
                            roughness={frontRoughness}
                            edgeColor={edgeTint}
                            selected={selectedPartId === `${cabinet.id}-crown-riser`}
                            onClick={makeClick(`${cabinet.id}-crown-riser`, 'Crown Return (L)', crownSideDepth, moldingH, proj)}
                          />
                        )}
                        {!hasRightNeighbor && (
                          <BoxPart
                            id={`${cabinet.id}-crown-ret-r`}
                            pos={[crownRightX + proj * 0.22, crownTopY + riserH + moldingH / 2, (specs.shakerThickness + bumper + proj * 0.5) / 2]}
                            size={[proj * 0.65, moldingH, crownSideDepth + proj * 0.6]}
                            color={shakerFrameColor}
                            map={frontWoodMap}
                            roughness={frontRoughness}
                            edgeColor={edgeTint}
                            selected={selectedPartId === `${cabinet.id}-crown-riser`}
                            onClick={makeClick(`${cabinet.id}-crown-riser`, 'Crown Return (R)', crownSideDepth, moldingH, proj)}
                          />
                        )}
                      </>
                    )}
                  </group>
                );
              })()}

              {/* Optional Under-Cabinet Light Rail (ONLY when explicitly toggled ON — never floating on bare doors!) */}
              {!hideDoors && isWall && Boolean(specs.showUnderCabLightRail) && (
                <BoxPart
                  id={`${cabinet.id}-under-cab-light-rail`}
                  pos={[spanCenterX, boxBottomY - 14, D / 2 - 4]}
                  size={[totalSpanW, 28, specs.shakerThickness]}
                  color={shakerFrameColor}
                  map={frontWoodMap}
                  roughness={frontRoughness}
                  edgeColor={edgeTint}
                  selected={selectedPartId === `${cabinet.id}-under-cab-light-rail`}
                  onClick={makeClick(
                    `${cabinet.id}-under-cab-light-rail`,
                    'Under-Cabinet Light Rail',
                    totalSpanW,
                    28,
                    specs.shakerThickness,
                  )}
                />
              )}

              {/* 3D Applied Decorative Shaker End Panels & 1/4" Veneer Skins (ONLY when NO filler/scribe occupies that side!) */}
              {leftFiller === 0 && cabinet.leftEndTreatment === 'applied_shaker_panel' && (
                <group
                  position={[
                    (-W / 2 - specs.shakerThickness / 2 - ex * 1.35) * S,
                    0,
                    (endForwardExt / 2) * S,
                  ]}
                  rotation={[0, -Math.PI / 2, 0]}
                >
                  <ShakerPanel3D
                    idPrefix={`${cabinet.id}-end-shaker-left-stiles`}
                    centerX={0}
                    centerY={boxCenterY}
                    centerZ={0}
                    width={D + endForwardExt}
                    height={boxH}
                    thickness={specs.shakerThickness}
                    stileWidth={specs.shakerStileWidth}
                    railWidth={specs.shakerRailWidth}
                    panelThickness={specs.shakerPanelThickness}
                    colorFrame={shakerFrameColor}
                    colorPanel={shakerPanelColor}
                    selectedPartId={selectedPartId}
                    onSelect={makeClick(
                      `${cabinet.id}-end-shaker-left-stiles`,
                      'Left Decorative Shaker End Panel',
                      boxH,
                      D + endForwardExt,
                      specs.shakerThickness,
                    )}
                  />
                </group>
              )}
              {leftFiller === 0 && cabinet.leftEndTreatment === 'veneer_skin' && (
                <BoxPart
                  id={`${cabinet.id}-end-skin-left`}
                  pos={[
                    -W / 2 - specs.shakerPanelThickness / 2 - ex * 1.25,
                    boxCenterY,
                    skinZShift,
                  ]}
                  size={[specs.shakerPanelThickness, boxH, skinDepth]}
                  color={shakerPanelColor}
                  edgeColor={edgeTint}
                  selected={selectedPartId === `${cabinet.id}-end-skin-left`}
                  onClick={makeClick(
                    `${cabinet.id}-end-skin-left`,
                    'Left 1/4" Finished Veneer Skin',
                    boxH,
                    skinDepth,
                    specs.shakerPanelThickness,
                  )}
                />
              )}
              {rightFiller === 0 && cabinet.rightEndTreatment === 'applied_shaker_panel' && (
                <group
                  position={[
                    (W / 2 + specs.shakerThickness / 2 + ex * 1.35) * S,
                    0,
                    (endForwardExt / 2) * S,
                  ]}
                  rotation={[0, Math.PI / 2, 0]}
                >
                  <ShakerPanel3D
                    idPrefix={`${cabinet.id}-end-shaker-right-stiles`}
                    centerX={0}
                    centerY={boxCenterY}
                    centerZ={0}
                    width={D + endForwardExt}
                    height={boxH}
                    thickness={specs.shakerThickness}
                    stileWidth={specs.shakerStileWidth}
                    railWidth={specs.shakerRailWidth}
                    panelThickness={specs.shakerPanelThickness}
                    colorFrame={shakerFrameColor}
                    colorPanel={shakerPanelColor}
                    selectedPartId={selectedPartId}
                    onSelect={makeClick(
                      `${cabinet.id}-end-shaker-right-stiles`,
                      'Right Decorative Shaker End Panel',
                      boxH,
                      D + endForwardExt,
                      specs.shakerThickness,
                    )}
                  />
                </group>
              )}
              {rightFiller === 0 && cabinet.rightEndTreatment === 'veneer_skin' && (
                <BoxPart
                  id={`${cabinet.id}-end-skin-right`}
                  pos={[
                    W / 2 + specs.shakerPanelThickness / 2 + ex * 1.25,
                    boxCenterY,
                    skinZShift,
                  ]}
                  size={[specs.shakerPanelThickness, boxH, skinDepth]}
                  color={shakerPanelColor}
                  edgeColor={edgeTint}
                  selected={selectedPartId === `${cabinet.id}-end-skin-right`}
                  onClick={makeClick(
                    `${cabinet.id}-end-skin-right`,
                    'Right 1/4" Finished Veneer Skin',
                    boxH,
                    skinDepth,
                    specs.shakerPanelThickness,
                  )}
                />
              )}

              {/* 3D Applied Decorative Island Back Panel (3/4" Shaker Wainscot Back OR 1/4" Veneer Skin) */}
              {cabinet.backPanelTreatment === 'applied_shaker_panel' && (
                <group
                  position={[
                    spanCenterX * S,
                    0,
                    (-D / 2 - specs.shakerThickness / 2 - ex * 1.3) * S,
                  ]}
                  rotation={[0, Math.PI, 0]}
                >
                  <ShakerPanel3D
                    idPrefix={`${cabinet.id}-back-shaker-panel-stiles`}
                    centerX={0}
                    centerY={boxCenterY}
                    centerZ={0}
                    width={totalSpanW}
                    height={boxH}
                    thickness={specs.shakerThickness}
                    stileWidth={specs.shakerStileWidth}
                    railWidth={specs.shakerRailWidth}
                    panelThickness={specs.shakerPanelThickness}
                    colorFrame={shakerFrameColor}
                    colorPanel={shakerPanelColor}
                    doorStyle={activeDoorStyle}
                    woodMap={frontWoodMap}
                    roughness={frontRoughness}
                    selectedPartId={selectedPartId}
                    onSelect={makeClick(
                      `${cabinet.id}-back-shaker-panel-stiles`,
                      'Decorative Shaker Island Back Panel',
                      boxH,
                      totalSpanW,
                      specs.shakerThickness,
                    )}
                  />
                </group>
              )}
              {cabinet.backPanelTreatment === 'veneer_skin' && (
                <BoxPart
                  id={`${cabinet.id}-back-veneer-skin`}
                  pos={[
                    spanCenterX,
                    boxCenterY,
                    -D / 2 - specs.shakerPanelThickness / 2 - ex * 1.25,
                  ]}
                  size={[totalSpanW, boxH, specs.shakerPanelThickness]}
                  color={shakerPanelColor}
                  map={frontWoodMap}
                  roughness={frontRoughness}
                  edgeColor={edgeTint}
                  selected={selectedPartId === `${cabinet.id}-back-veneer-skin`}
                  onClick={makeClick(
                    `${cabinet.id}-back-veneer-skin`,
                    '1/4" Finished Veneer Island Back Skin',
                    boxH,
                    totalSpanW,
                    specs.shakerPanelThickness,
                  )}
                />
              )}
            </>
          );
        })()}

      {/* Toe-Kick Base: Separate Side-Aligned Ladder (Default) vs Hafele AXILO Leveling Feet vs Integrated Notched */}
      {!isWall && specs.toeKickStyle === 'axilo_legs' ? (() => {
        const legCols = W >= 900 ? [-W / 2 + 42, 0, W / 2 - 42] : [-W / 2 + 42, W / 2 - 42];
        const frontLegZ = D / 2 - specs.toeKickDepth - 24;
        const rearLegZ = -D / 2 + 48;
        const legY = tkH / 2 - ex * 0.45;
        return (
          <group>
            {legCols.map((lx, idx) => (
              <group key={`axilo-col-${idx}`}>
                <mesh
                  geometry={UNIT_CYLINDER_GEO}
                  position={[lx * S, legY * S, frontLegZ * S]}
                  scale={[16 * S, tkH * S, 16 * S]}
                  material={getCachedStandardMaterial({ color: '#27272a', roughness: 0.6 })}
                  onClick={makeClick(`${cabinet.id}-tk-fascia`, 'Hafele AXILO Leveling Foot (Front)', tkH, 32, 32)}
                />
                <mesh
                  geometry={UNIT_CYLINDER_GEO}
                  position={[lx * S, legY * S, rearLegZ * S]}
                  scale={[16 * S, tkH * S, 16 * S]}
                  material={getCachedStandardMaterial({ color: '#27272a', roughness: 0.6 })}
                  onClick={makeClick(`${cabinet.id}-tk-fascia`, 'Hafele AXILO Leveling Foot (Rear)', tkH, 32, 32)}
                />
              </group>
            ))}
            <BoxPart
              id={`${cabinet.id}-tk-fascia`}
              pos={[0, tkH / 2 + 1.5 - ex * 0.45, D / 2 - specs.toeKickDepth - T / 2 + ex * 0.5]}
              size={[W - 2, Math.max(40, tkH - 3), T]}
              color={toeKickColor}
              selected={selectedPartId === `${cabinet.id}-tk-fascia`}
              onClick={makeClick(`${cabinet.id}-tk-fascia`, 'Clip-On AXILO Toe-Kick Fascia', W, Math.max(40, tkH - 3), T)}
            />
          </group>
        );
      })() : !isWall && specs.toeKickStyle === 'separate_ladder' ? (() => {
        const ladderD = Math.max(100, D - specs.toeKickDepth);
        const frontRailZ = D / 2 - specs.toeKickDepth - T / 2;
        const rearRailZ = -D / 2 + T / 2;
        const sleeperLen = Math.max(50, ladderD - 2 * T);
        const sleeperCenterZ = (frontRailZ + rearRailZ) / 2;
        const sleeperCount = Math.max(2, Math.ceil(W / 450) + 1);
        // Outer sleepers sit FLUSH directly under Left & Right 768mm cabinet sides!
        const sleeperXs: number[] = Array.from({ length: sleeperCount }, (_, i) =>
          sleeperCount === 1
            ? 0
            : -W / 2 + T / 2 + ((W - T) * i) / (sleeperCount - 1),
        );
        const ladderY = tkH / 2 - ex * 0.55;
        return (
          <group>
            <BoxPart
              id={`${cabinet.id}-tk-rails`}
              pos={[0, ladderY, frontRailZ]}
              size={[W - 1, tkH, T]}
              color={toeKickColor}
              selected={selectedPartId === `${cabinet.id}-tk-rails`}
              onClick={makeClick(`${cabinet.id}-tk-rails`, 'Separate Toe-Kick Ladder Front Rail', W, tkH, T)}
            />
            <BoxPart
              id={`${cabinet.id}-tk-rails-r`}
              pos={[0, ladderY, rearRailZ]}
              size={[W - 1, tkH, T]}
              color={toeKickColor}
              selected={selectedPartId === `${cabinet.id}-tk-rails`}
              onClick={makeClick(`${cabinet.id}-tk-rails`, 'Separate Toe-Kick Ladder Rear Rail', W, tkH, T)}
            />
            {sleeperXs.map((sx, idx) => (
              <BoxPart
                key={`tk-sleeper-${idx}`}
                id={`${cabinet.id}-tk-sleepers-${idx}`}
                pos={[sx, ladderY, sleeperCenterZ]}
                size={[T, tkH, sleeperLen]}
                color={plyColor}
                selected={selectedPartId === `${cabinet.id}-tk-sleepers`}
                onClick={makeClick(
                  `${cabinet.id}-tk-sleepers`,
                  idx === 0 || idx === sleeperXs.length - 1
                    ? 'Toe-Kick Cross Sleeper (Aligned Under Side)'
                    : 'Toe-Kick Center Cross Sleeper',
                  sleeperLen,
                  tkH,
                  T,
                )}
              />
            ))}
          </group>
        );
      })() : !isWall ? (
        <BoxPart
          id={`${cabinet.id}-tk-rails`}
          pos={[0, tkH / 2 - ex * 0.4, D / 2 - specs.toeKickDepth - T / 2]}
          size={[openingW, tkH, T]}
          color={toeKickColor}
          selected={selectedPartId === `${cabinet.id}-tk-rails`}
          onClick={makeClick(`${cabinet.id}-tk-rails`, 'Integrated Toe-Kick Board', openingW, tkH, T)}
        />
      ) : null}

      {/* Left Carcass Side */}
      <BoxPart
        id={`${cabinet.id}-sides`}
        pos={[-W / 2 + T / 2 - ex, sideRenderCenterY, 0]}
        size={[T, sideRenderH, D]}
        color={plyColor}
        selected={selectedPartId === `${cabinet.id}-sides`}
        onClick={makeClick(`${cabinet.id}-sides`, 'Carcass Left Side', sideRenderH, D, T)}
      />

      {/* Right Carcass Side */}
      <BoxPart
        id={`${cabinet.id}-sides-r`}
        pos={[W / 2 - T / 2 + ex, sideRenderCenterY, 0]}
        size={[T, sideRenderH, D]}
        color={plyColor}
        selected={selectedPartId === `${cabinet.id}-sides`}
        onClick={makeClick(`${cabinet.id}-sides`, 'Carcass Right Side', sideRenderH, D, T)}
      />

      {/* Bottom Deck (Captured between full-height sides by default, or full width under sides) */}
      <BoxPart
        id={`${cabinet.id}-bottom`}
        pos={[0, boxBottomY + T / 2 - ex * 0.15, 0]}
        size={[bottomRenderW, T, D]}
        color={cabinet.type === 'island_feeding_niche' ? nicheLinerColor : plyColor}
        selected={selectedPartId === `${cabinet.id}-bottom`}
        onClick={makeClick(`${cabinet.id}-bottom`, 'Carcass Bottom Deck', bottomRenderW, D, T)}
      />

      {/* Top Deck OR Front/Rear Top Stretchers */}
      {usesFullTop ? (
        <BoxPart
          id={`${cabinet.id}-top`}
          pos={[0, boxBottomY + boxH - T / 2 + ex * 0.4, 0]}
          size={[openingW, T, D]}
          color={plyColor}
          selected={selectedPartId === `${cabinet.id}-top`}
          onClick={makeClick(`${cabinet.id}-top`, 'Carcass Top Deck', openingW, D, T)}
        />
      ) : (
        <>
          <BoxPart
            id={`${cabinet.id}-top-stretchers`}
            pos={[
              0,
              boxBottomY + boxH - T / 2 + ex * 0.4,
              D / 2 - specs.topStretcherWidth / 2,
            ]}
            size={[openingW, T, specs.topStretcherWidth]}
            color={plyColor}
            selected={selectedPartId === `${cabinet.id}-top-stretchers`}
            onClick={makeClick(
              `${cabinet.id}-top-stretchers`,
              'Front Top Stretcher',
              openingW,
              specs.topStretcherWidth,
              T,
            )}
          />
          <BoxPart
            id={`${cabinet.id}-top-stretchers-r`}
            pos={[
              0,
              boxBottomY + boxH - T / 2 + ex * 0.4,
              -D / 2 + backRecess + backNailerInset + backT + specs.topStretcherWidth / 2,
            ]}
            size={[openingW, T, specs.topStretcherWidth]}
            color={plyColor}
            selected={selectedPartId === `${cabinet.id}-top-stretchers`}
            onClick={makeClick(
              `${cabinet.id}-top-stretchers`,
              'Rear Top Stretcher',
              openingW,
              specs.topStretcherWidth,
              T,
            )}
          />
        </>
      )}

      {/* Back Panel (1/4" Grooved Back + 3/4" Inset Rear Nailers OR Full 3/4" Inset Back) */}
      {cabinet.type === 'appliance_cabinet' && cabinet.applianceConfig?.ventilatedBack ? (
        <>
          <BoxPart
            id={`${cabinet.id}-back-lower`}
            pos={[
              0,
              boxBottomY + T + cabinet.applianceConfig.cutoutElevationFromBottom / 2,
              -D / 2 + backRecess + backNailerInset + backT / 2 - ex * 0.75,
            ]}
            size={[openingW, Math.max(40, cabinet.applianceConfig.cutoutElevationFromBottom - T), backT]}
            color={backColor}
            selected={selectedPartId === `${cabinet.id}-back-lower`}
            onClick={makeClick(`${cabinet.id}-back-lower`, 'Lower Inset Back', cabinet.applianceConfig.cutoutElevationFromBottom, openingW, backT)}
          />
          {cabinet.height > 1100 && (
            <BoxPart
              id={`${cabinet.id}-back-upper`}
              pos={[
                0,
                boxBottomY +
                  boxH -
                  T -
                  Math.max(
                    40,
                    build.interiorHeight -
                      cabinet.applianceConfig.cutoutElevationFromBottom -
                      cabinet.applianceConfig.cutoutHeight,
                  ) /
                    2,
                -D / 2 + backRecess + backNailerInset + backT / 2 - ex * 0.75,
              ]}
              size={[
                openingW,
                Math.max(
                  40,
                  build.interiorHeight -
                    cabinet.applianceConfig.cutoutElevationFromBottom -
                    cabinet.applianceConfig.cutoutHeight,
                ),
                backT,
              ]}
              color={backColor}
              selected={selectedPartId === `${cabinet.id}-back-upper`}
              onClick={makeClick(`${cabinet.id}-back-upper`, 'Upper Inset Back', 400, openingW, backT)}
            />
          )}
        </>
      ) : (
        <BoxPart
          id={specs.backStyle === 'full_inset' ? `${cabinet.id}-back-full` : `${cabinet.id}-back-thin`}
          pos={[0, boxCenterY, -D / 2 + backRecess + backNailerInset + backT / 2 - ex * 0.75]}
          size={[
            specs.backStyle === 'captured_nailers'
              ? openingW + (backGrooveD > 0 ? Math.max(0, 2 * backGrooveD - 1) : 0)
              : openingW,
            specs.backStyle === 'captured_nailers'
              ? build.interiorHeight + (backGrooveD > 0 ? Math.max(0, 2 * backGrooveD - 1) : 0)
              : build.interiorHeight,
            backT,
          ]}
          color={cabinet.type === 'island_feeding_niche' ? nicheLinerColor : backColor}
          selected={
            selectedPartId === `${cabinet.id}-back-full` ||
            selectedPartId === `${cabinet.id}-back-thin`
          }
          onClick={makeClick(
            specs.backStyle === 'full_inset' ? `${cabinet.id}-back-full` : `${cabinet.id}-back-thin`,
            specs.backStyle === 'captured_nailers' ? '1/4" Grooved Back Panel' : 'Full 3/4" Inset Back Panel',
            build.interiorHeight,
            openingW,
            backT,
          )}
        />
      )}

      {/* 3/4" Inset Rear Nailer Strips (Top & Bottom — seated behind 1/4" grooved back inside 3/4" rear inset!) */}
      {specs.backStyle === 'captured_nailers' && (
        <>
          <BoxPart
            id={`${cabinet.id}-rear-nailers-top`}
            pos={[
              0,
              boxBottomY + boxH - T - specs.nailerStripWidth / 2,
              -D / 2 + backRecess + T / 2 - ex * 1.15,
            ]}
            size={[openingW, specs.nailerStripWidth, T]}
            color={plyColor}
            selected={selectedPartId === `${cabinet.id}-rear-nailers`}
            onClick={makeClick(`${cabinet.id}-rear-nailers`, 'Top 3/4" Inset Rear Nailer', openingW, specs.nailerStripWidth, T)}
          />
          <BoxPart
            id={`${cabinet.id}-rear-nailers-bot`}
            pos={[
              0,
              boxBottomY + T + specs.nailerStripWidth / 2,
              -D / 2 + backRecess + T / 2 - ex * 1.15,
            ]}
            size={[openingW, specs.nailerStripWidth, T]}
            color={plyColor}
            selected={selectedPartId === `${cabinet.id}-rear-nailers`}
            onClick={makeClick(`${cabinet.id}-rear-nailers`, 'Bottom 3/4" Inset Rear Nailer', openingW, specs.nailerStripWidth, T)}
          />
        </>
      )}

      {/* Appliance Cabinet Reinforced Shelf, Cutout Header & Built-In Microwave Drawer 3D */}
      {cabinet.type === 'appliance_cabinet' && cabinet.applianceConfig && (() => {
        const appCfg = cabinet.applianceConfig;
        const isBaseMwDrawer =
          appCfg.applianceCategory === 'microwave_drawer' || cabinet.height <= 1100;
        const shelfCenterY = isBaseMwDrawer
          ? boxBottomY + appCfg.cutoutElevationFromBottom + T / 2
          : boxBottomY + T + appCfg.cutoutElevationFromBottom;
        const mwBodyCenterY = isBaseMwDrawer
          ? boxBottomY +
            appCfg.cutoutElevationFromBottom +
            T +
            Math.max(180, boxH - appCfg.cutoutElevationFromBottom - T) / 2
          : boxBottomY +
            T +
            appCfg.cutoutElevationFromBottom +
            T / 2 +
            appCfg.cutoutHeight / 2;
        const mwRenderH = isBaseMwDrawer
          ? Math.max(200, Math.min(appCfg.cutoutHeight, boxH - appCfg.cutoutElevationFromBottom - T - 6))
          : appCfg.cutoutHeight - 8;
        const mwFrontZ = D / 2 + specs.shakerThickness / 2 + (specs.doorBumperGap ?? 2) + ex * 1.65;
        const finishCol =
          appCfg.applianceFinish === 'matte_black'
            ? '#27272a'
            : appCfg.applianceFinish === 'black_stainless'
              ? '#3f3f46'
              : '#cbd5e1';
        const mwMetal = clayMode ? 0.05 : 0.72;
        const mwRough = clayMode ? 0.75 : 0.28;

        return (
          <>
            {/* Reinforced 3/4" Load-Bearing Support Shelf */}
            <BoxPart
              id={`${cabinet.id}-appliance-shelf`}
              pos={[0, shelfCenterY, backT / 2]}
              size={[openingW, T, build.interiorDepth]}
              color={plyColor}
              selected={selectedPartId === `${cabinet.id}-appliance-shelf`}
              onClick={makeClick(`${cabinet.id}-appliance-shelf`, 'Reinforced Support Shelf', openingW, build.interiorDepth, T)}
            />
            {/* Top Divider Shelf (for tall oven/coffee towers; base microwave drawers sit directly under top stretchers & countertop) */}
            {!isBaseMwDrawer && (
              <BoxPart
                id={`${cabinet.id}-appliance-header-shelf`}
                pos={[
                  0,
                  boxBottomY +
                    T +
                    appCfg.cutoutElevationFromBottom +
                    appCfg.cutoutHeight +
                    T,
                  backT / 2,
                ]}
                size={[openingW, T, build.interiorDepth]}
                color={plyColor}
                selected={selectedPartId === `${cabinet.id}-appliance-header-shelf`}
                onClick={makeClick(`${cabinet.id}-appliance-header-shelf`, 'Appliance Cutout Top Divider', openingW, build.interiorDepth, T)}
              />
            )}

            {/* Appliance Face: Concealed Panel-Ready OR Realistic Built-In Microwave Drawer OR Oven/Coffee Body */}
            {!hideDoors && appCfg.panelReady ? (
              <ShakerPanel3D
                idPrefix={`${cabinet.id}-appliance-cutout-panel-stiles`}
                centerX={0}
                centerY={mwBodyCenterY}
                centerZ={D / 2 + specs.shakerThickness / 2 + (specs.doorBumperGap ?? 2) + ex * 1.9}
                width={W - specs.revealGap}
                height={appCfg.cutoutHeight + T - specs.revealGap}
                thickness={specs.shakerThickness}
                stileWidth={specs.shakerStileWidth}
                railWidth={specs.shakerRailWidth}
                panelThickness={specs.shakerPanelThickness}
                colorFrame={shakerFrameColor}
                colorPanel={shakerPanelColor}
                doorStyle={activeDoorStyle}
                woodMap={frontWoodMap}
                roughness={frontRoughness}
                selectedPartId={selectedPartId}
                onSelect={makeClick(
                  `${cabinet.id}-appliance-cutout-panel-stiles`,
                  `${appCfg.applianceName} — Concealed Panel`,
                  appCfg.cutoutHeight + T - specs.revealGap,
                  W - specs.revealGap,
                  specs.shakerThickness,
                )}
              />
            ) : isBaseMwDrawer ? (() => {
              const handleSelectMw = handleCabinetOnlyClick;
              return (
              <group>
                {/* Recessed Microwave Drawer Chassis Inside Carcass */}
                <BoxPart
                  id={`${cabinet.id}-mw-chassis`}
                  pos={[0, mwBodyCenterY, 10]}
                  size={[Math.min(openingW - 8, appCfg.cutoutWidth), mwRenderH - 6, build.interiorDepth - 36]}
                  color={clayMode ? '#d4d4d8' : '#27272a'}
                  roughness={0.55}
                  selected={false}
                  onClick={handleSelectMw}
                />
                {/* Flush Built-In Stainless / Black-Glass Microwave Drawer Front */}
                {!hideDoors && (
                  <>
                    <BoxPart
                      id={`${cabinet.id}-mw-face`}
                      pos={[0, mwBodyCenterY, mwFrontZ]}
                      size={[W - specs.revealGap, mwRenderH, specs.shakerThickness]}
                      color={clayMode ? '#e4e4e7' : finishCol}
                      roughness={mwRough}
                      metalness={mwMetal}
                      edgeColor="#52525b"
                      selected={false}
                      onClick={handleSelectMw}
                    />
                    {/* Top Touch-Control Glass Bezel Strip */}
                    <BoxPart
                      id={`${cabinet.id}-mw-controls`}
                      pos={[0, mwBodyCenterY + mwRenderH / 2 - 34, mwFrontZ + specs.shakerThickness / 2 + 2]}
                      size={[W - 28, 48, 4]}
                      color={clayMode ? '#a1a1aa' : '#18181b'}
                      roughness={0.22}
                      metalness={0.25}
                      edgeColor={null}
                      selected={false}
                      onClick={handleSelectMw}
                    />
                    {/* Subtle Digital Clock / Status Accent */}
                    <BoxPart
                      id={`${cabinet.id}-mw-clock`}
                      pos={[0, mwBodyCenterY + mwRenderH / 2 - 34, mwFrontZ + specs.shakerThickness / 2 + 4.5]}
                      size={[76, 14, 1.5]}
                      color={clayMode ? '#d4d4d8' : '#38bdf8'}
                      roughness={0.2}
                      edgeColor={null}
                      selected={false}
                      onClick={handleSelectMw}
                    />
                    {/* Recessed Dark-Tinted Viewing Window / Lower Drawer Panel */}
                    <BoxPart
                      id={`${cabinet.id}-mw-glass`}
                      pos={[0, mwBodyCenterY - 26, mwFrontZ + specs.shakerThickness / 2 + 1.5]}
                      size={[W - 54, Math.max(120, mwRenderH - 125), 3]}
                      color={clayMode ? '#d4d4d8' : '#111827'}
                      roughness={0.18}
                      metalness={0.3}
                      edgeColor={null}
                      selected={false}
                      onClick={handleSelectMw}
                    />
                    {/* Horizontal Brushed Stainless Pull Handle Bar */}
                    <BoxPart
                      id={`${cabinet.id}-mw-handle`}
                      pos={[0, mwBodyCenterY + mwRenderH / 2 - 74, mwFrontZ + specs.shakerThickness / 2 + 22]}
                      size={[W - 96, 12, 12]}
                      color={clayMode ? '#a1a1aa' : '#e5e7eb'}
                      roughness={0.25}
                      metalness={0.8}
                      edgeColor={null}
                      selected={false}
                      onClick={handleSelectMw}
                    />
                  </>
                )}
              </group>
              );
            })() : (
              <BoxPart
                id={`${cabinet.id}-appliance-body`}
                pos={[0, mwBodyCenterY, 20]}
                size={[
                  Math.min(openingW - 6, appCfg.cutoutWidth),
                  appCfg.cutoutHeight - 8,
                  build.interiorDepth - 40,
                ]}
                color="#1e293b"
                opacity={0.82}
                transparent
                selected={false}
                onClick={handleCabinetOnlyClick}
              />
            )}
          </>
        );
      })()}

      {/* Island Feeding Niche Horizontal Ceiling Divider */}
      {cabinet.type === 'island_feeding_niche' && cabinet.feedingNicheConfig && (
        <BoxPart
          id={`${cabinet.id}-niche-top-deck`}
          pos={[0, boxBottomY + T + cabinet.feedingNicheConfig.nicheHeight, backT / 2]}
          size={[openingW, T, build.interiorDepth]}
          color={nicheLinerColor}
          selected={selectedPartId === `${cabinet.id}-niche-top-deck`}
          onClick={makeClick(`${cabinet.id}-niche-top-deck`, 'Feeding Niche Ceiling Shelf', openingW, build.interiorDepth, T)}
        />
      )}

      {/* Flush Ceramic Black-Glass Induction Cooktop (Rendered directly on counter top — drags & drops with cabinet!) */}
      {cabinet.type === 'induction_cooktop_base' && (() => {
        const ctThick = specs.countertop?.enabled !== false ? (specs.countertop?.thicknessMm ?? 38) : 0;
        const glassY = boxBottomY + boxH + ctThick + 4 + ex * 0.65;
        const glassW = Math.min(W - 24, cabinet.inductionConfig?.cooktopWidthMm ?? Math.max(580, W - 28));
        const glassD = Math.min(D - 60, 533);
        const burners = cabinet.inductionConfig?.burnerCount ?? (W >= 850 ? 5 : 4);
        const ringMat = getCachedStandardMaterial({
          color: clayMode ? '#a1a1aa' : '#71717a',
          metalness: 0.35,
          roughness: 0.4,
        });
        const centerDotMat = getCachedBasicMaterial({ color: clayMode ? '#71717a' : '#ef4444' });
        const zones: { x: number; z: number; r: number }[] =
          burners === 5
            ? [
                { x: -glassW * 0.31, z: -glassD * 0.2, r: 88 },
                { x: -glassW * 0.31, z: glassD * 0.18, r: 72 },
                { x: 0, z: -glassD * 0.03, r: 108 },
                { x: glassW * 0.31, z: -glassD * 0.2, r: 76 },
                { x: glassW * 0.31, z: glassD * 0.18, r: 86 },
              ]
            : [
                { x: -glassW * 0.24, z: -glassD * 0.2, r: 92 },
                { x: -glassW * 0.24, z: glassD * 0.18, r: 74 },
                { x: glassW * 0.24, z: -glassD * 0.2, r: 74 },
                { x: glassW * 0.24, z: glassD * 0.18, r: 92 },
              ];

        return (
          <group>
            {/* Stainless Beveled Trim Frame */}
            <BoxPart
              id={`${cabinet.id}-induction-frame`}
              pos={[0, glassY - 1, 14]}
              size={[glassW + 10, 6, glassD + 10]}
              color={clayMode ? '#d4d4d8' : '#a1a1aa'}
              roughness={0.28}
              metalness={0.75}
              edgeColor="#52525b"
              selected={false}
              onClick={(e) => {
                e.stopPropagation();
                onSelectCabinet(cabinet.id);
              }}
            />
            {/* Sleek Black Ceramic Induction Glass Surface */}
            <BoxPart
              id={`${cabinet.id}-induction-glass`}
              pos={[0, glassY + 2.5, 14]}
              size={[glassW, 4, glassD]}
              color={clayMode ? '#27272a' : '#09090b'}
              roughness={0.12}
              metalness={0.22}
              edgeColor="#27272a"
              selected={false}
              onClick={(e) => {
                e.stopPropagation();
                onSelectCabinet(cabinet.id);
              }}
            />
            {/* Front Touch-Slider Control Strip */}
            <BoxPart
              id={`${cabinet.id}-induction-controls`}
              pos={[0, glassY + 5, 14 + glassD / 2 - 34]}
              size={[glassW * 0.48, 1.5, 22]}
              color={clayMode ? '#71717a' : '#27272a'}
              roughness={0.35}
              edgeColor={null}
              selected={false}
              onClick={(e) => {
                e.stopPropagation();
                onSelectCabinet(cabinet.id);
              }}
            />
            {/* Induction Cooking Zones */}
            {zones.map((z, i) => (
              <group key={`ind-zone-${i}`} position={[z.x * S, (glassY + 5.2) * S, (14 + z.z) * S]}>
                <mesh
                  geometry={UNIT_CYLINDER_GEO}
                  material={ringMat}
                  scale={[z.r * S, 1.4 * S, z.r * S]}
                  raycast={NOOP_RAYCAST}
                />
                <mesh
                  geometry={UNIT_CYLINDER_GEO}
                  material={getCachedStandardMaterial({
                    color: clayMode ? '#27272a' : '#09090b',
                    roughness: 0.14,
                    metalness: 0.2,
                  })}
                  position={[0, 0.0005, 0]}
                  scale={[(z.r - 6) * S, 1.5 * S, (z.r - 6) * S]}
                  raycast={NOOP_RAYCAST}
                />
                <mesh
                  geometry={UNIT_CYLINDER_GEO}
                  material={centerDotMat}
                  position={[0, 0.001, 0]}
                  scale={[8 * S, 1.6 * S, 8 * S]}
                  raycast={NOOP_RAYCAST}
                />
              </group>
            ))}
          </group>
        );
      })()}

      {/* Adjustable Shelves (trimmed −20mm at back when backlit rear channels are active!) */}
      {cabinet.shelfCount > 0 &&
        Array.from({ length: cabinet.shelfCount }).map((_, idx) => {
          const shelfSpacing = build.interiorHeight / (cabinet.shelfCount + 1);
          const shelfY = boxBottomY + T + shelfSpacing * (idx + 1);
          const hasRearBacklit =
            cabinet.lightingConfig?.interiorBacklit === 'rear_vertical_pair' ||
            cabinet.lightingConfig?.interiorBacklit === 'top_rear_wash';
          const shelfD = Math.max(100, build.interiorDepth - 20 - (hasRearBacklit ? 20 : 0));
          return (
            <BoxPart
              key={`shelf-${idx}`}
              id={`${cabinet.id}-adjustable-shelves`}
              pos={[0, shelfY, (hasRearBacklit ? 0 : -10) + ex * 0.45]}
              size={[openingW - 2, T, shelfD]}
              color={plyColor}
              selected={selectedPartId === `${cabinet.id}-adjustable-shelves`}
              onClick={makeClick(
                `${cabinet.id}-adjustable-shelves`,
                'Adjustable Shelf',
                openingW - 2,
                shelfD,
                T,
              )}
            />
          );
        })}

      {/* Custom Recessed LED Aluminum Channels & Backlit Interior / Under-Cabinet / Toe-Kick Glow */}
      {cabinet.lightingConfig && (() => {
        const lCfg = cabinet.lightingConfig;
        const underMode = lCfg.underCabinet ?? 'none';
        const backMode = lCfg.interiorBacklit ?? 'none';
        const underSetback =
          lCfg.grooveSetbackOverrideMm ?? (underMode === 'back_wash' ? 30 : 60);
        const underZ =
          underMode === 'back_wash' ? -D / 2 + backT + underSetback : D / 2 - underSetback;
        const rearBackZ = -D / 2 + backT + (lCfg.grooveSetbackOverrideMm ?? 20);
        const frontVertZ = D / 2 - (lCfg.grooveSetbackOverrideMm ?? 58);

        return (
          <group>
            {/* Under-Cabinet Recessed LED Strip (Bottom Deck Underside) */}
            {isWall && underMode !== 'none' && (
              <group position={[0, (boxBottomY - 0.8) * S, underZ * S]}>
                <mesh>
                  <boxGeometry args={[(openingW - 8) * S, 2.5 * S, grooveW * S]} />
                  <meshStandardMaterial
                    color={ledOn ? ledGlowHex : '#cbd5e1'}
                    emissive={ledOn ? ledGlowHex : '#000000'}
                    emissiveIntensity={ledOn ? 2.5 : 0}
                    roughness={0.25}
                  />
                </mesh>
                {ledOn && (
                  <mesh position={[0, -0.045, 0]}>
                    <boxGeometry args={[(openingW - 20) * S, 85 * S, (grooveW + 32) * S]} />
                    <meshBasicMaterial color={ledGlowHex} transparent opacity={0.14} depthWrite={false} />
                  </mesh>
                )}
              </group>
            )}

            {/* Backlit Interior Dual Vertical Channels (Rear or Front inside left/right gables) */}
            {(backMode === 'rear_vertical_pair' || backMode === 'front_vertical_pair') && (
              <group>
                {[-1, 1].map((sideDir) => (
                  <mesh
                    key={`led-v-${sideDir}`}
                    position={[
                      (sideDir * (W / 2 - T - 1.5)) * S,
                      boxCenterY * S,
                      (backMode === 'rear_vertical_pair' ? rearBackZ : frontVertZ) * S,
                    ]}
                  >
                    <boxGeometry args={[3 * S, (build.interiorHeight - 10) * S, grooveW * S]} />
                    <meshStandardMaterial
                      color={ledOn ? ledGlowHex : '#cbd5e1'}
                      emissive={ledOn ? ledGlowHex : '#000000'}
                      emissiveIntensity={ledOn ? 2.8 : 0}
                      roughness={0.2}
                    />
                  </mesh>
                ))}
                {/* Warm Backlit Interior Wash Curtain against Back Panel */}
                {ledOn && (
                  <mesh position={[0, boxCenterY * S, (-D / 2 + backT + 8) * S]}>
                    <planeGeometry args={[(openingW - 8) * S, (build.interiorHeight - 8) * S]} />
                    <meshBasicMaterial
                      color={ledGlowHex}
                      transparent
                      opacity={0.34}
                      depthWrite={false}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                )}
              </group>
            )}

            {/* Backlit Interior Top-Rear Wash Channel (Top Deck Underside) */}
            {backMode === 'top_rear_wash' && (
              <group>
                <mesh
                  position={[
                    0,
                    (boxBottomY + boxH - T - 1.5) * S,
                    (-D / 2 + backT + (lCfg.grooveSetbackOverrideMm ?? 25)) * S,
                  ]}
                >
                  <boxGeometry args={[(openingW - 10) * S, 3 * S, grooveW * S]} />
                  <meshStandardMaterial
                    color={ledOn ? ledGlowHex : '#cbd5e1'}
                    emissive={ledOn ? ledGlowHex : '#000000'}
                    emissiveIntensity={ledOn ? 2.8 : 0}
                    roughness={0.2}
                  />
                </mesh>
                {ledOn && (
                  <mesh position={[0, boxCenterY * S, (-D / 2 + backT + 8) * S]}>
                    <planeGeometry args={[(openingW - 8) * S, (build.interiorHeight - 8) * S]} />
                    <meshBasicMaterial
                      color={ledGlowHex}
                      transparent
                      opacity={0.28}
                      depthWrite={false}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                )}
              </group>
            )}

            {/* Toe-Kick Floor Accent Glow (Hidden Under Base Carcass Front Overhang) */}
            {!isWall && lCfg.toeKickAccent && (
              <group position={[0, (boxBottomY - 1.5) * S, (D / 2 - 18) * S]}>
                <mesh>
                  <boxGeometry args={[(W - 16) * S, 3 * S, grooveW * S]} />
                  <meshStandardMaterial
                    color={ledOn ? ledGlowHex : '#cbd5e1'}
                    emissive={ledOn ? ledGlowHex : '#000000'}
                    emissiveIntensity={ledOn ? 2.5 : 0}
                    roughness={0.25}
                  />
                </mesh>
                {ledOn && (
                  <mesh position={[0, (-tkH / 2) * S, 0]}>
                    <boxGeometry args={[(W - 16) * S, tkH * S, 42 * S]} />
                    <meshBasicMaterial color={ledGlowHex} transparent opacity={0.16} depthWrite={false} />
                  </mesh>
                )}
              </group>
            )}
          </group>
        );
      })()}

      {/* 32mm System Hole Rows (Visible when Hide Doors is ON!) */}
      {hideDoors && build.systemHoles && (() => {
        const holeMat = getCachedBasicMaterial({ color: '#1e293b' });
        return (
          <group>
            {build.systemHoles.verticalOffsetsFromBottomInside
              .filter((_, idx) => idx % 2 === 0)
              .map((offsetY, i) => (
                <group key={`hole-${i}`}>
                  <mesh
                    geometry={UNIT_CYLINDER_GEO}
                    material={holeMat}
                    position={[
                      (-W / 2 + T + 0.6 - ex) * S,
                      (boxBottomY + T + offsetY) * S,
                      (D / 2 - specs.systemHoleSetback) * S,
                    ]}
                    scale={[0.0025, 0.002, 0.0025]}
                    rotation={[0, 0, Math.PI / 2]}
                    raycast={NOOP_RAYCAST}
                  />
                  <mesh
                    geometry={UNIT_CYLINDER_GEO}
                    material={holeMat}
                    position={[
                      (W / 2 - T - 0.6 + ex) * S,
                      (boxBottomY + T + offsetY) * S,
                      (D / 2 - specs.systemHoleSetback) * S,
                    ]}
                    scale={[0.0025, 0.002, 0.0025]}
                    rotation={[0, 0, Math.PI / 2]}
                    raycast={NOOP_RAYCAST}
                  />
                </group>
              ))}
          </group>
        );
      })()}

      {/* 1/2" Maple Blum Undermount Drawer Boxes */}
      {drawerVisuals.map(({ slot, drawerCalc, centerY }) => {
        if (!drawerCalc) return null;
        const boxW = drawerCalc.outsideWidth;
        const boxHDrawer = Math.max(40, drawerCalc.maxBoxHeight);
        const boxD = drawerCalc.boxDepth;
        const sideT = specs.drawerBoxThickness;
        const zCenter = D / 2 - boxD / 2 - 12 + ex * 1.1;
        const drawerY =
          cabinet.type === 'appliance_cabinet'
            ? cabinet.height <= 1100
              ? boxBottomY + (slot.moduleUnits32mm * specs.systemGrid) / 2
              : boxBottomY + T + (slot.moduleUnits32mm * specs.systemGrid) / 2
            : centerY;

        return (
          <group key={`dbox-${slot.id}`}>
            {/* Left Side */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-sides`}
              pos={[-boxW / 2 + sideT / 2, drawerY, zCenter]}
              size={[sideT, boxHDrawer, boxD]}
              color={mapleColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-sides`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-sides`,
                `${drawerCalc.label} — Drawer Sides`,
                boxD,
                boxHDrawer,
                sideT,
              )}
            />
            {/* Right Side */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-sides-r`}
              pos={[boxW / 2 - sideT / 2, drawerY, zCenter]}
              size={[sideT, boxHDrawer, boxD]}
              color={mapleColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-sides`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-sides`,
                `${drawerCalc.label} — Drawer Sides`,
                boxD,
                boxHDrawer,
                sideT,
              )}
            />
            {/* Sub-Front */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-front`}
              pos={[0, drawerY, zCenter + boxD / 2 - sideT / 2]}
              size={[drawerCalc.insideWidth, boxHDrawer, sideT]}
              color={mapleColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-front`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-front`,
                `${drawerCalc.label} — Sub-Front`,
                drawerCalc.insideWidth,
                boxHDrawer,
                sideT,
              )}
            />
            {/* Back */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-back`}
              pos={[0, drawerY, zCenter - boxD / 2 + sideT / 2]}
              size={[drawerCalc.insideWidth, boxHDrawer, sideT]}
              color={mapleColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-back`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-back`,
                `${drawerCalc.label} — Drawer Back (Blum Notched)`,
                drawerCalc.insideWidth,
                boxHDrawer,
                sideT,
              )}
            />
            {/* Recessed 1/4" Drawer Bottom (13mm recess) */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-bottom`}
              pos={[
                0,
                drawerY - boxHDrawer / 2 + drawerCalc.bottomRecess + specs.drawerBottomThickness / 2,
                zCenter,
              ]}
              size={[drawerCalc.insideWidth, specs.drawerBottomThickness, boxD - 2 * sideT]}
              color={mapleBottomColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-bottom`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-bottom`,
                `${drawerCalc.label} — Drawer Bottom`,
                drawerCalc.bottomDepth,
                drawerCalc.bottomWidth,
                specs.drawerBottomThickness,
              )}
            />
          </group>
        );
      })}

      {/* 5-Piece Shaker Drawer Fronts & False Fronts */}
      {!hideDoors &&
        drawerVisuals.map(({ slot, shakerCalc, centerY }) => {
          if (!shakerCalc) return null;
          const frontZ = D / 2 + specs.shakerThickness / 2 + 2 + ex * 1.9;
          const yPos =
            cabinet.type === 'appliance_cabinet'
              ? cabinet.height <= 1100
                ? boxBottomY + (slot.moduleUnits32mm * specs.systemGrid) / 2
                : boxBottomY + T + (slot.moduleUnits32mm * specs.systemGrid) / 2
              : centerY;
          return (
            <ShakerPanel3D
              key={`sf-${slot.id}`}
              idPrefix={`${cabinet.id}-${shakerCalc.id}-stiles`}
              centerX={0}
              centerY={yPos}
              centerZ={frontZ}
              width={shakerCalc.frontWidth}
              height={shakerCalc.frontHeight}
              thickness={specs.shakerThickness}
              stileWidth={shakerCalc.stileWidth}
              railWidth={shakerCalc.railWidth}
              panelThickness={specs.shakerPanelThickness}
              colorFrame={shakerFrameColor}
              colorPanel={shakerPanelColor}
              doorStyle={activeDoorStyle}
              woodMap={frontWoodMap}
              roughness={frontRoughness}
              selectedPartId={selectedPartId}
              onSelect={makeClick(
                `${cabinet.id}-${shakerCalc.id}-stiles`,
                shakerCalc.label,
                shakerCalc.frontHeight,
                shakerCalc.frontWidth,
                specs.shakerThickness,
              )}
            />
          );
        })}

      {/* 5-Piece Shaker Doors (1 or 2 doors) */}
      {!hideDoors && doorShaker && cabinet.doorConfig.count > 0 && (
        <group>
          {(() => {
            const count = cabinet.doorConfig.count;
            const frontZ = D / 2 + specs.shakerThickness / 2 + 2 + ex * 1.9;
            const doorCenterY =
              cabinet.type === 'appliance_cabinet'
                ? boxBottomY + boxH - doorShaker.frontHeight / 2 - specs.revealGap / 2
                : boxBottomY + doorShaker.frontHeight / 2 + specs.revealGap / 2;

            if (count === 1) {
              return (
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={0}
                  centerY={doorCenterY}
                  centerZ={frontZ}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  doorStyle={activeDoorStyle}
                  woodMap={frontWoodMap}
                  roughness={frontRoughness}
                  glassInsert={Boolean(cabinet.lightingConfig?.glassDoorInsert)}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    cabinet.lightingConfig?.glassDoorInsert ? 'Glass-Frame Shaker Door' : 'Shaker Door',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
              );
            }

            const halfShift = doorShaker.frontWidth / 2 + specs.revealGap / 2;
            return (
              <>
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={-halfShift}
                  centerY={doorCenterY}
                  centerZ={frontZ}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  doorStyle={activeDoorStyle}
                  woodMap={frontWoodMap}
                  roughness={frontRoughness}
                  glassInsert={Boolean(cabinet.lightingConfig?.glassDoorInsert)}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    cabinet.lightingConfig?.glassDoorInsert ? 'Glass-Frame Door (Left)' : 'Shaker Door (Left)',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={halfShift}
                  centerY={doorCenterY}
                  centerZ={frontZ}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  doorStyle={activeDoorStyle}
                  woodMap={frontWoodMap}
                  roughness={frontRoughness}
                  glassInsert={Boolean(cabinet.lightingConfig?.glassDoorInsert)}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    cabinet.lightingConfig?.glassDoorInsert ? 'Glass-Frame Door (Right)' : 'Shaker Door (Right)',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
              </>
            );
          })()}
        </group>
      )}
      </group>
      </group>
    </group>
  );
});
