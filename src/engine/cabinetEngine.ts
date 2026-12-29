import type {
  BlumDrawerCalculation,
  Cabinet,
  CabinetBuildResult,
  CutPart,
  EdgeBandingSides,
  HardwareSummary,
  ShakerFrontCalculation,
  ValidationIssue,
} from '../types/cabinet';
import { getBlumSlideSpec, type CrownMoldingStyle, type ShopSpecs, type StandardBlumSlideLength } from '../types/specs';
import { roundMm } from '../utils/units';
import {
  calculate32mmFrontHeight,
  calculateBlumDrawerBox,
  calculateDoorOverlay,
  calculateDoorWidth,
  calculateShakerFront,
  calculateSystemHoleLayout,
} from './math';
import { getCabinetLedGrooves } from './lightingEngine';

const NO_EDGE: EdgeBandingSides = {
  length1: false,
  length2: false,
  width1: false,
  width2: false,
};

function computeEdgeBandingLinearMm(
  length: number,
  width: number,
  sides: EdgeBandingSides,
): number {
  let total = 0;
  if (sides.length1) total += length;
  if (sides.length2) total += length;
  if (sides.width1) total += width;
  if (sides.width2) total += width;
  return roundMm(total);
}

function makePart(
  params: Omit<CutPart, 'edgeBandingLinearMm' | 'edgeBanding'> & { edgeBanding?: EdgeBandingSides },
): CutPart {
  const edgeBanding = params.edgeBanding ?? NO_EDGE;
  return {
    ...params,
    length: roundMm(params.length),
    width: roundMm(params.width),
    thickness: roundMm(params.thickness),
    edgeBanding,
    edgeBandingLinearMm: computeEdgeBandingLinearMm(params.length, params.width, edgeBanding),
  };
}

function hingesPerDoor(doorHeightMm: number): number {
  if (doorHeightMm > 1600) return 4;
  if (doorHeightMm > 900) return 3;
  return 2;
}

function appendShakerParts(
  parts: CutPart[],
  cabinet: Cabinet,
  calc: ShakerFrontCalculation,
  specs: ShopSpecs,
  quantity: number,
  options?: { isGlassInsert?: boolean },
): void {
  const isGlass = Boolean(options?.isGlassInsert);

  // Flat Panel Slab door style -> emit 1-piece edge-banded slab front (unless glass frame door requested!)
  if (specs.doorStyle === 'flat_panel' && !isGlass) {
    parts.push(
      makePart({
        id: `${cabinet.id}-${calc.id}-stiles`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: `${calc.label} — Flat Slab Panel`,
        category: 'shaker_front',
        materialGroup: 'carcass_ply',
        materialLabel: `Flat Slab Front (${specs.shakerThickness}mm)`,
        length: calc.frontHeight,
        width: calc.frontWidth,
        thickness: calc.frameThickness,
        quantity,
        grainLocked: true,
        edgeBanding: { length1: true, length2: true, width1: true, width2: true },
        millingNotes: [
          `1-piece modern flat slab front (edge-band all 4 sides at ${specs.edgeBandingThickness}mm)`,
        ],
        finishTags: [
          specs.finishType === 'painted'
            ? `Painted (${specs.paintColorHex})`
            : `Wood Grain (${specs.woodSpecies})`,
        ],
      }),
    );
    return;
  }

  const insetNote =
    specs.doorStyle === 'beaded_inset'
      ? 'Beaded Inset profile: add 1/4" quarter-round bead around surrounding frame opening'
      : specs.doorStyle === 'inset'
        ? 'Flush Inset style: fit flush inside surrounding frame with uniform reveal'
        : null;
  const stileGrooveNote = isGlass
    ? `Router table rabbet bit (back side): 9.5mm W × 9.5mm D glass rabbet + clear silicone retainer strip (tempered glass insert: ${Math.max(0, calc.centerPanelWidth)} × ${Math.max(0, calc.centerPanelHeight)}mm)`
    : `Router table groove bit: ${specs.shakerPanelThickness}mm W × ${specs.shakerGrooveDepth}mm D full-length inside edge`;
  const railTenonNote = isGlass
    ? `Router table glass-frame tenon & rabbet: ${specs.shakerGrooveDepth}mm stub tenon on both ends + 9.5mm back glass rabbet (open frame for backlit display)`
    : `Router table tenon & groove bits: ${specs.shakerPanelThickness}mm groove + ${specs.shakerGrooveDepth}mm stub tenon on both ends (cut length includes +${roundMm(2 * specs.shakerGrooveDepth)}mm for tenons)`;
  const narrowNote = calc.usedNarrowRail
    ? `Shallow drawer narrow rail (${calc.railWidth}mm)`
    : `Standard Shaker rail (${calc.railWidth}mm)`;

  parts.push(
    makePart({
      id: `${cabinet.id}-${calc.id}-stiles`,
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      name: `${calc.label} — Stiles`,
      category: 'shaker_front',
      materialGroup: 'shaker_frame_hardwood',
      materialLabel: `Shaker Hardwood (${specs.shakerThickness}mm)`,
      length: calc.stileLength,
      width: calc.stileWidth,
      thickness: calc.frameThickness,
      quantity: 2 * quantity,
      grainLocked: true,
      millingNotes: insetNote ? [stileGrooveNote, insetNote] : [stileGrooveNote],
      finishTags: [],
    }),
  );

  parts.push(
    makePart({
      id: `${cabinet.id}-${calc.id}-rails`,
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      name: `${calc.label} — Rails`,
      category: 'shaker_front',
      materialGroup: 'shaker_frame_hardwood',
      materialLabel: `Shaker Hardwood (${specs.shakerThickness}mm)`,
      length: calc.railLength,
      width: calc.railWidth,
      thickness: calc.frameThickness,
      quantity: 2 * quantity,
      grainLocked: true,
      millingNotes: [railTenonNote, narrowNote],
      finishTags: [],
    }),
  );

  if (!isGlass) {
    parts.push(
      makePart({
        id: `${cabinet.id}-${calc.id}-panel`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: `${calc.label} — Center Panel`,
        category: 'shaker_front',
        materialGroup: 'shaker_panel',
        materialLabel: `Shaker Center Panel (${specs.shakerPanelThickness}mm)`,
        length: Math.max(0, calc.centerPanelHeight),
        width: Math.max(0, calc.centerPanelWidth),
        thickness: calc.panelThickness,
        quantity,
        grainLocked: true,
        millingNotes: [
          `Floats in ${specs.shakerGrooveDepth}mm router-table groove (${specs.shakerPanelClearance}mm total / ${roundMm(specs.shakerPanelClearance / 2)}mm per side clearance)`,
        ],
        finishTags: [],
      }),
    );
  }
}

function appendBlumDrawerBoxParts(
  parts: CutPart[],
  cabinet: Cabinet,
  drawer: BlumDrawerCalculation,
  specs: ShopSpecs,
): void {
  const bore = drawer.rearHookBore;
  const grooveDepth = roundMm(Math.min(6, specs.drawerBoxThickness / 2));

  // Drawer Sides (2x)
  parts.push(
    makePart({
      id: `${cabinet.id}-${drawer.slotId}-box-sides`,
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      name: `${drawer.label} — Drawer Sides`,
      category: 'drawer_box',
      materialGroup: 'drawer_box_maple',
      materialLabel: `1/2" Maple Drawer Stock (${specs.drawerBoxThickness}mm)`,
      length: drawer.boxDepth,
      width: drawer.maxBoxHeight,
      thickness: specs.drawerBoxThickness,
      quantity: 2,
      grainLocked: true,
      millingNotes: [
        `${drawer.slideLabel} (${drawer.slideLength}mm)`,
        `Bottom groove: ${specs.drawerBottomThickness}mm W × ${grooveDepth}mm D, ${drawer.bottomRecess}mm up from bottom`,
      ],
      finishTags: ['Clear Topcoat'],
    }),
  );

  const joineryMethod = specs.drawerJoineryMethod ?? 'pocket_hole';
  const rabbetDepth = joineryMethod === 'rabbet_staple' ? 6 : 0;
  const subFrontAndBackCutLength = roundMm(drawer.insideWidth + 2 * rabbetDepth);
  const capturedBackNotchMin = roundMm(Math.max(0, drawer.rearNotchWidth - specs.drawerBoxThickness));
  const capturedBackNotchCut = Math.ceil(capturedBackNotchMin + 2);
  const outerClearancePerSide = roundMm((drawer.openingWidth - drawer.outsideWidth) / 2);

  const drawerJoineryNote =
    joineryMethod === 'pocket_hole'
      ? 'Captured between sides: Outward pocket holes on sub-front & back (≥32mm up, 1" fine pan-head SML-F1, spotless outer sides)'
      : joineryMethod === 'rabbet_staple'
        ? `6mm×${specs.drawerBoxThickness}mm inside-end rabbets on sub-front & back (cut length = Inside W + 12mm so assembled Inside W stays exact ${drawer.insideWidth}mm)`
        : 'Captured between sides: Butt joints + 1-1/4" 18ga narrow crown staples';

  // Drawer Sub-Front (1x — captured between sides; exact cut width = Opening - 42mm for 563H/763 or -49mm for 563F!)
  parts.push(
    makePart({
      id: `${cabinet.id}-${drawer.slotId}-box-front`,
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      name: `${drawer.label} — Drawer Sub-Front`,
      category: 'drawer_box',
      materialGroup: 'drawer_box_maple',
      materialLabel: `1/2" Maple Drawer Stock (${specs.drawerBoxThickness}mm)`,
      length: subFrontAndBackCutLength,
      width: drawer.maxBoxHeight,
      thickness: specs.drawerBoxThickness,
      quantity: 1,
      grainLocked: true,
      millingNotes: [
        `Inside drawer width (Blum spec): ${drawer.insideWidth}mm (Opening ${drawer.openingWidth}mm − ${drawer.insideWidthDeduction}mm)`,
        `Outside drawer box width: ${drawer.outsideWidth}mm (${outerClearancePerSide}mm gap/side + ${specs.drawerBoxThickness}mm side = ${roundMm(drawer.insideWidthDeduction / 2)}mm/side)`,
        `Bottom groove: ${drawer.bottomRecess}mm recess`,
        drawerJoineryNote,
      ],
      finishTags: ['Clear Topcoat'],
    }),
  );

  // Drawer Back (1x — captured between sides, notched & bored for Blum undermount hooks)
  parts.push(
    makePart({
      id: `${cabinet.id}-${drawer.slotId}-box-back`,
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      name: `${drawer.label} — Drawer Back`,
      category: 'drawer_box',
      materialGroup: 'drawer_box_maple',
      materialLabel: `1/2" Maple Drawer Stock (${specs.drawerBoxThickness}mm)`,
      length: subFrontAndBackCutLength,
      width: drawer.maxBoxHeight,
      thickness: specs.drawerBoxThickness,
      quantity: 1,
      grainLocked: true,
      millingNotes: [
        `Inside drawer width (Blum spec): ${drawer.insideWidth}mm (Opening ${drawer.openingWidth}mm − ${drawer.insideWidthDeduction}mm)`,
        `Rear Notch (each side): ${drawer.rearNotchWidth}mm from box outside × ${drawer.rearNotchHeight}mm H (cut ${capturedBackNotchCut}×${drawer.rearNotchHeight}mm on captured back beyond ${specs.drawerBoxThickness}mm side)`,
        `Rear Hook Bore (each side): Ø${bore.diameter}mm × ${bore.depth}mm deep, ${bore.heightFromBottomUnderside}mm up from underside of bottom, ${bore.insetFromInsideSide}mm in from inside of side`,
      ],
      finishTags: ['Clear Topcoat'],
    }),
  );

  // Drawer Bottom (1x — 1/4" plywood)
  parts.push(
    makePart({
      id: `${cabinet.id}-${drawer.slotId}-box-bottom`,
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      name: `${drawer.label} — Drawer Bottom`,
      category: 'drawer_box',
      materialGroup: 'drawer_bottom_ply',
      materialLabel: `1/4" Drawer Bottom Ply (${specs.drawerBottomThickness}mm)`,
      length: drawer.bottomDepth,
      width: drawer.bottomWidth,
      thickness: specs.drawerBottomThickness,
      quantity: 1,
      grainLocked: false,
      millingNotes: [`Recessed ${drawer.bottomRecess}mm from bottom edge of drawer sides`],
      finishTags: ['Clear Topcoat'],
    }),
  );
}

export function isCrownEligibleCabinet(cabinet: Cabinet): boolean {
  return (
    cabinet.type === 'wall' ||
    cabinet.type === 'tall' ||
    (cabinet.type === 'appliance_cabinet' && cabinet.height > 1100)
  );
}

/**
 * Single source of truth for whether a specific cabinet gets crown molding,
 * combining per-cabinet `crownMolding` (`true`/`false`/`undefined`) with room ShopSpecs.
 */
export function getCabinetEffectiveCrown(
  cabinet: Cabinet,
  specs: ShopSpecs,
): { enabled: boolean; style: CrownMoldingStyle; heightMm: number } {
  if (!isCrownEligibleCabinet(cabinet)) {
    return { enabled: false, style: 'none', heightMm: 0 };
  }
  const roomStyle: CrownMoldingStyle = specs.crownMoldingStyle ?? 'none';
  const roomHeight = specs.crownMoldingHeightMm > 0 ? specs.crownMoldingHeightMm : 76;

  if (cabinet.crownMolding === false) {
    return { enabled: false, style: 'none', heightMm: 0 };
  }
  if (cabinet.crownMolding === true) {
    return {
      enabled: true,
      style: roomStyle !== 'none' ? roomStyle : 'shaker_fascia',
      heightMm: roomHeight,
    };
  }
  if (roomStyle === 'none') {
    return { enabled: false, style: 'none', heightMm: 0 };
  }
  return {
    enabled: true,
    style: roomStyle,
    heightMm: roomHeight,
  };
}

export interface CustomGeometryMetrics {
  shape: 'rectangular' | 'angled_left' | 'angled_right' | 'diagonal_corner';
  leftDepthMm: number;
  rightDepthMm: number;
  maxDepthMm: number;
  returnLegDepthMm: number;
  frontFaceWidthMm: number;
  frontAngleDeg: number;
}

/**
 * Single source of truth for rectangular, tapered/angled-wall, and 45° diagonal corner cabinet geometry.
 */
export function getCustomGeometryMetrics(cabinet: Cabinet): CustomGeometryMetrics {
  const cfg = cabinet.customConfig;
  const shape = cfg?.shape ?? 'rectangular';

  if (shape === 'diagonal_corner') {
    const defaultLeg = cabinet.type === 'wall' ? 330 : 610;
    const returnLegDepthMm = roundMm(
      Math.min(cabinet.width - 140, Math.max(180, cfg?.cornerReturnDepthMm ?? defaultLeg)),
    );
    const wing = Math.max(140, cabinet.width - returnLegDepthMm);
    return {
      shape,
      leftDepthMm: returnLegDepthMm,
      rightDepthMm: returnLegDepthMm,
      maxDepthMm: cabinet.width, // Square L-footprint (width x width)
      returnLegDepthMm,
      frontFaceWidthMm: roundMm(Math.SQRT2 * wing),
      frontAngleDeg: 45,
    };
  }

  if (shape === 'angled_left' || shape === 'angled_right') {
    const leftDepthMm = roundMm(Math.max(150, cfg?.leftSideDepthMm ?? cabinet.depth));
    const rightDepthMm = roundMm(Math.max(150, cfg?.rightSideDepthMm ?? cabinet.depth));
    const delta = Math.abs(leftDepthMm - rightDepthMm);
    return {
      shape,
      leftDepthMm,
      rightDepthMm,
      maxDepthMm: Math.max(leftDepthMm, rightDepthMm),
      returnLegDepthMm: Math.min(leftDepthMm, rightDepthMm),
      frontFaceWidthMm: roundMm(Math.hypot(cabinet.width, delta)),
      frontAngleDeg: roundMm((Math.atan2(delta, cabinet.width) * 180) / Math.PI, 1),
    };
  }

  return {
    shape: 'rectangular',
    leftDepthMm: cabinet.depth,
    rightDepthMm: cabinet.depth,
    maxDepthMm: cabinet.depth,
    returnLegDepthMm: cabinet.depth,
    frontFaceWidthMm: cabinet.width,
    frontAngleDeg: 0,
  };
}

/**
 * Deterministic Cabinet-to-Parts Engine.
 * Computes every carcass panel, back, nailer, toe-kick, Blum drawer box, 5-piece Shaker front,
 * 32mm system hole layout, hardware count, and conflict warning directly from Cabinet + ShopSpecs.
 */
export function buildCabinet(cabinet: Cabinet, specs: ShopSpecs): CabinetBuildResult {
  const parts: CutPart[] = [];
  const drawers: BlumDrawerCalculation[] = [];
  const shakerFronts: ShakerFrontCalculation[] = [];
  const issues: ValidationIssue[] = [];

  const T = specs.carcassThickness;
  const joineryLabel =
    cabinet.joineryMethod === 'domino'
      ? 'Festool Domino DF 500'
      : cabinet.joineryMethod === 'zeta_p2'
        ? 'Lamello Zeta P2 (Clamex/Tenso)'
        : '1-5/8" Cabinet Screws & 18ga Crown Staples';

  const overlayCalc = calculateDoorOverlay(specs);
  const slidesByLength: Record<StandardBlumSlideLength, number> = {
    381: 0,
    457: 0,
    533: 0,
  };
  let hingesCount = 0;
  let shelfPinsCount = 0;
  let joineryJoints = 0;

  // --- Shared Filler Strips, Exposed End Panels & Faux-Inset Framing Rails ---
  const fauxFlushDepth = roundMm(
    cabinet.depth + specs.shakerThickness + (specs.doorBumperGap ?? 2),
  );
  const fauxPullForwardMm = roundMm(specs.shakerThickness + (specs.doorBumperGap ?? 2));
  const totalSpanWithFillers = roundMm(
    cabinet.width + (cabinet.leftFillerWidth ?? 0) + (cabinet.rightFillerWidth ?? 0),
  );

  const addFillers = (fillerHeight: number) => {
    const fillerNote = specs.fauxInsetMode
      ? `Faux-Inset flush mount: pull forward +${fauxPullForwardMm}mm flush with closed door faces (mount to recessed cleat; hold ${specs.revealGap}mm reveal to door edge for Blum 110° hinge swing)`
      : 'Scribe to wall on site';

    if (cabinet.leftFillerWidth && cabinet.leftFillerWidth > 0) {
      const isCornerFiller = cabinet.leftFillerWidth >= 70;
      parts.push(
        makePart({
          id: `${cabinet.id}-filler-left`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: isCornerFiller
            ? 'Left 90° Corner / Clearance Filler Strip'
            : specs.fauxInsetMode
              ? 'Left Flush Faux-Inset Stile / Scribe Filler'
              : 'Left Wall/Scribe Filler',
          category: 'filler_panel',
          materialGroup: 'shaker_frame_hardwood',
          materialLabel: `Filler / Scribe Stock (${specs.shakerThickness}mm)`,
          length: fillerHeight,
          width: cabinet.leftFillerWidth,
          thickness: specs.shakerThickness,
          quantity: 1,
          grainLocked: true,
          millingNotes: [fillerNote],
          finishTags: specs.fauxInsetMode ? ['Faux-Inset Flush Trim'] : [],
        }),
      );
      // Recessed 3/4" ply backing/return cleat behind filler strip (counted in sheet goods!)
      parts.push(
        makePart({
          id: `${cabinet.id}-filler-left-cleat`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: isCornerFiller
            ? 'Left Corner Filler Mounting Return Cleat'
            : 'Left Filler Mounting Cleat',
          category: 'filler_panel',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${T}mm)`,
          length: roundMm(Math.max(50, fillerHeight - 4)),
          width: 65,
          thickness: T,
          quantity: 1,
          grainLocked: false,
          millingNotes: ['Pocket-screw or Domino flush behind filler face & fasten through cabinet side'],
          finishTags: [],
        }),
      );
    }
    if (cabinet.rightFillerWidth && cabinet.rightFillerWidth > 0) {
      const isCornerFiller = cabinet.rightFillerWidth >= 70;
      parts.push(
        makePart({
          id: `${cabinet.id}-filler-right`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: isCornerFiller
            ? 'Right 90° Corner / Clearance Filler Strip'
            : specs.fauxInsetMode
              ? 'Right Flush Faux-Inset Stile / Scribe Filler'
              : 'Right Wall/Scribe Filler',
          category: 'filler_panel',
          materialGroup: 'shaker_frame_hardwood',
          materialLabel: `Filler / Scribe Stock (${specs.shakerThickness}mm)`,
          length: fillerHeight,
          width: cabinet.rightFillerWidth,
          thickness: specs.shakerThickness,
          quantity: 1,
          grainLocked: true,
          millingNotes: [fillerNote],
          finishTags: specs.fauxInsetMode ? ['Faux-Inset Flush Trim'] : [],
        }),
      );
      // Recessed 3/4" ply backing/return cleat behind filler strip (counted in sheet goods!)
      parts.push(
        makePart({
          id: `${cabinet.id}-filler-right-cleat`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: isCornerFiller
            ? 'Right Corner Filler Mounting Return Cleat'
            : 'Right Filler Mounting Cleat',
          category: 'filler_panel',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${T}mm)`,
          length: roundMm(Math.max(50, fillerHeight - 4)),
          width: 65,
          thickness: T,
          quantity: 1,
          grainLocked: false,
          millingNotes: ['Pocket-screw or Domino flush behind filler face & fasten through cabinet side'],
          finishTags: [],
        }),
      );
    }

    // Real-World Architectural Crown Starter Riser & Optional Under-Cab Light Rail
    // (Zero unrealistic floating face-frame bars around doors or colliding with countertops!)
    const effectiveCrown = getCabinetEffectiveCrown(cabinet, specs);
    if (effectiveCrown.enabled && effectiveCrown.heightMm > 0) {
      const crownH = effectiveCrown.heightMm;
      const crownStyle = effectiveCrown.style;
      const riserH =
        crownStyle === 'shaker_fascia'
          ? crownH
          : roundMm(Math.min(50, Math.max(25, crownH * 0.35)));
      parts.push(
        makePart({
          id: `${cabinet.id}-crown-riser`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name:
            crownStyle === 'shaker_fascia'
              ? 'Ceiling Scribe Fascia / Shaker Crown Riser'
              : 'Crown Molding Starter Riser Cleat',
          category: 'filler_panel',
          materialGroup: 'shaker_frame_hardwood',
          materialLabel: `Crown / Riser Trim (${specs.shakerThickness}mm)`,
          length: totalSpanWithFillers,
          width: riserH,
          thickness: specs.shakerThickness,
          quantity: 1,
          grainLocked: true,
          millingNotes: [
            crownStyle === 'shaker_fascia'
              ? `Scribe top edge to ceiling contour; mount flush with closed doors (+${fauxPullForwardMm}mm)`
              : `Mount atop carcass flush with door faces (+${fauxPullForwardMm}mm) so doors clear ${crownH}mm crown molding`,
          ],
          finishTags: ['Crown & Ceiling Trim'],
        }),
      );
    }

    if (cabinet.type === 'wall' && specs.showUnderCabLightRail) {
      parts.push(
        makePart({
          id: `${cabinet.id}-under-cab-light-rail`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Under-Cabinet Light Rail Molding',
          category: 'filler_panel',
          materialGroup: 'shaker_frame_hardwood',
          materialLabel: `Light Rail Trim (${specs.shakerThickness}mm)`,
          length: totalSpanWithFillers,
          width: 28,
          thickness: specs.shakerThickness,
          quantity: 1,
          grainLocked: true,
          millingNotes: [
            'Clean 1-1/8" under-cabinet light rail tucked cleanly under bottom deck (conceals surface/angled LED tape)',
          ],
          finishTags: ['Light Rail Trim'],
        }),
      );
    }

    // Applied Exposed End Treatments (Decorative 5-Piece Shaker End Panel or 1/4" Veneer Skin)
    // REAL-WORLD RULE: Never apply an end panel on the same side as a wall scribe / filler strip!
    const addEndPanelTreatment = (
      side: 'left' | 'right',
      treatment: Cabinet['leftEndTreatment'],
    ) => {
      const sideFiller =
        side === 'left' ? (cabinet.leftFillerWidth ?? 0) : (cabinet.rightFillerWidth ?? 0);
      if (sideFiller > 0) return; // Scribe/filler occupies this side — never double-trim!
      if (!treatment || treatment === 'raw' || treatment === 'finished_veneer') return;
      const sideTitle = side === 'left' ? 'Left' : 'Right';
      if (treatment === 'applied_shaker_panel') {
        // Extends dead-flush with closed doors (box depth + door thickness + bumper gap)
        const panelDepthWidth = specs.fauxInsetMode
          ? fauxFlushDepth
          : roundMm(cabinet.depth + specs.shakerThickness);
        const endCalc = calculateShakerFront({
          id: `end-shaker-${side}`,
          label: `${sideTitle} Decorative Shaker End Panel`,
          kind: 'door',
          frontWidth: panelDepthWidth,
          frontHeight: fillerHeight,
          specs,
        });
        shakerFronts.push(endCalc);
        appendShakerParts(parts, cabinet, endCalc, specs, 1);
      } else if (treatment === 'veneer_skin') {
        const skinDepth = specs.fauxInsetMode ? fauxFlushDepth : cabinet.depth;
        parts.push(
          makePart({
            id: `${cabinet.id}-end-skin-${side}`,
            cabinetId: cabinet.id,
            cabinetLabel: cabinet.label,
            name: `${sideTitle} 1/4" Finished Veneer End Skin`,
            category: 'filler_panel',
            materialGroup: 'shaker_panel',
            materialLabel: `1/4" Matching Veneer Ply (${specs.shakerPanelThickness}mm)`,
            length: fillerHeight,
            width: skinDepth,
            thickness: specs.shakerPanelThickness,
            quantity: 1,
            grainLocked: true,
            millingNotes: [
              specs.fauxInsetMode
                ? `Cut flush to closed door face (${skinDepth}mm deep) over exposed carcass side to create faux-inset frame edge & hide fasteners`
                : 'Glue & pin-nail flush over exposed carcass side to conceal screws/staples',
            ],
            finishTags: ['Finished Exposed End'],
          }),
        );
      }
    };

    addEndPanelTreatment('left', cabinet.leftEndTreatment);
    addEndPanelTreatment('right', cabinet.rightEndTreatment);

    // Applied Island / Exposed Back Panel Treatment (Decorative 3/4" Shaker Wainscot Back or 1/4" Veneer Back Skin)
    if (
      cabinet.backPanelTreatment === 'applied_shaker_panel' ||
      cabinet.backPanelTreatment === 'veneer_skin'
    ) {
      const backSpanW = totalSpanWithFillers;
      if (cabinet.backPanelTreatment === 'applied_shaker_panel') {
        const backCalc = calculateShakerFront({
          id: 'back-shaker-panel',
          label: 'Decorative Shaker Island Back Panel',
          kind: 'door',
          frontWidth: backSpanW,
          frontHeight: fillerHeight,
          specs,
        });
        shakerFronts.push(backCalc);
        appendShakerParts(parts, cabinet, backCalc, specs, 1);
      } else {
        parts.push(
          makePart({
            id: `${cabinet.id}-back-veneer-skin`,
            cabinetId: cabinet.id,
            cabinetLabel: cabinet.label,
            name: '1/4" Finished Veneer Island Back Skin',
            category: 'filler_panel',
            materialGroup: 'shaker_panel',
            materialLabel: `1/4" Matching Veneer Ply (${specs.shakerPanelThickness}mm)`,
            length: fillerHeight,
            width: backSpanW,
            thickness: specs.shakerPanelThickness,
            quantity: 1,
            grainLocked: true,
            edgeBanding: { length1: false, length2: false, width1: false, width2: false },
            millingNotes: [
              'Glue & 23ga pin onto exposed rear of island cabinet (covers raw carcass back)',
            ],
            finishTags: ['Finished Island Back'],
          }),
        );
      }
    }
  };

  // --- Special Case: Undercounter Appliance Opening (Zero Carcass Box) ---
  if (cabinet.type === 'undercounter_appliance_opening') {
    const cfg = cabinet.undercounterConfig ?? {
      applianceName: 'Undercounter Beverage Fridge',
      leftEndPanel: true,
      rightEndPanel: true,
    };
    const panelDepth = cfg.endPanelDepth ?? cabinet.depth;

    if (cfg.leftEndPanel) {
      parts.push(
        makePart({
          id: `${cabinet.id}-end-panel-left`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: `Left Flanking End Panel (${cfg.applianceName})`,
          category: 'filler_panel',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${T}mm)`,
          length: cabinet.height,
          width: panelDepth,
          thickness: T,
          quantity: 1,
          grainLocked: true,
          edgeBanding: { length1: true, length2: false, width1: false, width2: true },
          millingNotes: ['Zero carcass box — appliance opening spacing panel'],
          finishTags: ['Finished End'],
        }),
      );
    }
    if (cfg.rightEndPanel) {
      parts.push(
        makePart({
          id: `${cabinet.id}-end-panel-right`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: `Right Flanking End Panel (${cfg.applianceName})`,
          category: 'filler_panel',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${T}mm)`,
          length: cabinet.height,
          width: panelDepth,
          thickness: T,
          quantity: 1,
          grainLocked: true,
          edgeBanding: { length1: true, length2: false, width1: false, width2: true },
          millingNotes: ['Zero carcass box — appliance opening spacing panel'],
          finishTags: ['Finished End'],
        }),
      );
    }

    addFillers(cabinet.height);

    // Panel-Ready Custom Appliance Overlay Front(s) (Dishwasher, Integrated Fridge, Wine Cooler, etc.)
    if (cfg.panelReady) {
      const panelH = roundMm(Math.max(200, cabinet.height - specs.toeKickHeight - specs.revealGap));
      const fullW = roundMm(Math.max(200, cabinet.width - specs.revealGap));
      const layout = cfg.panelLayout ?? 'single';

      if (layout === 'french_door') {
        const upperH = roundMm(panelH * 0.67 - specs.revealGap / 2);
        const lowerH = roundMm(panelH - upperH - specs.revealGap);
        const halfW = roundMm((cabinet.width - specs.revealGap * 2) / 2);
        const upperPair = calculateShakerFront({
          id: 'appliance-panel-upper',
          label: `${cfg.applianceName} — Upper French Door Panels`,
          kind: 'door',
          frontWidth: halfW,
          frontHeight: upperH,
          specs,
        });
        const lowerDrawer = calculateShakerFront({
          id: 'appliance-panel-lower',
          label: `${cfg.applianceName} — Bottom Freezer Panel`,
          kind: 'drawer_front',
          frontWidth: fullW,
          frontHeight: lowerH,
          specs,
        });
        shakerFronts.push(upperPair, lowerDrawer);
        appendShakerParts(parts, cabinet, upperPair, specs, 2);
        appendShakerParts(parts, cabinet, lowerDrawer, specs, 1);
      } else if (layout === 'bottom_freezer') {
        const upperH = roundMm(panelH * 0.67 - specs.revealGap / 2);
        const lowerH = roundMm(panelH - upperH - specs.revealGap);
        const upperDoor = calculateShakerFront({
          id: 'appliance-panel-upper',
          label: `${cfg.applianceName} — Upper Door Panel`,
          kind: 'door',
          frontWidth: fullW,
          frontHeight: upperH,
          specs,
        });
        const lowerDrawer = calculateShakerFront({
          id: 'appliance-panel-lower',
          label: `${cfg.applianceName} — Bottom Freezer Panel`,
          kind: 'drawer_front',
          frontWidth: fullW,
          frontHeight: lowerH,
          specs,
        });
        shakerFronts.push(upperDoor, lowerDrawer);
        appendShakerParts(parts, cabinet, upperDoor, specs, 1);
        appendShakerParts(parts, cabinet, lowerDrawer, specs, 1);
      } else if (layout === 'drawer_split') {
        const eachH = roundMm((panelH - specs.revealGap) / 2);
        const drawerPair = calculateShakerFront({
          id: 'appliance-panel-drawers',
          label: `${cfg.applianceName} — Stacked Drawer Panels`,
          kind: 'drawer_front',
          frontWidth: fullW,
          frontHeight: eachH,
          specs,
        });
        shakerFronts.push(drawerPair);
        appendShakerParts(parts, cabinet, drawerPair, specs, 2);
      } else {
        const singlePanel = calculateShakerFront({
          id: 'appliance-panel-single',
          label: `${cfg.applianceName} — Custom Overlay Panel`,
          kind: 'door',
          frontWidth: fullW,
          frontHeight: panelH,
          specs,
        });
        shakerFronts.push(singlePanel);
        appendShakerParts(parts, cabinet, singlePanel, specs, 1);
      }
    }

    const totalEdgeBandingLinearMm = roundMm(
      parts.reduce((sum, p) => sum + p.edgeBandingLinearMm * p.quantity, 0),
    );

    return {
      cabinet,
      hasCarcassBox: false,
      boxHeight: cabinet.height,
      openingWidth: cabinet.width,
      interiorHeight: cabinet.height,
      interiorDepth: cabinet.depth,
      calculatedDoorOverlay: overlayCalc.overlayMm,
      hingeOverlayExceeded: false,
      parts,
      drawers: [],
      shakerFronts,
      systemHoles: null,
      hardware: {
        hingesCount: 0,
        hingePlatesCount: 0,
        blumSlidesByLength: slidesByLength,
        blumSlideSeries: specs.blumSlideSeries,
        shelfPinsCount: 0,
        estimatedJoineryConnectors: 0,
        joineryMethod: cabinet.joineryMethod,
        totalEdgeBandingLinearMm,
      },
      issues,
    };
  }

  // --- Range Vent Hood (Custom Wood Shaker Canopy OR Stainless Chimney / Under-Cab Insert) ---
  if (cabinet.type === 'range_hood') {
    const hCfg = cabinet.rangeHoodConfig ?? {
      style: 'custom_wood_shaker',
      finish: 'matching_cabinet',
      chimneyToCeiling: true,
      insertCfm: 600,
    };

    if (hCfg.style === 'custom_wood_shaker') {
      const canopyH = roundMm(Math.min(cabinet.height * 0.55, 457));
      const chimneyH = roundMm(Math.max(150, cabinet.height - canopyH));
      const chimneyW = roundMm(Math.max(300, cabinet.width * 0.52));

      parts.push(
        makePart({
          id: `${cabinet.id}-hood-apron`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Custom Wood Hood — Front Apron / Canopy Panel',
          category: 'shaker_front',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Veneer / Paint-Grade Ply (${T}mm)`,
          length: cabinet.width,
          width: canopyH,
          thickness: T,
          quantity: 1,
          grainLocked: true,
          edgeBanding: { length1: true, length2: false, width1: true, width2: true },
          millingNotes: [
            `Custom shop-built wood range hood canopy (fits ${hCfg.insertCfm ?? 600} CFM stainless blower insert inside)`,
            `45° mitered or Domino-joined corners for seamless front return`,
          ],
          finishTags: ['Finished Range Hood'],
        }),
      );
      parts.push(
        makePart({
          id: `${cabinet.id}-hood-sides`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Custom Wood Hood — Canopy Side Cheeks',
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Veneer / Paint-Grade Ply (${T}mm)`,
          length: cabinet.depth,
          width: canopyH,
          thickness: T,
          quantity: 2,
          grainLocked: true,
          edgeBanding: { length1: true, length2: false, width1: false, width2: false },
          millingNotes: ['Taper upper front edge cleanly to meet chimney chase'],
          finishTags: ['Finished Range Hood'],
        }),
      );
      parts.push(
        makePart({
          id: `${cabinet.id}-hood-chimney`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Custom Wood Hood — Upper Chimney Chase Front & Sides',
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Veneer / Paint-Grade Ply (${T}mm)`,
          length: chimneyH,
          width: chimneyW,
          thickness: T,
          quantity: 3,
          grainLocked: true,
          millingNotes: ['Removable magnetic/French-cleat front access panel for duct servicing'],
          finishTags: ['Finished Range Hood'],
        }),
      );
      parts.push(
        makePart({
          id: `${cabinet.id}-hood-cleat`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Custom Wood Hood — Structural Wall French Cleat',
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${T}mm)`,
          length: roundMm(Math.max(200, cabinet.width - 2 * T)),
          width: 150,
          thickness: T,
          quantity: 2,
          grainLocked: false,
          millingNotes: ['Lag directly into wall studs (supports custom canopy + stainless blower insert)'],
          finishTags: [],
        }),
      );
    }

    const totalEdge = roundMm(parts.reduce((s, p) => s + p.edgeBandingLinearMm * p.quantity, 0));
    return {
      cabinet,
      hasCarcassBox: hCfg.style === 'custom_wood_shaker',
      boxHeight: cabinet.height,
      openingWidth: roundMm(Math.max(0, cabinet.width - 2 * T)),
      interiorHeight: roundMm(Math.max(0, cabinet.height - 2 * T)),
      interiorDepth: roundMm(Math.max(0, cabinet.depth - T)),
      parts,
      drawers: [],
      shakerFronts: [],
      calculatedDoorOverlay: 0,
      hingeOverlayExceeded: false,
      systemHoles: null,
      hardware: {
        hingesCount: 0,
        hingePlatesCount: 0,
        blumSlidesByLength: { 381: 0, 457: 0, 533: 0 },
        blumSlideSeries: specs.blumSlideSeries,
        shelfPinsCount: 0,
        estimatedJoineryConnectors: hCfg.style === 'custom_wood_shaker' ? 16 : 0,
        joineryMethod: cabinet.joineryMethod,
        totalEdgeBandingLinearMm: totalEdge,
      },
      issues,
    };
  }

  // --- Floating Shelf (Straight OR 90° L-Corner · Torsion Box or Solid Slab + Hidden Brackets + LED Groove) ---
  if (cabinet.type === 'floating_shelf') {
    const fCfg = cabinet.floatingShelfConfig ?? {
      construction: 'torsion_box',
      bracketType: 'hidden_steel_rods',
      shelfThicknessMm: cabinet.height || 50,
      lightingZone: 'none',
    };
    const slabH = roundMm(Math.max(32, fCfg.shelfThicknessMm || cabinet.height || 50));
    const shelfGrooves = getCabinetLedGrooves(cabinet, specs);
    const isLCorner = fCfg.shape === 'l_corner';
    const returnLegLen = isLCorner ? roundMm(Math.max(250, fCfg.returnLegLengthMm ?? 610)) : 0;
    const ledNotes = shelfGrooves.map(
      (g) => `LED Groove (${g.zoneLabel}): ${g.shopMethod} · Setback ${g.setbackMm}mm ${g.setbackReference} · ${g.wireExitCallout}`,
    );
    if (isLCorner) {
      ledNotes.push(
        `90° L-Corner Floating Shelf (${fCfg.cornerSide === 'left' ? 'Left' : 'Right'} return ${returnLegLen}mm): 45° miter inside corner with 2x Dominoes + concealed miter bolts`,
      );
    }
    const rodCount = Math.max(2, Math.ceil(cabinet.width / 406) + 1);
    const bracketNote =
      fCfg.bracketType === 'hovr_cleat'
        ? `Hovr interlocking aluminum bracket (${roundMm(Math.max(200, cabinet.width - 100))}mm bar lagged into studs)`
        : fCfg.bracketType === 'french_cleat'
          ? `3/4" ply 45° French cleat recessed inside rear shelf cavity`
          : `${rodCount} × 1/2" heavy-duty hidden steel floating shelf rods lagged into wall studs`;

    if (fCfg.construction === 'torsion_box') {
      const skinT = roundMm(Math.min(12.7, Math.max(6, specs.drawerBoxThickness)));
      const coreH = roundMm(Math.max(18, slabH - 2 * skinT));
      const ribCount = Math.max(3, Math.ceil(cabinet.width / 305) + 1);
      const wrapT = specs.shakerThickness;
      const skinDepth = roundMm(Math.max(80, cabinet.depth - wrapT));
      const ribDepth = roundMm(Math.max(40, skinDepth - T));

      parts.push(
        makePart({
          id: `${cabinet.id}-fs-skins`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Floating Shelf Top & Bottom Skins',
          category: 'carcass',
          materialGroup: 'drawer_box_maple',
          materialLabel: `1/2" Veneer Ply / Skin (${skinT}mm)`,
          length: cabinet.width,
          width: skinDepth,
          thickness: skinT,
          quantity: 2,
          grainLocked: true,
          millingNotes: [
            `Torsion-box floating shelf (${slabH}mm total thickness) — glue & 18ga pin to internal ribs`,
            ...ledNotes,
          ],
          finishTags: ['Finished Exposed Shelf'],
        }),
      );

      parts.push(
        makePart({
          id: `${cabinet.id}-fs-cleat`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Internal Wall Mounting Ledger / Cleat',
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${T}mm)`,
          length: roundMm(Math.max(100, cabinet.width - 2 * wrapT)),
          width: coreH,
          thickness: T,
          quantity: 1,
          grainLocked: false,
          millingNotes: [bracketNote],
          finishTags: [],
        }),
      );

      parts.push(
        makePart({
          id: `${cabinet.id}-fs-ribs`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Internal Torsion-Box Support Ribs',
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${T}mm)`,
          length: ribDepth,
          width: coreH,
          thickness: T,
          quantity: ribCount,
          grainLocked: false,
          millingNotes: [
            `Space evenly (~300mm OC); keep hollow bay open for 18/2 LED wire routing`,
          ],
          finishTags: [],
        }),
      );

      parts.push(
        makePart({
          id: `${cabinet.id}-fs-front-wrap`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Solid Hardwood Front Face Band',
          category: 'filler_panel',
          materialGroup: 'shaker_frame_hardwood',
          materialLabel: `Solid Hardwood Wrap (${wrapT}mm)`,
          length: cabinet.width,
          width: slabH,
          thickness: wrapT,
          quantity: 1,
          grainLocked: true,
          millingNotes: [
            `45° miter or flush-trim onto front of torsion box (covers skin seams completely)`,
          ],
          finishTags: ['Finished Exposed Shelf'],
        }),
      );

      if (isLCorner && returnLegLen > 0) {
        parts.push(
          makePart({
            id: `${cabinet.id}-fs-corner-return-skins`,
            cabinetId: cabinet.id,
            cabinetLabel: cabinet.label,
            name: '90° Corner Return Leg — Top & Bottom Skins',
            category: 'carcass',
            materialGroup: 'drawer_box_maple',
            materialLabel: `1/2" Veneer Ply / Skin (${skinT}mm)`,
            length: returnLegLen,
            width: skinDepth,
            thickness: skinT,
            quantity: 2,
            grainLocked: true,
            millingNotes: [
              `45° miter joint to primary shelf leg (${fCfg.cornerSide === 'left' ? 'Left' : 'Right'} corner return)`,
              ...ledNotes,
            ],
            finishTags: ['Finished Exposed Shelf'],
          }),
        );
        parts.push(
          makePart({
            id: `${cabinet.id}-fs-corner-return-wrap`,
            cabinetId: cabinet.id,
            cabinetLabel: cabinet.label,
            name: '90° Corner Return Leg — Hardwood Front Band',
            category: 'filler_panel',
            materialGroup: 'shaker_frame_hardwood',
            materialLabel: `Solid Hardwood Wrap (${wrapT}mm)`,
            length: returnLegLen,
            width: slabH,
            thickness: wrapT,
            quantity: 1,
            grainLocked: true,
            millingNotes: ['45° inside miter with primary shelf front face band'],
            finishTags: ['Finished Exposed Shelf'],
          }),
        );
      }

      parts.push(
        makePart({
          id: `${cabinet.id}-fs-end-caps`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Solid Hardwood End Caps (Left & Right)',
          category: 'filler_panel',
          materialGroup: 'shaker_frame_hardwood',
          materialLabel: `Solid Hardwood Wrap (${wrapT}mm)`,
          length: cabinet.depth,
          width: slabH,
          thickness: wrapT,
          quantity: 2,
          grainLocked: true,
          millingNotes: ['Miter to front face band for seamless solid-beam look'],
          finishTags: ['Finished Exposed Shelf'],
        }),
      );
    } else {
      // Thick solid hardwood slab floating shelf
      parts.push(
        makePart({
          id: `${cabinet.id}-fs-solid-slab`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: `Solid Hardwood Floating Shelf Slab (${slabH}mm Thick)`,
          category: 'filler_panel',
          materialGroup: 'shaker_frame_hardwood',
          materialLabel: `Thick Solid Hardwood (${slabH}mm)`,
          length: cabinet.width,
          width: cabinet.depth,
          thickness: slabH,
          quantity: 1,
          grainLocked: true,
          millingNotes: [
            `Edge-glued 8/4 hardwood plank planed to ${slabH}mm finished thickness`,
            bracketNote,
            ...ledNotes,
          ],
          finishTags: ['Finished Exposed Shelf'],
        }),
      );
    }

    const totalEdgeBandingLinearMm = roundMm(
      parts.reduce((sum, p) => sum + p.edgeBandingLinearMm * p.quantity, 0),
    );

    return {
      cabinet,
      hasCarcassBox: false,
      boxHeight: slabH,
      openingWidth: cabinet.width,
      interiorHeight: slabH,
      interiorDepth: cabinet.depth,
      calculatedDoorOverlay: 0,
      hingeOverlayExceeded: false,
      parts,
      drawers: [],
      shakerFronts: [],
      systemHoles: null,
      hardware: {
        hingesCount: 0,
        hingePlatesCount: 0,
        blumSlidesByLength: slidesByLength,
        blumSlideSeries: specs.blumSlideSeries,
        shelfPinsCount: 0,
        estimatedJoineryConnectors: fCfg.construction === 'torsion_box' ? 12 : 4,
        joineryMethod: cabinet.joineryMethod,
        totalEdgeBandingLinearMm,
      },
      issues,
    };
  }

  // --- Standard & Specialized Carcass Cabinets ---
  const isWall = cabinet.type === 'wall';
  const hasToeKick = !isWall;
  const toeKickH = hasToeKick ? specs.toeKickHeight : 0;
  const boxHeight = roundMm(cabinet.height - toeKickH);
  const openingWidth = roundMm(cabinet.width - 2 * T);
  const interiorHeight = roundMm(boxHeight - 2 * T);
  const geom = getCustomGeometryMetrics(cabinet);
  const isTapered = geom.shape === 'angled_left' || geom.shape === 'angled_right';
  const isDiagCorner = geom.shape === 'diagonal_corner';
  const effectiveDeckDepth = isDiagCorner ? cabinet.width : geom.maxDepthMm;

  // Available interior depth depends on back panel construction & optional rear scribe recess
  const backThicknessUsed =
    specs.backStyle === 'full_inset' ? specs.fullBackThickness : specs.thinBackThickness;
  const backGrooveDepthMm = Math.max(0, specs.backGrooveDepthMm ?? 6);
  const backNailerInsetMm = Math.max(T, specs.backNailerInsetMm ?? T);
  const backRecessMm = Math.max(0, specs.backRecessMm ?? 0);
  const interiorDepth = roundMm(
    specs.backStyle === 'full_inset'
      ? Math.min(geom.leftDepthMm, geom.rightDepthMm) - specs.fullBackThickness - backRecessMm
      : Math.min(geom.leftDepthMm, geom.rightDepthMm) -
          specs.thinBackThickness -
          backNailerInsetMm -
          backRecessMm,
  );

  // Side panels (2x — split into distinct Left/Right parts when angled/tapered depths differ!)
  // Default: bottom captured between full-height 768mm sides resting directly atop separate 100mm toe-kick ladder.
  // Optional: Sides ON TOP of full-width bottom (AXILO direct compression).
  const isIntegratedToeKick = hasToeKick && specs.toeKickStyle === 'integrated_notched';
  const isSidesOnBottom =
    !isWall &&
    !isIntegratedToeKick &&
    (specs.bottomStyle ?? 'between_sides') === 'sides_on_bottom';
  const sideHeight = isIntegratedToeKick
    ? cabinet.height
    : isSidesOnBottom
      ? roundMm(boxHeight - T)
      : boxHeight;
  const sideMillingNotes: string[] = [
    isSidesOnBottom
      ? `Sides sit ON TOP of full-width bottom (${joineryLabel} — direct compression into base/feet)`
      : hasToeKick && specs.toeKickStyle === 'separate_ladder'
        ? `Full-height ${sideHeight}mm sides (captured bottom, ${joineryLabel}) — sit directly atop ${specs.toeKickHeight}mm separate toe-kick ladder to transfer load straight to floor`
        : hasToeKick && specs.toeKickStyle === 'axilo_legs'
          ? `Full-height ${sideHeight}mm sides (captured bottom, ${joineryLabel}) — supported on ${specs.toeKickHeight}mm Hafele AXILO leveling feet`
          : `Butt-jointed carcass (${joineryLabel}, bottom captured between full-height ${sideHeight}mm sides)`,
    `32mm system holes: Ø${specs.systemHoleDiameter}mm, ${specs.systemHoleSetback}mm front setback`,
  ];
  if (specs.backStyle === 'captured_nailers') {
    sideMillingNotes.push(
      `1/4" rear back dado groove: ${specs.thinBackThickness}mm W × ${backGrooveDepthMm}mm D, inset ${roundMm(backNailerInsetMm + backRecessMm)}mm (3/4" nailer recess) from rear edge`,
    );
  }
  if (backRecessMm > 0) {
    sideMillingNotes.push(
      `Extra rear ${backRecessMm}mm scribe lip behind back/nailers for scribing to wavy walls`,
    );
  }
  if (isIntegratedToeKick) {
    sideMillingNotes.push(
      `Integrated toe-kick notch: ${specs.toeKickHeight}mm H × ${specs.toeKickDepth}mm D at front bottom`,
    );
  }
  if (isDiagCorner) {
    sideMillingNotes.push(
      `45° diagonal corner return gable (${geom.returnLegDepthMm}mm deep) — bevel front edge 45°; use Blum 45° angled corner hinges`,
    );
  } else if (isTapered) {
    sideMillingNotes.push(
      `Tapered angled cabinet (${geom.frontAngleDeg}° front bevel) — use Blum angled-front hinge wedge/clips`,
    );
  }
  if (cabinet.customConfig?.customGeometryNotes) {
    sideMillingNotes.push(cabinet.customConfig.customGeometryNotes);
  }

  // Custom Recessed LED Lighting Groove Notes & Structural Depth Safety Check
  const cabLedGrooves = getCabinetLedGrooves(cabinet, specs);
  if (
    cabLedGrooves.length > 0 &&
    specs.ledChannelProfile !== 'corner_45' &&
    (specs.ledGrooveDepthMm ?? 8.5) > T * 0.52
  ) {
    issues.push({
      id: `${cabinet.id}-led-groove-depth`,
      severity: 'warning',
      code: 'LED_GROOVE_TOO_DEEP',
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      message: `Recessed LED groove depth (${specs.ledGrooveDepthMm}mm) exceeds 50% of ${T}mm carcass ply thickness.`,
      suggestion: 'Keep recessed LED dado depth <= 9mm on 3/4" ply (or switch to slim 12.5×7.5mm channel).',
    });
  }
  const sideLedGrooves = cabLedGrooves.filter((g) => g.targetPart.includes('Sides'));
  const bottomLedGrooves = cabLedGrooves.filter((g) => g.targetPart.includes('Bottom Deck'));
  const topLedGrooves = cabLedGrooves.filter((g) => g.targetPart.includes('Top Deck'));
  for (const g of sideLedGrooves) {
    sideMillingNotes.push(
      `LED Groove (${g.zoneLabel}): ${g.shopMethod} · ${g.wireExitCallout}`,
    );
  }

  const isMoistureNiche =
    cabinet.type === 'island_feeding_niche' &&
    (cabinet.feedingNicheConfig?.moistureResistantFinish ?? true);

  if (isTapered && Math.abs(geom.leftDepthMm - geom.rightDepthMm) >= 1) {
    parts.push(
      makePart({
        id: `${cabinet.id}-side-left`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: `Carcass Left Side (Tapered ${geom.leftDepthMm}mm D)`,
        category: 'carcass',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: sideHeight,
        width: geom.leftDepthMm,
        thickness: T,
        quantity: 1,
        grainLocked: true,
        edgeBanding: { length1: true, length2: false, width1: isWall, width2: isWall },
        millingNotes: sideMillingNotes,
        finishTags: isMoistureNiche ? ['Moisture-Resistant Finish (Lower Niche)'] : [],
      }),
    );
    parts.push(
      makePart({
        id: `${cabinet.id}-side-right`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: `Carcass Right Side (Tapered ${geom.rightDepthMm}mm D)`,
        category: 'carcass',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: sideHeight,
        width: geom.rightDepthMm,
        thickness: T,
        quantity: 1,
        grainLocked: true,
        edgeBanding: { length1: true, length2: false, width1: isWall, width2: isWall },
        millingNotes: sideMillingNotes,
        finishTags: isMoistureNiche ? ['Moisture-Resistant Finish (Lower Niche)'] : [],
      }),
    );
  } else {
    parts.push(
      makePart({
        id: `${cabinet.id}-sides`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: isDiagCorner
          ? '45° Corner Return Sides (Left & Right)'
          : 'Carcass Sides (Left & Right)',
        category: 'carcass',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: sideHeight,
        width: isDiagCorner ? geom.returnLegDepthMm : cabinet.depth,
        thickness: T,
        quantity: 2,
        grainLocked: true,
        edgeBanding: { length1: true, length2: false, width1: isWall, width2: isWall },
        millingNotes: sideMillingNotes,
        finishTags: isMoistureNiche ? ['Moisture-Resistant Finish (Lower Niche)'] : [],
      }),
    );
  }

  // Bottom Deck (1x — butt-jointed captured between full-height sides by default, or full width under sides)
  const deckAngleNotes: string[] = [
    isSidesOnBottom
      ? `Full-width bottom panel UNDER both sides (${joineryLabel} — direct load path into AXILO feet)`
      : `Captured between full-height ${sideHeight}mm sides (${joineryLabel})`,
    ...(specs.backStyle === 'captured_nailers'
      ? [
          `1/4" rear back dado groove: ${specs.thinBackThickness}mm W × ${backGrooveDepthMm}mm D, inset ${roundMm(backNailerInsetMm + backRecessMm)}mm from rear edge`,
        ]
      : []),
  ];
  if (isDiagCorner) {
    deckAngleNotes.push(
      `Pentagonal 45° corner blank (${cabinet.width}×${cabinet.width}mm): track-saw 45° clip across front corner leaving ${geom.returnLegDepthMm}mm return legs (${geom.frontFaceWidthMm}mm diagonal front)`,
    );
  } else if (isTapered) {
    deckAngleNotes.push(
      `Track-saw taper rip from ${geom.leftDepthMm}mm (left) to ${geom.rightDepthMm}mm (right) at ${geom.frontAngleDeg}° (${geom.frontFaceWidthMm}mm angled front)`,
    );
  }
  for (const g of bottomLedGrooves) {
    deckAngleNotes.push(
      `LED Groove (${g.zoneLabel}): ${g.shopMethod} · ${g.wireExitCallout}`,
    );
  }

  parts.push(
    makePart({
      id: `${cabinet.id}-bottom`,
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      name: isDiagCorner
        ? '45° Corner Pentagonal Bottom Deck'
        : isTapered
          ? 'Tapered Carcass Bottom Deck'
          : cabinet.type === 'island_feeding_niche'
            ? 'Feeding Niche Floor Deck'
            : 'Carcass Bottom Deck',
      category: 'carcass',
      materialGroup: 'carcass_ply',
      materialLabel: `3/4" Carcass Ply (${T}mm)`,
      length: isDiagCorner || isSidesOnBottom ? cabinet.width : openingWidth,
      width: effectiveDeckDepth,
      thickness: T,
      quantity: 1,
      grainLocked: false,
      edgeBanding: { length1: true, length2: false, width1: false, width2: false },
      millingNotes: deckAngleNotes,
      finishTags: isMoistureNiche ? ['Moisture-Resistant Finish (Dog Bowl Niche)'] : [],
    }),
  );
  joineryJoints += 2;

  // Top Deck or Top Stretchers (Base-height microwave drawer cabinets use top stretchers under countertop!)
  const usesFullTop =
    isWall ||
    cabinet.type === 'tall' ||
    (cabinet.type === 'appliance_cabinet' && cabinet.height > 1100);
  if (usesFullTop) {
    parts.push(
      makePart({
        id: `${cabinet.id}-top`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: 'Carcass Top Deck',
        category: 'carcass',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: openingWidth,
        width: cabinet.depth,
        thickness: T,
        quantity: 1,
        grainLocked: false,
        edgeBanding: { length1: true, length2: false, width1: false, width2: false },
        millingNotes: [
          `Butt-joint between sides (${joineryLabel})`,
          ...topLedGrooves.map(
            (g) => `LED Groove (${g.zoneLabel}): ${g.shopMethod} · ${g.wireExitCallout}`,
          ),
        ],
        finishTags: [],
      }),
    );
    joineryJoints += 2;
  } else {
    // Base cabinets use 2x top stretchers (front & rear)
    const stretcherNote =
      cabinet.type === 'induction_cooktop_base'
        ? `Mount flat/set back for induction chassis & ${cabinet.inductionConfig?.airflowClearanceHeight ?? 140}mm airflow zone`
        : cabinet.type === 'sink_base'
          ? 'Orient vertically at front/rear for farm sink bowl clearance'
          : `Butt-joint between sides (${joineryLabel})`;

    parts.push(
      makePart({
        id: `${cabinet.id}-top-stretchers`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: 'Top Stretchers (Front & Rear)',
        category: 'carcass',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: openingWidth,
        width: specs.topStretcherWidth,
        thickness: T,
        quantity: 2,
        grainLocked: false,
        edgeBanding: { length1: true, length2: false, width1: false, width2: false },
        millingNotes: [stretcherNote],
        finishTags: [],
      }),
    );
    joineryJoints += 4;
  }

  // Back Panel (Full-Thickness Inset vs 1/4" Captured + Nailer Strips)
  const isVentilatedApplianceBack =
    cabinet.type === 'appliance_cabinet' &&
    (cabinet.applianceConfig?.ventilatedBack ?? true);

  if (specs.backStyle === 'full_inset') {
    if (isVentilatedApplianceBack && cabinet.applianceConfig) {
      // Split back above & below appliance cutout for power/water ventilation
      const lowerBackH = roundMm(
        Math.max(0, cabinet.applianceConfig.cutoutElevationFromBottom - T),
      );
      const upperBackH = roundMm(
        Math.max(
          0,
          interiorHeight -
            cabinet.applianceConfig.cutoutElevationFromBottom -
            cabinet.applianceConfig.cutoutHeight,
        ),
      );
      if (lowerBackH > 40) {
        parts.push(
          makePart({
            id: `${cabinet.id}-back-lower`,
            cabinetId: cabinet.id,
            cabinetLabel: cabinet.label,
            name: 'Inset Back Panel — Lower (Below Appliance)',
            category: 'carcass',
            materialGroup: 'carcass_ply',
            materialLabel: `3/4" Carcass Ply (${specs.fullBackThickness}mm)`,
            length: lowerBackH,
            width: openingWidth,
            thickness: specs.fullBackThickness,
            quantity: 1,
            grainLocked: true,
            millingNotes: [
              `Full-thickness inset back (${joineryLabel})`,
              'Open/Ventilated rear behind appliance for power & water access',
            ],
            finishTags: [],
          }),
        );
        joineryJoints += 3;
      }
      if (upperBackH > 40) {
        parts.push(
          makePart({
            id: `${cabinet.id}-back-upper`,
            cabinetId: cabinet.id,
            cabinetLabel: cabinet.label,
            name: 'Inset Back Panel — Upper (Above Appliance)',
            category: 'carcass',
            materialGroup: 'carcass_ply',
            materialLabel: `3/4" Carcass Ply (${specs.fullBackThickness}mm)`,
            length: upperBackH,
            width: openingWidth,
            thickness: specs.fullBackThickness,
            quantity: 1,
            grainLocked: true,
            millingNotes: [`Full-thickness inset back (${joineryLabel})`],
            finishTags: [],
          }),
        );
        joineryJoints += 3;
      }
    } else {
      parts.push(
        makePart({
          id: `${cabinet.id}-back-full`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: 'Full-Thickness Inset Back Panel',
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${specs.fullBackThickness}mm)`,
          length: interiorHeight,
          width: openingWidth,
          thickness: specs.fullBackThickness,
          quantity: 1,
          grainLocked: true,
          millingNotes: [
            `Full-thickness inset back held with ${joineryLabel}`,
            ...(backRecessMm > 0 ? [`Recessed ${backRecessMm}mm from rear edge for wall scribing`] : []),
          ],
          finishTags: isMoistureNiche ? ['Moisture-Resistant Finish (Dog Bowl Niche)'] : [],
        }),
      );
      joineryJoints += 4;
    }
  } else {
    // 1/4" grooved captured back + 3/4" rear inset nailer strips (standard efficient European build)
    const grooveSlipAllow = backGrooveDepthMm > 0 ? Math.max(0, 2 * backGrooveDepthMm - 1) : 0;
    const groovedBackWidth = roundMm(openingWidth + grooveSlipAllow);
    const groovedBackHeight = roundMm(interiorHeight + grooveSlipAllow);
    const backLabel = isVentilatedApplianceBack
      ? '1/4" Grooved Back (Cut Open Behind Appliance)'
      : '1/4" Grooved Back Panel';
    parts.push(
      makePart({
        id: `${cabinet.id}-back-thin`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: backLabel,
        category: 'carcass',
        materialGroup: 'carcass_back_thin',
        materialLabel: `1/4" Back Panel Ply (${backThicknessUsed}mm)`,
        length: groovedBackHeight,
        width: groovedBackWidth,
        thickness: specs.thinBackThickness,
        quantity: 1,
        grainLocked: true,
        millingNotes: isVentilatedApplianceBack
          ? [
              `Seats in ${backGrooveDepthMm}mm (1/4") side/bottom grooves (${roundMm(backNailerInsetMm)}mm rear inset for 3/4" nailers)`,
              'Cut out rear opening behind appliance for power & water ventilation',
            ]
          : [
              `Seats in ${backGrooveDepthMm}mm (1/4") dado groove in sides & bottom (−1mm slip fit), inset ${roundMm(backNailerInsetMm)}mm (3/4") forward of rear edge for flush 3/4" nailers`,
              ...(backRecessMm > 0 ? [`Plus ${backRecessMm}mm extra rear scribe lip`] : []),
            ],
        finishTags: isMoistureNiche ? ['Moisture-Resistant Finish (Dog Bowl Niche)'] : [],
      }),
    );

    parts.push(
      makePart({
        id: `${cabinet.id}-rear-nailers`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: '3/4" Inset Rear Nailer Strips (Top & Bottom)',
        category: 'carcass',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: openingWidth,
        width: specs.nailerStripWidth,
        thickness: T,
        quantity: 2,
        grainLocked: false,
        millingNotes: [
          `Mounted flush inside ${roundMm(backNailerInsetMm)}mm (3/4") rear inset behind 1/4" grooved back (${joineryLabel}) — lag directly into wall studs`,
        ],
        finishTags: [],
      }),
    );
    joineryJoints += 4;
  }

  // Toe-Kick Base: Hafele AXILO Legs vs Separate Ladder Base
  if (hasToeKick && specs.toeKickStyle === 'axilo_legs') {
    const legCount = cabinet.width >= 900 ? 6 : 4;
    parts.push(
      makePart({
        id: `${cabinet.id}-tk-fascia`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: 'Clip-On Toe-Kick Fascia (AXILO)',
        category: 'toe_kick',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: cabinet.width,
        width: Math.max(40, roundMm(specs.toeKickHeight - 3)),
        thickness: T,
        quantity: 1,
        grainLocked: false,
        edgeBanding: { length1: true, length2: false, width1: false, width2: false },
        millingNotes: [
          `Hafele AXILO adjustable legs (${legCount}× feet + plates under side gables) — zero ladder rails/sleepers needed`,
          `Clips onto front AXILO legs at ${specs.toeKickDepth}mm setback (3mm floor clearance)`,
        ],
        finishTags: [],
      }),
    );
  } else if (hasToeKick && specs.toeKickStyle === 'separate_ladder') {
    const ladderDepth = roundMm(Math.max(100, cabinet.depth - specs.toeKickDepth));
    const sleeperCount = Math.max(2, Math.ceil(cabinet.width / 450) + 1);
    const sleeperLength = roundMm(Math.max(50, ladderDepth - 2 * T));

    parts.push(
      makePart({
        id: `${cabinet.id}-tk-rails`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: 'Separate Toe-Kick Ladder Rails (Front & Rear)',
        category: 'toe_kick',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: cabinet.width,
        width: specs.toeKickHeight,
        thickness: T,
        quantity: 2,
        grainLocked: false,
        millingNotes: [
          cabinet.type === 'island_feeding_niche' && cabinet.feedingNicheConfig?.recessedToeKick
            ? `Separate ${specs.toeKickHeight}mm ladder base (${specs.toeKickDepth}mm setback) — level dead-flat on floor before setting ${boxHeight}mm box`
            : `Separate ${specs.toeKickHeight}mm ladder base (${specs.toeKickDepth}mm setback) — level first, then set ${boxHeight}mm carcass atop`,
        ],
        finishTags: [],
      }),
    );

    parts.push(
      makePart({
        id: `${cabinet.id}-tk-sleepers`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: 'Toe-Kick Ladder Cross Sleepers (Side-Aligned)',
        category: 'toe_kick',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: sleeperLength,
        width: specs.toeKickHeight,
        thickness: T,
        quantity: sleeperCount,
        grainLocked: false,
        millingNotes: [
          `Align outer sleepers FLUSH directly under Left & Right ${sideHeight}mm cabinet sides to transfer vertical weight straight to floor (+ intermediate ribs ≤450mm OC)`,
        ],
        finishTags: [],
      }),
    );
  }

  // --- Specialized Interior Shelves & Dividers ---
  if (cabinet.type === 'appliance_cabinet' && cabinet.applianceConfig) {
    const appCfg = cabinet.applianceConfig;

    // Validate cutout width & height
    if (appCfg.cutoutWidth > openingWidth) {
      issues.push({
        id: `${cabinet.id}-appliance-width`,
        severity: 'error',
        code: 'APPLIANCE_CUTOUT_TOO_WIDE',
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        message: `${appCfg.applianceName} cutout width (${appCfg.cutoutWidth}mm) exceeds carcass interior opening (${openingWidth}mm).`,
        suggestion: `Widen cabinet ${cabinet.label} to at least ${roundMm(appCfg.cutoutWidth + 2 * T)}mm.`,
      });
    }
    if (appCfg.cutoutHeight > interiorHeight) {
      issues.push({
        id: `${cabinet.id}-appliance-height`,
        severity: 'error',
        code: 'APPLIANCE_CUTOUT_TOO_TALL',
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        message: `${appCfg.applianceName} cutout height (${appCfg.cutoutHeight}mm) exceeds carcass interior height (${interiorHeight}mm).`,
        suggestion: `Increase cabinet ${cabinet.label} height or reduce cutout height.`,
      });
    }

    if (appCfg.reinforcedShelf) {
      parts.push(
        makePart({
          id: `${cabinet.id}-appliance-shelf`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: `Reinforced Support Shelf (${appCfg.applianceName})`,
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${T}mm)`,
          length: openingWidth,
          width: interiorDepth,
          thickness: T,
          quantity: 1,
          grainLocked: false,
          edgeBanding: { length1: true, length2: false, width1: false, width2: false },
          millingNotes: [
            `Fixed load-bearing shelf at ${appCfg.cutoutElevationFromBottom}mm elevation (${joineryLabel} + cleats)`,
            `Appliance cutout: ${appCfg.cutoutWidth}mm W × ${appCfg.cutoutHeight}mm H`,
          ],
          finishTags: [],
        }),
      );
      joineryJoints += 2;
    }

    // Fixed upper shelf forming top of appliance cutout (omitted on base-height microwave drawer cabinets where top stretchers/countertop cap the cutout!)
    const isBaseHeightAppliance = cabinet.height <= 1100;
    if (!isBaseHeightAppliance) {
      parts.push(
        makePart({
          id: `${cabinet.id}-appliance-header-shelf`,
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          name: `Appliance Cutout Top Divider Shelf`,
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: `3/4" Carcass Ply (${T}mm)`,
          length: openingWidth,
          width: interiorDepth,
          thickness: T,
          quantity: 1,
          grainLocked: false,
          edgeBanding: { length1: true, length2: false, width1: false, width2: false },
          millingNotes: [
            `Mounts ${appCfg.cutoutHeight}mm above reinforced support shelf (${joineryLabel})`,
          ],
          finishTags: [],
        }),
      );
      joineryJoints += 2;
    }

    if (appCfg.panelReady) {
      const panelCalc = calculateShakerFront({
        id: 'appliance-cutout-panel',
        label: `${appCfg.applianceName} — Concealed Overlay Panel`,
        kind: 'door',
        frontWidth: roundMm(cabinet.width - specs.revealGap),
        frontHeight: roundMm(appCfg.cutoutHeight + T - specs.revealGap),
        specs,
      });
      shakerFronts.push(panelCalc);
      appendShakerParts(parts, cabinet, panelCalc, specs, 1);
    }
  }

  if (cabinet.type === 'island_feeding_niche') {
    const nicheCfg = cabinet.feedingNicheConfig ?? {
      nicheHeight: 460,
      recessedToeKick: true,
      moistureResistantFinish: true,
      topDrawerUnits32mm: 6,
    };

    // Fixed horizontal divider separating open dog bowl niche from upper drawer compartment
    parts.push(
      makePart({
        id: `${cabinet.id}-niche-top-deck`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: 'Feeding Niche Ceiling / Divider Shelf',
        category: 'carcass',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: openingWidth,
        width: interiorDepth,
        thickness: T,
        quantity: 1,
        grainLocked: false,
        edgeBanding: { length1: true, length2: false, width1: false, width2: false },
        millingNotes: [
          `Fixed divider at ${nicheCfg.nicheHeight}mm niche height (${joineryLabel})`,
        ],
        finishTags: nicheCfg.moistureResistantFinish
          ? ['Moisture-Resistant Finish (Dog Bowl Niche)']
          : [],
      }),
    );
    joineryJoints += 2;
  }

  // Adjustable Shelves (32mm shelf pin holes — auto-trimmed −20mm deep when rear backlit LED channels are active!)
  if (cabinet.shelfCount > 0) {
    const hasRearBacklit =
      cabinet.lightingConfig?.interiorBacklit === 'rear_vertical_pair' ||
      cabinet.lightingConfig?.interiorBacklit === 'top_rear_wash';
    const backlitGapMm = hasRearBacklit ? 20 : 0;
    const shelfWidth = roundMm(Math.max(0, openingWidth - 2));
    const shelfDepth = roundMm(Math.max(100, interiorDepth - 20 - backlitGapMm));
    parts.push(
      makePart({
        id: `${cabinet.id}-adjustable-shelves`,
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        name: hasRearBacklit
          ? 'Adjustable Shelves (Backlit Rear Light-Gap Setback)'
          : 'Adjustable Shelves',
        category: 'carcass',
        materialGroup: 'carcass_ply',
        materialLabel: `3/4" Carcass Ply (${T}mm)`,
        length: shelfWidth,
        width: shelfDepth,
        thickness: T,
        quantity: cabinet.shelfCount,
        grainLocked: false,
        edgeBanding: { length1: true, length2: false, width1: false, width2: false },
        millingNotes: hasRearBacklit
          ? [
              '2mm width clearance for 5mm shelf pins; 20mm front setback',
              `Backlit light-wash gap: trimmed −${backlitGapMm}mm at rear edge so vertical/top LED light washes past every shelf`,
            ]
          : ['2mm width clearance for 5mm shelf pins; 20mm front setback'],
        finishTags: [],
      }),
    );
    shelfPinsCount += cabinet.shelfCount * 4;
  }

  // --- Drawer Stack, False Fronts & Blum Undermount Boxes ---
  // Real-world cabinetry rule: Tall Pantry cabinets ALWAYS use tall doors + adjustable shelves
  // (NEVER exterior drawers stacked at window/vent-hood height — any legacy drawerStack is stripped!).
  const effectiveDrawerStack = cabinet.type === 'tall' ? [] : cabinet.drawerStack;
  const totalDrawerModulesHeight = effectiveDrawerStack.reduce(
    (sum, slot) => sum + slot.moduleUnits32mm * specs.systemGrid,
    0,
  );

  // For full drawer banks / induction bases, verify stack matches boxHeight
  if (
    (cabinet.type === 'base_drawer_bank' || cabinet.type === 'induction_cooktop_base') &&
    effectiveDrawerStack.length > 0 &&
    Math.abs(totalDrawerModulesHeight - boxHeight) > 2
  ) {
    issues.push({
      id: `${cabinet.id}-drawer-stack-mismatch`,
      severity: 'warning',
      code: 'DRAWER_STACK_HEIGHT_MISMATCH',
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      message: `32mm drawer stack modules sum to ${totalDrawerModulesHeight}mm, but carcass box height is ${boxHeight}mm.`,
      suggestion: `Adjust drawer 32mm module counts or cabinet height so sum(N × ${specs.systemGrid}mm) equals ${boxHeight}mm.`,
    });
  }

  // Induction cooktop clearance check
  if (cabinet.type === 'induction_cooktop_base' && cabinet.inductionConfig) {
    if (cabinet.inductionConfig.airflowClearanceHeight < 100) {
      issues.push({
        id: `${cabinet.id}-induction-clearance`,
        severity: 'warning',
        code: 'INDUCTION_CLEARANCE_LOW',
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        message: `Induction airflow clearance (${cabinet.inductionConfig.airflowClearanceHeight}mm) is below typical 100–140mm underside spec.`,
        suggestion: `Verify induction cooktop manual and increase top zone clearance if needed.`,
      });
    }
  }

  const drawerFrontWidth = roundMm(cabinet.width - specs.revealGap);
  const isBottomAnchoredAppliance = cabinet.type === 'appliance_cabinet';
  const deckOffsetFromSideBottomMm = isWall || (specs.bottomStyle ?? 'between_sides') === 'between_sides' ? T : 0;

  // Count active drawer boxes from bottom up (1 = bottom drawer, 2 = 2nd from bottom, etc.)
  const activeDrawerIndices = effectiveDrawerStack
    .map((s, idx) => {
      const eff =
        cabinet.type === 'induction_cooktop_base' && idx === 0 && cabinet.inductionConfig
          ? cabinet.inductionConfig.topZoneType === 'false_front'
            ? 'false_front'
            : 'drawer'
          : s.slotType;
      return eff === 'drawer' ? idx : -1;
    })
    .filter((idx) => idx >= 0);

  effectiveDrawerStack.forEach((slot, index) => {
    const slotLabel = slot.label ?? `Drawer ${index + 1}`;
    const frontHeight = calculate32mmFrontHeight(slot.moduleUnits32mm, specs);
    const isTopSlot = index === 0;
    const isBottomSlot =
      index === effectiveDrawerStack.length - 1 &&
      cabinet.doorConfig.count === 0 &&
      cabinet.type !== 'island_feeding_niche';

    const cumulativeAboveMm = effectiveDrawerStack
      .slice(0, index)
      .reduce((acc, s) => acc + s.moduleUnits32mm * specs.systemGrid, 0);
    const cumulativeBelowMm = effectiveDrawerStack
      .slice(index + 1)
      .reduce((acc, s) => acc + s.moduleUnits32mm * specs.systemGrid, 0);
    const slotModuleMm = slot.moduleUnits32mm * specs.systemGrid;
    const slotBottomFromBoxBottomMm = isBottomAnchoredAppliance
      ? cumulativeBelowMm
      : Math.max(0, boxHeight - cumulativeAboveMm - slotModuleMm);
    const posInActive = activeDrawerIndices.indexOf(index);
    const drawerIndexFromBottom =
      posInActive >= 0 ? activeDrawerIndices.length - posInActive : 1;

    // Induction cooktop top slot respects topZoneType
    const effectiveSlotType =
      cabinet.type === 'induction_cooktop_base' && isTopSlot && cabinet.inductionConfig
        ? cabinet.inductionConfig.topZoneType === 'false_front'
          ? 'false_front'
          : 'drawer'
        : slot.slotType;

    // 5-Piece Shaker Front for every drawer & false front
    const shakerFront = calculateShakerFront({
      id: `${slot.id}-front`,
      label: `${slotLabel} Front`,
      kind: effectiveSlotType === 'false_front' ? 'false_front' : 'drawer_front',
      frontWidth: drawerFrontWidth,
      frontHeight,
      specs,
    });
    shakerFronts.push(shakerFront);
    appendShakerParts(parts, cabinet, shakerFront, specs, 1);

    if (shakerFront.hasRailConflict) {
      issues.push({
        id: `${cabinet.id}-${slot.id}-rail-conflict`,
        severity: 'warning',
        code: 'SHALLOW_DRAWER_RAIL_CONFLICT',
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        message: `${slotLabel} front (${frontHeight}mm H) with ${shakerFront.railWidth}mm rails leaves only ${shakerFront.visiblePanelHeight}mm visible center panel.`,
        suggestion:
          'Enable narrow top drawer rails in My Shop Specs, increase 32mm module height, or use a slab front.',
      });
    }

    // Active Blum Undermount Drawer Box
    if (effectiveSlotType === 'drawer') {
      let slotOpeningHeight = slot.moduleUnits32mm * specs.systemGrid;
      if (isTopSlot) slotOpeningHeight -= T;
      if (isBottomSlot) slotOpeningHeight -= T;

      // For shallow induction top drawer, reduce opening by airflow clearance if applicable
      if (
        cabinet.type === 'induction_cooktop_base' &&
        isTopSlot &&
        cabinet.inductionConfig?.topZoneType === 'shallow_drawer'
      ) {
        const reduced = slotOpeningHeight - Math.max(0, cabinet.inductionConfig.airflowClearanceHeight - 50);
        slotOpeningHeight = Math.max(60, reduced);
      }

      const drawerCalc = calculateBlumDrawerBox({
        slotId: slot.id,
        slotIndex: index,
        label: slotLabel,
        moduleUnits32mm: slot.moduleUnits32mm,
        openingWidth,
        openingHeight: slotOpeningHeight,
        availableInteriorDepth: interiorDepth,
        specs,
        slideLengthOverride: slot.slideLengthOverride,
        frontHeightOverride: frontHeight,
        drawerIndexFromBottom,
        slotBottomFromBoxBottomMm,
        deckOffsetFromSideBottomMm,
      });

      drawers.push(drawerCalc);
      slidesByLength[drawerCalc.slideLength] += 1;
      appendBlumDrawerBoxParts(parts, cabinet, drawerCalc, specs);

      if (drawerCalc.depthExceedsCarcass) {
        issues.push({
          id: `${cabinet.id}-${slot.id}-slide-depth`,
          severity: 'error',
          code: 'SLIDE_DEPTH_EXCEEDED',
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          message: `${slotLabel}: ${drawerCalc.slideLength}mm Blum slide + ${specs.slideRearClearance}mm clearance exceeds available carcass interior depth (${interiorDepth}mm).`,
          suggestion: `Increase cabinet depth or select a shorter standard Blum slide (381/457/533mm).`,
        });
      }

      const blumSpec = getBlumSlideSpec(specs);
      if (drawerCalc.insideWidth < blumSpec.minInsideWidthMm) {
        issues.push({
          id: `${cabinet.id}-${slot.id}-narrow-box`,
          severity: 'warning',
          code: 'NARROW_DRAWER_BOX',
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          message: `${slotLabel}: inside drawer width (${drawerCalc.insideWidth}mm) is below Blum's official ${blumSpec.minInsideWidthMm}mm (6-11/16") minimum for locking devices.`,
          suggestion: 'Widen cabinet or verify narrow-drawer Blum locking device compatibility.',
        });
      }
      if (specs.drawerBoxThickness > blumSpec.maxSideThicknessMm) {
        issues.push({
          id: `${cabinet.id}-${slot.id}-thick-side`,
          severity: 'error',
          code: 'DRAWER_SIDE_THICKNESS_EXCEEDED',
          cabinetId: cabinet.id,
          cabinetLabel: cabinet.label,
          message: `${slotLabel}: ${specs.drawerBoxThickness}mm drawer side exceeds ${blumSpec.label} maximum (${blumSpec.maxSideThicknessMm}mm).`,
          suggestion:
            'Use 1/2"–5/8" (≤16mm) drawer stock for Blum 563H/763 (−42mm), or switch Master Settings to Blum Tandem 563F (−49mm) for 3/4" sides.',
        });
      }
    }
  });

  // Append exact flat-panel Blum slide mounting heights directly onto the Carcass Sides cut part!
  if (drawers.length > 0) {
    const sidesPart = parts.find((p) => p.id === `${cabinet.id}-sides`);
    if (sidesPart) {
      const sortedFromBottom = [...drawers].sort(
        (a, b) => a.slideBottomFromInsideDeckMm - b.slideBottomFromInsideDeckMm,
      );
      const layoutSummary = sortedFromBottom
        .map(
          (d) =>
            `Drw #${d.drawerIndexFromBottom} (${d.moduleUnits32mm}U): Slide Bot ${d.slideBottomFromInsideDeckMm}mm above deck (${d.slideBottomFromSideBottomMm}mm from side bot) · 37mm Screw @ ${d.slideScrewLineFromSideBottomMm}mm`,
        )
        .join(' | ');
      sidesPart.millingNotes.push(`Blum Slide Vertical Layout (Bottom-Up): ${layoutSummary}`);
    }
  }

  // --- Shaker Doors (1 or 2 doors — uses true angled/45° diagonal face width when custom-shaped!) ---
  if (cabinet.doorConfig.count === 1 || cabinet.doorConfig.count === 2) {
    const doorCount: 1 | 2 = cabinet.doorConfig.count;
    const doorWidth = calculateDoorWidth(geom.frontFaceWidthMm, doorCount, specs);

    let doorHeight: number;
    if (cabinet.doorConfig.heightOverride !== undefined) {
      doorHeight = roundMm(cabinet.doorConfig.heightOverride);
    } else if (cabinet.type === 'appliance_cabinet' && cabinet.applianceConfig) {
      // Doors cover the upper cabinet zone above the built-in appliance cutout
      const upperSpan = Math.max(
        160,
        boxHeight -
          cabinet.applianceConfig.cutoutElevationFromBottom -
          cabinet.applianceConfig.cutoutHeight -
          T,
      );
      doorHeight = roundMm(upperSpan - specs.revealGap);
    } else {
      const remainingHeight = Math.max(160, boxHeight - totalDrawerModulesHeight);
      doorHeight = roundMm(remainingHeight - specs.revealGap);
    }

    const isGlassDoor = Boolean(cabinet.lightingConfig?.glassDoorInsert);
    const doorFront = calculateShakerFront({
      id: 'doors',
      label: isGlassDoor
        ? doorCount === 2
          ? 'Glass-Frame Shaker Door Pair'
          : 'Glass-Frame Shaker Door'
        : doorCount === 2
          ? 'Shaker Door Pair'
          : 'Shaker Door',
      kind: 'door',
      frontWidth: doorWidth,
      frontHeight: doorHeight,
      specs,
    });
    shakerFronts.push(doorFront);
    appendShakerParts(parts, cabinet, doorFront, specs, doorCount, {
      isGlassInsert: isGlassDoor,
    });

    hingesCount += doorCount * hingesPerDoor(doorHeight);

    if (overlayCalc.exceeded) {
      issues.push({
        id: `${cabinet.id}-hinge-overlay`,
        severity: 'warning',
        code: 'HINGE_OVERLAY_EXCEEDED',
        cabinetId: cabinet.id,
        cabinetLabel: cabinet.label,
        message: `Calculated door overlay is ${overlayCalc.overlayMm}mm (${T}mm side − ${overlayCalc.edgeRevealPerSide}mm reveal), exceeding ${overlayCalc.maxAllowedMm}mm max for standard Blum Clip Top Blumotion 110° full-overlay hinges.`,
        suggestion: `Increase reveal gap (e.g., to ${roundMm((T - overlayCalc.maxAllowedMm) * 2 + 0.5)}mm) or verify actual carcass plywood thickness.`,
      });
    }
  }

  // --- Fillers & Clearance / Backsplash Validation ---
  addFillers(boxHeight);

  if (
    (cabinet.againstWallSide === 'left' || cabinet.againstWallSide === 'both') &&
    (!cabinet.leftFillerWidth || cabinet.leftFillerWidth < 20)
  ) {
    issues.push({
      id: `${cabinet.id}-missing-left-filler`,
      severity: 'warning',
      code: 'MISSING_WALL_FILLER',
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      message: `Cabinet ${cabinet.label} sits against a left wall without a ≥20mm filler strip.`,
      suggestion: 'Add a 25–38mm left filler so doors/drawers clear wall trim and out-of-plumb drywall.',
    });
  }
  if (
    (cabinet.againstWallSide === 'right' || cabinet.againstWallSide === 'both') &&
    (!cabinet.rightFillerWidth || cabinet.rightFillerWidth < 20)
  ) {
    issues.push({
      id: `${cabinet.id}-missing-right-filler`,
      severity: 'warning',
      code: 'MISSING_WALL_FILLER',
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      message: `Cabinet ${cabinet.label} sits against a right wall without a ≥20mm filler strip.`,
      suggestion: 'Add a 25–38mm right filler so doors/drawers clear wall trim and out-of-plumb drywall.',
    });
  }

  if (cabinet.adjacentToBacksplash) {
    issues.push({
      id: `${cabinet.id}-backsplash-note`,
      severity: 'info',
      code: 'BACKSPLASH_CLEARANCE_NOTE',
      cabinetId: cabinet.id,
      cabinetLabel: cabinet.label,
      message: `Ledgestone backsplash clearance: reserve ${specs.backsplashAllowance}mm wall-offset/scribe allowance next to stone tile.`,
      suggestion: 'Confirm stone ledgestone thickness before scribing adjacent uppers or coffee-station panels.',
    });
  }

  // 32mm System Hole Layout
  const systemHoles = calculateSystemHoleLayout(interiorHeight, interiorDepth, specs);

  // Estimate joinery fasteners/connectors per butt-joint edge, scaled by cabinet depth
  const connectorsPerJoint =
    cabinet.joineryMethod === 'screw_staple'
      ? cabinet.depth >= 500
        ? 5
        : 4
      : cabinet.depth >= 500
        ? 4
        : 3;
  const estimatedJoineryConnectors = joineryJoints * connectorsPerJoint;

  const totalEdgeBandingLinearMm = roundMm(
    parts.reduce((sum, p) => sum + p.edgeBandingLinearMm * p.quantity, 0),
  );

  const hardware: HardwareSummary = {
    hingesCount,
    hingePlatesCount: hingesCount,
    blumSlidesByLength: slidesByLength,
    blumSlideSeries: specs.blumSlideSeries,
    shelfPinsCount,
    estimatedJoineryConnectors,
    joineryMethod: cabinet.joineryMethod,
    totalEdgeBandingLinearMm,
  };

  return {
    cabinet,
    hasCarcassBox: true,
    boxHeight,
    openingWidth,
    interiorHeight,
    interiorDepth,
    calculatedDoorOverlay: overlayCalc.overlayMm,
    hingeOverlayExceeded: overlayCalc.exceeded,
    parts,
    drawers,
    shakerFronts,
    systemHoles,
    hardware,
    issues,
  };
}
