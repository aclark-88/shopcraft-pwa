import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOP_SPECS, type ShopSpecs } from '../../types/specs';
import type { Cabinet, Room } from '../../types/cabinet';
import {
  calculate32mmFrontHeight,
  calculateBlumDrawerBox,
  calculateDoorOverlay,
  calculateDoorWidth,
  calculateShakerFront,
  calculateSystemHoleLayout,
} from '../math';
import { buildCabinet, getCabinetEffectiveCrown } from '../cabinetEngine';
import { validateRoomBuild } from '../validator';

const makeSpecs = (overrides: Partial<ShopSpecs> = {}): ShopSpecs => ({
  ...DEFAULT_SHOP_SPECS,
  ...overrides,
});

describe('32mm System Reveals & Door Overlay Math', () => {
  it('computes 32mm drawer front height as (N * 32mm) - reveal', () => {
    const specs = makeSpecs({ revealGap: 3 });
    expect(calculate32mmFrontHeight(5, specs)).toBe(157); // 160 - 3
    expect(calculate32mmFrontHeight(9, specs)).toBe(285); // 288 - 3
    expect(calculate32mmFrontHeight(10, specs)).toBe(317); // 320 - 3

    const tightReveal = makeSpecs({ revealGap: 2 });
    expect(calculate32mmFrontHeight(5, tightReveal)).toBe(158);
  });

  it('computes single and pair door widths accurately with reveal gaps', () => {
    const specs = makeSpecs({ revealGap: 3 });
    expect(calculateDoorWidth(600, 1, specs)).toBe(597);
    // Pair: 1.5mm left + 378 + 3mm center + 378 + 1.5mm right = 762mm
    expect(calculateDoorWidth(762, 2, specs)).toBe(378);
  });

  it('flags hinge overlay warning when calculated door overlay exceeds 17.5mm', () => {
    // Default: 18.5mm carcass - 1.5mm edge reveal = 17.0mm (OK)
    const ok = calculateDoorOverlay(makeSpecs({ carcassThickness: 18.5, revealGap: 3 }));
    expect(ok.overlayMm).toBe(17);
    expect(ok.exceeded).toBe(false);

    // True 3/4" (19.05mm) with 3mm reveal: 19.05 - 1.5 = 17.55mm (> 17.5mm -> WARNING!)
    const exceeded1 = calculateDoorOverlay(makeSpecs({ carcassThickness: 19.05, revealGap: 3 }));
    expect(exceeded1.overlayMm).toBe(17.55);
    expect(exceeded1.exceeded).toBe(true);

    // 19mm ply with 2mm reveal: 19 - 1.0 = 18.0mm (> 17.5mm -> WARNING!)
    const exceeded2 = calculateDoorOverlay(makeSpecs({ carcassThickness: 19, revealGap: 2 }));
    expect(exceeded2.overlayMm).toBe(18);
    expect(exceeded2.exceeded).toBe(true);
  });

  it('generates 5mm system holes at 37mm setback and 32mm on-center pitch', () => {
    const layout = calculateSystemHoleLayout(731, 591.5, DEFAULT_SHOP_SPECS);
    expect(layout.holeDiameter).toBe(5);
    expect(layout.frontSetback).toBe(37);
    expect(layout.pitch).toBe(32);
    expect(layout.verticalOffsetsFromBottomInside.length).toBeGreaterThan(15);
    for (let i = 1; i < layout.verticalOffsetsFromBottomInside.length; i++) {
      expect(
        layout.verticalOffsetsFromBottomInside[i] -
          layout.verticalOffsetsFromBottomInside[i - 1],
      ).toBe(32);
    }
  });
});

describe('Blum Undermount Slide Engine (Tandem 563H vs Movento 763/769)', () => {
  it('computes exact Tandem 563H drawer box dimensions, vertical clearance (-21mm), notch (35x13), and hook bore', () => {
    const specs = makeSpecs({
      blumSlideSeries: 'tandem_563h',
      drawerBoxThickness: 12.7,
    });
    // 762mm cabinet with 18.5mm sides => openingWidth = 725mm
    const drawer = calculateBlumDrawerBox({
      slotId: 'd1',
      slotIndex: 0,
      label: 'Top Drawer',
      moduleUnits32mm: 5,
      openingWidth: 725,
      openingHeight: 141.5,
      availableInteriorDepth: 591.5,
      specs,
    });

    // Inside Width = Opening Width - 42mm
    expect(drawer.insideWidth).toBe(683);
    // Outside Width = Inside Width + 2 * 12.7 = 708.4mm
    expect(drawer.outsideWidth).toBe(708.4);
    // Bottom recess = 13mm
    expect(drawer.bottomRecess).toBe(13);
    // Tandem Max Box Height = Opening Height - 21mm
    expect(drawer.maxBoxHeight).toBe(120.5);
    // Tandem Rear Notch = 35mm W x 13mm H
    expect(drawer.rearNotchWidth).toBe(35);
    expect(drawer.rearNotchHeight).toBe(13);
    // Rear Hook Bore = Ø6mm x 10mm deep, 11mm up from underside of bottom, 7mm in from inside of side
    expect(drawer.rearHookBore).toEqual({
      diameter: 6,
      depth: 10,
      heightFromBottomUnderside: 11,
      insetFromInsideSide: 7,
    });
    // Longest fitting standard slide in 591.5mm interior depth is 533mm (21")
    expect(drawer.slideLength).toBe(533);
    expect(drawer.boxDepth).toBe(533);
    expect(drawer.depthExceedsCarcass).toBe(false);
  });

  it('computes exact Movento 763/769 vertical clearance (-23mm) and 50mm / 125mm TIP-ON rear notch', () => {
    const moventoSpecs = makeSpecs({
      blumSlideSeries: 'movento_763',
      tipOnBlumotion: false,
      drawerBoxThickness: 12.7,
    });
    const drawerMovento = calculateBlumDrawerBox({
      slotId: 'd2',
      slotIndex: 0,
      label: 'Movento Drawer',
      moduleUnits32mm: 5,
      openingWidth: 725,
      openingHeight: 141.5,
      availableInteriorDepth: 591.5,
      specs: moventoSpecs,
    });

    expect(drawerMovento.insideWidth).toBe(683);
    expect(drawerMovento.outsideWidth).toBe(708.4);
    expect(drawerMovento.maxBoxHeight).toBe(118.5); // 141.5 - 23
    expect(drawerMovento.rearNotchWidth).toBe(50);
    expect(drawerMovento.rearNotchHeight).toBe(13);

    const tipOnSpecs = makeSpecs({
      blumSlideSeries: 'movento_763',
      tipOnBlumotion: true,
    });
    const drawerTipOn = calculateBlumDrawerBox({
      slotId: 'd3',
      slotIndex: 0,
      label: 'Movento TIP-ON',
      moduleUnits32mm: 5,
      openingWidth: 725,
      openingHeight: 141.5,
      availableInteriorDepth: 591.5,
      specs: tipOnSpecs,
    });
    expect(drawerTipOn.rearNotchWidth).toBe(125);
    expect(drawerTipOn.rearNotchHeight).toBe(13);
  });

  it('adapts outside drawer width dynamically when 1/2" maple calipered thickness changes', () => {
    const thickMaple = makeSpecs({ drawerBoxThickness: 13.0 });
    const drawer = calculateBlumDrawerBox({
      slotId: 'd4',
      slotIndex: 0,
      label: 'Thick Maple',
      moduleUnits32mm: 6,
      openingWidth: 500,
      openingHeight: 180,
      availableInteriorDepth: 480,
      specs: thickMaple,
    });
    expect(drawer.insideWidth).toBe(458); // 500 - 42
    expect(drawer.outsideWidth).toBe(484); // 458 + 26
    // In 480mm interior depth, 533mm doesn't fit, so selects 457mm (18") slide
    expect(drawer.slideLength).toBe(457);
    expect(drawer.depthExceedsCarcass).toBe(false);
  });

  it('flags slide depth error when override or shallow cabinet exceeds interior depth', () => {
    const drawer = calculateBlumDrawerBox({
      slotId: 'd5',
      slotIndex: 0,
      label: 'Shallow Cab Drawer',
      moduleUnits32mm: 5,
      openingWidth: 500,
      openingHeight: 150,
      availableInteriorDepth: 350, // too shallow even for 381mm slide!
      specs: DEFAULT_SHOP_SPECS,
    });
    expect(drawer.slideLength).toBe(381);
    expect(drawer.depthExceedsCarcass).toBe(true);
  });
});

describe('5-Piece Shaker Door & Drawer Front Math', () => {
  it('breaks standard door into 2 stiles, 2 rails with 9.5mm tenons, and center panel with 1.5mm clearance', () => {
    const specs = makeSpecs({
      shakerStileWidth: 63.5,
      shakerRailWidth: 63.5,
      shakerGrooveDepth: 9.5,
      shakerPanelClearance: 1.5,
    });

    const front = calculateShakerFront({
      id: 'door-1',
      label: 'Shaker Door',
      kind: 'door',
      frontWidth: 378,
      frontHeight: 765,
      specs,
    });

    expect(front.stileLength).toBe(765);
    expect(front.stileWidth).toBe(63.5);
    expect(front.railWidth).toBe(63.5);
    expect(front.usedNarrowRail).toBe(false);
    // Visible panel width = 378 - 127 = 251mm
    // Rail length = 251 + 2 * 9.5 = 270mm
    expect(front.railLength).toBe(270);
    // Center panel width = 251 + 19 - 1.5 = 268.5mm
    expect(front.centerPanelWidth).toBe(268.5);
    // Visible panel height = 765 - 127 = 638mm; center panel height = 638 + 19 - 1.5 = 655.5mm
    expect(front.centerPanelHeight).toBe(655.5);
    expect(front.hasRailConflict).toBe(false);
  });

  it('uses narrow 45mm rails on shallow top drawer fronts under 160mm and flags conflict when disabled', () => {
    // 5 * 32 - 3 = 157mm (< 160mm threshold)
    const withNarrow = calculateShakerFront({
      id: 'df-1',
      label: 'Top Drawer Front',
      kind: 'drawer_front',
      frontWidth: 759,
      frontHeight: 157,
      specs: makeSpecs({ useNarrowTopDrawerRails: true, narrowRailWidth: 45 }),
    });
    expect(withNarrow.usedNarrowRail).toBe(true);
    expect(withNarrow.railWidth).toBe(45);
    // Visible panel height = 157 - 90 = 67mm (plenty of panel!)
    expect(withNarrow.visiblePanelHeight).toBe(67);
    expect(withNarrow.hasRailConflict).toBe(false);

    // Very shallow 4-unit drawer (125mm) with standard 63.5mm rails -> 125 - 127 = -2mm => CONFLICT!
    const conflict = calculateShakerFront({
      id: 'df-2',
      label: 'Ultra Shallow Front',
      kind: 'drawer_front',
      frontWidth: 759,
      frontHeight: 125,
      specs: makeSpecs({ useNarrowTopDrawerRails: false, shakerRailWidth: 63.5 }),
    });
    expect(conflict.usedNarrowRail).toBe(false);
    expect(conflict.visiblePanelHeight).toBe(-2);
    expect(conflict.hasRailConflict).toBe(true);
  });
});

describe('Full Cabinet-to-Parts Engine & Specialized Cabinets', () => {
  it('builds butt-jointed 3-drawer base bank with full-inset back vs 1/4" captured back + nailers', () => {
    const cab: Cabinet = {
      id: 'db1',
      roomId: 'r1',
      label: 'DB1',
      name: '30" 3-Drawer Bank',
      type: 'base_drawer_bank',
      width: 762,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [
        { id: 's1', moduleUnits32mm: 5, slotType: 'drawer' },
        { id: 's2', moduleUnits32mm: 9, slotType: 'drawer' },
        { id: 's3', moduleUnits32mm: 10, slotType: 'drawer' },
      ],
      shelfCount: 0,
      joineryMethod: 'domino',
    };

    const fullBackResult = buildCabinet(cab, makeSpecs({ backStyle: 'full_inset' }));
    expect(fullBackResult.openingWidth).toBe(725); // 762 - 37
    expect(fullBackResult.boxHeight).toBe(768); // 868 - 100
    expect(fullBackResult.interiorHeight).toBe(731); // 768 - 37
    expect(fullBackResult.interiorDepth).toBe(591.5); // 610 - 18.5
    expect(fullBackResult.drawers).toHaveLength(3);
    expect(fullBackResult.shakerFronts).toHaveLength(3);
    expect(fullBackResult.hardware.blumSlidesByLength[533]).toBe(3);
    expect(fullBackResult.parts.some((p) => p.id === 'db1-back-full')).toBe(true);

    const thinBackResult = buildCabinet(cab, makeSpecs({ backStyle: 'captured_nailers' }));
    expect(thinBackResult.interiorDepth).toBe(585.5); // 610 - 6 - 18.5
    const thinBack = thinBackResult.parts.find((p) => p.id === 'db1-back-thin');
    expect(thinBack).toBeDefined();
    // 1/4" grooved back adds (2 * 6mm - 1mm slip) = +11mm to openingWidth (725+11=736) and interiorHeight (731+11=742)
    expect(thinBack?.width).toBe(736);
    expect(thinBack?.length).toBe(742);
    expect(thinBackResult.parts.some((p) => p.id === 'db1-rear-nailers')).toBe(true);
  });

  it('defaults to 768mm full-height sides, captured bottom, 1/4" grooved back + 3/4" nailers, and separate 100mm toe-kick ladder (with AXILO option)', () => {
    const baseCab: Cabinet = {
      id: 'b-axilo',
      roomId: 'r1',
      label: 'B1',
      name: '30" Drawer Base',
      type: 'base_drawer_bank',
      width: 762,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [
        { id: 's1', moduleUnits32mm: 5, slotType: 'drawer' },
        { id: 's2', moduleUnits32mm: 9, slotType: 'drawer' },
        { id: 's3', moduleUnits32mm: 10, slotType: 'drawer' },
      ],
      shelfCount: 0,
      joineryMethod: 'screw_staple',
    };

    // NEW PROJECT DEFAULT: 768mm sides, captured bottom, 1/4" grooved back + 3/4" inset nailers, separate 100mm ladder
    const defaultRes = buildCabinet(baseCab, DEFAULT_SHOP_SPECS);
    expect(defaultRes.boxHeight).toBe(768);
    expect(defaultRes.parts.find((p) => p.id === 'b-axilo-sides')?.length).toBe(768);
    expect(defaultRes.parts.find((p) => p.id === 'b-axilo-bottom')?.length).toBe(725);
    expect(defaultRes.parts.find((p) => p.id === 'b-axilo-top-stretchers')?.length).toBe(725);
    expect(defaultRes.parts.some((p) => p.id === 'b-axilo-back-thin')).toBe(true);
    expect(defaultRes.parts.some((p) => p.id === 'b-axilo-rear-nailers')).toBe(true);
    expect(defaultRes.parts.some((p) => p.id === 'b-axilo-tk-rails')).toBe(true);
    expect(defaultRes.parts.some((p) => p.id === 'b-axilo-tk-sleepers')).toBe(true);

    // Optional: Sides on Bottom + Hafele AXILO Leveling Feet + Full 3/4" Back + 10mm Scribe Recess
    const axiloRes = buildCabinet(
      baseCab,
      makeSpecs({
        bottomStyle: 'sides_on_bottom',
        toeKickStyle: 'axilo_legs',
        backStyle: 'full_inset',
        backRecessMm: 10,
      }),
    );
    const axiloSides = axiloRes.parts.find((p) => p.id === 'b-axilo-sides');
    const axiloBottom = axiloRes.parts.find((p) => p.id === 'b-axilo-bottom');
    const axiloStretchers = axiloRes.parts.find((p) => p.id === 'b-axilo-top-stretchers');
    expect(axiloSides?.length).toBe(749.5); // 768 - 18.5
    expect(axiloBottom?.length).toBe(762); // Full width W under sides
    expect(axiloStretchers?.length).toBe(725); // Captured between sides (W - 2T)
    expect(axiloRes.interiorDepth).toBe(581.5); // 610 - 18.5 - 10mm recess
    expect(axiloRes.parts.some((p) => p.id === 'b-axilo-tk-fascia')).toBe(true);
    expect(axiloRes.parts.some((p) => p.id === 'b-axilo-tk-rails')).toBe(false);

    // Wall cabinets always keep bottom captured between full-height sides (even when sides_on_bottom is enabled)
    const wallCab: Cabinet = {
      ...baseCab,
      id: 'w1',
      label: 'W1',
      type: 'wall',
      height: 768,
      depth: 330,
      doorConfig: { count: 2, swing: 'pair' },
      drawerStack: [],
    };
    const wallRes = buildCabinet(wallCab, makeSpecs({ bottomStyle: 'sides_on_bottom' }));
    expect(wallRes.parts.find((p) => p.id === 'w1-sides')?.length).toBe(768);
    expect(wallRes.parts.find((p) => p.id === 'w1-bottom')?.length).toBe(725);
  });

  it('builds Induction Cooktop Base with false top front (no top drawer box) and lower drawers', () => {
    const inductionCab: Cabinet = {
      id: 'ic1',
      roomId: 'r1',
      label: 'IC1',
      name: '36" Induction Base',
      type: 'induction_cooktop_base',
      width: 914,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [
        { id: 's1', moduleUnits32mm: 5, slotType: 'false_front', label: 'Induction Airflow Zone' },
        { id: 's2', moduleUnits32mm: 9, slotType: 'drawer', label: 'Middle Drawer' },
        { id: 's3', moduleUnits32mm: 10, slotType: 'drawer', label: 'Deep Drawer' },
      ],
      shelfCount: 0,
      joineryMethod: 'domino',
      inductionConfig: { topZoneType: 'false_front', airflowClearanceHeight: 140 },
    };

    const res = buildCabinet(inductionCab, DEFAULT_SHOP_SPECS);
    expect(res.shakerFronts).toHaveLength(3); // 1 false front + 2 drawer fronts
    expect(res.drawers).toHaveLength(2); // top zone has NO drawer box
    expect(res.hardware.blumSlidesByLength[533]).toBe(2);
  });

  it('validates Built-In Appliance Cabinet cutout width and creates reinforced shelf + ventilated back', () => {
    const appCab: Cabinet = {
      id: 'app1',
      roomId: 'r1',
      label: 'APP1',
      name: 'Coffee Machine Tall',
      type: 'appliance_cabinet',
      width: 600,
      height: 2148,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 2, swing: 'pair' },
      drawerStack: [],
      shelfCount: 1,
      joineryMethod: 'domino',
      applianceConfig: {
        applianceName: 'Built-In Coffee Machine',
        cutoutWidth: 580, // exceeds 600 - 37 = 563mm opening!
        cutoutHeight: 450,
        cutoutElevationFromBottom: 640,
        ventilatedBack: true,
        reinforcedShelf: true,
      },
    };

    const res = buildCabinet(appCab, makeSpecs({ backStyle: 'full_inset' }));
    expect(res.issues.some((i) => i.code === 'APPLIANCE_CUTOUT_TOO_WIDE')).toBe(true);
    expect(res.parts.some((p) => p.id === 'app1-appliance-shelf')).toBe(true);
    expect(res.parts.some((p) => p.id === 'app1-back-lower')).toBe(true);
  });

  it('builds Island Feeding Station Niche with moisture-resistant tags', () => {
    const nicheCab: Cabinet = {
      id: 'fn1',
      roomId: 'r1',
      label: 'FN1',
      name: 'Dog Feeding Niche',
      type: 'island_feeding_niche',
      width: 610,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [{ id: 's1', moduleUnits32mm: 6, slotType: 'drawer' }],
      shelfCount: 0,
      joineryMethod: 'domino',
      feedingNicheConfig: {
        nicheHeight: 460,
        recessedToeKick: true,
        moistureResistantFinish: true,
      },
    };

    const res = buildCabinet(nicheCab, DEFAULT_SHOP_SPECS);
    const taggedParts = res.parts.filter((p) =>
      p.finishTags.some((t) => t.toLowerCase().includes('moisture-resistant')),
    );
    expect(taggedParts.length).toBeGreaterThanOrEqual(3);
    expect(res.drawers).toHaveLength(1);
  });

  it('builds Undercounter Appliance Opening with zero carcass box and flanking end panels only', () => {
    const fridgeCab: Cabinet = {
      id: 'fr1',
      roomId: 'r1',
      label: 'FR1',
      name: 'Bar Wine Fridge Opening',
      type: 'undercounter_appliance_opening',
      width: 616,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [],
      shelfCount: 0,
      joineryMethod: 'domino',
      undercounterConfig: {
        applianceName: 'Wine Fridge',
        leftEndPanel: true,
        rightEndPanel: true,
      },
    };

    const res = buildCabinet(fridgeCab, DEFAULT_SHOP_SPECS);
    expect(res.hasCarcassBox).toBe(false);
    expect(res.parts).toHaveLength(2);
    expect(res.parts.every((p) => p.category === 'filler_panel')).toBe(true);
    expect(res.systemHoles).toBeNull();
  });

  it('detects room wall run overflow and hinge overlay warnings', () => {
    const room: Room = {
      id: 'r1',
      projectId: 'p1',
      name: 'Test Room',
      ceilingHeightMm: 2743,
      walls: [{ id: 'w1', name: 'North Wall', lengthMm: 1000 }],
      updatedAt: Date.now(),
    };
    const cab: Cabinet = {
      id: 'b1',
      roomId: 'r1',
      label: 'B1',
      name: 'Wide Base',
      type: 'base_door',
      width: 1050,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      wallId: 'w1',
      doorConfig: { count: 2, swing: 'pair' },
      drawerStack: [],
      shelfCount: 1,
      joineryMethod: 'zeta_p2',
      againstWallSide: 'left',
    };

    const res = buildCabinet(cab, makeSpecs({ carcassThickness: 19, revealGap: 2 }));
    const issues = validateRoomBuild(room, [res], makeSpecs({ carcassThickness: 19, revealGap: 2 }));

    expect(issues.some((i) => i.code === 'HINGE_OVERLAY_EXCEEDED')).toBe(true);
    expect(issues.some((i) => i.code === 'MISSING_WALL_FILLER')).toBe(true);
    expect(issues.some((i) => i.code === 'WALL_RUN_EXCEEDED')).toBe(true);
  });

  it('supports per-cabinet crownMolding Yes/No override on tall pantry cabinets', () => {
    const basePantry: Cabinet = {
      id: 'tp-crown',
      roomId: 'r1',
      label: 'TP1',
      name: '24" Tall Pantry',
      type: 'tall',
      width: 610,
      height: 2148,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      wallId: 'w1',
      doorConfig: { count: 2, swing: 'pair' },
      drawerStack: [],
      shelfCount: 5,
      joineryMethod: 'domino',
    };

    const roomWithCrown = makeSpecs({ crownMoldingStyle: 'modern_cove', crownMoldingHeightMm: 76 });
    const roomNoCrown = makeSpecs({ crownMoldingStyle: 'none', crownMoldingHeightMm: 0 });

    // Default inherits room crown (ON)
    expect(getCabinetEffectiveCrown(basePantry, roomWithCrown).enabled).toBe(true);
    const defaultBuild = buildCabinet(basePantry, roomWithCrown);
    expect(defaultBuild.parts.some((p) => p.id.endsWith('-crown-riser'))).toBe(true);

    // Explicit NO suppresses crown in both effective crown helper and cut list
    const noCrownPantry: Cabinet = { ...basePantry, crownMolding: false };
    expect(getCabinetEffectiveCrown(noCrownPantry, roomWithCrown).enabled).toBe(false);
    const noCrownBuild = buildCabinet(noCrownPantry, roomWithCrown);
    expect(noCrownBuild.parts.some((p) => p.id.endsWith('-crown-riser'))).toBe(false);

    // Explicit YES forces crown even when room default is 'none' (falls back to shaker_fascia)
    const yesCrownPantry: Cabinet = { ...basePantry, crownMolding: true };
    const forced = getCabinetEffectiveCrown(yesCrownPantry, roomNoCrown);
    expect(forced.enabled).toBe(true);
    expect(forced.style).toBe('shaker_fascia');
    expect(forced.heightMm).toBe(76);
    const forcedBuild = buildCabinet(yesCrownPantry, roomNoCrown);
    expect(forcedBuild.parts.some((p) => p.id.endsWith('-crown-riser'))).toBe(true);
  });

  it('enforces official Blum 563H (-42mm) and 563F (-49mm) sub-front/back widths and max side thickness guardrails', () => {
    const db4: Cabinet = {
      id: 'db4-blum',
      roomId: 'r1',
      label: 'DB4',
      name: '36" 2-Deep Pot Drawer Bank',
      type: 'base_drawer_bank',
      width: 914,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [
        { id: 'd1', moduleUnits32mm: 12, slotType: 'drawer', label: 'Upper Pot Drawer' },
        { id: 'd2', moduleUnits32mm: 12, slotType: 'drawer', label: 'Bottom Pot Drawer' },
      ],
      shelfCount: 0,
      joineryMethod: 'screw_staple',
    };

    // 1. Blum Tandem 563H + 1/2" (12.7mm) sides: Opening 877mm -> Sub-Front & Back = 835mm (-42mm), Outside = 860.4mm
    const res563H = buildCabinet(
      db4,
      makeSpecs({ blumSlideSeries: 'tandem_563h', drawerBoxThickness: 12.7, drawerJoineryMethod: 'pocket_hole' }),
    );
    expect(res563H.openingWidth).toBe(877);
    expect(res563H.drawers[0].insideWidth).toBe(835);
    expect(res563H.drawers[0].insideWidthDeduction).toBe(42);
    expect(res563H.drawers[0].outsideWidth).toBe(860.4);
    expect(res563H.parts.find((p) => p.id === 'db4-blum-d1-box-front')?.length).toBe(835);
    expect(res563H.parts.find((p) => p.id === 'db4-blum-d1-box-back')?.length).toBe(835);
    expect(res563H.issues.some((i) => i.code === 'DRAWER_SIDE_THICKNESS_EXCEEDED')).toBe(false);

    // 2. Guardrail: 19mm (3/4") sides on 563H (max 16mm) triggers DRAWER_SIDE_THICKNESS_EXCEEDED error
    const resTooThick = buildCabinet(
      db4,
      makeSpecs({ blumSlideSeries: 'tandem_563h', drawerBoxThickness: 19 }),
    );
    expect(resTooThick.issues.some((i) => i.code === 'DRAWER_SIDE_THICKNESS_EXCEEDED')).toBe(true);

    // 3. Blum Tandem 563F + 3/4" (19mm) sides: Opening 877mm -> Sub-Front & Back = 828mm (-49mm), Outside = 866mm (-11mm)
    const res563F = buildCabinet(
      db4,
      makeSpecs({ blumSlideSeries: 'tandem_563f', drawerBoxThickness: 19, drawerJoineryMethod: 'pocket_hole' }),
    );
    expect(res563F.drawers[0].insideWidth).toBe(828);
    expect(res563F.drawers[0].insideWidthDeduction).toBe(49);
    expect(res563F.drawers[0].outsideWidth).toBe(866);
    expect(res563F.parts.find((p) => p.id === 'db4-blum-d1-box-front')?.length).toBe(828);
    expect(res563F.issues.some((i) => i.code === 'DRAWER_SIDE_THICKNESS_EXCEEDED')).toBe(false);
  });

  it('computes exact bottom-of-slide and 37mm screw-line mounting heights for 2-drawer, 3-drawer, and 4-drawer stacks', () => {
    const specs = DEFAULT_SHOP_SPECS; // 18.5mm captured bottom, 768mm sides, Blum 563H

    // 4-drawer stack (DB5: Top 5U=160, 3rd 5U=160, 2nd 7U=224, Bottom 7U=224)
    const db5: Cabinet = {
      id: 'db5-stack',
      roomId: 'r1',
      label: 'DB5',
      name: '24" 4-Drawer Bank',
      type: 'base_drawer_bank',
      width: 604,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [
        { id: 's1', moduleUnits32mm: 5, slotType: 'drawer', label: 'Top Utensil' },
        { id: 's2', moduleUnits32mm: 5, slotType: 'drawer', label: 'Upper Mid' },
        { id: 's3', moduleUnits32mm: 7, slotType: 'drawer', label: 'Lower Mid' },
        { id: 's4', moduleUnits32mm: 7, slotType: 'drawer', label: 'Bottom Linen' },
      ],
      shelfCount: 0,
      joineryMethod: 'screw_staple',
    };

    const res = buildCabinet(db5, specs);
    // drawers are ordered top->bottom in drawerStack, indexed 4,3,2,1 from bottom
    const byIdxFromBot = (n: number) => res.drawers.find((d) => d.drawerIndexFromBottom === n)!;

    // Drawer 1 (Bottom): runner bottom rests directly on inside deck (0mm deck / 18.5mm side bot); screw @ 55.5mm
    expect(byIdxFromBot(1).slideBottomFromInsideDeckMm).toBe(0);
    expect(byIdxFromBot(1).slideBottomFromSideBottomMm).toBe(18.5);
    expect(byIdxFromBot(1).slideScrewLineFromSideBottomMm).toBe(55.5);

    // Drawer 2 (2nd from bottom): +224mm (7U)
    expect(byIdxFromBot(2).slideBottomFromInsideDeckMm).toBe(224);
    expect(byIdxFromBot(2).slideBottomFromSideBottomMm).toBe(242.5);
    expect(byIdxFromBot(2).slideScrewLineFromSideBottomMm).toBe(279.5);

    // Drawer 3 (3rd from bottom): +448mm (14U)
    expect(byIdxFromBot(3).slideBottomFromInsideDeckMm).toBe(448);
    expect(byIdxFromBot(3).slideBottomFromSideBottomMm).toBe(466.5);
    expect(byIdxFromBot(3).slideScrewLineFromSideBottomMm).toBe(503.5);

    // Drawer 4 (Top / 4th from bottom): +608mm (19U)
    expect(byIdxFromBot(4).slideBottomFromInsideDeckMm).toBe(608);
    expect(byIdxFromBot(4).slideBottomFromSideBottomMm).toBe(626.5);
    expect(byIdxFromBot(4).slideScrewLineFromSideBottomMm).toBe(663.5);
    expect(byIdxFromBot(4).frontDropBelowBoxBottomMm).toBe(31);
  });
});
