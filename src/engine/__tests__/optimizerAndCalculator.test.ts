import { describe, expect, it } from 'vitest';
import { buildSeedData } from '../../db/database';
import { DEFAULT_SHOP_SPECS } from '../../types/specs';
import { buildCabinet } from '../cabinetEngine';
import { optimizeAllSheetGoods, optimizeSheetGroup } from '../sheetOptimizer';
import { calculateProjectMaterials } from '../materialCalculator';
import { exportCutListToCsv } from '../csvExport';

describe('Track-Saw / Table-Saw Rip-First Guillotine Sheet Optimizer', () => {
  it('packs multi-room Lakehouse Kitchen + Living Room Bar parts with zero overlaps and accurate kerf', () => {
    const seed = buildSeedData();
    const results = seed.cabinets.map((c) => buildCabinet(c, DEFAULT_SHOP_SPECS));
    const allParts = results.flatMap((r) => r.parts);

    const optimizations = optimizeAllSheetGoods(allParts, DEFAULT_SHOP_SPECS);
    expect(optimizations.length).toBeGreaterThanOrEqual(3); // carcass_ply, drawer_box_maple, drawer_bottom_ply, shaker_panel

    for (const group of optimizations) {
      expect(group.unplacedParts).toHaveLength(0);
      expect(group.sheets.length).toBeGreaterThan(0);

      for (const sheet of group.sheets) {
        // Verify every placed part fits strictly inside sheet bounds
        for (const p of sheet.placedParts) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.x + p.placedLength).toBeLessThanOrEqual(sheet.sheetLengthMm + 0.01);
          expect(p.y + p.placedWidth).toBeLessThanOrEqual(sheet.sheetWidthMm + 0.01);
        }

        // Verify zero overlap (including kerf separation) between any pair of parts on the same sheet
        for (let i = 0; i < sheet.placedParts.length; i++) {
          for (let j = i + 1; j < sheet.placedParts.length; j++) {
            const a = sheet.placedParts[i];
            const b = sheet.placedParts[j];
            const separatedX =
              a.x + a.placedLength + sheet.kerfMm - 0.05 <= b.x ||
              b.x + b.placedLength + sheet.kerfMm - 0.05 <= a.x;
            const separatedY =
              a.y + a.placedWidth + sheet.kerfMm - 0.05 <= b.y ||
              b.y + b.placedWidth + sheet.kerfMm - 0.05 <= a.y;
            expect(separatedX || separatedY).toBe(true);
          }
        }

        // Rip cuts should appear before crosscuts in cut sequence
        const firstCrosscutIdx = sheet.cutSteps.findIndex((c) => c.type === 'crosscut');
        const lastRipIdx = sheet.cutSteps
          .map((c, idx) => (c.type === 'rip' ? idx : -1))
          .reduce((max, idx) => Math.max(max, idx), -1);
        if (firstCrosscutIdx !== -1 && lastRipIdx !== -1) {
          expect(lastRipIdx).toBeLessThan(firstCrosscutIdx);
        }
      }
    }
  });

  it('respects 2.2mm kerf when packing exact-fit strips on a 4x8 sheet', () => {
    // Two 610mm strips on a 1220mm sheet CANNOT fit with 2.2mm kerf (610 + 2.2 + 610 = 1222.2 > 1220)!
    // So two 2000x610mm panels must spill onto 2 sheets, whereas two 2000x608mm panels fit on 1 sheet!
    const tooTight = optimizeSheetGroup(
      [
        {
          id: 'p1',
          cabinetId: 'c1',
          cabinetLabel: 'B1',
          name: 'Deep Panel',
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: '3/4" Ply',
          length: 2000,
          width: 610,
          thickness: 18.5,
          quantity: 2,
          grainLocked: true,
          edgeBanding: { length1: false, length2: false, width1: false, width2: false },
          edgeBandingLinearMm: 0,
          millingNotes: [],
          finishTags: [],
        },
      ],
      'carcass_ply',
      { sheetSize: '4x8', kerfMm: 2.2, trimMarginMm: 0, lockGrainDirection: true },
    );
    expect(tooTight.sheets).toHaveLength(2);

    const fitsOneSheet = optimizeSheetGroup(
      [
        {
          id: 'p2',
          cabinetId: 'c1',
          cabinetLabel: 'B1',
          name: 'Trimmed Panel',
          category: 'carcass',
          materialGroup: 'carcass_ply',
          materialLabel: '3/4" Ply',
          length: 2000,
          width: 608,
          thickness: 18.5,
          quantity: 2,
          grainLocked: true,
          edgeBanding: { length1: false, length2: false, width1: false, width2: false },
          edgeBandingLinearMm: 0,
          millingNotes: [],
          finishTags: [],
        },
      ],
      'carcass_ply',
      { sheetSize: '4x8', kerfMm: 2.2, trimMarginMm: 0, lockGrainDirection: true },
    );
    expect(fitsOneSheet.sheets).toHaveLength(1);
  });

  it('supports 5x5 Baltic Birch sheets for 1/2" maple drawer boxes', () => {
    const seed = buildSeedData();
    const results = seed.cabinets.map((c) => buildCabinet(c, DEFAULT_SHOP_SPECS));
    const calc = calculateProjectMaterials(results, DEFAULT_SHOP_SPECS, {
      sheetSizeByGroup: { drawer_box_maple: '5x5' },
    });

    const mapleOpt = calc.sheetOptimizations.find(
      (o) => o.materialGroup === 'drawer_box_maple',
    );
    expect(mapleOpt).toBeDefined();
    expect(mapleOpt!.sheetSize).toBe('5x5');
    expect(mapleOpt!.sheetLengthMm).toBe(1525);
    expect(mapleOpt!.sheetWidthMm).toBe(1525);
    expect(mapleOpt!.unplacedParts).toHaveLength(0);
  });
});

describe('Material Calculator & CSV Export', () => {
  it('calculates sheets, 4/4 hardwood board feet, edge banding rolls, Blum hardware BOM, and total cost', () => {
    const seed = buildSeedData();
    const results = seed.cabinets.map((c) => buildCabinet(c, DEFAULT_SHOP_SPECS));
    const calc = calculateProjectMaterials(results, DEFAULT_SHOP_SPECS);

    expect(calc.cabinetCount).toBe(seed.cabinets.length);
    expect(calc.sheetOrderLines.length).toBeGreaterThanOrEqual(4);
    expect(calc.hardwood.netBoardFeet).toBeGreaterThan(0);
    expect(calc.hardwood.grossBoardFeetToOrder).toBeGreaterThanOrEqual(
      Math.ceil(calc.hardwood.netBoardFeet * 1.25),
    );
    expect(calc.edgeBanding.rolls50FtNeeded).toBeGreaterThan(0);
    expect(calc.hardware.totalSlidePairs).toBeGreaterThan(0);
    expect(calc.hardware.hingesCount).toBeGreaterThan(0);
    expect(calc.hardware.screwStapleCount).toBeGreaterThan(0);
    expect(calc.subtotals.grandTotalUsd).toBeGreaterThan(0);

    // Also verify mixed joinery (Screws/Staples + Festool Domino + Lamello Zeta P2)
    const mixedCabs = seed.cabinets.map((c, idx) => ({
      ...c,
      joineryMethod:
        idx === 0 ? ('domino' as const) : idx === 1 ? ('zeta_p2' as const) : ('screw_staple' as const),
    }));
    const mixedCalc = calculateProjectMaterials(
      mixedCabs.map((c) => buildCabinet(c, DEFAULT_SHOP_SPECS)),
      DEFAULT_SHOP_SPECS,
    );
    expect(mixedCalc.hardware.screwStapleCount).toBeGreaterThan(0);
    expect(mixedCalc.hardware.dominoConnectorsCount).toBeGreaterThan(0);
    expect(mixedCalc.hardware.zetaP2ConnectorsCount).toBeGreaterThan(0);

    const csv = exportCutListToCsv(results, DEFAULT_SHOP_SPECS);
    expect(csv.split('\n').length).toBeGreaterThan(20);
    expect(csv).toContain('Cabinet,Cabinet Name,Part Name');
  });
});
