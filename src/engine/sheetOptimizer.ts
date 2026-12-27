import type { CutPart, MaterialGroup } from '../types/cabinet';
import {
  SHEET_SIZES,
  type ShopSpecs,
  type StandardSheetSize,
} from '../types/specs';
import { roundMm } from '../utils/units';

export interface PlacedPart {
  instanceId: string;
  partId: string;
  cabinetId: string;
  cabinetLabel: string;
  partName: string;
  materialGroup: MaterialGroup;
  /** X position on sheet (along grain / sheet length) in mm */
  x: number;
  /** Y position on sheet (across grain / sheet width) in mm */
  y: number;
  /** Placed dimension along X (length) in mm */
  placedLength: number;
  /** Placed dimension along Y (width) in mm */
  placedWidth: number;
  rotated: boolean;
  stripIndex: number;
  cutSequenceNumber: number;
}

export interface SheetCutStep {
  stepNumber: number;
  type: 'rip' | 'crosscut' | 'sub_rip';
  axis: 'horizontal' | 'vertical';
  /** Coordinate along the cut axis in mm */
  positionMm: number;
  startMm: number;
  endMm: number;
  stripIndex: number;
  label: string;
  recommendedTool: string;
}

export interface SheetRemnant {
  x: number;
  y: number;
  length: number;
  width: number;
  areaSqM: number;
}

export interface OptimizedSheet {
  sheetIndex: number;
  materialGroup: MaterialGroup;
  materialLabel: string;
  thicknessMm: number;
  sheetSize: StandardSheetSize;
  sheetLengthMm: number;
  sheetWidthMm: number;
  kerfMm: number;
  placedParts: PlacedPart[];
  cutSteps: SheetCutStep[];
  remnants: SheetRemnant[];
  usedAreaSqM: number;
  totalAreaSqM: number;
  wastePercent: number;
  yieldPercent: number;
}

export interface SheetGroupOptimizationResult {
  materialGroup: MaterialGroup;
  materialLabel: string;
  thicknessMm: number;
  sheetSize: StandardSheetSize;
  sheetLengthMm: number;
  sheetWidthMm: number;
  totalPartInstances: number;
  sheets: OptimizedSheet[];
  unplacedParts: {
    partId: string;
    cabinetLabel: string;
    partName: string;
    length: number;
    width: number;
    reason: string;
  }[];
  totalUsedAreaSqM: number;
  totalSheetAreaSqM: number;
  overallWastePercent: number;
  overallYieldPercent: number;
}

export interface OptimizeSheetOptions {
  sheetSize: StandardSheetSize;
  kerfMm: number;
  trimMarginMm: number;
  lockGrainDirection: boolean;
}

interface ExpandedItem {
  instanceId: string;
  part: CutPart;
  length: number;
  width: number;
  canRotate: boolean;
}

interface SubStrip {
  x: number;
  y: number;
  width: number;
  length: number;
  usedLength: number;
  parts: PlacedPart[];
}

interface RipStrip {
  stripIndex: number;
  y: number;
  stripWidth: number;
  usedLength: number;
  subStrips: SubStrip[];
  parts: PlacedPart[];
}

interface WorkingSheet {
  strips: RipStrip[];
  usedWidth: number;
}

function orientForStrip(
  item: ExpandedItem,
  maxStripWidth: number,
  maxLength: number,
  preferMatchWidth?: number,
): { placedLength: number; placedWidth: number; rotated: boolean } | null {
  const candidates: { placedLength: number; placedWidth: number; rotated: boolean }[] = [];

  if (item.width <= maxStripWidth && item.length <= maxLength) {
    candidates.push({
      placedLength: item.length,
      placedWidth: item.width,
      rotated: false,
    });
  }
  if (item.canRotate && item.length <= maxStripWidth && item.width <= maxLength) {
    candidates.push({
      placedLength: item.width,
      placedWidth: item.length,
      rotated: true,
    });
  }

  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  // If fitting into an existing strip, prefer the orientation whose width best fills the strip
  if (preferMatchWidth !== undefined) {
    candidates.sort(
      (a, b) =>
        Math.abs(preferMatchWidth - a.placedWidth) -
        Math.abs(preferMatchWidth - b.placedWidth),
    );
    return candidates[0];
  }

  // When opening a new strip, prefer the orientation with smaller strip width (tighter strips)
  candidates.sort((a, b) => a.placedWidth - b.placedWidth);
  return candidates[0];
}

function packItemsRipFirst(
  items: ExpandedItem[],
  usableLength: number,
  usableWidth: number,
  trim: number,
  kerf: number,
): { sheets: WorkingSheet[]; unplaced: ExpandedItem[] } {
  const sheets: WorkingSheet[] = [];
  const unplaced: ExpandedItem[] = [];

  for (const item of items) {
    let placed = false;

    // 1. Try best-fitting existing strip across all open sheets (minimizes wasted strip height)
    let bestTarget: {
      sheet: WorkingSheet;
      strip: RipStrip;
      orientation: { placedLength: number; placedWidth: number; rotated: boolean };
      wasteWidth: number;
    } | null = null;

    for (const sheet of sheets) {
      for (const strip of sheet.strips) {
        const remainingLength =
          usableLength - strip.usedLength - (strip.parts.length > 0 ? kerf : 0);
        if (remainingLength <= 0) continue;

        const orient = orientForStrip(
          item,
          strip.stripWidth,
          remainingLength,
          strip.stripWidth,
        );
        if (!orient) continue;

        const wasteWidth = strip.stripWidth - orient.placedWidth;
        if (
          !bestTarget ||
          wasteWidth < bestTarget.wasteWidth ||
          (wasteWidth === bestTarget.wasteWidth &&
            remainingLength - orient.placedLength <
              usableLength - bestTarget.strip.usedLength - bestTarget.orientation.placedLength)
        ) {
          bestTarget = { sheet, strip, orientation: orient, wasteWidth };
        }
      }
    }

    if (bestTarget) {
      const { strip, orientation } = bestTarget;
      const xStart =
        trim + strip.usedLength + (strip.parts.length > 0 ? kerf : 0);
      strip.parts.push({
        instanceId: item.instanceId,
        partId: item.part.id,
        cabinetId: item.part.cabinetId,
        cabinetLabel: item.part.cabinetLabel,
        partName: item.part.name,
        materialGroup: item.part.materialGroup,
        x: roundMm(xStart),
        y: roundMm(strip.y),
        placedLength: roundMm(orientation.placedLength),
        placedWidth: roundMm(orientation.placedWidth),
        rotated: orientation.rotated,
        stripIndex: strip.stripIndex,
        cutSequenceNumber: 0,
      });
      strip.usedLength = roundMm(
        strip.usedLength +
          (strip.parts.length > 1 ? kerf : 0) +
          orientation.placedLength,
      );

      // Track leftover sub-strip area below narrower part if >= 80mm wide (still pure guillotine!)
      const leftoverSubW = strip.stripWidth - orientation.placedWidth - kerf;
      if (leftoverSubW >= 80) {
        strip.subStrips.push({
          x: roundMm(xStart),
          y: roundMm(strip.y + orientation.placedWidth + kerf),
          width: roundMm(leftoverSubW),
          length: roundMm(orientation.placedLength),
          usedLength: 0,
          parts: [],
        });
      }
      placed = true;
    }

    // 2. Try existing sub-strips (pure guillotine sub-rip inside an already crosscut block)
    if (!placed) {
      for (const sheet of sheets) {
        for (const strip of sheet.strips) {
          for (const sub of strip.subStrips) {
            const remLen = sub.length - sub.usedLength - (sub.parts.length > 0 ? kerf : 0);
            if (remLen <= 0) continue;
            const orient = orientForStrip(item, sub.width, remLen, sub.width);
            if (orient) {
              const xStart = sub.x + sub.usedLength + (sub.parts.length > 0 ? kerf : 0);
              const placedObj: PlacedPart = {
                instanceId: item.instanceId,
                partId: item.part.id,
                cabinetId: item.part.cabinetId,
                cabinetLabel: item.part.cabinetLabel,
                partName: item.part.name,
                materialGroup: item.part.materialGroup,
                x: roundMm(xStart),
                y: roundMm(sub.y),
                placedLength: roundMm(orient.placedLength),
                placedWidth: roundMm(orient.placedWidth),
                rotated: orient.rotated,
                stripIndex: strip.stripIndex,
                cutSequenceNumber: 0,
              };
              sub.parts.push(placedObj);
              sub.usedLength = roundMm(
                sub.usedLength + (sub.parts.length > 1 ? kerf : 0) + orient.placedLength,
              );
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
        if (placed) break;
      }
    }

    // 3. Open a new full-length rip strip on an existing sheet with enough remaining width
    if (!placed) {
      for (const sheet of sheets) {
        const remWidth =
          usableWidth - sheet.usedWidth - (sheet.strips.length > 0 ? kerf : 0);
        if (remWidth <= 0) continue;
        const orient = orientForStrip(item, remWidth, usableLength);
        if (orient) {
          const yStart = trim + sheet.usedWidth + (sheet.strips.length > 0 ? kerf : 0);
          const stripIndex = sheet.strips.length;
          const newStrip: RipStrip = {
            stripIndex,
            y: roundMm(yStart),
            stripWidth: roundMm(orient.placedWidth),
            usedLength: roundMm(orient.placedLength),
            subStrips: [],
            parts: [
              {
                instanceId: item.instanceId,
                partId: item.part.id,
                cabinetId: item.part.cabinetId,
                cabinetLabel: item.part.cabinetLabel,
                partName: item.part.name,
                materialGroup: item.part.materialGroup,
                x: roundMm(trim),
                y: roundMm(yStart),
                placedLength: roundMm(orient.placedLength),
                placedWidth: roundMm(orient.placedWidth),
                rotated: orient.rotated,
                stripIndex,
                cutSequenceNumber: 0,
              },
            ],
          };
          sheet.strips.push(newStrip);
          sheet.usedWidth = roundMm(
            sheet.usedWidth + (sheet.strips.length > 1 ? kerf : 0) + orient.placedWidth,
          );
          placed = true;
          break;
        }
      }
    }

    // 4. Open a brand-new sheet
    if (!placed) {
      const orient = orientForStrip(item, usableWidth, usableLength);
      if (!orient) {
        unplaced.push(item);
      } else {
        const newStrip: RipStrip = {
          stripIndex: 0,
          y: roundMm(trim),
          stripWidth: roundMm(orient.placedWidth),
          usedLength: roundMm(orient.placedLength),
          subStrips: [],
          parts: [
            {
              instanceId: item.instanceId,
              partId: item.part.id,
              cabinetId: item.part.cabinetId,
              cabinetLabel: item.part.cabinetLabel,
              partName: item.part.name,
              materialGroup: item.part.materialGroup,
              x: roundMm(trim),
              y: roundMm(trim),
              placedLength: roundMm(orient.placedLength),
              placedWidth: roundMm(orient.placedWidth),
              rotated: orient.rotated,
              stripIndex: 0,
              cutSequenceNumber: 0,
            },
          ],
        };
        sheets.push({
          strips: [newStrip],
          usedWidth: roundMm(orient.placedWidth),
        });
      }
    }
  }

  return { sheets, unplaced };
}

function finalizeSheet(
  working: WorkingSheet,
  sheetIndex: number,
  materialGroup: MaterialGroup,
  materialLabel: string,
  thicknessMm: number,
  sheetSize: StandardSheetSize,
  sheetLengthMm: number,
  sheetWidthMm: number,
  kerfMm: number,
  trimMarginMm: number,
): OptimizedSheet {
  const cutSteps: SheetCutStep[] = [];
  const allPlaced: PlacedPart[] = [];
  const remnants: SheetRemnant[] = [];
  let seq = 1;

  // Phase A: Full-length RIP cuts first (Track Saw + Parallel Guide / Table Saw)
  for (const strip of working.strips) {
    const ripCutY = roundMm(strip.y + strip.stripWidth);
    if (ripCutY < sheetWidthMm - trimMarginMm - 1) {
      cutSteps.push({
        stepNumber: seq++,
        type: 'rip',
        axis: 'horizontal',
        positionMm: ripCutY,
        startMm: trimMarginMm,
        endMm: roundMm(sheetLengthMm - trimMarginMm),
        stripIndex: strip.stripIndex,
        label: `Rip Strip ${strip.stripIndex + 1} (${strip.stripWidth}mm wide)`,
        recommendedTool:
          strip.stripWidth <= 620
            ? 'Track Saw + TSO Parallel Guide or Table Saw'
            : 'Festool Track Saw + TSO Parallel Guide',
      });
    }
  }

  // Phase B: Crosscuts along each strip (MFT/3 + Benchdog Fence or Track Saw)
  for (const strip of working.strips) {
    for (const part of strip.parts) {
      const cutX = roundMm(part.x + part.placedLength);
      part.cutSequenceNumber = seq;
      allPlaced.push(part);
      if (cutX < sheetLengthMm - trimMarginMm - 1) {
        cutSteps.push({
          stepNumber: seq++,
          type: 'crosscut',
          axis: 'vertical',
          positionMm: cutX,
          startMm: strip.y,
          endMm: roundMm(strip.y + strip.stripWidth),
          stripIndex: strip.stripIndex,
          label: `Crosscut [${part.cabinetLabel}] ${part.partName} (${part.placedLength}×${part.placedWidth}mm)`,
          recommendedTool:
            strip.stripWidth <= 650
              ? 'MFT/3 + Benchdog 1150mm Fence'
              : 'Festool Track Saw + Rail Square',
        });
      }
    }

    // Sub-rips inside crosscut segments (if any)
    for (const sub of strip.subStrips) {
      for (const sp of sub.parts) {
        sp.cutSequenceNumber = seq;
        allPlaced.push(sp);
        cutSteps.push({
          stepNumber: seq++,
          type: 'sub_rip',
          axis: 'horizontal',
          positionMm: roundMm(sp.y),
          startMm: sub.x,
          endMm: roundMm(sub.x + sub.length),
          stripIndex: strip.stripIndex,
          label: `Sub-rip [${sp.cabinetLabel}] ${sp.partName} (${sp.placedLength}×${sp.placedWidth}mm)`,
          recommendedTool: 'Table Saw (w/ JessEm Stock Guides)',
        });
      }
    }

    // Tail remnant at end of strip
    const remLen = roundMm(sheetLengthMm - trimMarginMm - (trimMarginMm + strip.usedLength + kerfMm));
    if (remLen >= 250 && strip.stripWidth >= 150) {
      remnants.push({
        x: roundMm(trimMarginMm + strip.usedLength + kerfMm),
        y: strip.y,
        length: remLen,
        width: strip.stripWidth,
        areaSqM: roundMm((remLen * strip.stripWidth) / 1_000_000, 3),
      });
    }
  }

  // Bottom full-length offcut remnant
  const bottomY = roundMm(trimMarginMm + working.usedWidth + (working.strips.length > 0 ? kerfMm : 0));
  const remBottomW = roundMm(sheetWidthMm - trimMarginMm - bottomY);
  const usableL = roundMm(sheetLengthMm - 2 * trimMarginMm);
  if (remBottomW >= 150 && usableL >= 300) {
    remnants.push({
      x: trimMarginMm,
      y: bottomY,
      length: usableL,
      width: remBottomW,
      areaSqM: roundMm((usableL * remBottomW) / 1_000_000, 3),
    });
  }

  const totalAreaSqM = (sheetLengthMm * sheetWidthMm) / 1_000_000;
  const usedAreaSqM = allPlaced.reduce(
    (sum, p) => sum + (p.placedLength * p.placedWidth) / 1_000_000,
    0,
  );
  const yieldPercent = roundMm(Math.min(100, (usedAreaSqM / totalAreaSqM) * 100), 1);
  const wastePercent = roundMm(Math.max(0, 100 - yieldPercent), 1);

  return {
    sheetIndex,
    materialGroup,
    materialLabel,
    thicknessMm,
    sheetSize,
    sheetLengthMm,
    sheetWidthMm,
    kerfMm,
    placedParts: allPlaced,
    cutSteps,
    remnants,
    usedAreaSqM: roundMm(usedAreaSqM, 3),
    totalAreaSqM: roundMm(totalAreaSqM, 3),
    wastePercent,
    yieldPercent,
  };
}

/**
 * Optimizes a single material group of sheet-goods parts into rip-first guillotine sheets.
 * Runs multiple sorting heuristics (width-desc, area-desc, length-desc, max-side-desc)
 * and picks the packing with the fewest sheets and highest material yield.
 */
export function optimizeSheetGroup(
  parts: CutPart[],
  materialGroup: MaterialGroup,
  options: OptimizeSheetOptions,
): SheetGroupOptimizationResult {
  const sheetDims = SHEET_SIZES[options.sheetSize];
  const sheetLengthMm = sheetDims.lengthMm;
  const sheetWidthMm = sheetDims.widthMm;
  const trim = Math.max(0, options.trimMarginMm);
  const usableLength = sheetLengthMm - 2 * trim;
  const usableWidth = sheetWidthMm - 2 * trim;
  const kerf = Math.max(0, options.kerfMm);

  const matchingParts = parts.filter(
    (p) => p.materialGroup === materialGroup && p.length > 0 && p.width > 0 && p.quantity > 0,
  );

  const materialLabel = matchingParts[0]?.materialLabel ?? materialGroup;
  const thicknessMm = matchingParts[0]?.thickness ?? 0;

  // Expand quantities into individual cut pieces
  const expanded: ExpandedItem[] = [];
  for (const part of matchingParts) {
    const canRotate = !(options.lockGrainDirection && part.grainLocked);
    for (let q = 0; q < part.quantity; q++) {
      expanded.push({
        instanceId: `${part.id}#${q + 1}`,
        part,
        length: part.length,
        width: part.width,
        canRotate,
      });
    }
  }

  if (expanded.length === 0) {
    return {
      materialGroup,
      materialLabel,
      thicknessMm,
      sheetSize: options.sheetSize,
      sheetLengthMm,
      sheetWidthMm,
      totalPartInstances: 0,
      sheets: [],
      unplacedParts: [],
      totalUsedAreaSqM: 0,
      totalSheetAreaSqM: 0,
      overallWastePercent: 0,
      overallYieldPercent: 0,
    };
  }

  // Test 4 deterministic rip-first orderings and select the minimum-sheet / lowest-waste layout
  const strategies: ((a: ExpandedItem, b: ExpandedItem) => number)[] = [
    // 1. Primary strip width descending, then length descending (best for matching 610mm carcass strips!)
    (a, b) => b.width - a.width || b.length - a.length,
    // 2. Area descending
    (a, b) => b.length * b.width - a.length * a.width,
    // 3. Length descending, then width descending
    (a, b) => b.length - a.length || b.width - a.width,
    // 4. Max side descending
    (a, b) => Math.max(b.length, b.width) - Math.max(a.length, a.width),
  ];

  let bestResult: { sheets: WorkingSheet[]; unplaced: ExpandedItem[] } | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const comparator of strategies) {
    const sorted = [...expanded].sort(comparator);
    const candidate = packItemsRipFirst(sorted, usableLength, usableWidth, trim, kerf);
    // Score: primary = unplaced count, secondary = sheet count, tertiary = last sheet fill ratio
    const lastSheet = candidate.sheets[candidate.sheets.length - 1];
    const lastFill = lastSheet ? lastSheet.usedWidth / usableWidth : 0;
    const score =
      candidate.unplaced.length * 100000 +
      candidate.sheets.length * 100 +
      lastFill;

    if (score < bestScore) {
      bestScore = score;
      bestResult = candidate;
    }
  }

  const chosen = bestResult!;
  const finalizedSheets = chosen.sheets.map((ws, idx) =>
    finalizeSheet(
      ws,
      idx,
      materialGroup,
      materialLabel,
      thicknessMm,
      options.sheetSize,
      sheetLengthMm,
      sheetWidthMm,
      kerf,
      trim,
    ),
  );

  const totalSheetAreaSqM = roundMm(
    finalizedSheets.reduce((sum, s) => sum + s.totalAreaSqM, 0),
    3,
  );
  const totalUsedAreaSqM = roundMm(
    finalizedSheets.reduce((sum, s) => sum + s.usedAreaSqM, 0),
    3,
  );
  const overallYieldPercent =
    totalSheetAreaSqM > 0
      ? roundMm(Math.min(100, (totalUsedAreaSqM / totalSheetAreaSqM) * 100), 1)
      : 0;
  const overallWastePercent =
    totalSheetAreaSqM > 0 ? roundMm(Math.max(0, 100 - overallYieldPercent), 1) : 0;

  return {
    materialGroup,
    materialLabel,
    thicknessMm,
    sheetSize: options.sheetSize,
    sheetLengthMm,
    sheetWidthMm,
    totalPartInstances: expanded.length,
    sheets: finalizedSheets,
    unplacedParts: chosen.unplaced.map((u) => ({
      partId: u.part.id,
      cabinetLabel: u.part.cabinetLabel,
      partName: u.part.name,
      length: u.length,
      width: u.width,
      reason: `Exceeds usable ${options.sheetSize} sheet (${usableLength}×${usableWidth}mm)${
        u.canRotate ? '' : ' with grain lock enabled'
      }`,
    })),
    totalUsedAreaSqM,
    totalSheetAreaSqM,
    overallWastePercent,
    overallYieldPercent,
  };
}

export const SHEET_MATERIAL_GROUPS: readonly MaterialGroup[] = [
  'carcass_ply',
  'carcass_back_thin',
  'drawer_box_maple',
  'drawer_bottom_ply',
  'shaker_panel',
] as const;

export function optimizeAllSheetGoods(
  parts: CutPart[],
  specs: ShopSpecs,
  overrides?: {
    sheetSizeByGroup?: Partial<Record<MaterialGroup, StandardSheetSize>>;
    kerfMm?: number;
    lockGrainDirection?: boolean;
  },
): SheetGroupOptimizationResult[] {
  const results: SheetGroupOptimizationResult[] = [];
  const kerfMm = overrides?.kerfMm ?? specs.bladeKerf;
  const lockGrainDirection = overrides?.lockGrainDirection ?? specs.lockGrainDirection;

  for (const group of SHEET_MATERIAL_GROUPS) {
    const groupParts = parts.filter((p) => p.materialGroup === group);
    if (groupParts.length === 0) continue;

    const sheetSize = overrides?.sheetSizeByGroup?.[group] ?? specs.defaultSheetSize;
    results.push(
      optimizeSheetGroup(groupParts, group, {
        sheetSize,
        kerfMm,
        trimMarginMm: specs.sheetTrimMargin,
        lockGrainDirection,
      }),
    );
  }

  return results;
}
