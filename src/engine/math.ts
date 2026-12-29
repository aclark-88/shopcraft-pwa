import type {
  BlumDrawerCalculation,
  ShakerFrontCalculation,
  SystemHoleLayout,
} from '../types/cabinet';
import {
  getBlumSlideSpec,
  type ShopSpecs,
  type StandardBlumSlideLength,
} from '../types/specs';
import { roundMm } from '../utils/units';

/**
 * 32mm system front height: Height = (N * 32mm) - reveal
 */
export function calculate32mmFrontHeight(
  moduleUnits32mm: number,
  specs: Pick<ShopSpecs, 'systemGrid' | 'revealGap'>,
): number {
  return roundMm(moduleUnits32mm * specs.systemGrid - specs.revealGap);
}

/**
 * Calculates full-overlay door overlay on a frameless carcass side panel.
 * Edge reveal per side = revealGap / 2.
 * Overlay = carcassThickness - (revealGap / 2).
 * Flags exceeded when overlay > maxHingeOverlay (default 17.5mm for Blum Clip Top Blumotion 110°).
 */
export function calculateDoorOverlay(
  specs: Pick<ShopSpecs, 'carcassThickness' | 'revealGap' | 'maxHingeOverlay'>,
): {
  edgeRevealPerSide: number;
  overlayMm: number;
  maxAllowedMm: number;
  exceeded: boolean;
} {
  const edgeRevealPerSide = roundMm(specs.revealGap / 2);
  const overlayMm = roundMm(specs.carcassThickness - edgeRevealPerSide);
  return {
    edgeRevealPerSide,
    overlayMm,
    maxAllowedMm: specs.maxHingeOverlay,
    exceeded: overlayMm > specs.maxHingeOverlay,
  };
}

/**
 * Calculates individual door width for 1-door or 2-door (pair) frameless cabinet fronts.
 * - Single door: W - revealGap (revealGap/2 on each outer edge)
 * - Pair of doors: (W - 2 * revealGap) / 2 (revealGap/2 outer left + revealGap center + revealGap/2 outer right)
 */
export function calculateDoorWidth(
  cabinetWidth: number,
  doorCount: 1 | 2,
  specs: Pick<ShopSpecs, 'revealGap'>,
): number {
  if (doorCount === 1) {
    return roundMm(cabinetWidth - specs.revealGap);
  }
  return roundMm((cabinetWidth - 2 * specs.revealGap) / 2);
}

/**
 * Selects the longest standard Blum slide length (533, 457, 381mm) that fits
 * within availableInteriorDepth - slideRearClearance, unless explicitly overridden.
 */
export function selectBlumSlideLength(
  availableInteriorDepth: number,
  slideRearClearance: number,
  override?: StandardBlumSlideLength,
): {
  slideLength: StandardBlumSlideLength;
  depthExceedsCarcass: boolean;
} {
  if (override !== undefined) {
    return {
      slideLength: override,
      depthExceedsCarcass: override + slideRearClearance > availableInteriorDepth,
    };
  }

  const descending: StandardBlumSlideLength[] = [533, 457, 381];
  for (const candidate of descending) {
    if (candidate + slideRearClearance <= availableInteriorDepth) {
      return { slideLength: candidate, depthExceedsCarcass: false };
    }
  }

  return { slideLength: 381, depthExceedsCarcass: true };
}

export interface BlumDrawerInput {
  slotId: string;
  slotIndex: number;
  label: string;
  moduleUnits32mm: number;
  openingWidth: number;
  openingHeight: number;
  availableInteriorDepth: number;
  specs: ShopSpecs;
  slideLengthOverride?: StandardBlumSlideLength;
  frontHeightOverride?: number;
  /** 1-indexed drawer position counting up from cabinet bottom (1 = bottom drawer) */
  drawerIndexFromBottom?: number;
  /** Vertical elevation of this slot's 32mm module bottom from the bottom of the carcass box (mm; 0 for lowest drawer) */
  slotBottomFromBoxBottomMm?: number;
  /** Thickness offset from bottom outer edge of carcass side to inside top of bottom deck (T for captured bottom, 0 for sides_on_bottom) */
  deckOffsetFromSideBottomMm?: number;
}

/**
 * Deterministic Blum Undermount Slide drawer box math (official Blum spec sheet):
 * - Tandem 563H & Movento 763 (max 16mm / 5/8" sides): Inside Drawer Width = Cabinet Opening − 42mm (1-21/32")
 * - Tandem 563F (max 19mm / 3/4" sides): Inside Drawer Width = Cabinet Opening − 49mm (1-15/16")
 * - Captured Sub-Front & Back Cut Width = Inside Drawer Width (where the decorative drawer front screws on!)
 * - Outside Drawer Width = Inside Width + (2 × Actual Drawer Side Thickness)
 *   (e.g., 12.7mm / 1/2" sides on 563H → Opening − 16.6mm = 8.3mm runner gap/side + 12.7mm side = 21mm/side)
 * - Bottom Recess: 13mm (1/2")
 * - Max Drawer Box Height: Opening Height − 21mm (Tandem) vs Opening Height − 23mm (Movento)
 * - Rear Notch (from box outside): 35×13mm (Tandem) vs 50×13mm (Movento) vs 125×13mm (Movento + TIP-ON)
 * - Rear Hook Bore: Ø6mm × 10mm deep, 11mm up from underside of bottom, 7mm in from inside of side
 */
export function calculateBlumDrawerBox(input: BlumDrawerInput): BlumDrawerCalculation {
  const {
    slotId,
    slotIndex,
    label,
    moduleUnits32mm,
    openingWidth,
    openingHeight,
    availableInteriorDepth,
    specs,
    slideLengthOverride,
    frontHeightOverride,
    drawerIndexFromBottom = 1,
    slotBottomFromBoxBottomMm = 0,
    deckOffsetFromSideBottomMm,
  } = input;

  const slideSpec = getBlumSlideSpec(specs);
  const deckOffset =
    deckOffsetFromSideBottomMm !== undefined
      ? deckOffsetFromSideBottomMm
      : (specs.bottomStyle ?? 'between_sides') === 'between_sides'
        ? specs.carcassThickness
        : 0;
  const slideBottomFromInsideDeckMm = roundMm(Math.max(0, slotBottomFromBoxBottomMm));
  const slideBottomFromSideBottomMm = roundMm(deckOffset + slideBottomFromInsideDeckMm);
  const slideScrewLineFromInsideDeckMm = roundMm(
    slideBottomFromInsideDeckMm + slideSpec.runnerScrewHeightFromBottomMm,
  );
  const slideScrewLineFromSideBottomMm = roundMm(
    slideBottomFromSideBottomMm + slideSpec.runnerScrewHeightFromBottomMm,
  );
  const frontDropBelowBoxBottomMm = roundMm(
    specs.carcassThickness + slideSpec.runnerBottomClearanceMm - specs.revealGap / 2,
  );
  const frontHeight =
    frontHeightOverride !== undefined
      ? roundMm(frontHeightOverride)
      : calculate32mmFrontHeight(moduleUnits32mm, specs);

  const insideWidth = roundMm(openingWidth - slideSpec.insideWidthDeduction);
  const outsideWidth = roundMm(insideWidth + 2 * specs.drawerBoxThickness);
  const maxBoxHeight = roundMm(Math.max(0, openingHeight - slideSpec.verticalClearance));

  const { slideLength, depthExceedsCarcass } = selectBlumSlideLength(
    availableInteriorDepth,
    specs.slideRearClearance,
    slideLengthOverride,
  );

  // Standard Blum Tandem / Movento outside drawer box length equals nominal slide length
  const boxDepth = slideLength;

  // 1/4" drawer bottom captured in dado grooves (~6mm deep, capped at half side thickness)
  const bottomGrooveDepth = roundMm(Math.min(6, specs.drawerBoxThickness / 2));
  const bottomWidth = roundMm(Math.max(0, insideWidth + 2 * bottomGrooveDepth - 1));
  const interiorBoxDepth = boxDepth - 2 * specs.drawerBoxThickness;
  const bottomDepth = roundMm(Math.max(0, interiorBoxDepth + 2 * bottomGrooveDepth - 1));

  return {
    slotId,
    slotIndex,
    label,
    moduleUnits32mm,
    frontHeight,
    openingWidth: roundMm(openingWidth),
    openingHeight: roundMm(openingHeight),
    insideWidth,
    insideWidthDeduction: slideSpec.insideWidthDeduction,
    outsideWidth,
    maxBoxHeight,
    boxDepth,
    slideLength,
    slideSeries: slideSpec.series,
    slideLabel: slideSpec.label,
    bottomRecess: slideSpec.bottomRecess,
    bottomWidth,
    bottomDepth,
    rearNotchWidth: slideSpec.rearNotchWidth,
    rearNotchHeight: slideSpec.rearNotchHeight,
    rearHookBore: { ...slideSpec.rearHookBore },
    drawerIndexFromBottom,
    slideBottomFromInsideDeckMm,
    slideBottomFromSideBottomMm,
    slideScrewLineFromInsideDeckMm,
    slideScrewLineFromSideBottomMm,
    frontDropBelowBoxBottomMm,
    depthExceedsCarcass,
  };
}

export interface ShakerFrontInput {
  id: string;
  label: string;
  kind: 'door' | 'drawer_front' | 'false_front';
  frontWidth: number;
  frontHeight: number;
  specs: ShopSpecs;
}

/**
 * Deterministic 5-piece Shaker Door & Drawer Front breakdown:
 * - 2 Stiles: Length = frontHeight, Width = shakerStileWidth
 * - 2 Rails: Length = (frontWidth - 2 * stileWidth) + 2 * grooveDepth, Width = railWidth
 *   (Uses narrowRailWidth on shallow drawer fronts under shallowDrawerThreshold when enabled)
 * - 1 Center Panel:
 *     Width  = (frontWidth  - 2 * stileWidth) + 2 * grooveDepth - panelClearance
 *     Height = (frontHeight - 2 * railWidth)  + 2 * grooveDepth - panelClearance
 */
export function calculateShakerFront(input: ShakerFrontInput): ShakerFrontCalculation {
  const { id, label, kind, frontWidth, frontHeight, specs } = input;

  const isDrawerLike = kind === 'drawer_front' || kind === 'false_front';
  const usedNarrowRail =
    isDrawerLike &&
    specs.useNarrowTopDrawerRails &&
    frontHeight < specs.shallowDrawerThreshold;

  const stileWidth = specs.shakerStileWidth;
  const railWidth = usedNarrowRail ? specs.narrowRailWidth : specs.shakerRailWidth;

  const visiblePanelWidth = roundMm(frontWidth - 2 * stileWidth);
  const visiblePanelHeight = roundMm(frontHeight - 2 * railWidth);

  const stileLength = roundMm(frontHeight);
  const railLength = roundMm(visiblePanelWidth + 2 * specs.shakerGrooveDepth);

  const centerPanelWidth = roundMm(
    visiblePanelWidth + 2 * specs.shakerGrooveDepth - specs.shakerPanelClearance,
  );
  const centerPanelHeight = roundMm(
    visiblePanelHeight + 2 * specs.shakerGrooveDepth - specs.shakerPanelClearance,
  );

  // Flag conflict if rails leave less than 25mm visible center panel (or collide <= 0)
  const hasRailConflict = visiblePanelHeight < 25 || visiblePanelWidth < 25;

  return {
    id,
    label,
    kind,
    frontWidth: roundMm(frontWidth),
    frontHeight: roundMm(frontHeight),
    stileLength,
    stileWidth,
    railLength,
    railWidth,
    usedNarrowRail,
    centerPanelWidth,
    centerPanelHeight,
    visiblePanelWidth,
    visiblePanelHeight,
    frameThickness: specs.shakerThickness,
    panelThickness: specs.shakerPanelThickness,
    hasRailConflict,
  };
}

/**
 * Generates balanced 32mm system hole rows (5mm Ø, 37mm front setback, 32mm on-center).
 */
export function calculateSystemHoleLayout(
  interiorHeight: number,
  interiorDepth: number,
  specs: Pick<ShopSpecs, 'systemGrid' | 'systemHoleDiameter' | 'systemHoleSetback'>,
): SystemHoleLayout {
  const pitch = specs.systemGrid;
  const frontSetback = specs.systemHoleSetback;
  const usableDepth = Math.max(0, interiorDepth - frontSetback * 2);
  const depthSteps = Math.floor(usableDepth / pitch);
  const rearSetback =
    depthSteps > 0 ? roundMm(frontSetback + depthSteps * pitch) : roundMm(Math.max(frontSetback, interiorDepth - frontSetback));

  // Leave at least 37mm clearance from interior bottom & top decks, centered symmetrically
  const minMargin = 37;
  const usableHeight = interiorHeight - 2 * minMargin;
  const verticalOffsetsFromBottomInside: number[] = [];

  if (usableHeight >= 0) {
    const numSpaces = Math.floor(usableHeight / pitch);
    const totalSpan = numSpaces * pitch;
    const startOffset = roundMm((interiorHeight - totalSpan) / 2);
    for (let i = 0; i <= numSpaces; i++) {
      verticalOffsetsFromBottomInside.push(roundMm(startOffset + i * pitch));
    }
  }

  return {
    holeDiameter: specs.systemHoleDiameter,
    frontSetback,
    rearSetback,
    pitch,
    verticalOffsetsFromBottomInside,
  };
}
