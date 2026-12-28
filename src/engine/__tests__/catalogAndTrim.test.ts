import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOP_SPECS } from '../../types/specs';
import { buildSeedData } from '../../db/database';
import { buildCabinet } from '../cabinetEngine';
import {
  buildAutoDrawerStack,
  buildCabinetFromCatalog,
  CABINET_CATALOG,
} from '../cabinetCatalog';
import { analyzeRoomTrimAndEnds } from '../trimAdvisor';

describe('Standard Kitchen Cabinet Library & Auto-Math Customizer', () => {
  it('auto-switches between 1 door (<=24") and 2 doors (>24") and computes Blum boxes', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-single')!;

    const cab24 = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'B1',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    expect(cab24.doorConfig.count).toBe(1);

    const cab30 = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'B2',
      widthMm: 762,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    expect(cab30.doorConfig.count).toBe(2);
    expect(cab30.doorConfig.swing).toBe('pair');

    const res = buildCabinet(cab30, DEFAULT_SHOP_SPECS);
    expect(res.drawers).toHaveLength(1);
    expect(res.drawers[0].slideLength).toBe(533);
  });

  it('auto-scales 32mm drawer stacks cleanly for standard (34.5") and ADA (32.5") base heights', () => {
    const stackStd = buildAutoDrawerStack('three_drawer', 868, false, DEFAULT_SHOP_SPECS);
    expect(stackStd.reduce((s, d) => s + d.moduleUnits32mm, 0)).toBe(24); // 24 * 32 = 768mm

    const stackAda = buildAutoDrawerStack('three_drawer', 804, false, DEFAULT_SHOP_SPECS);
    expect(stackAda.reduce((s, d) => s + d.moduleUnits32mm, 0)).toBe(22); // 22 * 32 = 704mm
  });

  it('emits 5-piece Applied Decorative Shaker End Panel parts when configured on an exposed side', () => {
    const preset = CABINET_CATALOG.find((p) => p.id === 'std-db-3')!;
    const cab = buildCabinetFromCatalog({
      preset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'DB1',
      widthMm: 762,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'three_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    cab.rightEndTreatment = 'applied_shaker_panel';

    const build = buildCabinet(cab, DEFAULT_SHOP_SPECS);
    const endStiles = build.parts.find((p) => p.id.includes('end-shaker-right-stiles'));
    const endPanel = build.parts.find((p) => p.id.includes('end-shaker-right-panel'));
    const fauxRails = build.parts.find((p) => p.id.includes('faux-inset-base-rails'));
    expect(endStiles).toBeDefined();
    expect(endPanel).toBeDefined();
    expect(fauxRails).toBeDefined();
    expect(endStiles!.length).toBe(768); // matches boxHeight
    // Faux-Inset end panel width extends flush with closed doors: 610 + 19 + 2 = 631mm
    const endFront = build.shakerFronts.find((f) => f.id === 'end-shaker-right')!;
    expect(endFront.frontWidth).toBe(631);
  });
});

describe('Kitchen Trim, Exposed End & Joinery Advisor', () => {
  it('flags exposed screw/staple ends, recommends decorative end panels, crown, light rail, and toe-kick skin', () => {
    const seed = buildSeedData();
    const kitchen = seed.rooms[0];
    const kitchenCabs = seed.cabinets.filter((c) => c.roomId === kitchen.id);

    const recs = analyzeRoomTrimAndEnds(kitchen, kitchenCabs, DEFAULT_SHOP_SPECS);

    // Should flag exposed screw/staple ends (e.g. right side of SB1, island ends of FN1, right side of APP1)
    const exposedJoinery = recs.filter((r) => r.kind === 'exposed_joinery_end');
    expect(exposedJoinery.length).toBeGreaterThan(0);
    expect(exposedJoinery[0].quickFixes?.some((f) => f.label.includes('Shaker End'))).toBe(true);

    // Should also include crown molding, light rail, and continuous toe-kick skin recommendations
    expect(recs.some((r) => r.kind === 'crown_molding')).toBe(true);
    expect(recs.some((r) => r.kind === 'light_rail')).toBe(true);
    expect(recs.some((r) => r.kind === 'toe_kick_skin')).toBe(true);
  });
});
