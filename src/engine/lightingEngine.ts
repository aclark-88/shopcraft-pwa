import type { Cabinet, RoomWall } from '../types/cabinet';
import type { LedColorTempK, ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';

export interface LedGrooveSpec {
  id: string;
  cabinetId: string;
  cabinetLabel: string;
  cabinetName: string;
  zoneLabel: string;
  targetPart: string;
  grooveType: 'through_dado' | 'stopped_dado' | 'surface_corner';
  /** Length of the LED channel / groove (mm) */
  lengthMm: number;
  /** Number of runs (e.g., 2 for left+right backlit vertical gables) */
  quantity: number;
  grooveWidthMm: number;
  grooveDepthMm: number;
  /** Placement offset from reference edge (mm) */
  setbackMm: number;
  setbackReference: string;
  /** Wire exit bore callout */
  wireExitCallout: string;
  /** Non-CNC garage shop tooling setup */
  shopMethod: string;
  /** Estimated wattage for 24V COB LED tape (~10W/m) */
  watts: number;
}

export interface ProjectLightingBom {
  grooves: LedGrooveSpec[];
  litCabinetCount: number;
  totalChannelLinearMm: number;
  totalChannelLinearFt: number;
  /** Number of standard 2m (78.7") aluminum extrusion + diffuser sticks to buy (+15% waste) */
  aluminumSticks2mNeeded: number;
  /** Number of 5m (16.4 ft) 24V COB LED tape reels needed (+15% waste) */
  cobTapeReels5mNeeded: number;
  totalWatts: number;
  /** Recommended UL Class 2 24V Dimmable Driver(s) with 20% safety headroom */
  recommendedDriverSpec: string;
  recommendedDriverCount: number;
  /** Estimated 18/2 CL2 low-voltage wire footage */
  wire18_2LinearFt: number;
  /** Rough-in / pre-drywall notes (especially for floating shelves) */
  roughInChecklist: string[];
  /** Estimated total lighting hardware cost (USD) */
  estimatedLightingCostUsd: number;
}

export function getLedColorHex(tempK: LedColorTempK | undefined): string {
  if (tempK === 2700) return '#ffd28a';
  if (tempK === 4000) return '#fff8eb';
  return '#ffe4b0'; // 3000K Warm Architectural White
}

/**
 * Deterministically computes every recessed LED groove, placement setback, wire-exit bore,
 * and non-CNC milling setup for a single cabinet or floating shelf.
 */
export function getCabinetLedGrooves(
  cabinet: Cabinet,
  specs: ShopSpecs,
): LedGrooveSpec[] {
  const grooves: LedGrooveSpec[] = [];
  const T = specs.carcassThickness;
  const isCornerProfile = specs.ledChannelProfile === 'corner_45';
  const gW = isCornerProfile ? 0 : (specs.ledGrooveWidthMm ?? 17.5);
  const gD = isCornerProfile ? 0 : (specs.ledGrooveDepthMm ?? 8.5);
  const openingW = roundMm(Math.max(100, cabinet.width - 2 * T));
  const boxH =
    cabinet.type === 'wall' || cabinet.type === 'floating_shelf'
      ? cabinet.height
      : Math.max(200, cabinet.height - specs.toeKickHeight);
  const interiorH = roundMm(Math.max(100, boxH - 2 * T));

  // 1. Floating Shelf Integrated Recessed LED Grooves
  if (cabinet.type === 'floating_shelf' && cabinet.floatingShelfConfig) {
    const cfg = cabinet.floatingShelfConfig;
    if (cfg.lightingZone !== 'none') {
      const stopMargin = 25;
      const runLen = roundMm(Math.max(100, cabinet.width - stopMargin * 2));
      const isBackWash = cfg.lightingZone === 'under_back_wash';
      const defaultSetback = isBackWash ? 22 : 55;
      const setback = cfg.grooveSetbackMm ?? defaultSetback;
      const qty = cfg.lightingZone === 'top_and_under' ? 2 : 1;

      grooves.push({
        id: `${cabinet.id}-led-shelf`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        cabinetName: cabinet.name,
        zoneLabel:
          cfg.lightingZone === 'top_and_under'
            ? 'Floating Shelf Top + Under-Glow'
            : isBackWash
              ? 'Floating Shelf Back-Wall Wash'
              : 'Floating Shelf Under-Task Light',
        targetPart:
          cfg.construction === 'torsion_box'
            ? cfg.lightingZone === 'top_and_under'
              ? 'Top & Bottom Torsion Skins'
              : 'Bottom Torsion Skin'
            : 'Solid Shelf Slab (Underside)',
        grooveType: isCornerProfile ? 'surface_corner' : 'stopped_dado',
        lengthMm: runLen,
        quantity: qty,
        grooveWidthMm: gW,
        grooveDepthMm: gD,
        setbackMm: setback,
        setbackReference: isBackWash ? 'from wall back edge' : 'from front shelf edge',
        wireExitCallout:
          cfg.construction === 'torsion_box'
            ? 'Drill Ø10mm wire hole inside groove end into hollow torsion cavity → exit through rear mounting cleat to pre-wired wall 18/2 whip'
            : 'Route 10×10mm rear wire chase slot in back face + drill Ø10mm feed bore from groove end to pre-wired wall 18/2 whip',
        shopMethod: isCornerProfile
          ? 'Surface-mount 45° V-channel along rear bottom corner'
          : `Router Table w/ start & stop witness blocks clamped ${stopMargin}mm from each end (or Plunge Router on Festool track) — ${gW}mm W × ${gD}mm D`,
        watts: roundMm(((runLen * qty) / 1000) * 10, 1),
      });
    }
    return grooves;
  }

  const light = cabinet.lightingConfig;
  if (!light) return grooves;

  // 2. Under-Cabinet Task / Ledgestone Wall-Wash Lighting (Wall Uppers)
  if (cabinet.type === 'wall' && light.underCabinet && light.underCabinet !== 'none') {
    const isBackWash = light.underCabinet === 'back_wash';
    const setback = light.grooveSetbackOverrideMm ?? (isBackWash ? 30 : 60);
    const runLen = openingW;
    grooves.push({
      id: `${cabinet.id}-led-undercab`,
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      cabinetName: cabinet.name,
      zoneLabel: isBackWash ? 'Under-Cabinet Wall Wash' : 'Under-Cabinet Task Light',
      targetPart: 'Carcass Bottom Deck (Underside)',
      grooveType: isCornerProfile ? 'surface_corner' : 'through_dado',
      lengthMm: runLen,
      quantity: 1,
      grooveWidthMm: gW,
      grooveDepthMm: gD,
      setbackMm: setback,
      setbackReference: isBackWash ? 'from back edge (wall wash)' : 'from front edge (counter task)',
      wireExitCallout:
        'Drill Ø10mm exit bore at rear-end of groove up behind inset/captured back panel → run 18/2 CL2 wire up wall chase to 24V driver above crown',
      shopMethod: isCornerProfile
        ? 'Mount 45° corner channel at underside rear wall corner'
        : `DeWalt Table Saw Dado Stack (or Router Table) BEFORE carcass assembly — full-width through-dado ${gW}mm W × ${gD}mm D at ${setback}mm ${isBackWash ? 'from back' : 'from front'}`,
      watts: roundMm((runLen / 1000) * 10, 1),
    });
  }

  // 3. Backlit / Interior Display Cabinet Lighting (Glass Doors / Open Bar Uppers / Tall Displays)
  if (light.interiorBacklit && light.interiorBacklit !== 'none') {
    if (light.interiorBacklit === 'rear_vertical_pair') {
      const setback = light.grooveSetbackOverrideMm ?? 20;
      grooves.push({
        id: `${cabinet.id}-led-backlit-rear`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        cabinetName: cabinet.name,
        zoneLabel: 'Backlit Interior (Dual Vertical Rear Channels)',
        targetPart: 'Carcass Left & Right Sides (Inside Face)',
        grooveType: isCornerProfile ? 'surface_corner' : 'through_dado',
        lengthMm: interiorH,
        quantity: 2,
        grooveWidthMm: gW,
        grooveDepthMm: gD,
        setbackMm: setback,
        setbackReference: 'in front of interior back panel',
        wireExitCallout:
          'Drill Ø10mm bore at top of each side groove through carcass top deck into crown chase; shelves automatically trimmed −20mm deep so light washes cleanly behind every shelf',
        shopMethod: isCornerProfile
          ? 'Mount 45° corner extrusion vertically along both inside rear corners'
          : `Table Saw Dado Stack (or Router Table) BEFORE assembly on inside face of both gables — ${gW}mm W × ${gD}mm D set ${setback}mm in from back panel`,
        watts: roundMm(((interiorH * 2) / 1000) * 10, 1),
      });
    } else if (light.interiorBacklit === 'front_vertical_pair') {
      const setback = light.grooveSetbackOverrideMm ?? 58;
      grooves.push({
        id: `${cabinet.id}-led-backlit-front`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        cabinetName: cabinet.name,
        zoneLabel: 'Interior Display (Dual Front Vertical Channels)',
        targetPart: 'Carcass Left & Right Sides (Inside Face)',
        grooveType: isCornerProfile ? 'surface_corner' : 'through_dado',
        lengthMm: interiorH,
        quantity: 2,
        grooveWidthMm: gW,
        grooveDepthMm: gD,
        setbackMm: setback,
        setbackReference: 'back from front edge (clears 37mm Blum hinge plates)',
        wireExitCallout:
          'Drill Ø10mm bore at top of both vertical grooves through top deck into hidden crown driver bay',
        shopMethod: isCornerProfile
          ? 'Mount 45° angled extrusion vertically behind hinge line aiming inward'
          : `Table Saw Dado Stack / Router Table BEFORE assembly — ${gW}mm W × ${gD}mm D set ${setback}mm from front edge (clears 37mm 32mm-system hinge line)`,
        watts: roundMm(((interiorH * 2) / 1000) * 10, 1),
      });
    } else if (light.interiorBacklit === 'top_rear_wash') {
      const setback = light.grooveSetbackOverrideMm ?? 25;
      grooves.push({
        id: `${cabinet.id}-led-backlit-top`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        cabinetName: cabinet.name,
        zoneLabel: 'Backlit Interior (Top Rear Wall-Wash)',
        targetPart: 'Carcass Top Deck (Underside)',
        grooveType: isCornerProfile ? 'surface_corner' : 'through_dado',
        lengthMm: openingW,
        quantity: 1,
        grooveWidthMm: gW,
        grooveDepthMm: gD,
        setbackMm: setback,
        setbackReference: 'from interior back panel',
        wireExitCallout:
          'Drill Ø10mm bore straight up through carcass top deck inside groove end to crown driver',
        shopMethod: isCornerProfile
          ? 'Mount 45° corner channel at top-rear inside corner'
          : `Table Saw Dado Stack / Router Table BEFORE assembly on underside of Top Deck — ${gW}mm W × ${gD}mm D set ${setback}mm from back`,
        watts: roundMm((openingW / 1000) * 10, 1),
      });
    }
  }

  // 4. Toe-Kick / Island Under-Overhang Accent LED
  if (
    cabinet.type !== 'wall' &&
    cabinet.type !== 'undercounter_appliance_opening' &&
    light.toeKickAccent
  ) {
    grooves.push({
      id: `${cabinet.id}-led-toekick`,
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      cabinetName: cabinet.name,
      zoneLabel: 'Toe-Kick Floor Accent Glow',
      targetPart: 'Carcass Bottom Deck (Underside Front Overhang)',
      grooveType: isCornerProfile ? 'surface_corner' : 'through_dado',
      lengthMm: cabinet.width,
      quantity: 1,
      grooveWidthMm: gW,
      grooveDepthMm: gD,
      setbackMm: 18,
      setbackReference: 'back from front carcass edge (hidden under toe-kick overhang)',
      wireExitCallout:
        'Route 18/2 low-voltage tail through Ø10mm hole in toe-kick ladder front rail into recessed hollow toe-kick plenum to nearest base driver bay',
      shopMethod: isCornerProfile
        ? 'Mount 45° channel tucked into underside overhang above toe-kick'
        : `Table Saw Dado Stack / Router Table on underside of Bottom Deck — ${gW}mm W × ${gD}mm D set 18mm from front edge`,
      watts: roundMm((cabinet.width / 1000) * 8, 1),
    });
  }

  return grooves;
}

/**
 * Aggregates all LED channels, 24V COB tape reels, UL Class 2 dimmable drivers,
 * wire lengths, and pre-drywall rough-in notes across a room or whole project.
 */
export function calculateProjectLightingBom(
  cabinets: Cabinet[],
  specs: ShopSpecs,
  walls: RoomWall[] = [],
): ProjectLightingBom {
  const grooves = cabinets.flatMap((c) => getCabinetLedGrooves(c, specs));
  const litCabinetIds = new Set(grooves.map((g) => g.cabinetId));

  const totalChannelLinearMm = roundMm(
    grooves.reduce((sum, g) => sum + g.lengthMm * g.quantity, 0),
  );
  const totalChannelLinearFt = roundMm((totalChannelLinearMm / 1000) * 3.28084, 1);

  const withWasteMeters = (totalChannelLinearMm / 1000) * 1.15;
  const aluminumSticks2mNeeded =
    totalChannelLinearMm > 0 ? Math.max(1, Math.ceil(withWasteMeters / 2.0)) : 0;
  const cobTapeReels5mNeeded =
    totalChannelLinearMm > 0 ? Math.max(1, Math.ceil(withWasteMeters / 5.0)) : 0;

  const totalWatts = roundMm(
    grooves.reduce((sum, g) => sum + g.watts, 0),
    1,
  );
  // Size UL Class 2 24V drivers with 20% safety headroom (max 96W per Class 2 output)
  const requiredDriverWatts = Math.ceil(totalWatts * 1.2);
  let recommendedDriverCount = 0;
  let recommendedDriverSpec = 'None required (no LED zones active)';
  if (requiredDriverWatts > 0) {
    if (requiredDriverWatts <= 48) {
      recommendedDriverCount = 1;
      recommendedDriverSpec = '1 × 60W 24V Dimmable UL Class 2 Driver (Triac/Lutron)';
    } else if (requiredDriverWatts <= 85) {
      recommendedDriverCount = 1;
      recommendedDriverSpec = '1 × 96W 24V Dimmable UL Class 2 Driver (Triac/Lutron)';
    } else {
      recommendedDriverCount = Math.ceil(requiredDriverWatts / 85);
      recommendedDriverSpec = `${recommendedDriverCount} × 96W 24V Dimmable UL Class 2 Drivers (split by zone: Uppers / Backlit / Shelves)`;
    }
  }

  const wire18_2LinearFt =
    litCabinetIds.size > 0 ? Math.ceil(litCabinetIds.size * 12 + totalChannelLinearFt * 0.5) : 0;

  const roughInChecklist: string[] = [];
  const hasLitShelves = cabinets.some(
    (c) =>
      c.type === 'floating_shelf' &&
      c.floatingShelfConfig &&
      c.floatingShelfConfig.lightingZone !== 'none',
  );
  const hasLedgestone = walls.some((w) => w.hasLedgestoneBacksplash);
  const hasBacklit = cabinets.some(
    (c) => c.lightingConfig?.interiorBacklit && c.lightingConfig.interiorBacklit !== 'none',
  );
  const hasUnderCab = cabinets.some(
    (c) => c.lightingConfig?.underCabinet && c.lightingConfig.underCabinet !== 'none',
  );
  const hasToeKick = cabinets.some((c) => c.lightingConfig?.toeKickAccent);

  if (hasLitShelves) {
    roughInChecklist.push(
      'PRE-DRYWALL CRITICAL: Stub 18/2 CL2 low-voltage wire whips out of wall framing centered behind every lit Floating Shelf mounting bracket before drywall/stone.',
    );
  }
  if (hasUnderCab) {
    roughInChecklist.push(
      'Place 24V dimmable driver(s) in an accessible vented bay (above fridge upper or inside pantry/sink base) and stub switched 120V AC there — never bury a driver behind drywall.',
    );
  }
  if (hasBacklit) {
    roughInChecklist.push(
      'Backlit Uppers: Use continuous 24V high-CRI (95+) COB LED tape + milky opal diffuser so zero individual dots reflect off glassware or painted backs.',
    );
  }
  if (hasLedgestone) {
    roughInChecklist.push(
      'Ledgestone Backsplash Note: Use "Front-Set Task (60mm from front)" on uppers to illuminate prep counters cleanly, or "Back-Wall Wash (22–30mm from back)" on shelves to graze natural stone texture.',
    );
  }
  if (hasToeKick) {
    roughInChecklist.push(
      'Toe-Kick Accent: Run low-voltage 18/2 home-run wire inside hollow toe-kick plenum to base sink or pantry driver bay on a separate smart dimmer zone.',
    );
  }

  // Realistic online/shop pricing: ~$14 per 2m aluminum stick w/ diffuser, ~$38 per 5m 24V COB reel, ~$65 per 96W dimmable driver, ~$0.35/ft 18/2 wire
  const estimatedLightingCostUsd =
    totalChannelLinearMm > 0
      ? roundMm(
          aluminumSticks2mNeeded * 14 +
            cobTapeReels5mNeeded * 38 +
            recommendedDriverCount * 65 +
            wire18_2LinearFt * 0.35,
          2,
        )
      : 0;

  return {
    grooves,
    litCabinetCount: litCabinetIds.size,
    totalChannelLinearMm,
    totalChannelLinearFt,
    aluminumSticks2mNeeded,
    cobTapeReels5mNeeded,
    totalWatts,
    recommendedDriverSpec,
    recommendedDriverCount,
    wire18_2LinearFt,
    roughInChecklist,
    estimatedLightingCostUsd,
  };
}
