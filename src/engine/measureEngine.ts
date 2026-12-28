import type { Cabinet } from '../types/cabinet';
import { formatImperialFraction, roundMm } from '../utils/units';
import { getCabinetLocalBox } from './layoutEngine';

export interface WallFrameForMeasure {
  wallId: string;
  wallName: string;
  isIsland: boolean;
  originXMm: number;
  originZMm: number;
  /** Three.js Y-rotation in radians */
  rotationY: number;
  wallLengthMm: number;
}

export interface MeasurePoint {
  worldMm: [number, number, number];
  wallId?: string;
  wallName?: string;
  cabinetId?: string;
  cabinetLabel?: string;
  cabinetName?: string;
  /** Plain-English snapped edge label (e.g. "IB1 · Left Edge") */
  edgeLabel: string;
  /** Which cabinet edge along the wall was snapped */
  snappedEdgeX?: 'left' | 'right';
  localBox?: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  frame?: WallFrameForMeasure;
}

export type MeasureSpanMode = 'tapped' | 'outer_span' | 'inner_gap' | 'center_to_center';

export interface MeasureReadout {
  /** Primary display distance in mm (whole integer) */
  primaryMm: number;
  /** Exact 3D Euclidean distance between resolved A and B endpoints */
  euclideanMm: number;
  /** Horizontal floor-plan distance (XZ plane) */
  horizontalMm: number;
  dxMm: number;
  dyMm: number;
  dzMm: number;
  /** Resolved 3D endpoints in mm (used to render the 3D tape line cleanly) */
  pointAMm: [number, number, number];
  pointBMm: [number, number, number];
  /** True when both points belong to cabinets on the same wall/island (enables Outer/Gap/Center pills!) */
  sameWallCabinetPair: boolean;
  /** Pre-computed same-wall metrics when two cabinets on the same wall/island are selected */
  outerSpanMm?: number;
  innerGapMm?: number;
  centerToCenterMm?: number;
  /** Clean feet & inches string (e.g. `9' 6"`) */
  feetInchesText: string;
  /** Clean total inches fraction string (e.g. `114"`) */
  inchesText: string;
  /** Clean whole-mm string (e.g. `2,896 mm`) */
  mmText: string;
}

export function localWallToWorldMm(
  frame: WallFrameForMeasure,
  lx: number,
  ly: number,
  lz: number,
): [number, number, number] {
  const cos = Math.cos(frame.rotationY);
  const sin = Math.sin(frame.rotationY);
  return [
    roundMm(frame.originXMm + lx * cos + lz * sin),
    roundMm(ly),
    roundMm(frame.originZMm - lx * sin + lz * cos),
  ];
}

export function worldToLocalWallMm(
  frame: WallFrameForMeasure,
  wx: number,
  wy: number,
  wz: number,
): [number, number, number] {
  const dx = wx - frame.originXMm;
  const dz = wz - frame.originZMm;
  const cos = Math.cos(frame.rotationY);
  const sin = Math.sin(frame.rotationY);
  // Inverse of Three.js Y-rotation: lx = dx*cos - dz*sin, lz = dx*sin + dz*cos
  return [
    roundMm(dx * cos - dz * sin),
    roundMm(wy),
    roundMm(dx * sin + dz * cos),
  ];
}

export function formatFeetAndInches(mm: number): string {
  const totalSixteenths = Math.round((Math.abs(mm) / 25.4) * 16);
  const feet = Math.floor(totalSixteenths / (12 * 16));
  const remSixteenths = totalSixteenths % (12 * 16);
  const remMm = (remSixteenths / 16) * 25.4;
  if (feet <= 0) {
    return formatImperialFraction(mm);
  }
  if (remSixteenths === 0) {
    return `${feet}' 0"`;
  }
  return `${feet}' ${formatImperialFraction(remMm)}`;
}

/**
 * Magnetically snaps a 3D tap hit on a cabinet to its exact architectural Left or Right outer edge
 * (including any filler strip) and nearest Front/Back face so iPad finger taps yield 0mm-error measurements!
 */
export function snapHitToCabinetEdge(
  hitWorldMm: [number, number, number],
  cab: Cabinet,
  frame: WallFrameForMeasure,
): MeasurePoint {
  const box = getCabinetLocalBox(cab);
  const [lx, ly, lz] = worldToLocalWallMm(
    frame,
    hitWorldMm[0],
    hitWorldMm[1],
    hitWorldMm[2],
  );

  const midX = (box.minX + box.maxX) / 2;
  const snappedEdgeX: 'left' | 'right' = lx <= midX ? 'left' : 'right';
  const snappedLX = snappedEdgeX === 'left' ? box.minX : box.maxX;

  // Snap Z cleanly to Front face or Back face
  const midZ = (box.minZ + box.maxZ) / 2;
  const snappedLZ = lz >= midZ ? box.maxZ : box.minZ;
  const faceNote = snappedLZ === box.maxZ ? 'Front' : 'Back';

  // Snap Y cleanly to Top edge if tapped near top, Bottom if near floor, otherwise Top of base/box for clean horizontal tape
  const distTop = Math.abs(ly - box.maxY);
  const distBot = Math.abs(ly - box.minY);
  const snappedLY = distBot < distTop && distBot <= 180 ? box.minY : box.maxY;

  const worldMm = localWallToWorldMm(frame, snappedLX, snappedLY, snappedLZ);
  const cabShort = cab.name || cab.label;

  return {
    worldMm,
    wallId: frame.wallId,
    wallName: frame.wallName,
    cabinetId: cab.id,
    cabinetLabel: cab.label,
    cabinetName: cabShort,
    edgeLabel: `${cab.label} · ${snappedEdgeX === 'left' ? 'Left' : 'Right'} ${faceNote} Edge`,
    snappedEdgeX,
    localBox: {
      minX: box.minX,
      maxX: box.maxX,
      minY: box.minY,
      maxY: box.maxY,
      minZ: box.minZ,
      maxZ: box.maxZ,
    },
    frame,
  };
}

/**
 * Snaps a raw 3D tap on a wall surface to its exact wall-plane point (and snaps to 0 / wallLengthMm within 90mm).
 */
export function snapHitToWallPoint(
  hitWorldMm: [number, number, number],
  frame: WallFrameForMeasure,
): MeasurePoint {
  const [lx, ly] = worldToLocalWallMm(frame, hitWorldMm[0], hitWorldMm[1], hitWorldMm[2]);
  let snappedLX = Math.max(0, Math.min(frame.wallLengthMm, lx));
  let edgeHint = 'Wall Point';
  if (snappedLX <= 90) {
    snappedLX = 0;
    edgeHint = 'Left Corner';
  } else if (frame.wallLengthMm - snappedLX <= 90) {
    snappedLX = frame.wallLengthMm;
    edgeHint = 'Right Corner';
  }
  const snappedLY = roundMm(Math.max(0, ly));
  const worldMm = localWallToWorldMm(frame, snappedLX, snappedLY, 0);
  return {
    worldMm,
    wallId: frame.wallId,
    wallName: frame.wallName,
    edgeLabel: `${frame.wallName} · ${edgeHint}`,
    frame,
  };
}

/**
 * Computes exact whole-mm & fractional-inch measurements between two snapped 3D points,
 * with automatic Outer-to-Outer, Gap-Between, and Center-to-Center modes when both points
 * are on cabinets along the same wall or island!
 */
export function computeMeasurement(
  a: MeasurePoint,
  b: MeasurePoint,
  mode: MeasureSpanMode = 'tapped',
): MeasureReadout {
  const sameWallCabinetPair = Boolean(
    a.wallId &&
      b.wallId &&
      a.wallId === b.wallId &&
      a.localBox &&
      b.localBox &&
      a.frame,
  );

  let pointAMm: [number, number, number] = [...a.worldMm];
  let pointBMm: [number, number, number] = [...b.worldMm];
  let outerSpanMm: number | undefined;
  let innerGapMm: number | undefined;
  let centerToCenterMm: number | undefined;

  if (sameWallCabinetPair && a.localBox && b.localBox && a.frame) {
    const ba = a.localBox;
    const bb = b.localBox;
    const leftBox = ba.minX <= bb.minX ? ba : bb;
    const rightBox = ba.minX <= bb.minX ? bb : ba;

    outerSpanMm = roundMm(Math.max(ba.maxX, bb.maxX) - Math.min(ba.minX, bb.minX));
    innerGapMm = roundMm(Math.max(0, rightBox.minX - leftBox.maxX));
    centerToCenterMm = roundMm(
      Math.abs((ba.minX + ba.maxX) / 2 - (bb.minX + bb.maxX) / 2),
    );

    const drawY = roundMm(Math.max(ba.maxY, bb.maxY) + 18);
    const drawZ = roundMm(Math.max(ba.maxZ, bb.maxZ));

    if (mode === 'outer_span') {
      const startX = Math.min(ba.minX, bb.minX);
      const endX = Math.max(ba.maxX, bb.maxX);
      pointAMm = localWallToWorldMm(a.frame, startX, drawY, drawZ);
      pointBMm = localWallToWorldMm(a.frame, endX, drawY, drawZ);
    } else if (mode === 'inner_gap') {
      pointAMm = localWallToWorldMm(a.frame, leftBox.maxX, drawY, drawZ);
      pointBMm = localWallToWorldMm(a.frame, Math.max(leftBox.maxX, rightBox.minX), drawY, drawZ);
    } else if (mode === 'center_to_center') {
      const cA = (ba.minX + ba.maxX) / 2;
      const cB = (bb.minX + bb.maxX) / 2;
      pointAMm = localWallToWorldMm(a.frame, cA, drawY, drawZ);
      pointBMm = localWallToWorldMm(a.frame, cB, drawY, drawZ);
    }
  }

  const dxMm = roundMm(Math.abs(pointBMm[0] - pointAMm[0]));
  const dyMm = roundMm(Math.abs(pointBMm[1] - pointAMm[1]));
  const dzMm = roundMm(Math.abs(pointBMm[2] - pointAMm[2]));
  const horizontalMm = roundMm(Math.hypot(dxMm, dzMm));
  const euclideanMm = roundMm(Math.hypot(dxMm, dyMm, dzMm));

  // If user is measuring across horizontal edges on the same wall or across an aisle (dy small),
  // primary distance is horizontal span; if measuring vertical height (like backsplash), primary is euclidean!
  const primaryMm =
    mode === 'outer_span' && outerSpanMm !== undefined
      ? outerSpanMm
      : mode === 'inner_gap' && innerGapMm !== undefined
        ? innerGapMm
        : mode === 'center_to_center' && centerToCenterMm !== undefined
          ? centerToCenterMm
          : dyMm <= 40 && horizontalMm > 0
            ? horizontalMm
            : euclideanMm;

  return {
    primaryMm,
    euclideanMm,
    horizontalMm,
    dxMm,
    dyMm,
    dzMm,
    pointAMm,
    pointBMm,
    sameWallCabinetPair,
    outerSpanMm,
    innerGapMm,
    centerToCenterMm,
    feetInchesText: formatFeetAndInches(primaryMm),
    inchesText: formatImperialFraction(primaryMm),
    mmText: `${Math.round(primaryMm).toLocaleString()} mm`,
  };
}
