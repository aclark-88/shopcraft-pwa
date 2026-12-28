import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOP_SPECS } from '../../types/specs';
import type { Room } from '../../types/cabinet';
import { buildCabinetFromCatalog, CABINET_CATALOG } from '../cabinetCatalog';
import { buildCabinetFromAppliance } from '../applianceService';
import { analyzeDynamicClearancesAndWorkflow } from '../clearanceEngine';

describe('Dynamic 3D Kitchen Clearance & Workflow Simulation Engine', () => {
  it('catches refrigerator door opening into an adjacent Double Wall Oven handle on the same wall', () => {
    const ovenPreset = CABINET_CATALOG.find((p) => p.id === 'std-oven-tall')!;
    const fridge = buildCabinetFromAppliance({
      roomId: 'r1',
      wallId: 'w-app',
      label: 'REF1',
      name: '36" Panel-Ready Fridge',
      brandModel: 'Sub-Zero',
      category: 'refrigerator',
      installMode: 'opening',
      widthMm: 914,
      heightMm: 2134,
      depthMm: 686,
      leftEndPanel: true,
      rightEndPanel: false,
      panelReady: true,
      panelLayout: 'french_door',
      applianceFinish: 'stainless',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    fridge.position.x = 76; // 76..990

    const doubleOven = buildCabinetFromCatalog({
      preset: ovenPreset,
      roomId: 'r1',
      wallId: 'w-app',
      label: 'OVN1',
      widthMm: 762,
      heightMm: 2134,
      depthMm: 610,
      drawerPattern: 'coffee_two_lower',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    doubleOven.name = '30" Double Wall Oven';
    doubleOven.position.x = 990; // flush zero spacer directly beside fridge!

    const room: Room = {
      id: 'r1',
      projectId: 'p1',
      name: 'Appliance Wall Test',
      ceilingHeightMm: 2743,
      layoutPreset: 'single_wall',
      walls: [{ id: 'w-app', name: 'Appliance Wall', zone: 'perimeter_wall', lengthMm: 3000 }],
      updatedAt: Date.now(),
    };

    const recs = analyzeDynamicClearancesAndWorkflow(room, [fridge, doubleOven], DEFAULT_SHOP_SPECS);
    const clash = recs.find((r) => r.id === `fridge-adjacent-app-${fridge.id}-${doubleOven.id}`);
    expect(clash).toBeDefined();
    expect(clash!.severity).toBe('action');
    expect(clash!.quickFixes?.[0].patch.rightFillerWidth).toBe(76);
  });

  it('simulates extended dishwasher doors & island drawers across a tight aisle AND perpendicular corner workflow blocks', () => {
    const dbPreset = CABINET_CATALOG.find((p) => p.id === 'std-db-3')!;

    // Back Wall: Dishwasher directly across from Island Drawer Bank across a tight 38" (965mm) aisle!
    const dw = buildCabinetFromAppliance({
      roomId: 'r2',
      wallId: 'w-back',
      label: 'DW1',
      name: '24" Dishwasher',
      brandModel: 'Bosch 800',
      category: 'dishwasher',
      installMode: 'opening',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      leftEndPanel: false,
      rightEndPanel: false,
      panelReady: true,
      panelLayout: 'single',
      applianceFinish: 'stainless',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    dw.position.x = 762; // near left 90° corner (762..1372)

    // Left Return Wall: 3-Drawer Bank whose front opens right across DW1's 25" open door!
    const leftCornerDrawer = buildCabinetFromCatalog({
      preset: dbPreset,
      roomId: 'r2',
      wallId: 'w-left',
      label: 'DB-L',
      widthMm: 762,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'three_drawer',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    leftCornerDrawer.position.x = 1028; // ends at 1790 (610mm from corner wall on 2400mm wall)

    // Island directly opposite DW1 at a tight 38" (965mm) aisle, rotated 180° facing kitchen!
    const islandDrawer = buildCabinetFromCatalog({
      preset: dbPreset,
      roomId: 'r2',
      wallId: 'w-island',
      label: 'IB1',
      widthMm: 914,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'three_drawer',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    islandDrawer.position = { x: 700, y: 0, z: 0, rotationY: 180 };

    // Second island cabinet accidentally left at 0° (facing the 12" bar-stool seating overhang!)
    const flippedWrong = buildCabinetFromCatalog({
      preset: dbPreset,
      roomId: 'r2',
      wallId: 'w-island',
      label: 'IB2',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'three_drawer',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    flippedWrong.position = { x: 1614, y: 0, z: 0, rotationY: 0 };

    // Third island cabinet facing 180° so majority faces kitchen
    const islandDrawer3 = buildCabinetFromCatalog({
      preset: dbPreset,
      roomId: 'r2',
      wallId: 'w-island',
      label: 'IB3',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'three_drawer',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    islandDrawer3.position = { x: 2224, y: 0, z: 0, rotationY: 180 };

    const room: Room = {
      id: 'r2',
      projectId: 'p1',
      name: 'Workflow Kitchen',
      ceilingHeightMm: 2743,
      layoutPreset: 'l_shape_left',
      walls: [
        { id: 'w-back', name: 'Sink Wall', zone: 'perimeter_wall', lengthMm: 3600 },
        { id: 'w-left', name: 'Left Wall', zone: 'perimeter_wall', lengthMm: 2400 },
        {
          id: 'w-island',
          name: 'Center Island',
          zone: 'freestanding_island',
          lengthMm: 2400,
          islandAisleMm: 965, // tight 38" aisle!
          islandDesign: { panelStyle: 'vertical_v_groove', seatingOverhangMm: 305 },
        },
      ],
      updatedAt: Date.now(),
    };

    const recs = analyzeDynamicClearancesAndWorkflow(
      room,
      [dw, leftCornerDrawer, islandDrawer, flippedWrong, islandDrawer3],
      DEFAULT_SHOP_SPECS,
    );

    // 1. Catches tight aisle opposing clash between open Dishwasher (25") and extended Island Drawer (22")!
    expect(recs.some((r) => r.id.startsWith('aisle-open-clash-'))).toBe(true);

    // 2. Catches 90° corner workflow pinch: open Dishwasher door blocking Left Wall Drawer Bank!
    expect(recs.some((r) => r.id.startsWith('corner-workflow-block-'))).toBe(true);

    // 3. Catches island drawer accidentally facing the 12" bar-stool seating overhang (with 1-tap Flip 180°)!
    const stoolRec = recs.find((r) => r.id === `island-wrong-side-${flippedWrong.id}`);
    expect(stoolRec).toBeDefined();
    expect(stoolRec!.quickFixes?.[0].patch.position?.rotationY).toBe(180);
  });
});
