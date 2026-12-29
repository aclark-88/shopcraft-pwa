import type { CabinetBuildResult, CutPart, MaterialGroup } from '../types/cabinet';
import type { ShopSpecs, StandardBlumSlideLength, StandardSheetSize } from '../types/specs';
import { MM_PER_INCH, roundMm } from '../utils/units';
import {
  optimizeAllSheetGoods,
  type SheetGroupOptimizationResult,
} from './sheetOptimizer';

export interface SheetMaterialOrderLine {
  materialGroup: MaterialGroup;
  materialLabel: string;
  thicknessMm: number;
  sheetSize: StandardSheetSize;
  exactSheetsNeeded: number;
  recommendedSheetsToBuy: number;
  netAreaSqFt: number;
  wastePercent: number;
  unitPriceUsd: number;
  estimatedCostUsd: number;
}

export interface HardwoodWidthBreakdown {
  widthMm: number;
  pieceCount: number;
  linearMeters: number;
  linearFeet: number;
  netBoardFeet: number;
}

export interface HardwoodOrderSummary {
  nominalStock: string;
  finishedThicknessMm: number;
  totalPieces: number;
  totalLinearMeters: number;
  totalLinearFeet: number;
  netBoardFeet: number;
  millingWasteFactorPercent: number;
  grossBoardFeetToOrder: number;
  pricePerBdFtUsd: number;
  estimatedCostUsd: number;
  byWidth: HardwoodWidthBreakdown[];
}

export interface EdgeBandingSummary {
  thicknessMm: number;
  netLinearMeters: number;
  netLinearFeet: number;
  withWasteLinearMeters: number;
  rolls50FtNeeded: number;
  rolls250FtNeeded: number;
  estimatedCostUsd: number;
}

export interface HardwareBomSummary {
  blumSlideSeriesLabel: string;
  slidesByLength: Record<StandardBlumSlideLength, number>;
  totalSlidePairs: number;
  slidesCostUsd: number;
  hingesCount: number;
  hingePlatesCount: number;
  hingesCostUsd: number;
  shelfPinsCount: number;
  screwStapleCount: number;
  dominoConnectorsCount: number;
  zetaP2ConnectorsCount: number;
  totalJoineryConnectors: number;
  connectorsCostUsd: number;
  axiloLegsCount: number;
  axiloLegsCostUsd: number;
  toeKickLadderBasesCount: number;
  totalHardwareCostUsd: number;
}

export interface FinishConsumablesEstimate {
  shakerFrontSurfaceSqFt: number;
  drawerBoxSurfaceSqFt: number;
  recommendedPrimerQuarts: number;
  recommendedTopcoatQuarts: number;
  recommendedDrawerClearQuarts: number;
  estimatedWoodGlueOz: number;
}

export interface ProjectMaterialCalculatorResult {
  cabinetCount: number;
  totalPartsCount: number;
  sheetOptimizations: SheetGroupOptimizationResult[];
  sheetOrderLines: SheetMaterialOrderLine[];
  hardwood: HardwoodOrderSummary;
  edgeBanding: EdgeBandingSummary;
  hardware: HardwareBomSummary;
  finishEstimate: FinishConsumablesEstimate;
  subtotals: {
    sheetGoodsUsd: number;
    hardwoodUsd: number;
    edgeBandingUsd: number;
    hardwareUsd: number;
    grandTotalUsd: number;
  };
}

const SQ_METERS_TO_SQ_FEET = 10.76391;
const METERS_TO_FEET = 3.28084;

function getSheetUnitPrice(group: MaterialGroup, specs: ShopSpecs): number {
  switch (group) {
    case 'carcass_ply':
      return specs.pricing.carcassPlySheetUsd;
    case 'carcass_back_thin':
      return specs.pricing.thinBackSheetUsd;
    case 'drawer_box_maple':
      return specs.pricing.drawerMapleSheetUsd;
    case 'drawer_bottom_ply':
      return specs.pricing.drawerBottomSheetUsd;
    case 'shaker_panel':
      return specs.pricing.shakerPanelSheetUsd;
    default:
      return specs.pricing.carcassPlySheetUsd;
  }
}

/**
 * Computes a complete shop material shopping list, sheet-goods breakdown,
 * 4/4 hardwood board-foot calculation, edge banding rolls, Blum hardware BOM,
 * and cost estimate across one or multiple rooms.
 */
export function calculateProjectMaterials(
  buildResults: CabinetBuildResult[],
  specs: ShopSpecs,
  options?: {
    sheetSizeByGroup?: Partial<Record<MaterialGroup, StandardSheetSize>>;
    kerfMm?: number;
    lockGrainDirection?: boolean;
  },
): ProjectMaterialCalculatorResult {
  const allParts: CutPart[] = buildResults.flatMap((r) => r.parts);
  const totalPartsCount = allParts.reduce((sum, p) => sum + p.quantity, 0);

  // 1. Optimize all sheet goods
  const sheetOptimizations = optimizeAllSheetGoods(allParts, specs, options);
  const contingencyMultiplier = 1 + (specs.pricing.wasteContingencyPercent ?? 10) / 100;

  const sheetOrderLines: SheetMaterialOrderLine[] = sheetOptimizations.map((opt) => {
    const exactSheetsNeeded = opt.sheets.length;
    const recommendedSheetsToBuy =
      exactSheetsNeeded === 0
        ? 0
        : Math.max(exactSheetsNeeded, Math.ceil(exactSheetsNeeded * contingencyMultiplier));
    const unitPriceUsd = getSheetUnitPrice(opt.materialGroup, specs);
    return {
      materialGroup: opt.materialGroup,
      materialLabel: opt.materialLabel,
      thicknessMm: opt.thicknessMm,
      sheetSize: opt.sheetSize,
      exactSheetsNeeded,
      recommendedSheetsToBuy,
      netAreaSqFt: roundMm(opt.totalUsedAreaSqM * SQ_METERS_TO_SQ_FEET, 1),
      wastePercent: opt.overallWastePercent,
      unitPriceUsd,
      estimatedCostUsd: roundMm(recommendedSheetsToBuy * unitPriceUsd, 2),
    };
  });

  // 2. Solid Hardwood Board-Foot & Linear-Foot Calculator (4/4 rough lumber for 19mm Shaker frames & fillers)
  const hardwoodParts = allParts.filter((p) => p.materialGroup === 'shaker_frame_hardwood');
  const widthMap = new Map<number, { count: number; linearMm: number }>();

  let totalHardwoodPieces = 0;
  let totalHardwoodLinearMm = 0;
  let totalNetBdFt = 0;
  // Nominal rough thickness in inches (4/4 = 1.0" for <=21mm finished, 5/4 = 1.25" for <=27mm, else 8/4)
  const nominalThicknessIn =
    specs.shakerThickness <= 21 ? 1.0 : specs.shakerThickness <= 27 ? 1.25 : 2.0;
  const nominalStock =
    nominalThicknessIn === 1.0
      ? '4/4 Rough Hardwood'
      : nominalThicknessIn === 1.25
        ? '5/4 Rough Hardwood'
        : '8/4 Rough Hardwood';

  for (const part of hardwoodParts) {
    const qty = part.quantity;
    const linearMm = part.length * qty;
    totalHardwoodPieces += qty;
    totalHardwoodLinearMm += linearMm;

    const lengthIn = part.length / MM_PER_INCH;
    const widthIn = part.width / MM_PER_INCH;
    const pieceBdFt = (lengthIn * widthIn * nominalThicknessIn) / 144;
    totalNetBdFt += pieceBdFt * qty;

    const bucketKey = roundMm(part.width, 1);
    const existing = widthMap.get(bucketKey) ?? { count: 0, linearMm: 0 };
    existing.count += qty;
    existing.linearMm += linearMm;
    widthMap.set(bucketKey, existing);
  }

  const byWidth: HardwoodWidthBreakdown[] = Array.from(widthMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([widthMm, data]) => {
      const linearMeters = roundMm(data.linearMm / 1000, 2);
      const linearFeet = roundMm(linearMeters * METERS_TO_FEET, 1);
      const bdFt = roundMm(
        ((data.linearMm / MM_PER_INCH) * (widthMm / MM_PER_INCH) * nominalThicknessIn) / 144,
        2,
      );
      return {
        widthMm,
        pieceCount: data.count,
        linearMeters,
        linearFeet,
        netBoardFeet: bdFt,
      };
    });

  // Standard 25% rough-lumber milling/defect waste factor (planing, jointing, knots, end-trim)
  const millingWasteFactorPercent = 25;
  const netBoardFeet = roundMm(totalNetBdFt, 2);
  const grossBoardFeetToOrder = Math.ceil(netBoardFeet * (1 + millingWasteFactorPercent / 100));
  const hardwoodCostUsd = roundMm(
    grossBoardFeetToOrder * specs.pricing.shakerHardwoodPerBdFtUsd,
    2,
  );

  const hardwood: HardwoodOrderSummary = {
    nominalStock,
    finishedThicknessMm: specs.shakerThickness,
    totalPieces: totalHardwoodPieces,
    totalLinearMeters: roundMm(totalHardwoodLinearMm / 1000, 2),
    totalLinearFeet: roundMm((totalHardwoodLinearMm / 1000) * METERS_TO_FEET, 1),
    netBoardFeet,
    millingWasteFactorPercent,
    grossBoardFeetToOrder,
    pricePerBdFtUsd: specs.pricing.shakerHardwoodPerBdFtUsd,
    estimatedCostUsd: hardwoodCostUsd,
    byWidth,
  };

  // 3. Edge Banding Roll Calculator (15% overhang/trim allowance)
  const netEdgeBandingMm = buildResults.reduce(
    (sum, r) => sum + r.hardware.totalEdgeBandingLinearMm,
    0,
  );
  const netLinearMeters = roundMm(netEdgeBandingMm / 1000, 1);
  const netLinearFeet = roundMm(netLinearMeters * METERS_TO_FEET, 1);
  const withWasteLinearMeters = roundMm(netLinearMeters * 1.15, 1);
  const withWasteFeet = withWasteLinearMeters * METERS_TO_FEET;
  const edgeBanding: EdgeBandingSummary = {
    thicknessMm: specs.edgeBandingThickness,
    netLinearMeters,
    netLinearFeet,
    withWasteLinearMeters,
    rolls50FtNeeded: withWasteFeet > 0 ? Math.ceil(withWasteFeet / 50) : 0,
    rolls250FtNeeded: withWasteFeet > 0 ? Math.ceil(withWasteFeet / 250) : 0,
    estimatedCostUsd: roundMm(withWasteLinearMeters * specs.pricing.edgeBandingPerMeterUsd, 2),
  };

  // 4. Hardware BOM
  const slidesByLength: Record<StandardBlumSlideLength, number> = {
    381: 0,
    457: 0,
    533: 0,
  };
  let hingesCount = 0;
  let shelfPinsCount = 0;
  let screwStapleCount = 0;
  let dominoConnectorsCount = 0;
  let zetaP2ConnectorsCount = 0;
  let axiloLegsCount = 0;
  let toeKickLadderBasesCount = 0;

  for (const r of buildResults) {
    slidesByLength[381] += r.hardware.blumSlidesByLength[381];
    slidesByLength[457] += r.hardware.blumSlidesByLength[457];
    slidesByLength[533] += r.hardware.blumSlidesByLength[533];
    hingesCount += r.hardware.hingesCount;
    shelfPinsCount += r.hardware.shelfPinsCount;
    if (r.hasCarcassBox && r.cabinet.type !== 'wall') {
      if (specs.toeKickStyle === 'axilo_legs') {
        axiloLegsCount += r.cabinet.width >= 900 ? 6 : 4;
      } else if (specs.toeKickStyle === 'separate_ladder') {
        toeKickLadderBasesCount += 1;
      }
    }
    if (r.hardware.joineryMethod === 'domino') {
      dominoConnectorsCount += r.hardware.estimatedJoineryConnectors;
    } else if (r.hardware.joineryMethod === 'zeta_p2') {
      zetaP2ConnectorsCount += r.hardware.estimatedJoineryConnectors;
    } else {
      screwStapleCount += r.hardware.estimatedJoineryConnectors;
    }
  }

  const totalSlidePairs = slidesByLength[381] + slidesByLength[457] + slidesByLength[533];
  const totalJoineryConnectors =
    screwStapleCount + dominoConnectorsCount + zetaP2ConnectorsCount;
  const slidesCostUsd = roundMm(totalSlidePairs * specs.pricing.blumSlidePairUsd, 2);
  const hingesCostUsd = roundMm(hingesCount * specs.pricing.blumHingeWithPlateUsd, 2);
  const connectorsCostUsd = roundMm(
    (dominoConnectorsCount + zetaP2ConnectorsCount) * specs.pricing.joineryConnectorEachUsd +
      screwStapleCount * 0.08,
    2,
  );
  const axiloLegsCostUsd = roundMm(axiloLegsCount * 5.0, 2);
  const totalHardwareCostUsd = roundMm(
    slidesCostUsd + hingesCostUsd + connectorsCostUsd + axiloLegsCostUsd,
    2,
  );

  const hardware: HardwareBomSummary = {
    blumSlideSeriesLabel:
      specs.blumSlideSeries === 'tandem_563h'
        ? 'Blum Tandem 563H'
        : specs.tipOnBlumotion
          ? 'Blum Movento 763/769 + TIP-ON BLUMOTION'
          : 'Blum Movento 763/769',
    slidesByLength,
    totalSlidePairs,
    slidesCostUsd,
    hingesCount,
    hingePlatesCount: hingesCount,
    hingesCostUsd,
    shelfPinsCount,
    screwStapleCount,
    dominoConnectorsCount,
    zetaP2ConnectorsCount,
    totalJoineryConnectors,
    connectorsCostUsd,
    axiloLegsCount,
    axiloLegsCostUsd,
    toeKickLadderBasesCount,
    totalHardwareCostUsd,
  };

  // 5. Finish & Glue Coverage Estimate (both faces of Shaker fronts & maple drawer boxes)
  const shakerAreaSqM = buildResults.reduce(
    (sum, r) =>
      sum +
      r.shakerFronts.reduce(
        (s, f) => s + ((f.frontWidth * f.frontHeight) / 1_000_000) * 2.2, // front + back + edges
        0,
      ),
    0,
  );
  const drawerBoxAreaSqM = allParts
    .filter((p) => p.materialGroup === 'drawer_box_maple' || p.materialGroup === 'drawer_bottom_ply')
    .reduce((sum, p) => sum + ((p.length * p.width) / 1_000_000) * p.quantity * 2, 0);

  const shakerFrontSurfaceSqFt = roundMm(shakerAreaSqM * SQ_METERS_TO_SQ_FEET, 1);
  const drawerBoxSurfaceSqFt = roundMm(drawerBoxAreaSqM * SQ_METERS_TO_SQ_FEET, 1);

  // Typical conversion varnish / 2K poly / cabinet enamel: ~85 sq ft per quart per coat (2 coats topcoat, 1-2 primer)
  const finishEstimate: FinishConsumablesEstimate = {
    shakerFrontSurfaceSqFt,
    drawerBoxSurfaceSqFt,
    recommendedPrimerQuarts:
      shakerFrontSurfaceSqFt > 0 ? Math.max(1, Math.ceil((shakerFrontSurfaceSqFt * 1.5) / 85)) : 0,
    recommendedTopcoatQuarts:
      shakerFrontSurfaceSqFt > 0 ? Math.max(1, Math.ceil((shakerFrontSurfaceSqFt * 2) / 85)) : 0,
    recommendedDrawerClearQuarts:
      drawerBoxSurfaceSqFt > 0 ? Math.max(1, Math.ceil((drawerBoxSurfaceSqFt * 2) / 100)) : 0,
    estimatedWoodGlueOz: Math.max(8, Math.ceil(buildResults.length * 4 + totalSlidePairs * 1.5)),
  };

  const sheetGoodsUsd = roundMm(
    sheetOrderLines.reduce((sum, l) => sum + l.estimatedCostUsd, 0),
    2,
  );
  const grandTotalUsd = roundMm(
    sheetGoodsUsd + hardwoodCostUsd + edgeBanding.estimatedCostUsd + totalHardwareCostUsd,
    2,
  );

  return {
    cabinetCount: buildResults.length,
    totalPartsCount,
    sheetOptimizations,
    sheetOrderLines,
    hardwood,
    edgeBanding,
    hardware,
    finishEstimate,
    subtotals: {
      sheetGoodsUsd,
      hardwoodUsd: hardwoodCostUsd,
      edgeBandingUsd: edgeBanding.estimatedCostUsd,
      hardwareUsd: totalHardwareCostUsd,
      grandTotalUsd,
    },
  };
}
