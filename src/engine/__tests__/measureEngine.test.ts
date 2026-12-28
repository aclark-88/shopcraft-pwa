import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOP_SPECS } from '../../types/specs';
import { buildCabinetFromCatalog, CABINET_CATALOG } from '../cabinetCatalog';
import {
  computeMeasurement,
  snapHitToCabinetEdge,
  type WallFrameForMeasure,
} from '../measureEngine';

describe('3D Edge-to-Edge Tape Measure Engine', () => {
  it('snaps left edge of first island cabinet to right edge of last island cabinet for exact total island length & gap', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-double')!;
    const ib1 = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r1',
      wallId: 'w-island',
      label: 'IB1',
      widthMm: 914,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    ib1.position = { x: 600, y: 0, z: 0, rotationY: 180 }; // 600..1514

    const ib3 = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r1',
      wallId: 'w-island',
      label: 'IB3',
      widthMm: 914,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    ib3.position = { x: 2124, y: 0, z: 0, rotationY: 180 }; // 2124..3038 (leaving 610mm gap in middle!)

    const islandFrame: WallFrameForMeasure = {
      wallId: 'w-island',
      wallName: 'Center Island',
      isIsland: true,
      originXMm: 0,
      originZMm: 1677, // 610 + 1067 aisle
      rotationY: 0,
      wallLengthMm: 3600,
    };

    // User taps near the left edge of IB1 (x=680) and near the right edge of IB3 (x=2960)
    const ptA = snapHitToCabinetEdge([680, 820, 2250], ib1, islandFrame);
    const ptB = snapHitToCabinetEdge([2960, 840, 2260], ib3, islandFrame);

    expect(ptA.snappedEdgeX).toBe('left');
    expect(ptB.snappedEdgeX).toBe('right');

    // Exact tapped edge-to-edge = 3038 - 600 = 2438mm (exact 8' 0" / 96"!)
    const tapped = computeMeasurement(ptA, ptB, 'tapped');
    expect(tapped.primaryMm).toBe(2438);
    expect(tapped.feetInchesText).toBe(`8' 0"`);
    expect(tapped.sameWallCabinetPair).toBe(true);
    expect(tapped.outerSpanMm).toBe(2438);
    expect(tapped.innerGapMm).toBe(610);

    // Switching to Gap Between mode gives the exact 610mm (24") middle opening!
    const gap = computeMeasurement(ptA, ptB, 'inner_gap');
    expect(gap.primaryMm).toBe(610);
    expect(gap.inchesText).toBe('24"');
  });

  it('measures exact alleyway clearance across two different walls (Back Wall front to Island back)', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-single')!;
    const backCab = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r1',
      wallId: 'w-back',
      label: 'B1',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    backCab.position.x = 1200;

    const islandCab = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r1',
      wallId: 'w-island',
      label: 'IB1',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    islandCab.position = { x: 1200, y: 0, z: 0, rotationY: 180 };

    const backFrame: WallFrameForMeasure = {
      wallId: 'w-back',
      wallName: 'Back Wall',
      isIsland: false,
      originXMm: 0,
      originZMm: 0,
      rotationY: 0,
      wallLengthMm: 3600,
    };
    const islandFrame: WallFrameForMeasure = {
      wallId: 'w-island',
      wallName: 'Center Island',
      isIsland: true,
      originXMm: 0,
      originZMm: 1677, // 610 + 1067mm (42") aisle!
      rotationY: 0,
      wallLengthMm: 3600,
    };

    const ptA = snapHitToCabinetEdge([1220, 860, 600], backCab, backFrame); // front face at Z=610
    const ptB = snapHitToCabinetEdge([1220, 860, 1690], islandCab, islandFrame); // kitchen-side face at Z=1677

    const aisle = computeMeasurement(ptA, ptB, 'tapped');
    expect(aisle.sameWallCabinetPair).toBe(false);
    expect(aisle.dzMm).toBe(1067);
    expect(aisle.primaryMm).toBe(1067); // exact 42" alleyway!
  });
});
