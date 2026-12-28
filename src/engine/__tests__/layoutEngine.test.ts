import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOP_SPECS } from '../../types/specs';
import type { Cabinet, Room, RoomWall } from '../../types/cabinet';
import {
  applyCabinetPatchCollisionFree,
  calculateDragDropX,
  calculateDragDropY,
  calculateWindowDragDrop,
  detectWallCollisions,
  findNearestValidX,
  getCabinetTotalWidthMm,
  optimizeWallRun,
} from '../layoutEngine';
import { buildCabinet } from '../cabinetEngine';
import { analyzeRoomTrimAndEnds } from '../trimAdvisor';

const makeCab = (overrides: Partial<Cabinet>): Cabinet => ({
  id: 'c1',
  roomId: 'r1',
  label: 'C1',
  name: 'Test Cab',
  type: 'base_door',
  width: 600,
  height: 868,
  depth: 610,
  position: { x: 0, y: 0, z: 0, rotationY: 0 },
  wallId: 'wall-1',
  doorConfig: { count: 1 },
  drawerStack: [],
  shelfCount: 1,
  joineryMethod: 'domino',
  ...overrides,
});

describe('3D Cabinet Collision Engine & Wall Filler Optimizer', () => {
  it('detects collision when a wall upper sits inside a tall coffee appliance cabinet', () => {
    const tallCoffee = makeCab({
      id: 'app1',
      label: 'APP1',
      type: 'appliance_cabinet',
      width: 660,
      height: 2148,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
    });
    const wallUpper = makeCab({
      id: 'w1',
      label: 'W1',
      type: 'wall',
      width: 762,
      height: 928,
      depth: 330,
      position: { x: 100, y: 1372, z: 0, rotationY: 0 },
    });

    const collisions = detectWallCollisions([tallCoffee, wallUpper]);
    expect(collisions).toHaveLength(1);
    expect(collisions[0].cabinetALabel).toBe('APP1');
    expect(collisions[0].cabinetBLabel).toBe('W1');
    expect(collisions[0].overlapXMm).toBe(560);
  });

  it('allows a wall upper directly above a standard 868mm base cabinet with zero collision', () => {
    const base = makeCab({
      id: 'b1',
      label: 'B1',
      type: 'base_drawer_bank',
      width: 762,
      height: 868,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
    });
    const upper = makeCab({
      id: 'w1',
      label: 'W1',
      type: 'wall',
      width: 762,
      height: 928,
      depth: 330,
      position: { x: 0, y: 1372, z: 0, rotationY: 0 },
    });

    expect(detectWallCollisions([base, upper])).toHaveLength(0);
  });

  it('blocks moving a wall upper into a tall cabinet and snaps cleanly beside it', () => {
    const tall = makeCab({
      id: 'app1',
      label: 'APP1',
      type: 'appliance_cabinet',
      width: 660,
      height: 2148,
      leftFillerWidth: 38,
      position: { x: 0, y: 0, z: 0, rotationY: 0 }, // occupies 0..698mm
    });
    const upper = makeCab({
      id: 'w1',
      label: 'W1',
      type: 'wall',
      width: 762,
      height: 928,
      depth: 330,
      position: { x: 800, y: 1372, z: 0, rotationY: 0 },
    });

    // Try moving W1 left into APP1 (x = 400) -> blocked & snapped to 698mm!
    const move = findNearestValidX(upper, 400, [tall, upper], 3000);
    expect(move.blocked).toBe(true);
    expect(move.blockedBy).toBe('APP1');
    expect(move.x).toBe(698);
  });

  it('optimizes a wall run with tall appliance + base + upper cabinets with fillers and zero collisions', () => {
    const wall: RoomWall = {
      id: 'wall-1',
      name: 'Coffee & Prep Wall',
      lengthMm: 2600,
      hasLedgestoneBacksplash: true,
    };
    const tall = makeCab({
      id: 'app1',
      label: 'APP1',
      type: 'appliance_cabinet',
      width: 660,
      height: 2148,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
    });
    const base1 = makeCab({
      id: 'b1',
      label: 'B1',
      width: 914,
      height: 868,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
    });
    const base2 = makeCab({
      id: 'b2',
      label: 'B2',
      width: 914,
      height: 868,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
    });
    const upper = makeCab({
      id: 'w1',
      label: 'W1',
      type: 'wall',
      width: 914,
      height: 928,
      depth: 330,
      position: { x: 0, y: 1372, z: 0, rotationY: 0 }, // initially colliding with APP1!
    });

    const opt = optimizeWallRun(wall, [tall, base1, base2, upper], DEFAULT_SHOP_SPECS);
    expect(opt.collisions).toHaveLength(0);

    const optTall = opt.updatedCabinets.find((c) => c.id === 'app1')!;
    const optUpper = opt.updatedCabinets.find((c) => c.id === 'w1')!;
    // APP1 gets 38mm left wall scribe filler => spans 0..698mm
    expect(optTall.leftFillerWidth).toBe(38);
    expect(getCabinetTotalWidthMm(optTall)).toBe(698);
    // W1 is automatically shifted past APP1 so x >= 698mm!
    expect(optUpper.position.x).toBeGreaterThanOrEqual(698);
    // Floor run uses remaining gap as balanced right scribe filler on B2 (2600 - (698 + 914 + 914) = 74mm)
    const optB2 = opt.updatedCabinets.find((c) => c.id === 'b2')!;
    expect(optB2.rightFillerWidth).toBe(74);
    expect(opt.floorUsedMm).toBe(2600);
  });

  it('auto-calculates magnetic flush snaps and skips tall blockers during 3D drag-and-drop', () => {
    const tall = makeCab({
      id: 'app1',
      label: 'APP1',
      type: 'appliance_cabinet',
      width: 660,
      height: 2148,
      position: { x: 1000, y: 0, z: 0, rotationY: 0 }, // spans 1000..1660mm
    });
    const baseRight = makeCab({
      id: 'b2',
      label: 'B2',
      width: 762,
      height: 868,
      position: { x: 1660, y: 0, z: 0, rotationY: 0 }, // spans 1660..2422mm
    });
    const upper = makeCab({
      id: 'w1',
      label: 'W1',
      type: 'wall',
      width: 762,
      height: 928,
      depth: 330,
      position: { x: 0, y: 1372, z: 0, rotationY: 0 },
    });

    // Dragging W1 near right side of tall APP1 (1685mm -> within 45mm of 1660mm) snaps dead-flush to 1660mm!
    const snapRight = calculateDragDropX(upper, 1685, [tall, baseRight, upper], 3600);
    expect(snapRight.mode).toBe('place');
    expect(snapRight.x).toBe(1660);

    // Dragging W1 directly onto tall APP1 (x = 1200) refuses to collide and snaps cleanly outside APP1!
    const avoidTall = calculateDragDropX(upper, 1200, [tall, baseRight, upper], 3600);
    expect(avoidTall.mode).toBe('place');
    expect(avoidTall.x === 1660 || avoidTall.x + 762 <= 1000).toBe(true);
  });

  it('detects a clean Swap when dragging a base cabinet squarely onto a same-tier neighbor', () => {
    const db1 = makeCab({
      id: 'db1',
      label: 'DB1',
      type: 'base_drawer_bank',
      width: 762,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
    });
    const ic1 = makeCab({
      id: 'ic1',
      label: 'IC1',
      type: 'induction_cooktop_base',
      width: 914,
      position: { x: 762, y: 0, z: 0, rotationY: 0 },
    });

    // Drag DB1 so its center lands squarely inside IC1 (762..1676 -> center ~1220 -> x ~ 840)
    const drop = calculateDragDropX(db1, 840, [db1, ic1], 3600);
    expect(drop.mode).toBe('swap');
    expect(drop.swapTargetId).toBe('ic1');
    expect(drop.swapTargetLabel).toBe('IC1');
  });

  it('custom-fits cabinet widths to non-standard walls, centers sink under window, and wraps uppers symmetrically', () => {
    const wall: RoomWall = {
      id: 'wall-win',
      name: 'Sink & Window Wall',
      lengthMm: 3500, // Non-standard wall width!
      hasLedgestoneBacksplash: false,
      windows: [
        {
          id: 'win-1',
          label: 'WIN1',
          name: 'Lakeview Window',
          xMm: 1150, // centered at 1750mm
          widthMm: 1200,
          heightMm: 1200,
          sillElevationMm: 1067,
          casingWidthMm: 89, // outer trim 1061..2439mm
          style: 'casement_pair',
        },
      ],
    };

    const baseL = makeCab({ id: 'bL', label: 'B1', width: 610, position: { x: 0, y: 0, z: 0, rotationY: 0 } });
    const sink = makeCab({ id: 'sb', label: 'SB1', type: 'sink_base', width: 914, position: { x: 700, y: 0, z: 0, rotationY: 0 } });
    const baseR = makeCab({ id: 'bR', label: 'B2', width: 610, position: { x: 1700, y: 0, z: 0, rotationY: 0 } });
    const up1 = makeCab({ id: 'u1', label: 'W1', type: 'wall', width: 610, height: 928, depth: 330, position: { x: 0, y: 1372, z: 0, rotationY: 0 } });
    const up2 = makeCab({ id: 'u2', label: 'W2', type: 'wall', width: 610, height: 928, depth: 330, position: { x: 650, y: 1372, z: 0, rotationY: 0 } });

    const opt = optimizeWallRun(wall, [baseL, sink, baseR, up1, up2], DEFAULT_SHOP_SPECS, {
      minWallScribeMm: 38,
      customFitWidths: true,
    });

    expect(opt.collisions).toHaveLength(0);
    // Floor run fills the entire 3500mm non-standard wall cleanly with 38mm end scribes (no giant gap!)
    expect(opt.floorUsedMm).toBe(3500);
    const optSink = opt.updatedCabinets.find((c) => c.id === 'sb')!;
    const optBaseL = opt.updatedCabinets.find((c) => c.id === 'bL')!;
    const optBaseR = opt.updatedCabinets.find((c) => c.id === 'bR')!;
    // Sink base is dead-centered under the window (center 1750mm -> x = 1293mm)
    expect(Math.abs(optSink.position.x + optSink.width / 2 - 1750)).toBeLessThanOrEqual(1);
    // Left and right custom bases resized symmetrically!
    expect(Math.abs(optBaseL.width - optBaseR.width)).toBeLessThanOrEqual(1);
    expect(optBaseL.width).toBeGreaterThan(1000);

    // Uppers wrapped symmetrically left & right of window casing trim (0..1061 and 2439..3500)
    const optU1 = opt.updatedCabinets.find((c) => c.id === 'u1')!;
    const optU2 = opt.updatedCabinets.find((c) => c.id === 'u2')!;
    expect(optU1.position.x).toBe(0);
    expect(optU1.position.x + getCabinetTotalWidthMm(optU1)).toBe(1061);
    expect(optU2.position.x).toBe(2439);
    expect(optU2.position.x + getCabinetTotalWidthMm(optU2)).toBe(3500);
    expect(Math.abs(optU1.width - optU2.width)).toBeLessThanOrEqual(1);
  });

  it('understands sightline visibility: never recommends full Shaker panels on internal sides or short range-hood step-downs', () => {
    const room: Room = {
      id: 'r-sight',
      projectId: 'p1',
      name: 'Sightline Test Kitchen',
      ceilingHeightMm: 2743,
      layoutPreset: 'single_wall',
      walls: [
        {
          id: 'wall-1',
          name: 'Range Wall',
          lengthMm: 3000,
          hasLedgestoneBacksplash: false,
        },
      ],
      updatedAt: Date.now(),
    };

    const tallLeft = makeCab({
      id: 'tall1',
      label: 'T1',
      name: 'Tall Pantry',
      type: 'tall',
      width: 610,
      height: 2300,
      depth: 610,
      leftFillerWidth: 38,
      position: { x: 0, y: 0, z: 0, rotationY: 0 }, // 0..648
    });
    const upperMid = makeCab({
      id: 'up1',
      label: 'W1',
      name: '36" Upper Next to Tall & Hood',
      type: 'wall',
      width: 762,
      height: 928,
      depth: 330,
      position: { x: 648, y: 1372, z: 0, rotationY: 0 }, // 648..1410 (left touches tall1, right touches shorter hoodUpper!)
    });
    const hoodUpper = makeCab({
      id: 'hood1',
      label: 'W2',
      name: 'Over-Hood Upper',
      type: 'wall',
      width: 762,
      height: 576,
      depth: 330,
      position: { x: 1410, y: 1724, z: 0, rotationY: 0 }, // top flush at 2300, bottom 352mm higher than up1!
    });

    const recs = analyzeRoomTrimAndEnds(room, [tallLeft, upperMid, hoodUpper], DEFAULT_SHOP_SPECS);
    // Left side of upperMid is buried against tallLeft -> MUST NOT recommend an exposed end panel!
    expect(recs.some((r) => r.cabinetId === 'up1' && r.side === 'left' && r.kind === 'exposed_end_panel')).toBe(false);
    // Right side of upperMid steps down beside shorter hoodUpper -> recommends flat finished gable (partial step-down), NEVER a full-height 3/4" Shaker panel!
    const stepRec = recs.find((r) => r.id === 'partial-exposed-up1-right');
    expect(stepRec).toBeDefined();
    expect(stepRec!.reason).toContain('Never use a full-height Shaker end panel');
  });

  it('snaps dragged windows dead-center over sink bases & standard 42" sills, and snaps vent hoods over induction cooktops', () => {
    const wall: RoomWall = {
      id: 'wall-1',
      name: 'Main Wall',
      lengthMm: 3600,
      hasLedgestoneBacksplash: false,
    };
    const sinkBase = makeCab({
      id: 'sb1',
      label: 'SB1',
      name: '36" Sink Base',
      type: 'sink_base',
      width: 914,
      position: { x: 1000, y: 0, z: 0, rotationY: 0 }, // center = 1457mm
    });
    const cookBase = makeCab({
      id: 'ic1',
      label: 'IC1',
      name: '36" Induction Cooktop',
      type: 'induction_cooktop_base',
      width: 914,
      position: { x: 2200, y: 0, z: 0, rotationY: 0 }, // center = 2657mm
    });
    const hood = makeCab({
      id: 'hd1',
      label: 'HD1',
      name: '36" Custom Wood Vent Hood',
      type: 'range_hood',
      width: 914,
      height: 914,
      depth: 533,
      position: { x: 2000, y: 1676, z: 0, rotationY: 0 },
      rangeHoodConfig: { style: 'custom_wood_shaker', finish: 'matching_cabinet', insertCfm: 600 },
    });

    // Drag a 48" (1219mm) window near center of sinkBase (1457 - 609.5 = 847.5mm) and near 42" (1067mm) sill
    const winDrop = calculateWindowDragDrop(
      {
        id: 'w1',
        label: 'WIN1',
        name: 'Sink Window',
        xMm: 400,
        widthMm: 1219,
        heightMm: 1219,
        sillElevationMm: 1000,
        casingWidthMm: 89,
        style: 'casement_pair',
      },
      860,
      1055,
      wall,
      [sinkBase, cookBase],
      2743,
    );
    expect(winDrop.xMm).toBe(848);
    expect(winDrop.sillElevationMm).toBe(1067);
    expect(winDrop.snapReason).toContain('Centered over 36" Sink Base');

    // Drag vent hood near induction cooktop -> snaps dead-center (x = 2200mm)!
    const hoodDrop = calculateDragDropX(hood, 2225, [sinkBase, cookBase], 3600);
    expect(hoodDrop.x).toBe(2200);
    expect(hoodDrop.snapReason).toContain('Centered over 36" Induction Cooktop');

    // Custom wood range hood & 90° L-corner floating shelf emit deterministic shop cut-list parts!
    const hoodBuild = buildCabinet(hood, DEFAULT_SHOP_SPECS);
    expect(hoodBuild.parts.some((p) => p.id.endsWith('-hood-apron'))).toBe(true);
    expect(hoodBuild.parts.some((p) => p.id.endsWith('-hood-chimney'))).toBe(true);

    const cornerShelf = makeCab({
      id: 'fs-corner',
      label: 'FS1',
      name: '90° Corner Floating Shelf',
      type: 'floating_shelf',
      width: 914,
      height: 50,
      depth: 279,
      position: { x: 0, y: 1473, z: 0, rotationY: 0 },
      floatingShelfConfig: {
        construction: 'torsion_box',
        bracketType: 'hidden_steel_rods',
        shelfThicknessMm: 50,
        lightingZone: 'under_back_wash',
        shape: 'l_corner',
        returnLegLengthMm: 610,
        cornerSide: 'right',
      },
    });
    const shelfBuild = buildCabinet(cornerShelf, DEFAULT_SHOP_SPECS);
    expect(shelfBuild.parts.some((p) => p.id.endsWith('-fs-corner-return-skins'))).toBe(true);
    expect(shelfBuild.parts.some((p) => p.id.endsWith('-fs-corner-return-wrap'))).toBe(true);
  });

  it('never triggers Word-style swaps on floating shelves and snaps two shelves seamlessly in a 90° corner', () => {
    const shelfA = makeCab({
      id: 'fs1',
      label: 'FS1',
      name: 'Back Wall Shelf',
      type: 'floating_shelf',
      wallId: 'wall-back',
      width: 914,
      height: 50,
      depth: 254,
      position: { x: 2686, y: 1473, z: 0, rotationY: 0 },
    });
    const shelfStacked = makeCab({
      id: 'fs2',
      label: 'FS2',
      name: 'Upper Stacked Shelf',
      type: 'floating_shelf',
      wallId: 'wall-back',
      width: 914,
      height: 50,
      depth: 254,
      position: { x: 2686, y: 1828, z: 0, rotationY: 0 },
    });

    // Dragging FS2 directly above FS1 MUST stay mode='place' (NEVER swap or reflow!) and align cleanly
    const stackDropX = calculateDragDropX(shelfStacked, 2670, [shelfA], 3600);
    expect(stackDropX.mode).toBe('place');
    expect(stackDropX.x).toBe(2686);

    // Dragging FS2 on adjacent wall snaps dead-level Y to shelfA (1473mm) and butts cleanly to shelfA's 254mm depth!
    const cornerY = calculateDragDropY(shelfStacked, 1485, [], 2743, 0, 914, 32, [shelfA]);
    expect(cornerY.y).toBe(1473);
    expect(cornerY.snapReason).toContain('Level with Back Wall Shelf');

    const cornerX = calculateDragDropX(
      { ...shelfStacked, wallId: 'wall-east', position: { x: 270, y: 1473, z: 0, rotationY: 0 } },
      270,
      [],
      3000,
      45,
      [],
      [{ x: shelfA.depth, label: 'Seamless corner butt to Back Wall Shelf (left)' }],
    );
    expect(cornerX.mode).toBe('place');
    expect(cornerX.x).toBe(254);
    expect(cornerX.snapReason).toContain('Seamless corner butt');
  });

  it('applies hinge/handle filler quick-fixes collision-free (never overlapping APP into REF) and shaves resizable pantry cleanly', () => {
    const wall: RoomWall = {
      id: 'wall-1',
      name: 'Appliance Wall',
      lengthMm: 3000,
      hasLedgestoneBacksplash: false,
    };
    const appCab = makeCab({
      id: 'app1',
      label: 'APP1',
      name: '30" Built-In Coffee & Oven Tower',
      type: 'appliance_cabinet',
      width: 762,
      height: 2134,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 }, // 0..762
    });
    const refCab = makeCab({
      id: 'ref1',
      label: 'REF1',
      name: '36" French-Door Fridge',
      type: 'undercounter_appliance_opening',
      width: 914,
      height: 2134,
      depth: 686,
      position: { x: 762, y: 0, z: 0, rotationY: 0 }, // 762..1676
      undercounterConfig: {
        applianceName: '36" French-Door Fridge',
        applianceCategory: 'refrigerator',
        leftEndPanel: false,
        rightEndPanel: false,
      },
    });
    const pantry = makeCab({
      id: 't1',
      label: 'T1',
      name: 'Tall Pantry',
      type: 'tall',
      width: 1286,
      height: 2134,
      depth: 610,
      rightFillerWidth: 38,
      position: { x: 1676, y: 0, z: 0, rotationY: 0 }, // 1676..3000 (exact wall length!)
    });

    // Apply +38mm left wall hinge filler on APP1 -> MUST shift REF1 & trim T1 by 38mm with ZERO collisions!
    const solved = applyCabinetPatchCollisionFree(
      wall,
      [appCab, refCab, pantry],
      'app1',
      { leftFillerWidth: 38, leftEndTreatment: 'raw' },
    );

    const nextApp = solved.updatedCabinets.find((c) => c.id === 'app1')!;
    const nextRef = solved.updatedCabinets.find((c) => c.id === 'ref1')!;
    const nextT1 = solved.updatedCabinets.find((c) => c.id === 't1')!;

    expect(nextApp.leftFillerWidth).toBe(38);
    expect(nextApp.position.x).toBe(0);
    expect(nextRef.position.x).toBe(800); // shifted 38mm clear of APP1!
    expect(nextRef.width).toBe(914); // fixed-width fridge NEVER shrunk!
    expect(nextT1.position.x).toBe(1714);
    expect(nextT1.width).toBe(1248); // 1286 - 38mm shaved cleanly off resizable pantry!
    expect(nextT1.position.x + getCabinetTotalWidthMm(nextT1)).toBe(3000);
    expect(detectWallCollisions([nextApp, nextRef, nextT1])).toHaveLength(0);
  });

  it('keeps over-fridge bridges, range hoods, floating shelves & stacked transoms sensible during Optimize Wall', () => {
    const wall: RoomWall = {
      id: 'wall-1',
      name: 'Main Wall',
      lengthMm: 3600,
      hasLedgestoneBacksplash: false,
    };

    const fridge = makeCab({
      id: 'ref1',
      label: 'REF1',
      name: '36" Fridge',
      type: 'undercounter_appliance_opening',
      width: 914,
      height: 1830,
      depth: 686,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      undercounterConfig: {
        applianceName: '36" Fridge',
        applianceCategory: 'refrigerator',
        leftEndPanel: false,
        rightEndPanel: false,
      },
    });
    const overFridge = makeCab({
      id: 'w-ref',
      label: 'WREF',
      name: 'Over-Fridge Cabinet',
      type: 'wall',
      width: 914,
      height: 457,
      depth: 610,
      position: { x: 0, y: 1830, z: 0, rotationY: 0 },
    });
    const baseL = makeCab({
      id: 'b1',
      label: 'B1',
      name: 'Base Left',
      type: 'base_door',
      width: 610,
      position: { x: 990, y: 0, z: 0, rotationY: 0 },
    });
    const cooktop = makeCab({
      id: 'ic1',
      label: 'IC1',
      name: '36" Induction Cooktop',
      type: 'induction_cooktop_base',
      width: 914,
      position: { x: 1600, y: 0, z: 0, rotationY: 0 },
    });
    const baseR = makeCab({
      id: 'b2',
      label: 'B2',
      name: 'Base Right',
      type: 'base_door',
      width: 610,
      position: { x: 2514, y: 0, z: 0, rotationY: 0 },
    });
    const hood = makeCab({
      id: 'hd1',
      label: 'HD1',
      name: '36" Vent Hood',
      type: 'range_hood',
      width: 914,
      height: 914,
      depth: 533,
      position: { x: 1550, y: 1676, z: 0, rotationY: 0 },
    });
    const upperL = makeCab({
      id: 'w1',
      label: 'W1',
      name: 'Left Upper',
      type: 'wall',
      width: 610,
      height: 928,
      depth: 330,
      position: { x: 1000, y: 1372, z: 0, rotationY: 0 },
    });
    const upperR = makeCab({
      id: 'w2',
      label: 'W2',
      name: 'Right Upper',
      type: 'wall',
      width: 610,
      height: 928,
      depth: 330,
      position: { x: 2600, y: 1372, z: 0, rotationY: 0 },
    });
    const shelf = makeCab({
      id: 'fs1',
      label: 'FS1',
      name: 'Accent Shelf',
      type: 'floating_shelf',
      width: 600,
      height: 50,
      depth: 254,
      position: { x: 2800, y: 1180, z: 0, rotationY: 0 },
    });

    const opt = optimizeWallRun(
      wall,
      [fridge, overFridge, baseL, cooktop, baseR, hood, upperL, upperR, shelf],
      DEFAULT_SHOP_SPECS,
      { customFitWidths: true, minWallScribeMm: 38 },
    );

    expect(opt.collisions).toHaveLength(0);

    const optRef = opt.updatedCabinets.find((c) => c.id === 'ref1')!;
    const optOverRef = opt.updatedCabinets.find((c) => c.id === 'w-ref')!;
    const optCook = opt.updatedCabinets.find((c) => c.id === 'ic1')!;
    const optHood = opt.updatedCabinets.find((c) => c.id === 'hd1')!;
    const optShelf = opt.updatedCabinets.find((c) => c.id === 'fs1')!;
    const optU1 = opt.updatedCabinets.find((c) => c.id === 'w1')!;
    const optU2 = opt.updatedCabinets.find((c) => c.id === 'w2')!;

    // Fridge got its 76mm (3") wall hinge clearance automatically!
    expect(optRef.leftFillerWidth).toBe(76);
    // Over-fridge cabinet stayed dead-flush above the fridge box (NOT shoved sideways!)
    expect(optOverRef.position.x).toBe(optRef.position.x + (optRef.leftFillerWidth ?? 0));
    expect(optOverRef.width).toBe(optRef.width);
    // Range hood stayed centered directly over the induction cooktop (NEVER resized!)
    expect(optHood.width).toBe(914);
    expect(
      Math.abs(
        optHood.position.x + optHood.width / 2 - (optCook.position.x + optCook.width / 2),
      ),
    ).toBeLessThanOrEqual(1);
    // Floating shelf width untouched!
    expect(optShelf.width).toBe(600);
    // Flanking uppers sit cleanly left & right of hood with sensible frameless widths (<= 1067mm)
    expect(optU1.width).toBeLessThanOrEqual(1067);
    expect(optU2.width).toBeLessThanOrEqual(1067);
  });
});
