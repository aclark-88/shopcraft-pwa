import type {
  Cabinet,
  Room,
  RoomWall,
  RoomWindow,
  WallPlacementZone,
} from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';

/**
 * Explicit spatial zone tagger: distinguishes cabinets mounted against a perimeter wall
 * vs. freestanding cabinets in the middle of the floor (Center Island).
 * Controls which options appear in the UI (e.g. Flip/Rotate & Island Wrap ONLY on freestanding islands!).
 */
export function getWallPlacementZone(wall: RoomWall | undefined): WallPlacementZone {
  if (!wall) return 'perimeter_wall';
  if (wall.zone) return wall.zone;
  return wall.name.toLowerCase().includes('island')
    ? 'freestanding_island'
    : 'perimeter_wall';
}

export function isIslandWall(wall: RoomWall | undefined): boolean {
  return getWallPlacementZone(wall) === 'freestanding_island';
}

export function isElevatedWallUnit(cab: Pick<Cabinet, 'type'>): boolean {
  return cab.type === 'wall' || cab.type === 'floating_shelf' || cab.type === 'range_hood';
}

export function getWindowOuterBox(win: RoomWindow, wallId: string): CabinetBox3D {
  const trim = Math.max(0, win.casingWidthMm ?? 89);
  return {
    cabinetId: win.id,
    label: win.label,
    wallId,
    minX: roundMm(Math.max(0, win.xMm - trim)),
    maxX: roundMm(win.xMm + win.widthMm + trim),
    minY: roundMm(Math.max(0, win.sillElevationMm - 38)), // includes projecting apron under sill
    maxY: roundMm(win.sillElevationMm + win.heightMm + trim),
    minZ: 0,
    maxZ: 1200, // blocks any wall/tall/shelf spanning across the window opening
  };
}

export interface CabinetBox3D {
  cabinetId: string;
  label: string;
  wallId: string;
  /** Span along the wall including left & right fillers (mm) */
  minX: number;
  maxX: number;
  /** Vertical elevation from finished floor (mm) */
  minY: number;
  maxY: number;
  /** Depth protruding out from the wall (mm) */
  minZ: number;
  maxZ: number;
}

export interface CabinetCollision {
  cabinetAId: string;
  cabinetALabel: string;
  cabinetBId: string;
  cabinetBLabel: string;
  wallId: string;
  overlapXMm: number;
  overlapYMm: number;
  message: string;
}

export interface WallRunMetrics {
  wall: RoomWall;
  floorUsedMm: number;
  upperUsedMm: number;
  floorRemainingMm: number;
  upperRemainingMm: number;
  backsplashMarginMm: number;
  collisions: CabinetCollision[];
}

export const DEFAULT_WALL_CABINET_ELEVATION_MM = 1372; // 54" from finished floor
export const DEFAULT_RANGE_HOOD_ELEVATION_MM = 1676; // 66" from floor (30" NKBA clearance above 36" counter)

/**
 * Normalizes a cabinet's Y-axis rotation to clean 90° architectural increments (0, 90, 180, 270 degrees).
 * - 0°: Facing outward (+Z) toward the room
 * - 180°: Flipped inward (-Z) facing the kitchen work aisle (standard for island base cabinets!)
 * - 90°: Facing right (+X) — right island end-cap (e.g., feeding niche / bookshelf)
 * - 270°: Facing left (-X) — left island end-cap
 */
export function getNormalizedRotationDeg(cab: Pick<Cabinet, 'position'>): 0 | 90 | 180 | 270 {
  const raw = cab.position?.rotationY ?? 0;
  const snapped = ((Math.round(raw / 90) * 90) % 360 + 360) % 360;
  if (snapped === 90 || snapped === 180 || snapped === 270) return snapped;
  return 0;
}

/**
 * Total horizontal footprint of a cabinet along its wall/island X axis.
 * When rotated 90° or 270° (island end-cap), its depth runs along X and its width runs along Z!
 */
export function getCabinetTotalWidthMm(cab: Cabinet): number {
  const rot = getNormalizedRotationDeg(cab);
  if (rot === 90 || rot === 270) {
    return roundMm(cab.depth);
  }
  return roundMm(
    cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0),
  );
}

/**
 * Total Z depth footprint of a cabinet in its wall/island coordinate frame.
 */
export function getCabinetFootprintDepthMm(cab: Cabinet): number {
  const rot = getNormalizedRotationDeg(cab);
  if (rot === 90 || rot === 270) {
    return roundMm(
      cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0),
    );
  }
  return roundMm(cab.depth);
}

/**
 * Computes the exact 3D Axis-Aligned Bounding Box of a cabinet in its wall's local coordinate frame:
 * - X: distance from left end of wall (includes left & right filler/scribe widths)
 * - Y: elevation from finished floor (0..height for floor/tall; position.y or 1372..+height for wall uppers)
 * - Z: projection out from wall (0..depth)
 */
export function getCabinetLocalBox(cab: Cabinet): CabinetBox3D {
  const minX = roundMm(cab.position?.x ?? 0);
  const maxX = roundMm(minX + getCabinetTotalWidthMm(cab));
  const minY = isElevatedWallUnit(cab)
    ? roundMm(
        cab.position?.y > 0
          ? cab.position.y
          : cab.type === 'range_hood'
            ? DEFAULT_RANGE_HOOD_ELEVATION_MM
            : DEFAULT_WALL_CABINET_ELEVATION_MM,
      )
    : roundMm(Math.max(0, cab.position?.y ?? 0));
  const effH =
    cab.type === 'floating_shelf'
      ? Math.max(32, cab.floatingShelfConfig?.shelfThicknessMm ?? cab.height ?? 50)
      : cab.height;
  const maxY = roundMm(minY + effH);
  return {
    cabinetId: cab.id,
    label: cab.label,
    wallId: cab.wallId ?? 'unassigned',
    minX,
    maxX,
    minY,
    maxY,
    minZ: 0,
    maxZ: getCabinetFootprintDepthMm(cab),
  };
}

/**
 * Checks whether two 3D cabinet boxes on the same wall physically intersect
 * (allowing 0.5mm floating point tolerance).
 */
export function boxesCollide(a: CabinetBox3D, b: CabinetBox3D): {
  collides: boolean;
  overlapXMm: number;
  overlapYMm: number;
} {
  if (a.wallId !== b.wallId) {
    return { collides: false, overlapXMm: 0, overlapYMm: 0 };
  }
  const eps = 0.5;
  const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const overlapY = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  const overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  const collides = overlapX > eps && overlapY > eps && overlapZ > eps;
  return {
    collides,
    overlapXMm: collides ? roundMm(overlapX) : 0,
    overlapYMm: collides ? roundMm(overlapY) : 0,
  };
}

/**
 * Finds all 3D intersections between cabinets sharing the same wall
 * (e.g., wall upper colliding with a tall coffee-machine cabinet, or two base cabinets overlapping).
 */
export function detectWallCollisions(
  cabinets: Cabinet[],
  windowsByWall?: Map<string, RoomWindow[]>,
): CabinetCollision[] {
  const boxes = cabinets.map(getCabinetLocalBox);
  const collisions: CabinetCollision[] = [];

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const check = boxesCollide(a, b);
      if (check.collides) {
        collisions.push({
          cabinetAId: a.cabinetId,
          cabinetALabel: a.label,
          cabinetBId: b.cabinetId,
          cabinetBLabel: b.label,
          wallId: a.wallId,
          overlapXMm: check.overlapXMm,
          overlapYMm: check.overlapYMm,
          message: `${a.label} overlaps ${b.label} by ${check.overlapXMm}mm horizontally × ${check.overlapYMm}mm vertically.`,
        });
      }
    }

    // Check against architectural windows (including window casing trim!) on the same wall
    if (windowsByWall) {
      const a = boxes[i];
      const wallWins = windowsByWall.get(a.wallId) ?? [];
      for (const win of wallWins) {
        const wBox = getWindowOuterBox(win, a.wallId);
        const check = boxesCollide(a, wBox);
        if (check.collides) {
          collisions.push({
            cabinetAId: a.cabinetId,
            cabinetALabel: a.label,
            cabinetBId: win.id,
            cabinetBLabel: `${win.label} (Window)`,
            wallId: a.wallId,
            overlapXMm: check.overlapXMm,
            overlapYMm: check.overlapYMm,
            message: `${a.label} overlaps window ${win.label} (incl. ${win.casingWidthMm}mm trim) by ${check.overlapXMm}mm × ${check.overlapYMm}mm.`,
          });
        }
      }
    }
  }

  return collisions;
}

/**
 * Validates whether moving `cabinet` to `candidateX` (and optional `candidateY`) causes any 3D collision
 * with other cabinets on the same wall or exceeds wall bounds.
 */
export function findNearestValidX(
  cabinet: Cabinet,
  desiredX: number,
  peersOnWall: Cabinet[],
  wallLengthMm?: number,
  wallWindows: RoomWindow[] = [],
): { x: number; blocked: boolean; blockedBy?: string } {
  const totalW = getCabinetTotalWidthMm(cabinet);
  const maxAllowedX =
    wallLengthMm !== undefined ? Math.max(0, roundMm(wallLengthMm - totalW)) : Number.POSITIVE_INFINITY;
  const clampedX = roundMm(Math.max(0, Math.min(maxAllowedX, desiredX)));

  const wallId = cabinet.wallId ?? 'unassigned';
  const otherBoxes = [
    ...peersOnWall.filter((p) => p.id !== cabinet.id).map(getCabinetLocalBox),
    ...wallWindows.map((w) => getWindowOuterBox(w, wallId)),
  ];

  const testX = (xVal: number): CabinetBox3D | null => {
    const testBox = getCabinetLocalBox({
      ...cabinet,
      position: { ...cabinet.position, x: xVal },
    });
    for (const ob of otherBoxes) {
      if (boxesCollide(testBox, ob).collides) return ob;
    }
    return null;
  };

  const directHit = testX(clampedX);
  if (!directHit) {
    return { x: clampedX, blocked: false };
  }

  // Try snapping cleanly to the nearest non-overlapping side of the blocking cabinet
  const snapCandidates = [
    roundMm(directHit.maxX),
    roundMm(directHit.minX - totalW),
  ]
    .filter((x) => x >= 0 && x <= maxAllowedX)
    .sort((a, b) => Math.abs(a - clampedX) - Math.abs(b - clampedX));

  for (const cand of snapCandidates) {
    if (!testX(cand)) {
      return { x: cand, blocked: true, blockedBy: directHit.label };
    }
  }

  // If both immediate snaps are blocked, keep original X
  return {
    x: roundMm(cabinet.position?.x ?? 0),
    blocked: true,
    blockedBy: directHit.label,
  };
}

export interface OptimizeWallOptions {
  /** Minimum wall scribe filler at wall start/end (default 38mm / 1.5") */
  minWallScribeMm?: number;
  /** Whether to distribute leftover wall space evenly into end scribe fillers (capped at maxEndFillerMm) */
  balanceEndFillers?: boolean;
  /** Maximum end filler width before leaving open counter/wall space (default 90mm) */
  maxEndFillerMm?: number;
  /** Inside-corner dead-zone reserve at X=0 for L/U-shape return walls (default 0; e.g. 686mm base / 380mm upper) */
  startCornerBaseReserveMm?: number;
  startCornerUpperReserveMm?: number;
  /** Inside-corner dead-zone reserve at X=wall.lengthMm for U-shape / L-left return walls */
  endCornerBaseReserveMm?: number;
  endCornerUpperReserveMm?: number;
  /**
   * True Custom Cabinetry Mode:
   * Dynamically resizes custom cabinet carcass widths (stretchers, decks, backs, doors/drawers)
   * to fit non-standard walls and wrap cleanly around windows with uniform, centered, symmetrical
   * proportions — instead of slapping fixed stock boxes against a wall with awkward gaps or huge fillers!
   */
  customFitWidths?: boolean;
}

function isFixedWidthApplianceCabinet(cab: Cabinet): boolean {
  return (
    cab.type === 'undercounter_appliance_opening' ||
    cab.type === 'appliance_cabinet' ||
    cab.type === 'induction_cooktop_base'
  );
}

/**
 * Proportionally custom-sizes resizable cabinets inside a contiguous wall zone [zoneStart..zoneEnd]
 * so custom boxes fit dead-flush with zero awkward gaps and minimal scribes.
 * Fixed-width appliances keep their exact manufacturer widths.
 */
function customFitCabinetsInZone(
  cabsInZone: Cabinet[],
  zoneStartMm: number,
  zoneEndMm: number,
  minCustomWidthMm = 305,
  maxCustomWidthMm = 1372,
): { usedEndMm: number; resizedCount: number } {
  if (cabsInZone.length === 0) return { usedEndMm: zoneStartMm, resizedCount: 0 };
  const availableSpan = roundMm(zoneEndMm - zoneStartMm);
  if (availableSpan <= 0) return { usedEndMm: zoneStartMm, resizedCount: 0 };

  const fixedFillersSum = cabsInZone.reduce(
    (s, c) => s + (c.leftFillerWidth ?? 0) + (c.rightFillerWidth ?? 0),
    0,
  );
  const fixedBoxSum = cabsInZone
    .filter(isFixedWidthApplianceCabinet)
    .reduce((s, c) => s + c.width, 0);
  const resizable = cabsInZone.filter((c) => !isFixedWidthApplianceCabinet(c));

  let resizedCount = 0;

  if (resizable.length > 0) {
    const rawTargetResizableTotal = roundMm(availableSpan - fixedFillersSum - fixedBoxSum);
    const minPossible = resizable.length * minCustomWidthMm;
    const maxPossible = resizable.length * maxCustomWidthMm;
    const targetResizableTotal = Math.max(
      minPossible,
      Math.min(maxPossible, rawTargetResizableTotal),
    );

    if (targetResizableTotal > 0) {
      const currentSum = resizable.reduce((s, c) => s + c.width, 0) || resizable.length * 600;
      const allSimilar =
        resizable.length >= 2 &&
        Math.max(...resizable.map((c) => c.width)) - Math.min(...resizable.map((c) => c.width)) <= 160;

      // Uniform widths when cabinets in the zone are peers (looks clean, balanced & architectural!),
      // or proportional scaling when deliberately mixing narrow + wide boxes.
      const rawWidths = resizable.map((c) => {
        const w = allSimilar
          ? targetResizableTotal / resizable.length
          : (c.width / currentSum) * targetResizableTotal;
        return Math.max(minCustomWidthMm, Math.min(maxCustomWidthMm, w));
      });

      // Floor to whole mm and distribute exact 1mm remainder evenly so total matches zone to 0mm!
      const floored = rawWidths.map((w) => Math.floor(w));
      let remainder = Math.round(targetResizableTotal - floored.reduce((a, b) => a + b, 0));
      let idx = 0;
      while (remainder !== 0 && idx < floored.length * 4) {
        const slot = idx % floored.length;
        if (remainder > 0 && floored[slot] < maxCustomWidthMm) {
          floored[slot] += 1;
          remainder -= 1;
        } else if (remainder < 0 && floored[slot] > minCustomWidthMm) {
          floored[slot] -= 1;
          remainder += 1;
        }
        idx += 1;
      }

      resizable.forEach((cab, i) => {
        const nextW = floored[i];
        if (Math.abs(nextW - cab.width) >= 1) {
          cab.width = nextW;
          resizedCount += 1;
          // Auto-keep door count architectural (1 door <= 24"/610mm, 2 doors > 610mm) for door cabinets
          if (cab.doorConfig.count > 0) {
            const nextDoors: 1 | 2 = nextW > 610 ? 2 : 1;
            if (cab.doorConfig.count !== nextDoors) {
              cab.doorConfig = {
                ...cab.doorConfig,
                count: nextDoors,
                swing: nextDoors === 2 ? 'pair' : cab.doorConfig.swing === 'right' ? 'right' : 'left',
              };
            }
          }
        }
      });
    }
  }

  let cursor = roundMm(zoneStartMm);
  for (const cab of cabsInZone) {
    cab.position = { ...cab.position, x: roundMm(cursor) };
    cursor = roundMm(cursor + getCabinetTotalWidthMm(cab));
  }
  return { usedEndMm: cursor, resizedCount };
}

/**
 * Strips hidden/internal applied end panels on any cabinet edge that sits flush against
 * drywall or against an adjacent cabinet of equal or greater height/depth (raw carcass ply
 * joined flush with Domino / Lamello / screws — NEVER wasted decorative panels on invisible faces!).
 */
function stripHiddenEndPanelsOnWall(
  wall: RoomWall,
  wallCabs: Cabinet[],
  isIsland: boolean,
  notes: string[],
): void {
  const tol = 18;
  const boxes = wallCabs.map((c) => ({ cab: c, box: getCabinetLocalBox(c) }));
  let stripped = 0;

  for (const { cab, box } of boxes) {
    if (cab.type === 'floating_shelf' || cab.type === 'undercounter_appliance_opening') continue;

    (['left', 'right'] as const).forEach((side) => {
      const treatment = side === 'left' ? cab.leftEndTreatment : cab.rightEndTreatment;
      if (!treatment || treatment === 'raw') return;

      const edgeX = side === 'left' ? box.minX : box.maxX;
      const fillerW = side === 'left' ? (cab.leftFillerWidth ?? 0) : (cab.rightFillerWidth ?? 0);
      const againstWall =
        !isIsland &&
        ((side === 'left' && edgeX <= tol) ||
          (side === 'right' && Math.abs(wall.lengthMm - edgeX) <= tol));

      const coveredByNeighbor = boxes.some(({ cab: o, box: ob }) => {
        if (o.id === cab.id) return false;
        const touches =
          side === 'left'
            ? Math.abs(ob.maxX - edgeX) <= tol
            : Math.abs(ob.minX - edgeX) <= tol;
        if (!touches) return false;
        // Covered vertically by an equal/taller neighbor (e.g. upper next to tall cabinet or peer!)
        const coversVert = ob.minY <= box.minY + 15 && ob.maxY >= box.maxY - 15;
        const coversDepth = ob.maxZ >= box.maxZ - 40;
        return coversVert && coversDepth;
      });

      if (fillerW > 0 || againstWall || coveredByNeighbor) {
        if (side === 'left') cab.leftEndTreatment = 'raw';
        else cab.rightEndTreatment = 'raw';
        stripped += 1;
      }
    });
  }

  if (stripped > 0) {
    notes.push(
      `Cleared ${stripped} hidden internal end panel${stripped === 1 ? '' : 's'} (wall/flush-cabinet joints stay raw ply pulled flush with joinery).`,
    );
  }
}

/**
 * Computes inside-corner clearance reserves for a wall in a joined 90° L-shape or U-shape room.
 * - Base L-corner needs intersecting 610mm base depth + 76mm (3") corner filler so 90° drawers/handles clear!
 * - Upper L-corner needs intersecting 330mm upper depth + 50mm (2") corner clearance.
 */
export function getWallInsideCornerReserves(
  room: Room | undefined,
  wall: RoomWall,
): { startBaseMm: number; startUpperMm: number; endBaseMm: number; endUpperMm: number } {
  if (!room) return { startBaseMm: 0, startUpperMm: 0, endBaseMm: 0, endUpperMm: 0 };
  const isIsland = isIslandWall(wall);
  if (isIsland) return { startBaseMm: 0, startUpperMm: 0, endBaseMm: 0, endUpperMm: 0 };
  const perimeter = room.walls.filter((w) => !isIslandWall(w));
  if (perimeter.length < 2) {
    return { startBaseMm: 0, startUpperMm: 0, endBaseMm: 0, endUpperMm: 0 };
  }
  const layout =
    room.layoutPreset ??
    (perimeter.length >= 3 ? 'u_shape' : 'l_shape_right');
  if (layout === 'single_wall' || layout === 'galley') {
    return { startBaseMm: 0, startUpperMm: 0, endBaseMm: 0, endUpperMm: 0 };
  }

  const idx = perimeter.findIndex((w) => w.id === wall.id);
  // Wall 0 (Back Wall): reserve 90° corner filler clearance on whichever end meets a return wall!
  if (idx === 0) {
    const hasLeft = layout === 'l_shape_left' || (layout === 'u_shape' && perimeter.length >= 3);
    const hasRight = layout === 'l_shape_right' || layout === 'u_shape';
    return {
      startBaseMm: hasLeft ? 686 : 0,
      startUpperMm: hasLeft ? 380 : 0,
      endBaseMm: hasRight ? 686 : 0,
      endUpperMm: hasRight ? 380 : 0,
    };
  }
  // Wall 1 (Right/East return) meets Back Wall at X=0!
  if (idx === 1 && layout !== 'l_shape_left') {
    return { startBaseMm: 686, startUpperMm: 380, endBaseMm: 0, endUpperMm: 0 };
  }
  // Wall 1 in L-Shape Left OR Wall 2 in U-Shape meets Back Wall at X=wall.lengthMm!
  if ((idx === 1 && layout === 'l_shape_left') || idx === 2) {
    return { startBaseMm: 0, startUpperMm: 0, endBaseMm: 686, endUpperMm: 380 };
  }
  return { startBaseMm: 0, startUpperMm: 0, endBaseMm: 0, endUpperMm: 0 };
}

/**
 * Deterministically packs & optimizes a single wall run so:
 * 1. Floor & tall cabinets sit flush edge-to-edge with zero collisions, starting with wall scribe/ledgestone clearance.
 * 2. Wall (upper) cabinets pack strictly into open vertical corridors above base cabinets — NEVER colliding with tall/appliance cabinets!
 * 3. Left/Right fillers & scribe strips are accounted for accurately.
 */
export function optimizeWallRun(
  wall: RoomWall,
  wallCabinets: Cabinet[],
  specs: ShopSpecs,
  options: OptimizeWallOptions = {},
): {
  updatedCabinets: Cabinet[];
  floorUsedMm: number;
  upperUsedMm: number;
  collisions: CabinetCollision[];
  notes: string[];
} {
  const minScribe = options.minWallScribeMm ?? 38;
  const maxEndFiller = options.maxEndFillerMm ?? 90;
  const balanceEndFillers = options.balanceEndFillers ?? true;
  const startCornerBase = options.startCornerBaseReserveMm ?? 0;
  const startCornerUpper = options.startCornerUpperReserveMm ?? 0;
  const endCornerBase = options.endCornerBaseReserveMm ?? 0;
  const endCornerUpper = options.endCornerUpperReserveMm ?? 0;
  const customFitWidths = options.customFitWidths ?? false;
  const ledgestoneExtra = wall.hasLedgestoneBacksplash ? specs.backsplashAllowance : 0;
  const notes: string[] = [];

  const floorCabs = wallCabinets
    .filter((c) => !isElevatedWallUnit(c))
    .sort((a, b) => (a.position?.x ?? 0) - (b.position?.x ?? 0));

  const upperCabs = wallCabinets
    .filter((c) => isElevatedWallUnit(c))
    .sort((a, b) => (a.position?.x ?? 0) - (b.position?.x ?? 0));

  const isIsland = isIslandWall(wall);
  const wallWindows = [...(wall.windows ?? [])].sort((a, b) => a.xMm - b.xMm);

  // 1. Pack & Custom-Fit Floor + Tall Cabinets (respecting 90° corners, window-centered sinks, and lean scribes!)
  const updatedFloor: Cabinet[] = floorCabs.map((c) => ({
    ...c,
    position: { ...c.position },
    doorConfig: { ...c.doorConfig },
  }));

  const floorStartX = startCornerBase > 0 ? Math.max(0, startCornerBase - 76) : 0;
  const floorEndX = endCornerBase > 0 ? Math.max(floorStartX, wall.lengthMm - endCornerBase + 76) : wall.lengthMm;

  if (!isIsland && updatedFloor.length > 0) {
    // Clear interior bloat fillers when custom-fitting so boxes fill the space instead of fat filler strips
    if (customFitWidths) {
      updatedFloor.forEach((cab, idx) => {
        if (idx > 0 && cab.type !== 'undercounter_appliance_opening') {
          cab.leftFillerWidth = 0;
        }
        if (idx < updatedFloor.length - 1 && cab.type !== 'undercounter_appliance_opening') {
          cab.rightFillerWidth = 0;
        }
      });
    }

    const first = updatedFloor[0];
    if (first.type !== 'undercounter_appliance_opening') {
      if (startCornerBase > 0) {
        first.leftFillerWidth = Math.max(first.leftFillerWidth ?? 0, 76);
        first.leftEndTreatment = 'raw';
        notes.push(
          `Reserved 90° inside corner + 3" corner clearance on ${first.name} (${first.label}).`,
        );
      } else {
        const targetLeft = customFitWidths ? minScribe : Math.max(first.leftFillerWidth ?? 0, minScribe);
        if ((first.leftFillerWidth ?? 0) < targetLeft) {
          notes.push(`Added ${targetLeft}mm left wall scribe on ${first.name} (${first.label}).`);
        }
        first.leftFillerWidth = targetLeft;
        first.leftEndTreatment = 'raw';
        first.againstWallSide = 'left';
      }
    }

    const last = updatedFloor[updatedFloor.length - 1];
    if (customFitWidths && last.type !== 'undercounter_appliance_opening') {
      if (endCornerBase > 0) {
        last.rightFillerWidth = 76;
        last.rightEndTreatment = 'raw';
      } else {
        last.rightFillerWidth = minScribe;
        last.rightEndTreatment = 'raw';
        last.againstWallSide = updatedFloor.length === 1 ? 'both' : 'right';
      }
    }
  }

  let floorCursor = floorStartX;

  // Custom Cabinetry Mode: center sink base under primary window & custom-size flanking zones wall-to-wall!
  if (customFitWidths && !isIsland && updatedFloor.length > 0) {
    const primaryWin = wallWindows[0];
    const sinkIdx = primaryWin
      ? updatedFloor.findIndex((c) => c.type === 'sink_base')
      : -1;

    if (primaryWin && sinkIdx >= 0) {
      const sinkCab = updatedFloor[sinkIdx];
      const winCenterX = primaryWin.xMm + primaryWin.widthMm / 2;
      const leftZone = updatedFloor.slice(0, sinkIdx);
      const rightZone = updatedFloor.slice(sinkIdx + 1);

      const minLeftNeeded = leftZone.reduce(
        (s, c) =>
          s +
          (isFixedWidthApplianceCabinet(c) ? c.width : 305) +
          (c.leftFillerWidth ?? 0) +
          (c.rightFillerWidth ?? 0),
        0,
      );
      const minRightNeeded = rightZone.reduce(
        (s, c) =>
          s +
          (isFixedWidthApplianceCabinet(c) ? c.width : 305) +
          (c.leftFillerWidth ?? 0) +
          (c.rightFillerWidth ?? 0),
        0,
      );

      const sinkTotalW = getCabinetTotalWidthMm(sinkCab);
      const desiredSinkX = roundMm(winCenterX - sinkTotalW / 2);
      const minSinkX = roundMm(floorStartX + minLeftNeeded);
      const maxSinkX = roundMm(floorEndX - minRightNeeded - sinkTotalW);

      if (maxSinkX >= minSinkX) {
        const clampedSinkX = roundMm(Math.max(minSinkX, Math.min(maxSinkX, desiredSinkX)));
        const leftFit = customFitCabinetsInZone(leftZone, floorStartX, clampedSinkX);
        sinkCab.position = { ...sinkCab.position, x: clampedSinkX, y: 0 };
        const rightFit = customFitCabinetsInZone(
          rightZone,
          roundMm(clampedSinkX + sinkTotalW),
          floorEndX,
        );
        floorCursor = rightFit.usedEndMm;
        const totalResized = leftFit.resizedCount + rightFit.resizedCount;
        notes.push(
          `Centered ${sinkCab.name} under ${primaryWin.name} & custom-sized ${totalResized} base cabinet${totalResized === 1 ? '' : 's'} flush wall-to-wall.`,
        );
      } else {
        const fit = customFitCabinetsInZone(updatedFloor, floorStartX, floorEndX);
        floorCursor = fit.usedEndMm;
        if (fit.resizedCount > 0) {
          notes.push(
            `Custom-sized ${fit.resizedCount} base cabinet${fit.resizedCount === 1 ? '' : 's'} to fit ${wall.name} cleanly with minimal ${minScribe}mm wall scribes.`,
          );
        }
      }
    } else {
      const fit = customFitCabinetsInZone(updatedFloor, floorStartX, floorEndX);
      floorCursor = fit.usedEndMm;
      if (fit.resizedCount > 0) {
        notes.push(
          `Custom-sized ${fit.resizedCount} base cabinet${fit.resizedCount === 1 ? '' : 's'} to fit ${wall.name} cleanly with minimal ${minScribe}mm wall scribes.`,
        );
      }
    }
    updatedFloor.forEach((c) => {
      c.position = { ...c.position, y: 0 };
    });
  } else {
    for (const cab of updatedFloor) {
      cab.position = { ...cab.position, x: roundMm(floorCursor), y: 0 };
      floorCursor = roundMm(floorCursor + getCabinetTotalWidthMm(cab));
    }

    // Legacy / Fixed-Width Mode: balance remaining small wall gap (<= 2 * maxEndFiller) across right scribe filler
    const remainingFloor = roundMm(floorEndX - floorCursor);
    if (
      !isIsland &&
      balanceEndFillers &&
      updatedFloor.length > 0 &&
      remainingFloor > 0 &&
      remainingFloor <= maxEndFiller * 2
    ) {
      const last = updatedFloor[updatedFloor.length - 1];
      if (last.type !== 'undercounter_appliance_opening') {
        const addRight = Math.min(maxEndFiller, remainingFloor);
        last.rightFillerWidth = roundMm((last.rightFillerWidth ?? 0) + addRight);
        last.rightEndTreatment = 'raw';
        last.againstWallSide =
          updatedFloor.length === 1 ? 'both' : 'right';
        floorCursor = roundMm(floorCursor + addRight);
        notes.push(
          `Added ${addRight}mm right wall scribe on ${last.name} (${last.label}) for tight wall-to-wall fit.`,
        );
      }
    } else if (remainingFloor < 0) {
      notes.push(
        `Warning: Floor run (${floorCursor}mm) exceeds ${wall.name} (${wall.lengthMm}mm) by ${Math.abs(remainingFloor)}mm.`,
      );
    }
  }

  // 2. Pack & Custom-Fit Wall (Upper) Cabinets & Floating Shelves into NON-COLLIDING corridors (wrapping around windows & tall towers!)
  const tallBlockers = [
    ...updatedFloor
      .filter((c) => c.height > DEFAULT_WALL_CABINET_ELEVATION_MM - 50)
      .map((c) => ({ ...getCabinetLocalBox(c), isWindow: false })),
    ...wallWindows.map((w) => ({ ...getWindowOuterBox(w, wall.id), isWindow: true })),
  ].sort((a, b) => a.minX - b.minX);

  const upperStartLimit = startCornerUpper > 0 ? Math.max(0, startCornerUpper - 50) : 0;
  const upperEndLimit =
    endCornerUpper > 0 ? Math.max(upperStartLimit, wall.lengthMm - endCornerUpper + 50) : wall.lengthMm;

  const updatedUppers: Cabinet[] = [];
  let upperCursor = upperStartLimit;

  if (customFitWidths && !isIsland && upperCabs.length > 0) {
    // Build all contiguous open upper corridors between walls, 90° corners, tall cabinets, and windows!
    interface UpperCorridor {
      startX: number;
      endX: number;
      leftTouchesWall: boolean;
      rightTouchesWall: boolean;
      leftTouchesCorner: boolean;
      rightTouchesCorner: boolean;
      leftTouchesWindow: boolean;
      rightTouchesWindow: boolean;
      cabs: Cabinet[];
    }

    const corridors: UpperCorridor[] = [];
    let curX = upperStartLimit;
    let curLeftIsWall = startCornerUpper === 0;
    let curLeftIsCorner = startCornerUpper > 0;
    let curLeftIsWin = false;

    for (const blk of tallBlockers) {
      if (blk.maxX <= curX + 5) continue;
      if (blk.minX - curX >= 280) {
        corridors.push({
          startX: roundMm(curX),
          endX: roundMm(Math.min(upperEndLimit, blk.minX)),
          leftTouchesWall: curLeftIsWall,
          rightTouchesWall: false,
          leftTouchesCorner: curLeftIsCorner,
          rightTouchesCorner: false,
          leftTouchesWindow: curLeftIsWin,
          rightTouchesWindow: blk.isWindow,
          cabs: [],
        });
      }
      if (blk.maxX > curX) {
        curX = roundMm(blk.maxX);
        curLeftIsWall = false;
        curLeftIsCorner = false;
        curLeftIsWin = blk.isWindow;
      }
    }
    if (upperEndLimit - curX >= 280) {
      corridors.push({
        startX: roundMm(curX),
        endX: roundMm(upperEndLimit),
        leftTouchesWall: curLeftIsWall,
        rightTouchesWall: endCornerUpper === 0,
        leftTouchesCorner: curLeftIsCorner,
        rightTouchesCorner: endCornerUpper > 0,
        leftTouchesWindow: curLeftIsWin,
        rightTouchesWindow: false,
        cabs: [],
      });
    }

    const clonedUppers = upperCabs.map((c) => ({
      ...c,
      position: {
        ...c.position,
        y: c.position?.y > 0 ? c.position.y : DEFAULT_WALL_CABINET_ELEVATION_MM,
      },
      doorConfig: { ...c.doorConfig },
    }));

    if (corridors.length > 0) {
      // Distribute upper cabinets cleanly across corridors (if a window creates 2 open corridors and all uppers were
      // previously clumped on one side, balance them symmetrically left & right of the window!)
      if (corridors.length >= 2 && clonedUppers.length >= corridors.length) {
        const totalOpenSpan = corridors.reduce((s, co) => s + (co.endX - co.startX), 0);
        let assigned = 0;
        const targetCounts = corridors.map((co, idx) => {
          if (idx === corridors.length - 1) {
            return Math.max(1, clonedUppers.length - assigned);
          }
          const share = Math.max(
            1,
            Math.min(
              clonedUppers.length - (corridors.length - 1 - idx) - assigned,
              Math.round(((co.endX - co.startX) / totalOpenSpan) * clonedUppers.length),
            ),
          );
          assigned += share;
          return share;
        });
        let cursorIdx = 0;
        corridors.forEach((co, idx) => {
          const take = targetCounts[idx];
          co.cabs = clonedUppers.slice(cursorIdx, cursorIdx + take);
          cursorIdx += take;
        });
      } else {
        // Assign each upper to its nearest open corridor by center X
        for (const cab of clonedUppers) {
          const cx = (cab.position?.x ?? 0) + getCabinetTotalWidthMm(cab) / 2;
          let best = corridors[0];
          let bestDist = Number.POSITIVE_INFINITY;
          for (const co of corridors) {
            const clamped = Math.max(co.startX, Math.min(co.endX, cx));
            const dist = Math.abs(cx - clamped);
            if (dist < bestDist) {
              bestDist = dist;
              best = co;
            }
          }
          best.cabs.push(cab);
        }
      }

      let upperResizedCount = 0;
      for (const co of corridors) {
        if (co.cabs.length === 0) continue;
        co.cabs.forEach((c, idx) => {
          c.leftFillerWidth = 0;
          c.rightFillerWidth = 0;
          if (idx === 0 && c.type === 'wall') {
            if (co.leftTouchesCorner) {
              c.leftFillerWidth = 50;
              c.leftEndTreatment = 'raw';
            } else if (co.leftTouchesWall) {
              c.leftFillerWidth =
                ledgestoneExtra > 0 ? Math.max(minScribe, ledgestoneExtra) : minScribe;
              c.leftEndTreatment = 'raw';
              c.adjacentToBacksplash = Boolean(wall.hasLedgestoneBacksplash);
            }
          }
          if (idx === co.cabs.length - 1 && c.type === 'wall') {
            if (co.rightTouchesCorner) {
              c.rightFillerWidth = 50;
              c.rightEndTreatment = 'raw';
            } else if (co.rightTouchesWall) {
              c.rightFillerWidth =
                ledgestoneExtra > 0 ? Math.max(minScribe, ledgestoneExtra) : minScribe;
              c.rightEndTreatment = 'raw';
            }
          }
        });

        const fit = customFitCabinetsInZone(co.cabs, co.startX, co.endX, 250, 1219);
        upperResizedCount += fit.resizedCount;
        upperCursor = Math.max(upperCursor, fit.usedEndMm);
        updatedUppers.push(...co.cabs);
      }

      if (upperResizedCount > 0) {
        notes.push(
          wallWindows.length > 0
            ? `Custom-fitted ${upperResizedCount} upper cabinet${upperResizedCount === 1 ? '' : 's'} flush around ${wallWindows.map((w) => w.name).join(' & ')} with symmetrical widths.`
            : `Custom-fitted ${upperResizedCount} upper cabinet${upperResizedCount === 1 ? '' : 's'} uniformly across ${wall.name}.`,
        );
      }
    }
  } else {
    for (let i = 0; i < upperCabs.length; i++) {
      const cab = { ...upperCabs[i], position: { ...upperCabs[i].position } };
      const mountY =
        cab.position?.y > 0 ? cab.position.y : DEFAULT_WALL_CABINET_ELEVATION_MM;

      if (i === 0 && !isIsland && cab.type === 'wall') {
        const neededLeft =
          startCornerUpper > 0
            ? Math.max(cab.leftFillerWidth ?? 0, 50)
            : Math.max(
                cab.leftFillerWidth ?? 0,
                ledgestoneExtra > 0 ? Math.max(minScribe, ledgestoneExtra) : minScribe,
              );
        cab.leftFillerWidth = neededLeft;
        cab.leftEndTreatment = 'raw';
        cab.adjacentToBacksplash = Boolean(wall.hasLedgestoneBacksplash);
      }

      const totalW = getCabinetTotalWidthMm(cab);

      let placedX = upperCursor;
      let shifted = true;
      while (shifted) {
        shifted = false;
        for (const blocker of tallBlockers) {
          const overlapsX =
            placedX < blocker.maxX - 0.5 && placedX + totalW > blocker.minX + 0.5;
          const overlapsY =
            mountY < blocker.maxY - 0.5 && mountY + cab.height > blocker.minY + 0.5;
          if (overlapsX && overlapsY) {
            placedX = roundMm(blocker.maxX);
            shifted = true;
            notes.push(
              `Moved ${cab.name} (${cab.label}) clear of ${blocker.label} to prevent 3D overlap.`,
            );
          }
        }
      }

      cab.position = { ...cab.position, x: roundMm(placedX), y: mountY };
      updatedUppers.push(cab);
      upperCursor = roundMm(placedX + totalW);
    }
  }

  const allUpdated = [...updatedFloor, ...updatedUppers];
  // Automatically clear any hidden end panels buried against walls or flush equal/taller cabinets!
  stripHiddenEndPanelsOnWall(wall, allUpdated, isIsland, notes);

  const winMap = wall.windows?.length ? new Map([[wall.id, wall.windows]]) : undefined;
  const collisions = detectWallCollisions(allUpdated, winMap);

  return {
    updatedCabinets: allUpdated,
    floorUsedMm: floorCursor,
    upperUsedMm: upperCursor,
    collisions,
    notes,
  };
}

export interface DragDropResult {
  /** Calculated collision-free X coordinate (mm) if mode === 'place' */
  x: number;
  /** 'place' slides/snaps into an open collision-free slot; 'swap' swaps order with a same-tier neighbor */
  mode: 'place' | 'swap';
  /** Human-readable snap hint (e.g. 'Wall left edge', 'Flush to IC1', 'Aligned with DB1') */
  snapReason?: string;
  /** Cabinet ID to swap with when mode === 'swap' */
  swapTargetId?: string;
  swapTargetLabel?: string;
}

/**
 * Auto-calculates the exact collision-free drop position (or clean neighbor swap)
 * when dragging a cabinet along a wall in 3D:
 * - Never allows dropping inside a tall/appliance cabinet or overlapping any peer.
 * - Jumps cleanly over blocking cabinets if dragged past them.
 * - Magnetically snaps flush (±snapThresholdMm) to wall ends, adjacent cabinet edges,
 *   and (for wall uppers) aligns cleanly with base cabinets underneath.
 * - When dragged squarely onto a same-tier neighbor in a tight run, offers a clean Swap.
 */
export function calculateDragDropX(
  cabinet: Cabinet,
  rawTargetX: number,
  peersOnWall: Cabinet[],
  wallLengthMm: number,
  snapThresholdMm = 45,
  wallWindows: RoomWindow[] = [],
  extraSnapPoints: { x: number; label: string }[] = [],
): DragDropResult {
  const totalW = getCabinetTotalWidthMm(cabinet);
  const cabBox = getCabinetLocalBox(cabinet);
  const maxAllowedX = Math.max(0, roundMm(wallLengthMm - totalW));
  const clampedRawX = roundMm(Math.max(0, Math.min(maxAllowedX, rawTargetX)));

  const otherPeers = peersOnWall.filter((p) => p.id !== cabinet.id);
  const otherBoxes = otherPeers.map((p) => ({
    cab: p,
    box: getCabinetLocalBox(p),
  }));
  const windowBoxes = wallWindows.map((w) => getWindowOuterBox(w, cabinet.wallId ?? 'unassigned'));

  // 1. Clean 2-cabinet Swap ONLY for full base/wall cabinet boxes overlapping vertically —
  // NEVER for floating shelves or range hoods (prevents Word-style reflow when lining up or stacking shelves!)
  const isWallType = isElevatedWallUnit(cabinet);
  const allowSwap = cabinet.type !== 'floating_shelf' && cabinet.type !== 'range_hood';
  const rawCenterX = rawTargetX + totalW / 2;
  if (allowSwap) {
    for (const { cab: peer, box } of otherBoxes) {
      if (peer.type === 'floating_shelf' || peer.type === 'range_hood') continue;
      const peerIsWall = isElevatedWallUnit(peer);
      if (peerIsWall !== isWallType) continue;
      // Must actually overlap vertically (never swap a transom upper with a lower upper!)
      const verticallyOverlaps =
        box.minY < cabBox.maxY - 10 && box.maxY > cabBox.minY + 10;
      if (!verticallyOverlaps) continue;
      const margin = Math.min(80, (box.maxX - box.minX) * 0.28);
      if (rawCenterX >= box.minX + margin && rawCenterX <= box.maxX - margin) {
        return {
          x: roundMm(box.minX),
          mode: 'swap',
          swapTargetId: peer.id,
          swapTargetLabel: peer.label,
          snapReason: `Release to swap with ${peer.label}`,
        };
      }
    }
  }

  // 2. Collect peers & windows whose vertical span overlaps this cabinet (blocks X movement)
  const blockingBoxes = [
    ...otherBoxes
      .filter(
        ({ box }) =>
          box.minY < cabBox.maxY - 0.5 && box.maxY > cabBox.minY + 0.5,
      )
      .map(({ box }) => box),
    ...windowBoxes.filter(
      (wBox) => wBox.minY < cabBox.maxY - 0.5 && wBox.maxY > cabBox.minY + 0.5,
    ),
  ].sort((a, b) => a.minX - b.minX);

  // Merge overlapping blocker intervals along X
  const mergedBlockers: { minX: number; maxX: number; leftLabel: string; rightLabel: string }[] = [];
  for (const b of blockingBoxes) {
    const prev = mergedBlockers[mergedBlockers.length - 1];
    if (prev && b.minX <= prev.maxX + 0.5) {
      if (b.maxX > prev.maxX) {
        prev.maxX = b.maxX;
        prev.rightLabel = b.label;
      }
    } else {
      mergedBlockers.push({
        minX: b.minX,
        maxX: b.maxX,
        leftLabel: b.label,
        rightLabel: b.label,
      });
    }
  }

  // Build all open X intervals [start, end] where this cabinet fits cleanly
  const openGaps: { minX: number; maxX: number }[] = [];
  let cursor = 0;
  for (const blk of mergedBlockers) {
    if (blk.minX - cursor >= totalW - 0.5) {
      openGaps.push({ minX: roundMm(cursor), maxX: roundMm(blk.minX) });
    }
    cursor = Math.max(cursor, blk.maxX);
  }
  if (wallLengthMm - cursor >= totalW - 0.5) {
    openGaps.push({ minX: roundMm(cursor), maxX: roundMm(wallLengthMm) });
  }

  if (openGaps.length === 0) {
    return {
      x: roundMm(cabinet.position?.x ?? 0),
      mode: 'place',
      snapReason: 'No open space on wall',
    };
  }

  // Find the nearest valid X across all legal open gaps
  let bestX = roundMm(cabinet.position?.x ?? 0);
  let bestDist = Number.POSITIVE_INFINITY;
  let chosenGap = openGaps[0];

  for (const gap of openGaps) {
    const validMin = gap.minX;
    const validMax = roundMm(gap.maxX - totalW);
    const candidate = roundMm(Math.max(validMin, Math.min(validMax, clampedRawX)));
    const dist = Math.abs(candidate - clampedRawX);
    if (dist < bestDist) {
      bestDist = dist;
      bestX = candidate;
      chosenGap = gap;
    }
  }

  // 3. Magnetic flush snap points inside the chosen legal gap
  const snapPoints: { x: number; label: string }[] = [
    { x: 0, label: 'Wall left edge' },
    { x: maxAllowedX, label: 'Wall right edge' },
    ...extraSnapPoints,
  ];

  for (const { cab: peer, box } of otherBoxes) {
    const verticallyOverlaps =
      box.minY < cabBox.maxY - 0.5 && box.maxY > cabBox.minY + 0.5;
    if (verticallyOverlaps) {
      snapPoints.push({ x: roundMm(box.maxX), label: `Flush right of ${peer.label}` });
      snapPoints.push({ x: roundMm(box.minX - totalW), label: `Flush left of ${peer.label}` });
    } else if (isWallType) {
      // Range hood snaps dead-center above any induction cooktop or slide-in range FIRST!
      if (
        cabinet.type === 'range_hood' &&
        (peer.type === 'induction_cooktop_base' ||
          peer.undercounterConfig?.applianceCategory === 'range')
      ) {
        const cookCenter = (box.minX + box.maxX) / 2;
        snapPoints.push({
          x: roundMm(cookCenter - totalW / 2),
          label: `Centered over ${peer.name}`,
        });
      }
      // Align wall upper / hood cleanly with base cabinet edges below!
      snapPoints.push({ x: roundMm(box.minX), label: `Aligned left with ${peer.label}` });
      snapPoints.push({
        x: roundMm(box.maxX - totalW),
        label: `Aligned right with ${peer.label}`,
      });
    }
  }

  // Also snap cleanly to left/right trim casing edges of any window on this wall!
  for (const wBox of windowBoxes) {
    snapPoints.push({ x: roundMm(wBox.maxX), label: `Flush right of ${wBox.label} trim` });
    snapPoints.push({ x: roundMm(wBox.minX - totalW), label: `Flush left of ${wBox.label} trim` });
  }

  const gapValidMin = chosenGap.minX;
  const gapValidMax = roundMm(chosenGap.maxX - totalW);

  let closestSnap: { x: number; label: string; dist: number } | null = null;
  for (const sp of snapPoints) {
    if (sp.x < gapValidMin - 0.5 || sp.x > gapValidMax + 0.5) continue;
    const clampedSp = roundMm(Math.max(gapValidMin, Math.min(gapValidMax, sp.x)));
    const d = Math.abs(clampedSp - bestX);
    if (d <= snapThresholdMm && (!closestSnap || d < closestSnap.dist)) {
      closestSnap = { x: clampedSp, label: sp.label, dist: d };
    }
  }

  if (closestSnap) {
    return {
      x: Math.round(closestSnap.x),
      mode: 'place',
      snapReason: closestSnap.label,
    };
  }

  return {
    x: Math.round(bestX),
    mode: 'place',
  };
}

export interface VerticalDragDropResult {
  y: number;
  snapReason?: string;
}

/**
 * Auto-calculates vertical elevation (Y from finished floor) when dragging a wall upper cabinet
 * or floating shelf UP / DOWN on a perimeter wall:
 * - Keeps unit cleanly above countertops / base cabinets and below the ceiling.
 * - Magnetically snaps to NKBA 18" backsplash (54"), 15" (51"), 20" (56"), ceiling minus crown,
 *   and flush bottom/top alignment with neighboring uppers or shelves!
 */
export function calculateDragDropY(
  cabinet: Cabinet,
  rawTargetY: number,
  peersOnWall: Cabinet[],
  ceilingHeightMm: number,
  crownReserveMm = 0,
  countertopHeightMm = 914,
  snapThresholdMm = 32,
  crossWallPeerShelves: Cabinet[] = [],
): VerticalDragDropResult {
  const minY = roundMm(Math.max(1016, countertopHeightMm + 150)); // never drop into countertop
  const maxY = roundMm(Math.max(minY, ceilingHeightMm - cabinet.height));
  const clamped = roundMm(Math.max(minY, Math.min(maxY, rawTargetY)));

  const snapTargets: { y: number; label: string }[] = [
    { y: roundMm(countertopHeightMm + 381), label: '15" backsplash gap' },
    { y: roundMm(countertopHeightMm + 457), label: '18" NKBA std gap' },
    { y: roundMm(countertopHeightMm + 508), label: '20" tall backsplash gap' },
    ...(cabinet.type === 'range_hood'
      ? [
          { y: roundMm(countertopHeightMm + 762), label: '30" NKBA hood clearance (66")' },
          { y: roundMm(countertopHeightMm + 914), label: '36" pro hood clearance (72")' },
        ]
      : []),
    {
      y: roundMm(Math.max(minY, ceilingHeightMm - crownReserveMm - cabinet.height)),
      label: crownReserveMm > 0 ? 'Flush below crown' : 'Flush to ceiling',
    },
  ];

  // Dead-level snap to floating shelves on intersecting 90° corner walls for seamless corner shelf alignment!
  if (cabinet.type === 'floating_shelf') {
    for (const adj of crossWallPeerShelves) {
      if (adj.id === cabinet.id || adj.type !== 'floating_shelf') continue;
      const adjY = adj.position?.y > 0 ? adj.position.y : DEFAULT_WALL_CABINET_ELEVATION_MM;
      snapTargets.push({ y: roundMm(adjY), label: `Level with ${adj.name} (corner)` });
    }
  }

  // Align cleanly with other elevated uppers / shelves on the same wall
  for (const peer of peersOnWall) {
    if (peer.id === cabinet.id || !isElevatedWallUnit(peer)) continue;
    const pMinY = peer.position?.y > 0 ? peer.position.y : DEFAULT_WALL_CABINET_ELEVATION_MM;
    const pMaxY = pMinY + peer.height;
    snapTargets.push({ y: roundMm(pMinY), label: `Level with ${peer.name}` });
    snapTargets.push({
      y: roundMm(pMaxY - cabinet.height),
      label: `Top flush with ${peer.name}`,
    });
    if (cabinet.type === 'floating_shelf' && peer.type === 'floating_shelf') {
      // Standard 12" (305mm) & 14" (356mm) vertical floating-shelf stacking rhythm
      snapTargets.push({ y: roundMm(pMaxY + 305), label: `12" above ${peer.name}` });
      snapTargets.push({ y: roundMm(pMaxY + 356), label: `14" above ${peer.name}` });
      snapTargets.push({
        y: roundMm(pMinY - 305 - cabinet.height),
        label: `12" below ${peer.name}`,
      });
    } else {
      // Allow stacking a transom upper cleanly on top of another upper!
      snapTargets.push({
        y: roundMm(pMaxY),
        label: `Stacked on top of ${peer.name}`,
      });
    }
  }

  let best: { y: number; label: string; dist: number } | null = null;
  for (const st of snapTargets) {
    if (st.y < minY - 1 || st.y > maxY + 1) continue;
    const clampedSnap = roundMm(Math.max(minY, Math.min(maxY, st.y)));
    const d = Math.abs(clampedSnap - clamped);
    if (d <= snapThresholdMm && (!best || d < best.dist)) {
      best = { y: clampedSnap, label: st.label, dist: d };
    }
  }

  if (best) {
    return { y: Math.round(best.y), snapReason: best.label };
  }
  return { y: Math.round(clamped) };
}

export interface WindowDragDropResult {
  xMm: number;
  sillElevationMm: number;
  snapReason?: string;
}

/**
 * Auto-calculates snapped horizontal X and vertical sill elevation when dragging a 3D window
 * along a perimeter wall:
 * - Snaps horizontally to dead-center over any sink_base cabinet, wall center, or flush to upper cabinets.
 * - Snaps vertically to 36" (counter-height), 42" (standard 6" backsplash), or 48" high sill.
 */
export function calculateWindowDragDrop(
  win: RoomWindow,
  rawXMm: number,
  rawSillYMm: number,
  wall: RoomWall,
  wallCabinets: Cabinet[],
  ceilingHeightMm = 2743,
  snapThresholdMm = 45,
): WindowDragDropResult {
  const casing = Math.max(0, win.casingWidthMm ?? 89);
  const minX = casing;
  const maxX = Math.max(minX, roundMm(wall.lengthMm - win.widthMm - casing));
  const clampedX = roundMm(Math.max(minX, Math.min(maxX, rawXMm)));

  const minSillY = 600;
  const maxSillY = Math.max(minSillY, roundMm(ceilingHeightMm - win.heightMm - casing - 20));
  const clampedY = roundMm(Math.max(minSillY, Math.min(maxSillY, rawSillYMm)));

  const xSnaps: { x: number; label: string }[] = [
    { x: roundMm((wall.lengthMm - win.widthMm) / 2), label: 'Wall center' },
  ];

  for (const cab of wallCabinets) {
    const box = getCabinetLocalBox(cab);
    if (cab.type === 'sink_base') {
      const sinkCenter = (box.minX + box.maxX) / 2;
      xSnaps.push({
        x: roundMm(sinkCenter - win.widthMm / 2),
        label: `Centered over ${cab.name}`,
      });
    } else if (isElevatedWallUnit(cab)) {
      xSnaps.push({ x: roundMm(box.maxX + casing), label: `Trim flush right of ${cab.label}` });
      xSnaps.push({
        x: roundMm(box.minX - win.widthMm - casing),
        label: `Trim flush left of ${cab.label}`,
      });
    }
  }

  let bestX = clampedX;
  let bestXReason: string | undefined;
  let bestXDist = snapThresholdMm + 1;
  for (const s of xSnaps) {
    if (s.x < minX - 1 || s.x > maxX + 1) continue;
    const d = Math.abs(s.x - clampedX);
    if (d <= snapThresholdMm && d < bestXDist) {
      bestXDist = d;
      bestX = Math.round(Math.max(minX, Math.min(maxX, s.x)));
      bestXReason = s.label;
    }
  }

  const ySnaps: { y: number; label: string }[] = [
    { y: 914, label: '36" counter-height sill' },
    { y: 1067, label: '42" std sill (6" splash)' },
    { y: 1219, label: '48" high sill' },
  ];
  let bestY = clampedY;
  let bestYReason: string | undefined;
  let bestYDist = 32;
  for (const s of ySnaps) {
    if (s.y < minSillY - 1 || s.y > maxSillY + 1) continue;
    const d = Math.abs(s.y - clampedY);
    if (d <= 30 && d < bestYDist) {
      bestYDist = d;
      bestY = s.y;
      bestYReason = s.label;
    }
  }

  const reasons = [bestXReason, bestYReason].filter(Boolean);
  return {
    xMm: Math.round(bestX),
    sillElevationMm: Math.round(bestY),
    snapReason: reasons.length > 0 ? reasons.join(' · ') : undefined,
  };
}

/**
 * Computes metrics & collisions for every wall in a Room.
 */
export function analyzeRoomWalls(
  room: Room | undefined,
  cabinets: Cabinet[],
  specs: ShopSpecs,
): WallRunMetrics[] {
  if (!room) return [];

  return room.walls.map((wall) => {
    const onWall = cabinets.filter((c) => c.wallId === wall.id);
    const floorCabs = onWall.filter((c) => !isElevatedWallUnit(c));
    const upperCabs = onWall.filter((c) => isElevatedWallUnit(c));

    const floorUsedMm = roundMm(
      floorCabs.reduce((s, c) => s + getCabinetTotalWidthMm(c), 0),
    );
    const upperUsedMm = roundMm(
      upperCabs.reduce((s, c) => s + getCabinetTotalWidthMm(c), 0),
    );
    const backsplashMarginMm = wall.hasLedgestoneBacksplash ? specs.backsplashAllowance : 0;
    const winMap = wall.windows?.length ? new Map([[wall.id, wall.windows]]) : undefined;

    return {
      wall,
      floorUsedMm,
      upperUsedMm,
      floorRemainingMm: roundMm(wall.lengthMm - floorUsedMm),
      upperRemainingMm: roundMm(wall.lengthMm - backsplashMarginMm - upperUsedMm),
      backsplashMarginMm,
      collisions: detectWallCollisions(onWall, winMap),
    };
  });
}
