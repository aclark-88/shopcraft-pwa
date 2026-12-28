import type { Cabinet, Room, RoomWall } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';
import { getCabinetFootprintDepthMm, getCabinetTotalWidthMm, isElevatedWallUnit } from './layoutEngine';

export interface CountertopSegment {
  id: string;
  wallId: string;
  isIsland: boolean;
  /** Start X along the wall's local axis (mm) */
  startXMm: number;
  /** End X along the wall's local axis (mm) */
  endXMm: number;
  /** Back Z edge in wall's local frame (mm, 0 = flush to back wall; negative for island overhang on -Z) */
  minZMm: number;
  /** Front Z edge in wall's local frame (mm) */
  maxZMm: number;
  /** Bottom elevation of countertop slab (mm = top of base cabinets) */
  bottomYMm: number;
  /** Slab thickness (mm) */
  thicknessMm: number;
  /** Finished top surface height from floor (mm) */
  finishedHeightMm: number;
  /** True if this slab has mitered stone waterfall on left/right end */
  waterfallLeft?: boolean;
  waterfallRight?: boolean;
  /** Area in square feet */
  areaSqFt: number;
}

export interface CountertopSummary {
  segments: CountertopSegment[];
  totalAreaSqFt: number;
  typicalBaseHeightMm: number;
  finishedCounterHeightMm: number;
  thicknessMm: number;
  /** NKBA standard finished height is 36" (914mm), acceptable range 35.5"–36.5" (902–927mm) */
  heightStatus: 'optimal_36' | 'low' | 'high';
  heightLabel: string;
}

const SQ_MM_TO_SQ_FT = 1 / 92903.04;

function isCounterBearingUnit(cab: Cabinet): boolean {
  if (isElevatedWallUnit(cab)) return false;
  if (cab.type === 'tall' || cab.type === 'appliance_cabinet') return false;
  // Slide-in ranges & full-height refrigerators do NOT get a countertop slab over them
  if (cab.type === 'undercounter_appliance_opening') {
    const cat = cab.undercounterConfig?.applianceCategory;
    if (cat === 'range' || cat === 'refrigerator') return false;
    if (cab.height > 1100) return false;
  }
  return cab.height >= 600 && cab.height <= 1100;
}

/**
 * Deterministically merges contiguous base cabinets & undercounter appliances along each wall
 * into continuous real-world countertop slabs:
 * - Respects exact slab thickness (default 38mm / 1.5") so finished height hits ~36" (914mm).
 * - Bridges cleanly into 90° L-shape / U-shape inside corners (no ugly corner holes!).
 * - Adds front overhang (+38mm over carcass = ~17mm past closed doors) and exposed side overhangs (+25mm).
 * - Adds configurable seating knee overhang (default 305mm / 12") + optional waterfall ends on islands!
 */
export function computeRoomCountertops(
  room: Room | undefined,
  cabinets: Cabinet[],
  specs: ShopSpecs,
): CountertopSummary {
  const ct = specs.countertop ?? {
    enabled: true,
    material: 'calacatta_marble',
    thicknessMm: 38,
    frontOverhangMm: 38,
    sideOverhangMm: 25,
    includeBackSplashCurb: false,
  };

  const baseCabs = cabinets.filter(isCounterBearingUnit);
  const typicalBaseHeightMm = baseCabs.length > 0 ? baseCabs[0].height : 868;
  const finishedCounterHeightMm = roundMm(typicalBaseHeightMm + ct.thicknessMm);
  const finishedIn = roundMm(finishedCounterHeightMm / 25.4, 2);

  let heightStatus: CountertopSummary['heightStatus'] = 'optimal_36';
  let heightLabel = `${finishedIn}" finished (${typicalBaseHeightMm}mm box + ${ct.thicknessMm}mm top — NKBA 36" Std)`;
  if (finishedCounterHeightMm < 895) {
    heightStatus = 'low';
    heightLabel = `${finishedIn}" finished — low (below 35.5" NKBA kitchen standard; ADA/desk height)`;
  } else if (finishedCounterHeightMm > 935) {
    heightStatus = 'high';
    heightLabel = `${finishedIn}" finished — tall (above 36.5" NKBA standard)`;
  }

  if (!room || !ct.enabled) {
    return {
      segments: [],
      totalAreaSqFt: 0,
      typicalBaseHeightMm,
      finishedCounterHeightMm,
      thicknessMm: ct.thicknessMm,
      heightStatus,
      heightLabel,
    };
  }

  const segments: CountertopSegment[] = [];
  const perimeterWalls = room.walls.filter((w) => !w.name.toLowerCase().includes('island'));
  const hasRightReturn = perimeterWalls.length >= 2;
  const hasLeftReturn = perimeterWalls.length >= 3;

  for (const wall of room.walls) {
    const isIsland = wall.name.toLowerCase().includes('island');
    const wallBases = cabinets
      .filter((c) => (c.wallId ?? room.walls[0]?.id) === wall.id && isCounterBearingUnit(c))
      .sort((a, b) => (a.position?.x ?? 0) - (b.position?.x ?? 0));

    if (wallBases.length === 0) continue;

    // Also identify tall/range blockers on this wall so countertop stops cleanly against them
    const tallBlockers = cabinets.filter(
      (c) => (c.wallId ?? room.walls[0]?.id) === wall.id && !isElevatedWallUnit(c) && !isCounterBearingUnit(c),
    );

    if (isIsland) {
      // Island gets ONE unified continuous architectural slab spanning all island cabinets!
      const minX = Math.min(...wallBases.map((c) => c.position?.x ?? 0));
      const maxX = Math.max(
        ...wallBases.map((c) => roundMm((c.position?.x ?? 0) + getCabinetTotalWidthMm(c))),
      );
      const maxDepth = Math.max(...wallBases.map((c) => getCabinetFootprintDepthMm(c)));
      const topY = Math.max(...wallBases.map((c) => c.height));
      const islandCfg = wall.islandDesign ?? {
        panelStyle: 'vertical_v_groove',
        seatingOverhangMm: 305,
      };
      const seatingOverhang = Math.max(0, islandCfg.seatingOverhangMm ?? 305);

      // Determine which side has functional doors:
      // If majority of island cabinets are rotated 180° (facing kitchen -Z), seating overhang goes on +Z (room side)!
      // Otherwise if facing +Z (0°), seating overhang goes on +Z if panelStyle wraps back, or -Z.
      const facingKitchenCount = wallBases.filter(
        (c) => Math.round((((c.position?.rotationY ?? 0) % 360) + 360) % 360) === 180,
      ).length;
      const majorityFacesKitchen = facingKitchenCount >= wallBases.length / 2;

      const minZ = majorityFacesKitchen ? -ct.frontOverhangMm : -seatingOverhang;
      const maxZ = majorityFacesKitchen ? maxDepth + seatingOverhang : maxDepth + ct.frontOverhangMm;
      const startX = islandCfg.waterfallLeft ? minX : minX - ct.sideOverhangMm;
      const endX = islandCfg.waterfallRight ? maxX : maxX + ct.sideOverhangMm;
      const areaSqFt = roundMm((endX - startX) * (maxZ - minZ) * SQ_MM_TO_SQ_FT, 1);

      segments.push({
        id: `ct-${wall.id}-island`,
        wallId: wall.id,
        isIsland: true,
        startXMm: roundMm(startX),
        endXMm: roundMm(endX),
        minZMm: roundMm(minZ),
        maxZMm: roundMm(maxZ),
        bottomYMm: topY,
        thicknessMm: ct.thicknessMm,
        finishedHeightMm: roundMm(topY + ct.thicknessMm),
        waterfallLeft: Boolean(islandCfg.waterfallLeft),
        waterfallRight: Boolean(islandCfg.waterfallRight),
        areaSqFt,
      });
      continue;
    }

    // Perimeter Wall: Merge contiguous runs (gap <= 60mm merges cleanly; larger gaps or ranges split cleanly)
    const runs: Cabinet[][] = [];
    for (const cab of wallBases) {
      const prevRun = runs[runs.length - 1];
      if (!prevRun) {
        runs.push([cab]);
        continue;
      }
      const last = prevRun[prevRun.length - 1];
      const lastEnd = (last.position?.x ?? 0) + getCabinetTotalWidthMm(last);
      const curStart = cab.position?.x ?? 0;
      const gap = curStart - lastEnd;
      const blockerInBetween = tallBlockers.some((blk) => {
        const bx = blk.position?.x ?? 0;
        return bx >= lastEnd - 10 && bx <= curStart + 10;
      });
      if (!blockerInBetween && gap <= 80 && Math.abs(last.height - cab.height) <= 15) {
        prevRun.push(cab);
      } else {
        runs.push([cab]);
      }
    }

    const wallIdx = perimeterWalls.findIndex((pw) => pw.id === wall.id);

    runs.forEach((run, rIdx) => {
      let startX = Math.min(...run.map((c) => c.position?.x ?? 0));
      let endX = Math.max(
        ...run.map((c) => roundMm((c.position?.x ?? 0) + getCabinetTotalWidthMm(c))),
      );
      const maxDepth = Math.max(...run.map((c) => getCabinetFootprintDepthMm(c)));
      const topY = Math.max(...run.map((c) => c.height));

      const touchesLeftWall = startX <= 45;
      const touchesRightWall = Math.abs(wall.lengthMm - endX) <= 45;
      const blockerOnLeft = tallBlockers.some(
        (b) => Math.abs((b.position?.x ?? 0) + getCabinetTotalWidthMm(b) - startX) <= 45,
      );
      const blockerOnRight = tallBlockers.some(
        (b) => Math.abs((b.position?.x ?? 0) - endX) <= 45,
      );

      // Bridge cleanly into 90° inside corner if this run terminates near an L-corner!
      const isBackWall = wallIdx === 0;
      const isRightReturn = wallIdx === 1;
      const isLeftReturn = wallIdx === 2;

      if (isBackWall && hasRightReturn && wall.lengthMm - endX <= 760 && !blockerOnRight) {
        endX = wall.lengthMm;
      }
      if (isBackWall && hasLeftReturn && startX <= 760 && !blockerOnLeft) {
        startX = 0;
      }
      if (isRightReturn && startX <= 760 && !blockerOnLeft) {
        // Right return meets back wall corner cleanly at back wall base front depth (610 + front overhang)
        startX = Math.min(startX, 610 + ct.frontOverhangMm);
      }
      if (isLeftReturn && wall.lengthMm - endX <= 760 && !blockerOnRight) {
        endX = Math.max(endX, wall.lengthMm - (610 + ct.frontOverhangMm));
      }

      // Add exposed side overhang ONLY on open ends (never into walls or tall appliances!)
      if (!touchesLeftWall && !blockerOnLeft && !(isRightReturn && startX <= 700)) {
        startX = Math.max(0, startX - ct.sideOverhangMm);
      } else if (touchesLeftWall) {
        startX = 0;
      }
      if (!touchesRightWall && !blockerOnRight && !(isLeftReturn && wall.lengthMm - endX <= 700)) {
        endX = Math.min(wall.lengthMm, endX + ct.sideOverhangMm);
      } else if (touchesRightWall) {
        endX = wall.lengthMm;
      }

      const depthTotal = roundMm(maxDepth + ct.frontOverhangMm);
      const areaSqFt = roundMm((endX - startX) * depthTotal * SQ_MM_TO_SQ_FT, 1);

      segments.push({
        id: `ct-${wall.id}-${rIdx}`,
        wallId: wall.id,
        isIsland: false,
        startXMm: roundMm(startX),
        endXMm: roundMm(endX),
        minZMm: 0,
        maxZMm: depthTotal,
        bottomYMm: topY,
        thicknessMm: ct.thicknessMm,
        finishedHeightMm: roundMm(topY + ct.thicknessMm),
        areaSqFt,
      });
    });
  }

  const totalAreaSqFt = roundMm(
    segments.reduce((s, seg) => s + seg.areaSqFt, 0),
    1,
  );

  return {
    segments,
    totalAreaSqFt,
    typicalBaseHeightMm,
    finishedCounterHeightMm,
    thicknessMm: ct.thicknessMm,
    heightStatus,
    heightLabel,
  };
}

/**
 * Computes exact bounding dimensions of an island's continuous decorative wrap (back + exposed ends)
 * so both 3D rendering and the Cut List stay 100% deterministic.
 */
export function getIslandWrapBounds(
  wall: RoomWall,
  cabinets: Cabinet[],
): {
  minX: number;
  maxX: number;
  spanWidthMm: number;
  depthMm: number;
  boxHeightMm: number;
  toeKickHeightMm: number;
  seatingSideZ: 'positive' | 'negative';
} | null {
  if (!wall.name.toLowerCase().includes('island')) return null;
  const wallBases = cabinets.filter(
    (c) => (c.wallId ?? '') === wall.id && !isElevatedWallUnit(c),
  );
  if (wallBases.length === 0) return null;

  const minX = Math.min(...wallBases.map((c) => c.position?.x ?? 0));
  const maxX = Math.max(
    ...wallBases.map((c) => roundMm((c.position?.x ?? 0) + getCabinetTotalWidthMm(c))),
  );
  const depthMm = Math.max(...wallBases.map((c) => getCabinetFootprintDepthMm(c)));
  const maxH = Math.max(...wallBases.map((c) => c.height));
  const facingKitchenCount = wallBases.filter(
    (c) => Math.round((((c.position?.rotationY ?? 0) % 360) + 360) % 360) === 180,
  ).length;

  return {
    minX: roundMm(minX),
    maxX: roundMm(maxX),
    spanWidthMm: roundMm(maxX - minX),
    depthMm: roundMm(depthMm),
    boxHeightMm: roundMm(maxH),
    toeKickHeightMm: 100,
    seatingSideZ: facingKitchenCount >= wallBases.length / 2 ? 'positive' : 'negative',
  };
}
