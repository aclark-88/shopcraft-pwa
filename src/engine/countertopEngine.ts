import type {
  Cabinet,
  FaucetFinish,
  Room,
  RoomWall,
  SinkFinish,
  SinkStyle,
} from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';
import {
  getCabinetFootprintDepthMm,
  getCabinetTotalWidthMm,
  getNormalizedRotationDeg,
  isElevatedWallUnit,
  isIslandWall,
} from './layoutEngine';

export interface CountertopSinkCutout {
  cabinetId: string;
  startXMm: number;
  endXMm: number;
  minZMm: number;
  maxZMm: number;
  /** Which Z edge is the front/user side ('positive' on perimeter walls; 'negative' on 180° island) */
  frontSideZ: 'positive' | 'negative';
  style: SinkStyle;
  finish: SinkFinish;
  bowlDepthMm: number;
  faucetFinish: FaucetFinish;
}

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
  /** Sink cutouts belonging to sink_base cabinets under this continuous slab */
  sinkCutouts?: CountertopSinkCutout[];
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
  if (cab.type === 'tall') return false;
  // Tall appliance towers (wall oven / coffee column) do NOT bear a countertop,
  // whereas base-height microwave drawer cabinets (<= 1100mm) DO sit seamlessly under the 36" countertop!
  if (cab.type === 'appliance_cabinet' && cab.height > 1100) return false;
  // Slide-in ranges & full-height refrigerators do NOT get a countertop slab over them
  if (cab.type === 'undercounter_appliance_opening') {
    const cat = cab.undercounterConfig?.applianceCategory;
    if (cat === 'range' || cat === 'refrigerator') return false;
    if (cab.height > 1100) return false;
  }
  return cab.height >= 600 && cab.height <= 1100;
}

function collectSinkCutouts(
  runCabs: Cabinet[],
  segStartX: number,
  segEndX: number,
  segMinZ: number,
  segMaxZ: number,
  cabDepthMm: number,
  isIsland: boolean,
  specs: ShopSpecs,
): CountertopSinkCutout[] {
  const cutouts: CountertopSinkCutout[] = [];
  for (const cab of runCabs) {
    if (cab.type !== 'sink_base' || !cab.sinkConfig?.enabled) continue;
    const sc = cab.sinkConfig;
    const rot = isIsland ? getNormalizedRotationDeg(cab) : 0;
    const frontSideZ: 'positive' | 'negative' = rot === 180 ? 'negative' : 'positive';

    const leftF = cab.leftFillerWidth ?? 0;
    const centerX = (cab.position?.x ?? 0) + leftF + cab.width / 2;
    const maxSafeW = Math.max(300, cab.width - 2 * specs.carcassThickness - 24);
    const actualW = Math.min(maxSafeW, Math.max(300, sc.widthMm));
    const startX = roundMm(Math.max(segStartX + 35, centerX - actualW / 2));
    const endX = roundMm(Math.min(segEndX - 35, centerX + actualW / 2));
    if (endX - startX < 250) continue;

    const faucetDeckMm = 92; // standard 3.5"+ rear stone faucet bridge
    const frontRailMm = sc.style === 'apron_farmhouse' ? 0 : 72;
    const desiredDepth = Math.max(300, Math.min(sc.depthMm, cabDepthMm - faucetDeckMm - frontRailMm + 25));

    let minZ: number;
    let maxZ: number;
    if (frontSideZ === 'positive') {
      minZ = roundMm(Math.max(segMinZ + 70, faucetDeckMm));
      maxZ =
        sc.style === 'apron_farmhouse'
          ? roundMm(segMaxZ)
          : roundMm(Math.min(segMaxZ - 55, minZ + desiredDepth));
    } else {
      // Island flipped 180°: kitchen cook stands at -Z, seating overhang is at +Z
      maxZ = roundMm(Math.min(segMaxZ - 70, cabDepthMm - faucetDeckMm));
      minZ =
        sc.style === 'apron_farmhouse'
          ? roundMm(segMinZ)
          : roundMm(Math.max(segMinZ + 55, maxZ - desiredDepth));
    }

    if (maxZ - minZ < 220) continue;
    cutouts.push({
      cabinetId: cab.id,
      startXMm: startX,
      endXMm: endX,
      minZMm: minZ,
      maxZMm: maxZ,
      frontSideZ,
      style: sc.style,
      finish: sc.finish,
      bowlDepthMm: Math.max(150, Math.min(280, sc.bowlDepthMm || 229)),
      faucetFinish: sc.faucetFinish ?? 'brushed_nickel',
    });
  }
  return cutouts.sort((a, b) => a.startXMm - b.startXMm);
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
  const rawCt = specs.countertop;
  const ct = {
    enabled: rawCt?.enabled !== false,
    material: rawCt?.material ?? 'calacatta_marble',
    thicknessMm:
      Number.isFinite(rawCt?.thicknessMm) && (rawCt?.thicknessMm ?? 0) > 0
        ? rawCt!.thicknessMm
        : 38,
    frontOverhangMm: Number.isFinite(rawCt?.frontOverhangMm) ? rawCt!.frontOverhangMm : 38,
    sideOverhangMm: Number.isFinite(rawCt?.sideOverhangMm) ? rawCt!.sideOverhangMm : 25,
    includeBackSplashCurb: Boolean(rawCt?.includeBackSplashCurb),
    customColorHex: rawCt?.customColorHex,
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
  const perimeterWalls = room.walls.filter((w) => !isIslandWall(w));
  const layout =
    room.layoutPreset ??
    (perimeterWalls.length >= 3
      ? 'u_shape'
      : perimeterWalls.length === 2
        ? 'l_shape_right'
        : 'single_wall');
  const hasRightReturn =
    perimeterWalls.length >= 2 && (layout === 'l_shape_right' || layout === 'u_shape');
  const hasLeftReturn =
    (perimeterWalls.length >= 2 && layout === 'l_shape_left') ||
    (perimeterWalls.length >= 3 && layout === 'u_shape');

  // Pre-check whether Back Wall has base cabinets reaching the left/right 90° corners
  // so intersecting return walls butt flush without overlapping or leaving corner gaps!
  const backWall = perimeterWalls[0];
  const backBases = backWall
    ? cabinets.filter(
        (c) => (c.wallId ?? room.walls[0]?.id) === backWall.id && isCounterBearingUnit(c),
      )
    : [];
  const backWallHasBaseAtLeftCorner =
    Boolean(backWall) && backBases.some((c) => (c.position?.x ?? 0) <= 1150);
  const backWallHasBaseAtRightCorner =
    Boolean(backWall) &&
    backBases.some(
      (c) => backWall.lengthMm - ((c.position?.x ?? 0) + getCabinetTotalWidthMm(c)) <= 1150,
    );

  for (const wall of room.walls) {
    const isIsland = isIslandWall(wall);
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
      const sinkCutouts = collectSinkCutouts(
        wallBases,
        startX,
        endX,
        minZ,
        maxZ,
        maxDepth,
        true,
        specs,
      );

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
        sinkCutouts: sinkCutouts.length > 0 ? sinkCutouts : undefined,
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
      if (!blockerInBetween && gap <= 150 && Math.abs(last.height - cab.height) <= 15) {
        prevRun.push(cab);
      } else {
        runs.push([cab]);
      }
    }

    const wallIdx = perimeterWalls.findIndex((pw) => pw.id === wall.id);
    const isBackWall = wallIdx === 0;
    const isRightReturn = wallIdx === 1 && hasRightReturn;
    const isLeftReturn =
      (wallIdx === 1 && layout === 'l_shape_left') || (wallIdx === 2 && hasLeftReturn);

    runs.forEach((run, rIdx) => {
      let startX = Math.min(...run.map((c) => c.position?.x ?? 0));
      let endX = Math.max(
        ...run.map((c) => roundMm((c.position?.x ?? 0) + getCabinetTotalWidthMm(c))),
      );
      const maxDepth = Math.max(...run.map((c) => getCabinetFootprintDepthMm(c)));
      const topY = Math.max(...run.map((c) => c.height));

      const touchesLeftWall = startX <= 45;
      const touchesRightWall = Math.abs(wall.lengthMm - endX) <= 45;
      const blockerOnLeft = tallBlockers.some((b) => {
        const bEnd = (b.position?.x ?? 0) + getCabinetTotalWidthMm(b);
        return bEnd <= startX + 45 && bEnd >= Math.max(0, startX - 1150);
      });
      const blockerOnRight = tallBlockers.some((b) => {
        const bStart = b.position?.x ?? 0;
        return bStart >= endX - 45 && bStart <= Math.min(wall.lengthMm, endX + 1150);
      });

      // Bridge cleanly ALL THE WAY into every 90° L-shape / U-shape inside corner (even over 3"-4" corner fillers & blind corners!)
      let bridgedLeftCorner = false;
      let bridgedRightCorner = false;
      const CORNER_BRIDGE_MAX_MM = 1150;

      if (isBackWall && hasRightReturn && wall.lengthMm - endX <= CORNER_BRIDGE_MAX_MM && !blockerOnRight) {
        endX = wall.lengthMm;
        bridgedRightCorner = true;
      }
      if (isBackWall && hasLeftReturn && startX <= CORNER_BRIDGE_MAX_MM && !blockerOnLeft) {
        startX = 0;
        bridgedLeftCorner = true;
      }
      if (isRightReturn && startX <= CORNER_BRIDGE_MAX_MM && !blockerOnLeft) {
        // Right return meets back wall countertop dead-flush at back wall front overhang (or wall corner if back wall has no base there)
        startX = backWallHasBaseAtRightCorner
          ? Math.min(startX, 610 + ct.frontOverhangMm)
          : 0;
        bridgedLeftCorner = true;
      }
      if (isLeftReturn && wall.lengthMm - endX <= CORNER_BRIDGE_MAX_MM && !blockerOnRight) {
        // Left return meets back wall countertop dead-flush at left 90° corner!
        endX = backWallHasBaseAtLeftCorner
          ? Math.max(endX, wall.lengthMm - (610 + ct.frontOverhangMm))
          : wall.lengthMm;
        bridgedRightCorner = true;
      }

      // Add exposed side overhang ONLY on open ends (never into walls, bridged corners, or tall appliances!)
      if (!touchesLeftWall && !blockerOnLeft && !bridgedLeftCorner) {
        startX = Math.max(0, startX - ct.sideOverhangMm);
      } else if (touchesLeftWall) {
        startX = 0;
      }
      if (!touchesRightWall && !blockerOnRight && !bridgedRightCorner) {
        endX = Math.min(wall.lengthMm, endX + ct.sideOverhangMm);
      } else if (touchesRightWall) {
        endX = wall.lengthMm;
      }

      if (endX <= startX + 10) return;

      const depthTotal = roundMm(maxDepth + ct.frontOverhangMm);
      const areaSqFt = roundMm((endX - startX) * depthTotal * SQ_MM_TO_SQ_FT, 1);
      const sinkCutouts = collectSinkCutouts(
        run,
        startX,
        endX,
        0,
        depthTotal,
        maxDepth,
        false,
        specs,
      );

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
        sinkCutouts: sinkCutouts.length > 0 ? sinkCutouts : undefined,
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
  if (!isIslandWall(wall)) return null;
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
