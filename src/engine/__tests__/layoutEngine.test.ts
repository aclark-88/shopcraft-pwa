import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOP_SPECS } from '../../types/specs';
import type { Cabinet, RoomWall } from '../../types/cabinet';
import {
  calculateDragDropX,
  detectWallCollisions,
  findNearestValidX,
  getCabinetTotalWidthMm,
  optimizeWallRun,
} from '../layoutEngine';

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
});
