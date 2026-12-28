import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOP_SPECS } from '../../types/specs';
import { buildSeedData } from '../../db/database';
import { buildCabinet } from '../cabinetEngine';
import {
  buildAutoDrawerStack,
  buildCabinetFromCatalog,
  CABINET_CATALOG,
} from '../cabinetCatalog';
import {
  buildCabinetFromAppliance,
  parseApplianceOfflineFallback,
} from '../applianceService';
import { calculateProjectLightingBom, getCabinetLedGrooves } from '../lightingEngine';
import { buildRunToCeilingUpdates, calculateCeilingRunPlan } from '../ceilingEngine';
import {
  applyCabinetPatchCollisionFree,
  calculateDragDropX,
  calculateDragDropY,
  detectWallCollisions,
  getCabinetLocalBox,
  getNormalizedRotationDeg,
  getWallInsideCornerReserves,
  getWallPlacementZone,
  isIslandWall,
  optimizeWallRun,
} from '../layoutEngine';
import {
  computeRoomCountertops,
  getIslandWrapBounds,
} from '../countertopEngine';
import { executeStudioCommands } from '../studioCommandEngine';
import { analyzeRoomTrimAndEnds } from '../trimAdvisor';
import type { Cabinet } from '../../types/cabinet';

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
    // Real-world frameless base cabinets never have fake floating rails sticking into countertops
    expect(fauxRails).toBeUndefined();
    expect(endStiles!.length).toBe(768); // matches boxHeight
    // Faux-Inset end panel width extends flush with closed doors: 610 + 19 + 2 = 631mm
    const endFront = build.shakerFronts.find((f) => f.id === 'end-shaker-right')!;
    expect(endFront.frontWidth).toBe(631);
  });

  it('computes exact tapered left/right side depths, bevel angle, and 45-degree corner diagonal door width', () => {
    const angledPreset = CABINET_CATALOG.find((p) => p.id === 'custom-angled-base')!;
    const angledCab = buildCabinetFromCatalog({
      preset: angledPreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'AB1',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      customConfig: {
        shape: 'angled_right',
        leftSideDepthMm: 610,
        rightSideDepthMm: 381,
      },
      specs: DEFAULT_SHOP_SPECS,
    });
    const angledBuild = buildCabinet(angledCab, DEFAULT_SHOP_SPECS);
    const leftSide = angledBuild.parts.find((p) => p.id.endsWith('-side-left'));
    const rightSide = angledBuild.parts.find((p) => p.id.endsWith('-side-right'));
    expect(leftSide?.width).toBe(610);
    expect(rightSide?.width).toBe(381);

    const cornerPreset = CABINET_CATALOG.find((p) => p.id === 'custom-diag-corner-base')!;
    const cornerCab = buildCabinetFromCatalog({
      preset: cornerPreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'DCB1',
      widthMm: 914,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      customConfig: {
        shape: 'diagonal_corner',
        cornerReturnDepthMm: 610,
      },
      specs: DEFAULT_SHOP_SPECS,
    });
    const cornerBuild = buildCabinet(cornerCab, DEFAULT_SHOP_SPECS);
    const cornerDoor = cornerBuild.shakerFronts.find((f) => f.id === 'doors')!;
    // Diagonal span = sqrt(2) * (914 - 610) = 429.92mm; minus 3mm reveal = ~426.92mm
    expect(cornerDoor.frontWidth).toBeCloseTo(426.9, 0);
  });
});

describe('Kitchen Trim, Exposed End & Joinery Advisor', () => {
  it('flags exposed screw/staple ends, recommends decorative end panels, crown, light rail, and toe-kick skin', () => {
    const seed = buildSeedData();
    const kitchen = seed.rooms[0];
    const kitchenCabs = seed.cabinets.filter((c) => c.roomId === kitchen.id);

    const recs = analyzeRoomTrimAndEnds(kitchen, kitchenCabs, DEFAULT_SHOP_SPECS);

    // Should flag prominent exposed screw/staple focal ends (island ends of FN1, tall appliance tower APP1) with Shaker End options
    const exposedJoinery = recs.filter((r) => r.kind === 'exposed_joinery_end');
    expect(exposedJoinery.length).toBeGreaterThan(0);
    expect(
      exposedJoinery.some((r) => r.quickFixes?.some((f) => f.label.includes('Shaker End'))),
    ).toBe(true);

    // Should include crown molding and continuous toe-kick skin; light rail only when explicitly enabled
    expect(recs.some((r) => r.kind === 'crown_molding')).toBe(true);
    expect(recs.some((r) => r.kind === 'light_rail')).toBe(false);
    expect(recs.some((r) => r.kind === 'toe_kick_skin')).toBe(true);
    const recsWithLightRail = analyzeRoomTrimAndEnds(kitchen, kitchenCabs, {
      ...DEFAULT_SHOP_SPECS,
      showUnderCabLightRail: true,
    });
    expect(recsWithLightRail.some((r) => r.kind === 'light_rail')).toBe(true);
  });
});

describe('Panel-Ready Appliances, Home Depot/Lowes URL Parser & Door Style Modes', () => {
  it('generates custom French-Door overlay panels on a panel-ready refrigerator and 1-piece slabs in flat_panel mode', () => {
    const fridge = buildCabinetFromAppliance({
      roomId: 'r1',
      wallId: 'w1',
      label: 'REF1',
      name: '36" Integrated French-Door Fridge',
      brandModel: 'Sub-Zero DET3650CI',
      category: 'refrigerator',
      installMode: 'opening',
      widthMm: 914,
      heightMm: 2134,
      depthMm: 635,
      leftEndPanel: true,
      rightEndPanel: true,
      panelReady: true,
      panelLayout: 'french_door',
      applianceFinish: 'stainless',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });

    const shakerBuild = buildCabinet(fridge, DEFAULT_SHOP_SPECS);
    expect(shakerBuild.shakerFronts).toHaveLength(2); // Upper French pair + Lower freezer drawer
    expect(shakerBuild.parts.some((p) => p.name.includes('Upper French Door Panels — Stiles'))).toBe(true);
    expect(shakerBuild.parts.some((p) => p.name.includes('Bottom Freezer Panel — Rails'))).toBe(true);

    // Switch to Flat Panel Slab mode -> emits 1-piece slab panels instead of stiles/rails
    const flatBuild = buildCabinet(fridge, { ...DEFAULT_SHOP_SPECS, doorStyle: 'flat_panel' });
    expect(flatBuild.parts.some((p) => p.name.includes('Flat Slab Panel'))).toBe(true);
    expect(flatBuild.parts.some((p) => p.name.includes('— Rails'))).toBe(false);
  });

  it('parses Home Depot / Lowes appliance URLs offline cleanly', () => {
    const parsed = parseApplianceOfflineFallback(
      'https://www.homedepot.com/p/Bosch-800-Series-24-in-Custom-Panel-Ready-Dishwasher-SHV78CM3N/325891234',
    );
    expect(parsed.category).toBe('dishwasher');
    expect(parsed.overallWidthMm).toBe(610); // 24"
    expect(parsed.panelReadyCapable).toBe(true);
  });

  it('builds torsion-box floating shelves with stopped recessed LED groove notes & BOM', () => {
    const shelf: Cabinet = {
      id: 'fs-1',
      roomId: 'room-1',
      wallId: 'w1',
      label: 'FS1',
      name: 'Stone Wash Shelf',
      type: 'floating_shelf',
      width: 1219,
      height: 50,
      depth: 305,
      position: { x: 200, y: 1473, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [],
      shelfCount: 0,
      joineryMethod: 'screw_staple',
      floatingShelfConfig: {
        construction: 'torsion_box',
        bracketType: 'hidden_steel_rods',
        shelfThicknessMm: 50,
        lightingZone: 'under_back_wash',
      },
    };

    const res = buildCabinet(shelf, DEFAULT_SHOP_SPECS);
    expect(res.parts.some((p) => p.name.includes('Top & Bottom Skins'))).toBe(true);
    expect(res.parts.some((p) => p.name.includes('Solid Hardwood Front Face Band'))).toBe(true);
    const skins = res.parts.find((p) => p.id.endsWith('-fs-skins'));
    expect(skins?.millingNotes.some((n) => n.includes('LED Groove'))).toBe(true);

    const grooves = getCabinetLedGrooves(shelf, DEFAULT_SHOP_SPECS);
    expect(grooves).toHaveLength(1);
    expect(grooves[0].grooveType).toBe('stopped_dado');
    expect(grooves[0].lengthMm).toBe(1169); // 1219 - 50mm stops
  });

  it('trims backlit cabinet shelves by 20mm and omits wood center panel on glass doors', () => {
    const wallPreset = CABINET_CATALOG.find((p) => p.category === 'wall')!;
    const standardUpper = buildCabinetFromCatalog({
      preset: wallPreset,
      roomId: 'room-1',
      wallId: 'w1',
      label: 'W1',
      widthMm: 762,
      heightMm: 928,
      depthMm: 330,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    const litGlassUpper: Cabinet = {
      ...standardUpper,
      id: 'w-lit',
      lightingConfig: {
        underCabinet: 'front_task',
        interiorBacklit: 'rear_vertical_pair',
        glassDoorInsert: true,
      },
    };

    const stdRes = buildCabinet(standardUpper, DEFAULT_SHOP_SPECS);
    const litRes = buildCabinet(litGlassUpper, DEFAULT_SHOP_SPECS);

    const stdShelf = stdRes.parts.find((p) => p.id.endsWith('-adjustable-shelves'));
    const litShelf = litRes.parts.find((p) => p.id.endsWith('-adjustable-shelves'));
    expect(stdShelf && litShelf).toBeTruthy();
    expect(litShelf!.width).toBe(stdShelf!.width - 20); // -20mm backlit light-wash gap

    // Glass display door omits 1/4" wood center panel cut part
    expect(litRes.parts.some((p) => p.name.includes('Center Panel'))).toBe(false);
    expect(
      litRes.parts.some((p) => p.millingNotes.some((n) => n.includes('glass rabbet'))),
    ).toBe(true);

    // Project lighting BOM aggregates both under-cabinet + dual vertical backlit runs
    const bom = calculateProjectLightingBom([litGlassUpper], DEFAULT_SHOP_SPECS);
    expect(bom.grooves).toHaveLength(2);
    expect(bom.totalWatts).toBeGreaterThan(15);
    expect(bom.recommendedDriverCount).toBe(1);
  });

  it('detects window casing collisions and snaps dragged upper cabinets clear of windows', () => {
    const win = {
      id: 'win-1',
      label: 'WIN1',
      name: 'Sink Window',
      xMm: 1000,
      widthMm: 1219,
      heightMm: 1219,
      sillElevationMm: 1067,
      casingWidthMm: 89,
      style: 'casement_pair' as const,
    };
    const wallPreset = CABINET_CATALOG.find((p) => p.category === 'wall')!;
    const upper = buildCabinetFromCatalog({
      preset: wallPreset,
      roomId: 'room-1',
      wallId: 'w1',
      label: 'W1',
      widthMm: 762,
      heightMm: 928,
      depthMm: 330,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    // Place upper overlapping window opening (X=1100, Y=1372)
    upper.position.x = 1100;
    const cols = detectWallCollisions([upper], new Map([['w1', [win]]]));
    expect(cols).toHaveLength(1);
    expect(cols[0].cabinetBLabel).toContain('WIN1');

    // Drag-drop auto-snaps cleanly outside window casing
    const drop = calculateDragDropX(upper, 1100, [], 3600, 45, [win]);
    expect(
      drop.x + upper.width <= win.xMm - win.casingWidthMm + 0.5 ||
        drop.x >= win.xMm + win.widthMm + win.casingWidthMm - 0.5,
    ).toBe(true);
  });

  it('omits unrealistic floating face-frame rails on uppers and plans 8ft single vs 9ft stacked ceiling runs', () => {
    const wallPreset = CABINET_CATALOG.find((p) => p.category === 'wall')!;
    const upper = buildCabinetFromCatalog({
      preset: wallPreset,
      roomId: 'room-1',
      wallId: 'w1',
      label: 'W1',
      widthMm: 762,
      heightMm: 928,
      depthMm: 330,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    const built = buildCabinet(upper, DEFAULT_SHOP_SPECS);
    // Zero fake floating face-frame top/bottom rails around doors!
    expect(built.parts.some((p) => p.id.includes('faux-inset-top-rail'))).toBe(false);
    expect(built.parts.some((p) => p.id.includes('faux-inset-bottom-rail'))).toBe(false);
    // Real crown starter riser IS emitted when crown molding is active
    expect(built.parts.some((p) => p.id.endsWith('-crown-riser'))).toBe(true);

    // 8ft ceiling -> recommends single tall upper; 9ft ceiling -> recommends stacked transom uppers!
    const plan8 = calculateCeilingRunPlan(2438, DEFAULT_SHOP_SPECS);
    const plan9 = calculateCeilingRunPlan(2743, DEFAULT_SHOP_SPECS);
    expect(plan8.recommendedMode).toBe('single_tall_upper');
    expect(plan9.recommendedMode).toBe('stacked_transom_uppers');

    const res9 = buildRunToCeilingUpdates({
      room: {
        id: 'room-1',
        projectId: 'p1',
        name: 'Kitchen',
        ceilingHeightMm: 2743,
        walls: [{ id: 'w1', name: 'Main Wall', lengthMm: 3600 }],
        updatedAt: Date.now(),
      },
      cabinets: [upper],
      specs: DEFAULT_SHOP_SPECS,
      mode: 'stacked_transom_uppers',
      glassBacklitTransoms: true,
    });
    expect(res9.newTransomCabinets).toHaveLength(1);
    expect(res9.newTransomCabinets[0].lightingConfig?.glassDoorInsert).toBe(true);
    expect(res9.newTransomCabinets[0].position.y).toBe(1372 + 928);
  });

  it('prevents redundant/conflicting filler + end panel on the same side in cut list and Trim Advisor', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-single')!;
    const cab = buildCabinetFromCatalog({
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
    // Force an invalid conflicting state: left wall scribe AND left applied Shaker end panel on the SAME side!
    cab.position.x = 0;
    cab.leftFillerWidth = 38;
    cab.leftEndTreatment = 'applied_shaker_panel';

    // 1. Deterministic cut-list engine refuses to double-trim the same side (emits filler, omits overlapping end panel)
    const built = buildCabinet(cab, DEFAULT_SHOP_SPECS);
    expect(built.parts.some((p) => p.id.endsWith('-filler-left'))).toBe(true);
    expect(built.parts.some((p) => p.id.includes('end-shaker-left'))).toBe(false);

    // 2. Trim Advisor explicitly flags the conflict with 1-tap clean-up fixes and NEVER recommends double-trim
    const recs = analyzeRoomTrimAndEnds(
      {
        id: 'r1',
        projectId: 'p1',
        name: 'Kitchen',
        ceilingHeightMm: 2743,
        walls: [{ id: 'w1', name: 'Main Wall', lengthMm: 3600 }],
        updatedAt: Date.now(),
      },
      [cab],
      DEFAULT_SHOP_SPECS,
    );
    expect(recs.some((r) => r.id === 'conflict-both-' + cab.id + '-left')).toBe(true);
  });

  it('swaps X/Z footprint on 90°/270° island rotation and emits decorative Shaker island back panel parts', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-double')!;
    const islandCab = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r1',
      wallId: 'wall-island',
      label: 'IB1',
      widthMm: 914,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });

    // At 180° (flipped to face kitchen work aisle): footprint remains 914 X × 610 Z
    islandCab.position.rotationY = 180;
    islandCab.backPanelTreatment = 'applied_shaker_panel';
    expect(getNormalizedRotationDeg(islandCab)).toBe(180);
    const box180 = getCabinetLocalBox(islandCab);
    expect(box180.maxX - box180.minX).toBe(914);
    expect(box180.maxZ - box180.minZ).toBe(610);

    // Emits 5-piece Decorative Shaker Island Back Panel parts in cut list
    const built = buildCabinet(islandCab, DEFAULT_SHOP_SPECS);
    expect(built.parts.some((p) => p.name.includes('Decorative Shaker Island Back Panel — Stiles'))).toBe(true);
    expect(built.parts.some((p) => p.name.includes('Decorative Shaker Island Back Panel — Center Panel'))).toBe(true);

    // At 90° (end-cap orientation): X footprint swaps to depth (610), Z footprint swaps to width (914)
    islandCab.position.rotationY = 90;
    const box90 = getCabinetLocalBox(islandCab);
    expect(box90.maxX - box90.minX).toBe(610);
    expect(box90.maxZ - box90.minZ).toBe(914);
  });
});

describe('36" Countertop Engine, 90° Corner Reserves, Island Wrap & 3D Preview Recommendations', () => {
  it('merges contiguous base runs into continuous 36" countertops with 12" island seating overhang & sq ft', () => {
    const seed = buildSeedData();
    const kitchen = seed.rooms[0];
    const kitchenCabs = seed.cabinets.filter((c) => c.roomId === kitchen.id);

    const summary = computeRoomCountertops(kitchen, kitchenCabs, DEFAULT_SHOP_SPECS);
    // 868mm base + 38mm (1.5") slab = 906mm (~35.7"), right inside NKBA 35.5"–36.5" standard
    expect(summary.finishedCounterHeightMm).toBe(906);
    expect(summary.heightStatus).toBe('optimal_36');
    expect(summary.totalAreaSqFt).toBeGreaterThan(20);
    // Should include at least perimeter + island continuous slabs
    expect(summary.segments.some((s) => !s.isIsland)).toBe(true);
    const islandTop = summary.segments.find((s) => s.isIsland);
    expect(islandTop).toBeDefined();
    // Island countertop depth includes 305mm (12") seating overhang + front overhang
    expect(islandTop!.maxZMm - islandTop!.minZMm).toBeGreaterThanOrEqual(610 + 305);

    // Island wrap bounds detect seating side cleanly
    const islandWall = kitchen.walls.find((w) => w.name.toLowerCase().includes('island'))!;
    const bounds = getIslandWrapBounds(islandWall, kitchenCabs);
    expect(bounds).not.toBeNull();
    expect(bounds!.spanWidthMm).toBeGreaterThanOrEqual(610);
  });

  it('reserves 90° inside corner clearance on joined L-shape return walls and packs cabinets cleanly past it', () => {
    const seed = buildSeedData();
    const kitchen = seed.rooms[0];
    const returnWall = kitchen.walls.find((w) => w.id === 'wall-east')!;
    const reserves = getWallInsideCornerReserves(kitchen, returnWall);
    expect(reserves.startBaseMm).toBe(686); // 610mm base + 76mm (3") corner clearance
    expect(reserves.startUpperMm).toBe(380); // 330mm upper + 50mm (2") corner clearance

    const eastCabs = seed.cabinets.filter((c) => c.wallId === 'wall-east');
    const opt = optimizeWallRun(returnWall, eastCabs, DEFAULT_SHOP_SPECS, {
      startCornerBaseReserveMm: reserves.startBaseMm,
      startCornerUpperReserveMm: reserves.startUpperMm,
    });
    // Corner filler starts at 610mm (depth of intersecting base) with 76mm (3") filler -> cabinet box clears 686mm!
    const first = opt.updatedCabinets[0];
    expect(first.position.x).toBe(610);
    expect(first.leftFillerWidth).toBeGreaterThanOrEqual(76);
    expect(first.position.x + (first.leftFillerWidth ?? 0)).toBeGreaterThanOrEqual(686);
  });

  it('provides plain-English cabinet names and interactive 3D preview payloads on recommendations', () => {
    const seed = buildSeedData();
    const kitchen = seed.rooms[0];
    const kitchenCabs = seed.cabinets.filter((c) => c.roomId === kitchen.id);

    const recs = analyzeRoomTrimAndEnds(kitchen, kitchenCabs, DEFAULT_SHOP_SPECS);
    const withPreview = recs.filter((r) => Boolean(r.preview3D));
    expect(withPreview.length).toBeGreaterThan(0);
    expect(withPreview[0].cabinetName).toBeTruthy();
    expect(withPreview[0].locationHint).toBeTruthy();
    expect(withPreview[0].preview3D?.changeSummary).toBeTruthy();
  });

  it('generates real countertop sink cutouts (farmhouse & undermount), tags wall vs island zones, and snaps vertical Y drag for wall uppers', () => {
    const seed = buildSeedData();
    const kitchen = seed.rooms[0];
    const kitchenCabs = seed.cabinets.filter((c) => c.roomId === kitchen.id);

    // 1. Explicit spatial zone tagging distinguishes perimeter walls vs freestanding islands
    const northWall = kitchen.walls.find((w) => w.id === 'wall-north')!;
    const islandWall = kitchen.walls.find((w) => w.id === 'wall-island')!;
    expect(getWallPlacementZone(northWall)).toBe('perimeter_wall');
    expect(isIslandWall(northWall)).toBe(false);
    expect(getWallPlacementZone(islandWall)).toBe('freestanding_island');
    expect(isIslandWall(islandWall)).toBe(true);

    // 2. Seed sink base (SB1) produces a real countertop sink cutout extending to front edge for farmhouse apron
    const summary = computeRoomCountertops(kitchen, kitchenCabs, DEFAULT_SHOP_SPECS);
    const northSeg = summary.segments.find((s) => s.wallId === 'wall-north')!;
    expect(northSeg.sinkCutouts).toBeDefined();
    expect(northSeg.sinkCutouts!.length).toBe(1);
    const farmCut = northSeg.sinkCutouts![0];
    expect(farmCut.style).toBe('apron_farmhouse');
    expect(farmCut.maxZMm).toBe(northSeg.maxZMm); // farmhouse apron clears front stone rail!

    // Switching SB1 to undermount_single leaves a real front stone rail!
    const undermountCabs = kitchenCabs.map((c) =>
      c.id === 'cab-sb1' && c.sinkConfig
        ? { ...c, sinkConfig: { ...c.sinkConfig, style: 'undermount_single' as const } }
        : c,
    );
    const undermountSeg = computeRoomCountertops(kitchen, undermountCabs, DEFAULT_SHOP_SPECS)
      .segments.find((s) => s.wallId === 'wall-north')!;
    expect(undermountSeg.sinkCutouts![0].maxZMm).toBeLessThan(undermountSeg.maxZMm - 40);

    // 3. Vertical drag for wall uppers snaps magnetically to 18" NKBA backsplash & never drops into countertop
    const wallUpper = kitchenCabs.find((c) => c.type === 'wall')!;
    const snap18 = calculateDragDropY(wallUpper, 1380, kitchenCabs, 2743, 76, 914);
    expect(snap18.y).toBe(1371); // 914 + 457 = 1371mm (exact 18" backsplash gap)
    expect(snap18.snapReason).toContain('18"');

    const clampedLow = calculateDragDropY(wallUpper, 600, kitchenCabs, 2743, 76, 914);
    expect(clampedLow.y).toBeGreaterThanOrEqual(1064); // never drops into 36" countertop!
  });

  it('executes live 3D AI voice commands: flips island 180°, adds sink, centers window behind sink, and updates paint/quartz', () => {
    const seed = buildSeedData();
    const kitchen = seed.rooms[0];
    const kitchenCabs = seed.cabinets.filter((c) => c.roomId === kitchen.id);

    const exec = executeStudioCommands({
      room: kitchen,
      cabinets: kitchenCabs,
      specs: DEFAULT_SHOP_SPECS,
      commands: [
        { type: 'flip_island_cabinets', rotationDeg: 180 },
        // Attempt to rotate a perimeter cabinet — executor must refuse for safety!
        { type: 'update_cabinet', cabinetId: 'cab-db1', patch: { rotationY: 180 } },
        {
          type: 'update_cabinet',
          cabinetId: 'cab-sb1',
          patch: {
            sinkConfig: {
              enabled: true,
              style: 'undermount_double',
              finish: 'stainless',
              widthMm: 762,
              faucetFinish: 'brushed_brass',
            },
          },
        },
        {
          type: 'add_window',
          behindCabinetId: 'cab-sb1',
          widthMm: 1219,
          heightMm: 1219,
          style: 'casement_pair',
        },
        {
          type: 'update_specs',
          patch: {
            finishType: 'painted',
            paintColorHex: '#869784',
            countertop: { material: 'calacatta_gold_quartz', enabled: true },
          },
        },
      ],
    });

    // Island cabinet flipped to 180°; perimeter cabinet DB1 stayed 0°
    const islandCab = exec.nextCabinets.find((c) => c.wallId === 'wall-island')!;
    const perimCab = exec.nextCabinets.find((c) => c.id === 'cab-db1')!;
    expect(islandCab.position.rotationY).toBe(180);
    expect(perimCab.position.rotationY).toBe(0);

    // Sink base updated cleanly
    const sinkCab = exec.nextCabinets.find((c) => c.id === 'cab-sb1')!;
    expect(sinkCab.sinkConfig?.style).toBe('undermount_double');
    expect(sinkCab.sinkConfig?.faucetFinish).toBe('brushed_brass');

    // Window centered directly behind SB1 on wall-north!
    const northWall = exec.nextRoom.walls.find((w) => w.id === 'wall-north')!;
    expect(northWall.windows?.length).toBe(1);
    const win = northWall.windows![0];
    const sbCenter = sinkCab.position.x + sinkCab.width / 2;
    const winCenter = win.xMm + win.widthMm / 2;
    expect(Math.abs(winCenter - sbCenter)).toBeLessThanOrEqual(2);

    // Finishes updated to Sage Green paint + Calacatta Gold Quartz countertop
    expect(exec.specsPatch.finishType).toBe('painted');
    expect(exec.specsPatch.paintColorHex).toBe('#869784');
    expect(exec.specsPatch.countertop?.material).toBe('calacatta_gold_quartz');
  });

  it('catches door-into-wall handle hits, drawer-into-range handle clashes, fridge wall hinge binding, opposing door swings & 90° corner handle interference', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-single')!;
    const dbPreset = CABINET_CATALOG.find((p) => p.id === 'std-db-3')!;

    // 1. Left-hinged base cabinet tight against left wall with 0 filler -> door handle slams wall!
    const wallDoorCab = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r1',
      wallId: 'w-back',
      label: 'B1',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'none',
      doorSwing: 'left',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    wallDoorCab.position.x = 0;

    // 2. Pro 36" slide-in range (deep 660mm + proud oven handle) directly next to a 3-drawer bank!
    const rangeUnit = buildCabinetFromAppliance({
      roomId: 'r1',
      wallId: 'w-back',
      label: 'RNG1',
      name: '36" Pro Slide-In Range',
      brandModel: 'Wolf 36"',
      category: 'range',
      installMode: 'opening',
      widthMm: 918,
      heightMm: 914,
      depthMm: 660,
      leftEndPanel: false,
      rightEndPanel: false,
      panelReady: false,
      panelLayout: 'single',
      applianceFinish: 'stainless',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    rangeUnit.position.x = 610;

    // 3. 3-Drawer Bank sitting flush right of Range AND tucked tight into the 90° right corner!
    const cornerDrawerCab = buildCabinetFromCatalog({
      preset: dbPreset,
      roomId: 'r1',
      wallId: 'w-back',
      label: 'DB1',
      widthMm: 762,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'three_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    cornerDrawerCab.position.x = 1528; // ends at 2290 on a 2500mm wall -> only 210mm from 90° corner!

    // 4. Refrigerator tight against the far right wall of Return Wall with 0 hinge filler!
    const fridgeUnit = buildCabinetFromAppliance({
      roomId: 'r1',
      wallId: 'w-right',
      label: 'REF1',
      name: '36" French-Door Fridge',
      brandModel: 'Sub-Zero 36"',
      category: 'refrigerator',
      installMode: 'opening',
      widthMm: 914,
      heightMm: 2134,
      depthMm: 686,
      leftEndPanel: false,
      rightEndPanel: false,
      panelReady: false,
      panelLayout: 'french_door',
      applianceFinish: 'stainless',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    fridgeUnit.position.x = 686; // sits at 686..1600 on 1600mm wall -> right edge flush at wall!

    const testRoom = {
      id: 'r1',
      projectId: 'p1',
      name: 'Clearance Test Kitchen',
      ceilingHeightMm: 2743,
      layoutPreset: 'l_shape_right' as const,
      walls: [
        { id: 'w-back', name: 'Range Wall', zone: 'perimeter_wall' as const, lengthMm: 2500 },
        { id: 'w-right', name: 'Fridge Return Wall', zone: 'perimeter_wall' as const, lengthMm: 1600 },
      ],
      updatedAt: Date.now(),
    };

    const recs = analyzeRoomTrimAndEnds(
      testRoom,
      [wallDoorCab, rangeUnit, cornerDrawerCab, fridgeUnit],
      DEFAULT_SHOP_SPECS,
    );

    // Must flag B1 door handle hitting left wall (with both filler AND flip-swing fixes!)
    const doorWallHit = recs.find((r) => r.id === `swing-wall-${wallDoorCab.id}-left`);
    expect(doorWallHit).toBeDefined();
    expect(doorWallHit!.quickFixes?.some((f) => f.label.includes('Handle Filler'))).toBe(true);
    expect(doorWallHit!.quickFixes?.some((f) => f.label.includes('Flip Hinge Swing'))).toBe(true);

    // Straight-line drawers beside a Pro Range pull straight forward and MUST NOT trigger a bogus filler warning!
    const rangeHandleClash = recs.find((r) => r.id === `app-handle-clash-${cornerDrawerCab.id}-left`);
    expect(rangeHandleClash).toBeUndefined();

    // Must flag DB1 drawers colliding with perpendicular 90° Fridge at the inside corner (ONCE — no duplicate corner-end spam!)
    const cornerClash = recs.find((r) => r.id.startsWith(`corner-pull-clash-${cornerDrawerCab.id}-`));
    expect(cornerClash).toBeDefined();
    expect(cornerClash!.quickFixes?.[0].patch.rightFillerWidth).toBe(102); // 4" appliance corner filler!
    expect(recs.find((r) => r.id === `corner-end-${cornerDrawerCab.id}`)).toBeUndefined();

    // Must flag Fridge door binding against right wall (needs 3" / 76mm hinge filler!)
    const fridgeWallBind = recs.find((r) => r.id === `app-wall-hinge-${fridgeUnit.id}-right`);
    expect(fridgeWallBind).toBeDefined();
    expect(fridgeWallBind!.quickFixes?.[0].patch.rightFillerWidth).toBe(76);

    // Must ALSO catch Gotcha: Tall Fridge sitting right at the 90° corner blocking Range Wall's countertop!
    const tallBlocksCorner = recs.find((r) => r.id === `tall-blocks-corner-${fridgeUnit.id}`);
    expect(tallBlocksCorner).toBeDefined();
    expect(tallBlocksCorner!.kind).toBe('tall_blocks_corner');
    expect(tallBlocksCorner!.quickFixes?.[0].label).toContain('Outer End');
  });

  it('catches real-world workflow gotchas: tall splitting countertop, low upper over cooktop & dishwasher far from sink', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-single')!;
    const wallPreset = CABINET_CATALOG.find((p) => p.category === 'wall')!;
    const tallPreset = CABINET_CATALOG.find((p) => p.type === 'tall')!;
    const sinkPreset = CABINET_CATALOG.find((p) => p.type === 'sink_base')!;
    const cookPreset = CABINET_CATALOG.find((p) => p.type === 'induction_cooktop_base')!;

    const sinkCab = buildCabinetFromCatalog({
      preset: sinkPreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'SB1',
      widthMm: 914,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'false_apron',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    sinkCab.position.x = 38;

    const midTall = buildCabinetFromCatalog({
      preset: tallPreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'T1',
      widthMm: 610,
      heightMm: 2148,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    midTall.position.x = 1000; // sandwiched awkwardly between sink base and cooktop base!

    const cooktopCab = buildCabinetFromCatalog({
      preset: cookPreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'IC1',
      widthMm: 914,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'induction_three',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    cooktopCab.position.x = 1650;

    // Wall upper hanging at 54" (1372mm) directly over the induction cooktop -> fire/hood gotcha!
    const lowUpper = buildCabinetFromCatalog({
      preset: wallPreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'W1',
      widthMm: 914,
      heightMm: 928,
      depthMm: 330,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    lowUpper.position.x = 1650;
    lowUpper.position.y = 1372;

    // Dishwasher placed > 36" (1650mm) away from the sink base!
    const farDw = buildCabinetFromAppliance({
      roomId: 'r1',
      wallId: 'w1',
      label: 'DW1',
      name: '24" Dishwasher',
      brandModel: 'Bosch 800',
      category: 'dishwasher',
      installMode: 'opening',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      leftEndPanel: false,
      rightEndPanel: true,
      panelReady: true,
      panelLayout: 'single',
      applianceFinish: 'stainless',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    farDw.position.x = 2600;

    const rightBase = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'B2',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    rightBase.position.x = 3210;

    const recs = analyzeRoomTrimAndEnds(
      {
        id: 'r1',
        projectId: 'p1',
        name: 'Workflow Test',
        ceilingHeightMm: 2743,
        layoutPreset: 'single_wall',
        walls: [{ id: 'w1', name: 'Main Wall', zone: 'perimeter_wall', lengthMm: 4200 }],
        updatedAt: Date.now(),
      },
      [sinkCab, midTall, cooktopCab, lowUpper, farDw, rightBase],
      DEFAULT_SHOP_SPECS,
    );

    expect(recs.some((r) => r.id === `tall-splits-counter-${midTall.id}`)).toBe(true);
    const hoodWarn = recs.find((r) => r.id === `upper-cooktop-low-${lowUpper.id}`);
    expect(hoodWarn).toBeDefined();
    expect(hoodWarn!.quickFixes?.[0].patch.position?.y).toBe(1676); // raises to 66" (30" clearance!)
    expect(recs.some((r) => r.id === `dw-far-sink-${farDw.id}`)).toBe(true);
  });

  it('catches left-corner trash pull-out vs drawer clashes on BOTH sides and renders countertops cleanly into every 90° corner even with partial countertop specs', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-single')!;
    const dbPreset = CABINET_CATALOG.find((p) => p.id === 'std-db-3')!;

    // Back Wall: Trash Pull-Out sitting close to the left 90° corner (with 0 left filler)
    const trashPull = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r-u',
      wallId: 'w-back',
      label: 'B1',
      widthMm: 457,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    trashPull.name = '18" Double Trash Pull-Out';
    trashPull.position.x = 610; // flush against left return depth -> zero corner filler!

    // Left Return Wall: 3-Drawer Bank sitting close to the same left 90° corner (with 0 right filler)
    const leftDrawer = buildCabinetFromCatalog({
      preset: dbPreset,
      roomId: 'r-u',
      wallId: 'w-left',
      label: 'DB1',
      widthMm: 762,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'three_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    // Left wall length 2400 -> inside corner is at x=2400 (610mm deep = x=1790). Put drawer bank ending at 1790!
    leftDrawer.position.x = 1028;

    const uRoom = {
      id: 'r-u',
      projectId: 'p1',
      name: 'U-Shape Corner Test',
      ceilingHeightMm: 2743,
      layoutPreset: 'u_shape' as const,
      walls: [
        { id: 'w-back', name: 'Back Wall', zone: 'perimeter_wall' as const, lengthMm: 3600 },
        { id: 'w-right', name: 'Right Wall', zone: 'perimeter_wall' as const, lengthMm: 2400 },
        { id: 'w-left', name: 'Left Wall', zone: 'perimeter_wall' as const, lengthMm: 2400 },
      ],
      updatedAt: Date.now(),
    };

    // 1. Both Back Wall Trash Pull-Out AND Left Return Drawer Bank MUST be flagged for 3" corner fillers!
    const recs = analyzeRoomTrimAndEnds(uRoom, [trashPull, leftDrawer], DEFAULT_SHOP_SPECS);
    const trashRec = recs.find((r) => r.id.startsWith(`corner-pull-clash-${trashPull.id}-`));
    const drawerRec = recs.find((r) => r.id.startsWith(`corner-pull-clash-${leftDrawer.id}-`));
    expect(trashRec).toBeDefined();
    expect(trashRec!.quickFixes?.[0].patch.leftFillerWidth).toBe(76);
    expect(drawerRec).toBeDefined();
    expect(drawerRec!.quickFixes?.[0].patch.rightFillerWidth).toBe(76);

    // 2. Countertop MUST still render even when specs.countertop is a partial object missing `enabled`/`thicknessMm`
    const partialSpecs = {
      ...DEFAULT_SHOP_SPECS,
      countertop: { material: 'calacatta_marble' } as unknown as (typeof DEFAULT_SHOP_SPECS)['countertop'],
    };
    const ctSummary = computeRoomCountertops(uRoom, [trashPull, leftDrawer], partialSpecs);
    expect(ctSummary.segments.length).toBe(2);

    // Back wall countertop bridges ALL THE WAY into the left 90° corner (startXMm === 0)
    const backTop = ctSummary.segments.find((s) => s.wallId === 'w-back')!;
    expect(backTop.startXMm).toBe(0);
    expect(backTop.thicknessMm).toBe(38);

    // Left return wall countertop extends cleanly to meet Back Wall countertop overhang with zero corner gap!
    const leftTop = ctSummary.segments.find((s) => s.wallId === 'w-left')!;
    expect(leftTop.endXMm).toBeGreaterThanOrEqual(2400 - (610 + 38));

    // After spacing leftDrawer back by 76mm (3" corner filler clearance), countertop STILL bridges dead-flush to 2400 - (610 + 38)!
    const spacedLeftDrawer: Cabinet = {
      ...leftDrawer,
      position: { ...leftDrawer.position, x: 952 }, // ends at 1714 -> 76mm shy of 1790
    };
    const ctSpaced = computeRoomCountertops(uRoom, [trashPull, spacedLeftDrawer], partialSpecs);
    const spacedLeftTop = ctSpaced.segments.find((s) => s.wallId === 'w-left')!;
    expect(spacedLeftTop.endXMm).toBe(2400 - (610 + 38));
  });

  it('never recommends decorative end panels on hidden sink-wall runs/corners/uppers — ONLY on prominent open ends (double oven, fridge, island)', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-single')!;
    const sinkPreset = CABINET_CATALOG.find((p) => p.type === 'sink_base')!;
    const wallPreset = CABINET_CATALOG.find((p) => p.category === 'wall')!;
    const ovenPreset = CABINET_CATALOG.find((p) => p.type === 'appliance_cabinet')!;

    // U-shape kitchen + Freestanding Island:
    // Sink Wall (Back Wall, 3600mm) has 90° inside corners at BOTH ends -> ZERO decorative end panels belong on Sink Wall!
    const trash = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r-real',
      wallId: 'w-sink',
      label: 'B1',
      widthMm: 457,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    trash.position.x = 686;

    const sink = buildCabinetFromCatalog({
      preset: sinkPreset,
      roomId: 'r-real',
      wallId: 'w-sink',
      label: 'SB1',
      widthMm: 914,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'false_apron',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    sink.position.x = 1143;

    const dw = buildCabinetFromAppliance({
      roomId: 'r-real',
      wallId: 'w-sink',
      label: 'DW1',
      name: '24" Dishwasher',
      brandModel: 'Bosch',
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
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    dw.position.x = 2057;

    const sinkUpper = buildCabinetFromCatalog({
      preset: wallPreset,
      roomId: 'r-real',
      wallId: 'w-sink',
      label: 'W1',
      widthMm: 762,
      heightMm: 928,
      depthMm: 330,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    sinkUpper.position.x = 380;
    sinkUpper.position.y = 1372;

    // Right Wall (2800mm): Double Wall Oven sitting at open room end (x=1500..2262 -> 538mm open doorway on right!)
    const doubleOven = buildCabinetFromCatalog({
      preset: ovenPreset,
      roomId: 'r-real',
      wallId: 'w-right',
      label: 'OVN1',
      widthMm: 762,
      heightMm: 2134,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    doubleOven.name = '30" Double Wall Oven Tower';
    doubleOven.position.x = 1500;

    // Left Wall (2800mm): 36" Refrigerator sitting at open room end (x=400..1314 -> 400mm open walkway on left!)
    const fridge = buildCabinetFromAppliance({
      roomId: 'r-real',
      wallId: 'w-left',
      label: 'REF1',
      name: '36" Built-In Fridge',
      brandModel: 'Sub-Zero',
      category: 'refrigerator',
      installMode: 'opening',
      widthMm: 914,
      heightMm: 2134,
      depthMm: 686,
      leftEndPanel: false,
      rightEndPanel: false,
      panelReady: false,
      panelLayout: 'french_door',
      applianceFinish: 'stainless',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    fridge.position.x = 400;

    // Freestanding Island: base cabinet open on both ends
    const islandCab = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r-real',
      wallId: 'w-island',
      label: 'IB1',
      widthMm: 914,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    islandCab.position.x = 600;

    const realRoom = {
      id: 'r-real',
      projectId: 'p1',
      name: 'Lakehouse Kitchen',
      ceilingHeightMm: 2743,
      layoutPreset: 'u_shape' as const,
      walls: [
        {
          id: 'w-sink',
          name: 'Sink Wall',
          zone: 'perimeter_wall' as const,
          lengthMm: 3600,
          windows: [
            {
              id: 'win-sink',
              label: 'WIN1',
              name: 'Sink Window',
              xMm: 1143,
              widthMm: 1219,
              heightMm: 1219,
              sillElevationMm: 1067,
              casingWidthMm: 89,
              style: 'casement_pair' as const,
            },
          ],
        },
        { id: 'w-right', name: 'Oven Wall', zone: 'perimeter_wall' as const, lengthMm: 2800 },
        { id: 'w-left', name: 'Fridge Wall', zone: 'perimeter_wall' as const, lengthMm: 2800 },
        { id: 'w-island', name: 'Center Island', zone: 'freestanding_island' as const, lengthMm: 2400 },
      ],
      updatedAt: Date.now(),
    };

    const recs = analyzeRoomTrimAndEnds(
      realRoom,
      [trash, sink, dw, sinkUpper, doubleOven, fridge, islandCab],
      DEFAULT_SHOP_SPECS,
    );

    // ZERO decorative end-panel / exposed-end recommendations on ANY cabinet on the Sink Wall!
    const sinkWallEndRecs = recs.filter(
      (r) =>
        r.wallId === 'w-sink' &&
        (r.kind === 'exposed_end_panel' || r.kind === 'exposed_joinery_end'),
    );
    expect(sinkWallEndRecs).toHaveLength(0);

    // YES decorative end panels recommended on the Double Oven open end, Fridge open end, and Island ends!
    expect(recs.some((r) => r.cabinetId === doubleOven.id && r.side === 'right' && (r.kind === 'exposed_end_panel' || r.kind === 'exposed_joinery_end'))).toBe(true);
    expect(recs.some((r) => r.cabinetId === fridge.id && r.side === 'left' && r.kind === 'exposed_end_panel')).toBe(true);
    expect(recs.some((r) => r.cabinetId === islandCab.id && (r.kind === 'exposed_end_panel' || r.kind === 'exposed_joinery_end'))).toBe(true);
  });

  it('builds 24" Tall Pantry cabinets with full-height tall doors ONLY (zero exterior drawers) and self-heals legacy pantry drawers', () => {
    const tallPreset = CABINET_CATALOG.find((p) => p.id === 'std-tall-pantry')!;
    expect(tallPreset.defaultDrawerPattern).toBe('none');
    expect(tallPreset.allowedPatterns).toEqual(['none']);

    const pantry = buildCabinetFromCatalog({
      preset: tallPreset,
      roomId: 'r1',
      wallId: 'w1',
      label: 'P1',
      widthMm: 610,
      heightMm: 2148,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    expect(pantry.drawerStack).toHaveLength(0);
    expect(pantry.doorConfig.count).toBe(1);

    // Even if an older saved pantry in IndexedDB had legacy sky-high drawers attached, buildCabinet ignores them and gives full-height tall doors!
    const legacyPantry: Cabinet = {
      ...pantry,
      drawerStack: [
        { id: 'old-1', moduleUnits32mm: 10, slotType: 'drawer', label: 'Legacy Top Drawer' },
        { id: 'old-2', moduleUnits32mm: 10, slotType: 'drawer', label: 'Legacy Drawer 2' },
      ],
    };
    const built = buildCabinet(legacyPantry, DEFAULT_SHOP_SPECS);
    expect(built.drawers).toHaveLength(0);
    expect(built.shakerFronts.some((f) => f.kind === 'drawer_front')).toBe(false);
    const tallDoor = built.shakerFronts.find((f) => f.id === 'doors')!;
    expect(tallDoor).toBeDefined();
    expect(tallDoor.frontHeight).toBe(built.boxHeight - DEFAULT_SHOP_SPECS.revealGap);
  });

  it('handles 180°-rotated island cabinets accurately: never flags internal cabinets for end panels & never moves the island when removing a hidden panel', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-double')!;
    // 3-cabinet island rotated 180° (facing kitchen work aisle), parked at x=1200..3028 (past island.lengthMm=2400!)
    const ib1 = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r-isl',
      wallId: 'w-island',
      label: 'IB1',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    ib1.position = { x: 1200, y: 0, z: 0, rotationY: 180 }; // 1200..1810: right=outer left end, left=internal seam touching IB2
    ib1.rightEndTreatment = 'applied_shaker_panel'; // outer exposed end!

    const ib2 = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r-isl',
      wallId: 'w-island',
      label: 'IB2',
      widthMm: 608,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    ib2.position = { x: 1810, y: 0, z: 0, rotationY: 180 }; // 1810..2418: 100% INTERNAL cabinet!
    // Accidentally give IB2 a hidden internal panel on its left side
    ib2.leftEndTreatment = 'applied_shaker_panel';

    const ib3 = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r-isl',
      wallId: 'w-island',
      label: 'IB3',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'one_top_drawer',
      joineryMethod: 'screw_staple',
      specs: DEFAULT_SHOP_SPECS,
    });
    ib3.position = { x: 2418, y: 0, z: 0, rotationY: 180 }; // 2418..3028: left=outer right end, right=internal seam touching IB2
    ib3.leftEndTreatment = 'applied_shaker_panel'; // outer exposed end!

    const islandWall = {
      id: 'w-island',
      name: 'Center Island',
      zone: 'freestanding_island' as const,
      lengthMm: 2400,
      islandDesign: { panelStyle: 'vertical_v_groove' as const, seatingOverhangMm: 305 },
    };
    const room = {
      id: 'r-isl',
      projectId: 'p1',
      name: 'Island Test',
      ceilingHeightMm: 2743,
      layoutPreset: 'single_wall' as const,
      walls: [
        { id: 'w-back', name: 'Back Wall', zone: 'perimeter_wall' as const, lengthMm: 4500 },
        islandWall,
      ],
      updatedAt: Date.now(),
    };

    const recs = analyzeRoomTrimAndEnds(room, [ib1, ib2, ib3], DEFAULT_SHOP_SPECS);

    // 1. IB1 & IB3 already have their true outer ends paneled (right on IB1, left on IB3 at 180°) -> ZERO exposed/redundant flags on IB1 or IB3!
    expect(recs.some((r) => r.cabinetId === ib1.id && (r.kind === 'exposed_end_panel' || r.kind === 'exposed_joinery_end'))).toBe(false);
    expect(recs.some((r) => r.cabinetId === ib3.id && (r.kind === 'exposed_end_panel' || r.kind === 'exposed_joinery_end'))).toBe(false);

    // 2. IB2 (internal cabinet) flags ONLY its accidental hidden left panel to remove — NEVER recommends adding any decorative panel!
    const ib2Redundant = recs.find((r) => r.id === `redundant-end-${ib2.id}-left`);
    expect(ib2Redundant).toBeDefined();
    expect(recs.some((r) => r.id.startsWith(`exposed-${ib2.id}-`))).toBe(false);

    // 3. Applying "Remove Hidden End Panel" MUST NOT move IB1, IB2, or IB3 AT ALL!
    const solved = applyCabinetPatchCollisionFree(
      islandWall,
      [ib1, ib2, ib3],
      ib2.id,
      ib2Redundant!.quickFixes![0].patch,
      undefined,
      4500,
    );
    expect(solved.adjustedNeighborLabels).toHaveLength(0);
    expect(solved.updatedCabinets).toHaveLength(1);
    expect(solved.updatedCabinets[0].id).toBe(ib2.id);
    expect(solved.updatedCabinets[0].position.x).toBe(1810); // stayed at exact X!
    expect(solved.updatedCabinets[0].leftEndTreatment).toBe('raw');
  });

  it('proposes real left-corner gap-sealing filler strips on BOTH sides that extend flush to (610,610) & bills hardwood + ply cleat in Cut List', () => {
    const basePreset = CABINET_CATALOG.find((p) => p.id === 'std-base-single')!;
    // Back Wall left corner cabinet sits at x=700 with 0 filler -> leaves a 90mm open gap to Left Return Wall (610mm)!
    const backCorner = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r-lc',
      wallId: 'w-back',
      label: 'B1',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    backCorner.position.x = 700;

    // Left Return Wall (2400mm): cabinet ends at 1680 (720mm from corner wall -> 110mm open gap to Back Wall's 610mm front!)
    const leftCorner = buildCabinetFromCatalog({
      preset: basePreset,
      roomId: 'r-lc',
      wallId: 'w-left',
      label: 'B2',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'none',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    leftCorner.position.x = 1070; // ends at 1680 -> 720mm from 2400

    const uRoom = {
      id: 'r-lc',
      projectId: 'p1',
      name: 'Left Corner Gap Test',
      ceilingHeightMm: 2743,
      layoutPreset: 'u_shape' as const,
      walls: [
        { id: 'w-back', name: 'Back Wall', zone: 'perimeter_wall' as const, lengthMm: 3600 },
        { id: 'w-right', name: 'Right Wall', zone: 'perimeter_wall' as const, lengthMm: 2400 },
        { id: 'w-left', name: 'Left Wall', zone: 'perimeter_wall' as const, lengthMm: 2400 },
      ],
      updatedAt: Date.now(),
    };

    const recs = analyzeRoomTrimAndEnds(uRoom, [backCorner, leftCorner], DEFAULT_SHOP_SPECS);
    const backSeal = recs.find((r) => r.id === `corner-gap-seal-${backCorner.id}-${leftCorner.id}`);
    const leftSeal = recs.find((r) => r.id === `corner-gap-seal-${leftCorner.id}-${backCorner.id}`);
    expect(backSeal).toBeDefined();
    expect(leftSeal).toBeDefined();

    // Applying backSeal extends a REAL 90mm filler anchored at x=610 (reaching 610..700 — dead-flush to Left Wall!)
    const backPatch = backSeal!.quickFixes![0].patch;
    expect(backPatch.position?.x).toBe(610);
    expect(backPatch.leftFillerWidth).toBe(90);

    // Applying leftSeal extends a REAL 110mm filler ending at 2400 - 610 = 1790 (dead-flush to Back Wall!)
    const leftPatch = leftSeal!.quickFixes![0].patch;
    expect(leftPatch.rightFillerWidth).toBe(110);
    expect((leftPatch.position?.x ?? 0) + leftCorner.width + (leftPatch.rightFillerWidth ?? 0)).toBe(2400 - 610);

    // Real corner filler emits BOTH Hardwood Filler Face AND 3/4" Ply Mounting Cleat in Cut List!
    const builtWithFiller = buildCabinet(
      { ...backCorner, ...backPatch, position: { ...backCorner.position, ...(backPatch.position ?? {}) } },
      DEFAULT_SHOP_SPECS,
    );
    expect(
      builtWithFiller.parts.some(
        (p) => p.id.endsWith('-filler-left') && p.materialGroup === 'shaker_frame_hardwood' && p.width === 90,
      ),
    ).toBe(true);
    expect(
      builtWithFiller.parts.some(
        (p) => p.id.endsWith('-filler-left-cleat') && p.materialGroup === 'carcass_ply',
      ),
    ).toBe(true);
  });

  it('provides selectable 24"/30" Microwave Drawer Base + Bottom Drawer in Base Cabinets with reinforced shelf, Blum drawer & island 36" countertop support', () => {
    const mwPreset = CABINET_CATALOG.find((p) => p.id === 'std-microwave-drawer-base')!;
    expect(mwPreset).toBeDefined();
    expect(mwPreset.category).toBe('base');

    const islandMw = buildCabinetFromCatalog({
      preset: mwPreset,
      roomId: 'r-mw',
      wallId: 'w-island',
      label: 'MWB1',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'microwave_bottom_drawer',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    islandMw.position = { x: 600, y: 0, z: 0, rotationY: 180 };

    const built = buildCabinet(islandMw, DEFAULT_SHOP_SPECS);
    // 1 deep Blum bottom drawer + 5-piece Shaker front, reinforced 3/4" load shelf, top stretchers (no full top / no crown / no upper divider)
    expect(built.drawers).toHaveLength(1);
    expect(built.shakerFronts.some((f) => f.kind === 'drawer_front')).toBe(true);
    expect(built.parts.some((p) => p.id.endsWith('-appliance-shelf'))).toBe(true);
    expect(built.parts.some((p) => p.id.endsWith('-top-stretchers'))).toBe(true);
    expect(built.parts.some((p) => p.id.endsWith('-crown-riser'))).toBe(false);
    expect(built.parts.some((p) => p.id.endsWith('-appliance-header-shelf'))).toBe(false);

    // Continuous 36" island countertop renders cleanly over the Microwave Drawer Base!
    const room = {
      id: 'r-mw',
      projectId: 'p1',
      name: 'Island Microwave Test',
      ceilingHeightMm: 2743,
      layoutPreset: 'single_wall' as const,
      walls: [
        { id: 'w-back', name: 'Back Wall', zone: 'perimeter_wall' as const, lengthMm: 3600 },
        {
          id: 'w-island',
          name: 'Center Island',
          zone: 'freestanding_island' as const,
          lengthMm: 2400,
          islandDesign: { panelStyle: 'vertical_v_groove' as const, seatingOverhangMm: 305 },
        },
      ],
      updatedAt: Date.now(),
    };
    const ct = computeRoomCountertops(room, [islandMw], DEFAULT_SHOP_SPECS);
    expect(ct.segments.some((s) => s.wallId === 'w-island')).toBe(true);
  });

  it('detects small gaps between cabinets & at wall ends with smart custom-widen/filler fixes, and optimizeWallRun closes gaps cleanly without bogus straight-line range fillers', () => {
    const drawerPreset = CABINET_CATALOG.find((p) => p.type === 'base_drawer_bank')!;

    const dbLeft = buildCabinetFromCatalog({
      preset: drawerPreset,
      roomId: 'r-gap',
      wallId: 'w-main',
      label: 'DB1',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'three_drawer',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    // 65mm open gap at left wall (0..65)!
    dbLeft.position.x = 65;

    const rangeCab = buildCabinetFromAppliance({
      roomId: 'r-gap',
      wallId: 'w-main',
      label: 'RNG1',
      name: '30" Slide-In Pro Range',
      category: 'range',
      installMode: 'opening',
      widthMm: 762,
      heightMm: 914,
      depthMm: 660,
      leftEndPanel: false,
      rightEndPanel: false,
      panelReady: false,
      panelLayout: 'single',
      applianceFinish: 'stainless',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    // 45mm awkward gap between DB1 (ends at 675) and Range (starts at 720)!
    rangeCab.position.x = 720;

    const dbRight = buildCabinetFromCatalog({
      preset: drawerPreset,
      roomId: 'r-gap',
      wallId: 'w-main',
      label: 'DB2',
      widthMm: 610,
      heightMm: 868,
      depthMm: 610,
      drawerPattern: 'three_drawer',
      joineryMethod: 'domino',
      specs: DEFAULT_SHOP_SPECS,
    });
    // Butt flush to range (1482), leaving 78mm open gap to 2170mm right wall!
    dbRight.position.x = 1482;

    const gapWall = {
      id: 'w-main',
      name: 'Range Wall',
      zone: 'perimeter_wall' as const,
      lengthMm: 2170,
    };
    const gapRoom = {
      id: 'r-gap',
      projectId: 'p-gap',
      name: 'Gap Test Kitchen',
      ceilingHeightMm: 2743,
      layoutPreset: 'single_wall' as const,
      walls: [gapWall],
      updatedAt: Date.now(),
    };

    const recs = analyzeRoomTrimAndEnds(gapRoom, [dbLeft, rangeCab, dbRight], DEFAULT_SHOP_SPECS);

    // 1. Left wall 65mm gap detected with both Widen + Scribe options!
    const leftWallGap = recs.find((r) => r.id === `small-gap-wall-left-${dbLeft.id}`);
    expect(leftWallGap).toBeDefined();
    expect(leftWallGap!.quickFixes?.some((f) => f.label.includes('Widen'))).toBe(true);
    expect(leftWallGap!.quickFixes?.some((f) => f.label.includes('Close Gap'))).toBe(true);

    // 2. 45mm between-cabinet gap (DB1 <-> Range) detected with Widen + Filler + Slide Flush!
    const betweenGap = recs.find((r) => r.id === `small-gap-between-${dbLeft.id}-${rangeCab.id}`);
    expect(betweenGap).toBeDefined();
    expect(betweenGap!.cabinetId).toBe(dbLeft.id);
    expect(betweenGap!.quickFixes?.some((f) => f.patch.width === 655)).toBe(true);
    expect(betweenGap!.quickFixes?.some((f) => f.patch.rightFillerWidth === 45)).toBe(true);

    // 3. Right wall 78mm gap detected!
    const rightWallGap = recs.find((r) => r.id === `small-gap-wall-right-${dbRight.id}`);
    expect(rightWallGap).toBeDefined();

    // 4. Running optimizeWallRun closes EVERY gap wall-to-wall with ZERO bogus straight-line fillers next to the range!
    const opt = optimizeWallRun(gapWall, [dbLeft, rangeCab, dbRight], DEFAULT_SHOP_SPECS, {
      customFitWidths: true,
      minWallScribeMm: 38,
    });
    expect(opt.collisions).toHaveLength(0);
    const optLeft = opt.updatedCabinets.find((c) => c.id === dbLeft.id)!;
    const optRange = opt.updatedCabinets.find((c) => c.id === rangeCab.id)!;
    const optRight = opt.updatedCabinets.find((c) => c.id === dbRight.id)!;

    expect(optLeft.leftFillerWidth).toBe(38);
    expect(optLeft.rightFillerWidth).toBe(0); // Flush to range!
    expect(optRight.leftFillerWidth).toBe(0); // Flush to range!
    expect(optRight.rightFillerWidth).toBe(38);
    expect(opt.floorUsedMm).toBe(2170); // Exact 0mm gap wall-to-wall!

    // Re-running Trim Advisor after optimization finds ZERO gap warnings & ZERO bogus range handle warnings!
    const afterRecs = analyzeRoomTrimAndEnds(gapRoom, opt.updatedCabinets, DEFAULT_SHOP_SPECS);
    expect(afterRecs.filter((r) => r.kind === 'small_gap_filler')).toHaveLength(0);
    expect(afterRecs.filter((r) => r.id.startsWith('app-handle-clash-'))).toHaveLength(0);
    expect(optRange.width).toBe(762);
  });
});
