import type { Cabinet, Room } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';
import { DEFAULT_WALL_CABINET_ELEVATION_MM } from './layoutEngine';

export interface CeilingRunPlan {
  ceilingHeightMm: number;
  crownReserveMm: number;
  targetTopOfCabinetsMm: number;
  recommendedMode: 'single_tall_upper' | 'stacked_transom_uppers';
  /** Ideal single upper height snapped to 32mm grid (for 8ft ceilings or tall-single mode) */
  singleUpperHeightMm: number;
  /** Main lower-upper height when stacking on 9ft/10ft ceilings (e.g., 36" / 928mm) */
  stackedMainUpperHeightMm: number;
  /** Top transom upper height sitting directly on top of main upper (12"–18" snapped to 32mm grid) */
  stackedTransomHeightMm: number;
  /** Exact remaining ceiling scribe / crown height above stacked or single run */
  actualCrownGapMm: number;
  /** Tall cabinet full height snapped to 32mm box + toe kick */
  tallCabinetHeightMm: number;
}

const MIN_CEILING_SCRIBE_MM = 38; // 1.5" minimum scribe/riser so doors never scrape out-of-level drywall

/**
 * Computes real-world 32mm-system cabinet heights to run uppers & tall units cleanly to the ceiling.
 * - Always reserves crown molding height (or min 38mm ceiling scribe if crown is 'none').
 * - Snaps box heights strictly to the 32mm system grid.
 * - Automatically recommends Stacked Double-Decker Uppers (main 36" + 12"–18" transom) on ceilings >= 2650mm (~8'8"+)
 *   so doors never exceed ~42" tall and warp/sag!
 */
export function calculateCeilingRunPlan(
  ceilingHeightMm: number,
  specs: ShopSpecs,
  upperMountElevationMm = DEFAULT_WALL_CABINET_ELEVATION_MM,
): CeilingRunPlan {
  const grid = specs.systemGrid || 32;
  const requestedCrown =
    specs.crownMoldingStyle !== 'none'
      ? Math.max(MIN_CEILING_SCRIBE_MM, specs.crownMoldingHeightMm || 76)
      : MIN_CEILING_SCRIBE_MM;

  const targetTopOfCabinetsMm = roundMm(Math.max(2000, ceilingHeightMm - requestedCrown));
  const availableUpperSpan = Math.max(384, targetTopOfCabinetsMm - upperMountElevationMm);

  // Real-world best practice: single upper doors max out around 42" (1056mm–1088mm);
  // above that (9ft/10ft ceilings), stack a transom cabinet on top!
  const recommendedMode =
    availableUpperSpan > 1120 ? 'stacked_transom_uppers' : 'single_tall_upper';

  // Single tall upper height (snapped down to 32mm system module, capped at practical 48" / 1216mm)
  const singleUnits = Math.max(12, Math.min(38, Math.floor(availableUpperSpan / grid)));
  const singleUpperHeightMm = singleUnits * grid;

  // Stacked double-decker plan for 9ft / 10ft ceilings:
  // Main upper = 36" (928mm = 29U) on 9ft, or 39" (992mm = 31U) on 10ft
  const stackedMainUpperHeightMm = ceilingHeightMm >= 2950 ? 992 : 928;
  const remainingForTransom = Math.max(320, availableUpperSpan - stackedMainUpperHeightMm);
  const transomUnits = Math.max(10, Math.min(18, Math.floor(remainingForTransom / grid)));
  const stackedTransomHeightMm = transomUnits * grid;

  const actualTopY =
    recommendedMode === 'stacked_transom_uppers'
      ? upperMountElevationMm + stackedMainUpperHeightMm + stackedTransomHeightMm
      : upperMountElevationMm + singleUpperHeightMm;

  const actualCrownGapMm = roundMm(Math.max(0, ceilingHeightMm - actualTopY));

  // Tall / Pantry / Appliance cabinet height = toeKick + N*32mm matching exact top of upper run!
  const tallBoxTarget = Math.max(1800, actualTopY - specs.toeKickHeight);
  const tallUnits = Math.round(tallBoxTarget / grid);
  const tallCabinetHeightMm = roundMm(specs.toeKickHeight + tallUnits * grid);

  return {
    ceilingHeightMm,
    crownReserveMm: requestedCrown,
    targetTopOfCabinetsMm,
    recommendedMode,
    singleUpperHeightMm,
    stackedMainUpperHeightMm,
    stackedTransomHeightMm,
    actualCrownGapMm,
    tallCabinetHeightMm,
  };
}

/**
 * Generates updated cabinets (and optional stacked glass/solid transom uppers) to run a room's
 * upper and tall cabinets cleanly up to `room.ceilingHeightMm` with proper crown/scribe clearance.
 */
export function buildRunToCeilingUpdates(params: {
  room: Room;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  mode: 'single_tall_upper' | 'stacked_transom_uppers';
  glassBacklitTransoms?: boolean;
  includeTallCabinets?: boolean;
}): {
  updatedCabinets: Cabinet[];
  newTransomCabinets: Cabinet[];
  recommendedCrownHeightMm: number;
} {
  const {
    room,
    cabinets,
    specs,
    mode,
    glassBacklitTransoms = true,
    includeTallCabinets = true,
  } = params;
  const plan = calculateCeilingRunPlan(room.ceilingHeightMm, specs);

  const updatedCabinets: Cabinet[] = [];
  const newTransomCabinets: Cabinet[] = [];

  // Identify existing transom cabinets (mounted above 2150mm) so we don't double-stack
  const existingTransoms = cabinets.filter(
    (c) => c.type === 'wall' && (c.position?.y ?? 0) >= 2150,
  );
  const primaryUppers = cabinets.filter(
    (c) => c.type === 'wall' && (c.position?.y ?? 0) < 2150,
  );

  const targetTopY =
    mode === 'stacked_transom_uppers'
      ? DEFAULT_WALL_CABINET_ELEVATION_MM +
        plan.stackedMainUpperHeightMm +
        plan.stackedTransomHeightMm
      : DEFAULT_WALL_CABINET_ELEVATION_MM + plan.singleUpperHeightMm;

  const recommendedCrownHeightMm = roundMm(
    Math.max(38, Math.min(200, room.ceilingHeightMm - targetTopY)),
  );

  // 1. Update primary wall uppers
  for (const upper of primaryUppers) {
    const mountY =
      upper.position?.y > 0 && upper.position.y < 1700
        ? upper.position.y
        : DEFAULT_WALL_CABINET_ELEVATION_MM;

    if (mode === 'single_tall_upper') {
      const avail = Math.max(384, room.ceilingHeightMm - plan.crownReserveMm - mountY);
      const units = Math.max(12, Math.min(38, Math.floor(avail / (specs.systemGrid || 32))));
      const nextH = units * (specs.systemGrid || 32);
      const nextShelves = nextH >= 1000 ? 3 : nextH >= 720 ? 2 : 1;
      updatedCabinets.push({
        ...upper,
        height: nextH,
        shelfCount: Math.max(upper.shelfCount, nextShelves),
        position: { ...upper.position, y: mountY },
      });
    } else {
      // Stacked mode: main upper stays ergonomic 36"–39" and a matching transom sits directly on top!
      const mainH = plan.stackedMainUpperHeightMm;
      const transomY = roundMm(mountY + mainH);
      const transomH = plan.stackedTransomHeightMm;

      updatedCabinets.push({
        ...upper,
        height: mainH,
        shelfCount: Math.max(upper.shelfCount, 2),
        position: { ...upper.position, y: mountY },
      });

      // Update existing transom directly above this upper, OR create a brand new matching transom
      const matchingTransom = existingTransoms.find(
        (t) =>
          t.wallId === upper.wallId &&
          Math.abs((t.position?.x ?? 0) - (upper.position?.x ?? 0)) < 20,
      );

      if (matchingTransom) {
        updatedCabinets.push({
          ...matchingTransom,
          width: upper.width,
          depth: upper.depth,
          height: transomH,
          leftFillerWidth: upper.leftFillerWidth,
          rightFillerWidth: upper.rightFillerWidth,
          leftEndTreatment: upper.leftEndTreatment,
          rightEndTreatment: upper.rightEndTreatment,
          position: { ...upper.position, y: transomY },
        });
      } else {
        const idx = newTransomCabinets.length + existingTransoms.length + 1;
        newTransomCabinets.push({
          id: `cab-tr-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          roomId: room.id,
          wallId: upper.wallId,
          label: `WT${idx}`,
          name: `${Math.round(upper.width / 25.4)}" Stacked Transom Upper`,
          type: 'wall',
          width: upper.width,
          height: transomH,
          depth: upper.depth,
          position: { ...upper.position, y: transomY },
          doorConfig: { ...upper.doorConfig },
          drawerStack: [],
          shelfCount: 0,
          joineryMethod: upper.joineryMethod,
          leftFillerWidth: upper.leftFillerWidth,
          rightFillerWidth: upper.rightFillerWidth,
          leftEndTreatment: upper.leftEndTreatment,
          rightEndTreatment: upper.rightEndTreatment,
          lightingConfig: glassBacklitTransoms
            ? {
                glassDoorInsert: true,
                interiorBacklit: 'top_rear_wash',
              }
            : undefined,
          notes: `Stacked transom upper directly above ${upper.label} — runs to ${room.ceilingHeightMm}mm ceiling with crown molding.`,
        });
      }
    }
  }

  // 2. Extend tall & built-in tall appliance cabinets cleanly to match the exact top of the upper run
  if (includeTallCabinets) {
    const tallCabs = cabinets.filter(
      (c) => c.type === 'tall' || c.type === 'appliance_cabinet',
    );
    for (const tall of tallCabs) {
      const boxTarget = Math.max(1800, targetTopY - specs.toeKickHeight);
      const tallUnits = Math.round(boxTarget / (specs.systemGrid || 32));
      const nextTallH = roundMm(specs.toeKickHeight + tallUnits * (specs.systemGrid || 32));
      updatedCabinets.push({
        ...tall,
        height: nextTallH,
      });
    }
  }

  return {
    updatedCabinets,
    newTransomCabinets,
    recommendedCrownHeightMm,
  };
}
