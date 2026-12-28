import type { Cabinet, Room, RoomWall } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { formatDimension, roundMm } from '../utils/units';
import {
  getCabinetFootprintDepthMm,
  getCabinetLocalBox,
  getCabinetTotalWidthMm,
  getNormalizedRotationDeg,
  isElevatedWallUnit,
  isIslandWall,
} from './layoutEngine';
import type { TrimRecommendation } from './trimAdvisor';

/**
 * World-space 2D floor-plan rectangle (in mm, matching Viewer3DTab's wall placement coordinates):
 * - Back Wall (Wall 0): runs along +X from (0, 0) to (L0, 0), cabinets protrude into +Z
 * - Right Return Wall (l_shape_right / u_shape Wall 1): runs along +Z from (L0, 0) to (L0, L1), cabinets protrude into -X
 * - Left Return Wall (l_shape_left Wall 1 / u_shape Wall 2): runs along -Z from (0, L2) to (0, 0), cabinets protrude into +X
 * - Galley Opposite Wall: runs along -X at Z = 610 + 1219 + 610, cabinets protrude into -Z
 * - Center Island: parallel to Back Wall at Z = 610 + aisleMm, cabinets protrude into +Z (or open into -Z when rotated 180°)
 */
export interface WorldRect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WorldUnitEnvelope {
  cab: Cabinet;
  wall: RoomWall;
  isIsland: boolean;
  friendlyName: string;
  /** Closed cabinet/appliance footprint in world (X, Z) mm */
  closedRect: WorldRect2D;
  /** Outward-facing unit normal in world (X, Z) — the direction doors/drawers open! */
  openDirX: number;
  openDirZ: number;
  /** How far forward (mm) this unit extends when opened (drawer pull-out, dishwasher drop-down, oven door, fridge door) */
  openProjectionMm: number;
  /** World rectangle swept when the door/drawer/appliance is opened */
  openSweepRect: WorldRect2D | null;
  /** Extra lateral swing width (mm) past the cabinet sides when a wide fridge/door opens >90° */
  lateralSwingClearanceMm: number;
  /** Human-readable opening action (e.g. "22\" extended drawer", "25\" open dishwasher door", "fridge door swing") */
  openActionLabel: string;
  /** Semantic category for workflow & clearance checks */
  role:
    | 'refrigerator'
    | 'wall_oven'
    | 'range'
    | 'dishwasher'
    | 'drawer_or_pullout'
    | 'sink'
    | 'cooktop'
    | 'door_cabinet'
    | 'other';
  /** Handle/door forward projection even when closed (mm) */
  closedHandleProjectionMm: number;
}

interface SimpleWallFrame {
  wall: RoomWall;
  isIsland: boolean;
  originXMm: number;
  originZMm: number;
  rotationY: number; // radians, matching Three.js Y-rotation in Viewer3DTab
}

function buildRoomWallFrames(room: Room): SimpleWallFrame[] {
  const perimeter = room.walls.filter((w) => !isIslandWall(w));
  const islands = room.walls.filter((w) => isIslandWall(w));
  const layout =
    room.layoutPreset ??
    (perimeter.length >= 3
      ? 'u_shape'
      : perimeter.length === 2
        ? 'l_shape_right'
        : 'single_wall');

  const frames: SimpleWallFrame[] = [];
  const backLen = perimeter[0]?.lengthMm ?? 3600;

  perimeter.forEach((w, idx) => {
    if (idx === 0) {
      frames.push({ wall: w, isIsland: false, originXMm: 0, originZMm: 0, rotationY: 0 });
    } else if (idx === 1) {
      if (layout === 'l_shape_left') {
        frames.push({
          wall: w,
          isIsland: false,
          originXMm: 0,
          originZMm: w.lengthMm,
          rotationY: Math.PI / 2,
        });
      } else if (layout === 'galley') {
        frames.push({
          wall: w,
          isIsland: false,
          originXMm: backLen,
          originZMm: 610 + 1219 + 610,
          rotationY: Math.PI,
        });
      } else {
        // Right return wall (l_shape_right / u_shape)
        frames.push({
          wall: w,
          isIsland: false,
          originXMm: backLen,
          originZMm: 0,
          rotationY: -Math.PI / 2,
        });
      }
    } else if (idx === 2) {
      // U-shape left return wall
      frames.push({
        wall: w,
        isIsland: false,
        originXMm: 0,
        originZMm: w.lengthMm,
        rotationY: Math.PI / 2,
      });
    } else {
      frames.push({
        wall: w,
        isIsland: false,
        originXMm: backLen,
        originZMm: 2600,
        rotationY: Math.PI,
      });
    }
  });

  islands.forEach((w, iIdx) => {
    const aisleMm = Math.max(762, Math.min(2438, w.islandAisleMm ?? 1067));
    frames.push({
      wall: w,
      isIsland: true,
      originXMm: 0,
      originZMm: 610 + aisleMm + iIdx * 1100,
      rotationY: 0,
    });
  });

  return frames;
}

function localToWorldXZ(frame: SimpleWallFrame, lx: number, lz: number): { x: number; z: number } {
  // Matches Three.js right-handed rotationY: x' = x*cos(r) + z*sin(r), z' = -x*sin(r) + z*cos(r)
  const cos = Math.cos(frame.rotationY);
  const sin = Math.sin(frame.rotationY);
  return {
    x: roundMm(frame.originXMm + lx * cos + lz * sin),
    z: roundMm(frame.originZMm - lx * sin + lz * cos),
  };
}

function rectFromLocalBox(
  frame: SimpleWallFrame,
  minLX: number,
  maxLX: number,
  minLZ: number,
  maxLZ: number,
): WorldRect2D {
  const pts = [
    localToWorldXZ(frame, minLX, minLZ),
    localToWorldXZ(frame, maxLX, minLZ),
    localToWorldXZ(frame, minLX, maxLZ),
    localToWorldXZ(frame, maxLX, maxLZ),
  ];
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    maxX: Math.max(...pts.map((p) => p.x)),
    minZ: Math.min(...pts.map((p) => p.z)),
    maxZ: Math.max(...pts.map((p) => p.z)),
  };
}

function rectsOverlap(a: WorldRect2D, b: WorldRect2D, padMm = 0): boolean {
  return (
    a.minX < b.maxX + padMm &&
    a.maxX > b.minX - padMm &&
    a.minZ < b.maxZ + padMm &&
    a.maxZ > b.minZ - padMm
  );
}

function rectDistanceMm(a: WorldRect2D, b: WorldRect2D): number {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dz = Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ);
  return roundMm(Math.hypot(dx, dz));
}

function classifyUnitOpening(cab: Cabinet): {
  role: WorldUnitEnvelope['role'];
  openProjectionMm: number;
  lateralSwingClearanceMm: number;
  openActionLabel: string;
  closedHandleProjectionMm: number;
} {
  const lower = `${cab.name} ${cab.notes ?? ''} ${cab.undercounterConfig?.applianceName ?? ''} ${cab.applianceConfig?.applianceName ?? ''}`.toLowerCase();

  if (cab.type === 'undercounter_appliance_opening') {
    const cat = cab.undercounterConfig?.applianceCategory;
    if (cat === 'refrigerator' || lower.includes('fridge') || lower.includes('refrigerator')) {
      const isSingleDoor = cab.undercounterConfig?.panelLayout === 'single' || cab.width <= 762;
      const doorSwing = isSingleDoor ? roundMm(Math.min(820, cab.width + 45)) : roundMm(cab.width / 2 + 65);
      return {
        role: 'refrigerator',
        openProjectionMm: doorSwing,
        lateralSwingClearanceMm: cab.undercounterConfig?.panelReady ? 76 : 95,
        openActionLabel: isSingleDoor ? `wide single fridge door (${Math.round(doorSwing / 25.4)}")` : `French-door fridge swing (${Math.round(doorSwing / 25.4)}")`,
        closedHandleProjectionMm: cab.undercounterConfig?.panelReady ? 45 : 95,
      };
    }
    if (cat === 'dishwasher' || lower.includes('dishwasher')) {
      return {
        role: 'dishwasher',
        openProjectionMm: 635, // 25" drop-down dishwasher door!
        lateralSwingClearanceMm: 18,
        openActionLabel: '25" drop-down dishwasher door',
        closedHandleProjectionMm: cab.undercounterConfig?.panelReady ? 36 : 62,
      };
    }
    if (cat === 'range' || lower.includes('range') || lower.includes('stove')) {
      return {
        role: 'range',
        openProjectionMm: 540, // ~21" hot drop-down oven door!
        lateralSwingClearanceMm: 38,
        openActionLabel: '21" hot range oven door',
        closedHandleProjectionMm: 82,
      };
    }
  }

  if (cab.type === 'appliance_cabinet') {
    const cat = cab.applianceConfig?.applianceCategory;
    if (cat === 'microwave_drawer' || lower.includes('microwave')) {
      return {
        role: 'drawer_or_pullout',
        openProjectionMm: 500, // ~20" extended microwave drawer + bottom Blum pot drawer!
        lateralSwingClearanceMm: 24,
        openActionLabel: '20" extended microwave / bottom drawer',
        closedHandleProjectionMm: 45,
      };
    }
    const isOven = cat === 'wall_oven' || lower.includes('oven');
    if (isOven) {
      return {
        role: 'wall_oven',
        openProjectionMm: 540, // 21" hot wall-oven drop-down door!
        lateralSwingClearanceMm: 38,
        openActionLabel: '21" hot wall-oven door',
        closedHandleProjectionMm: 76,
      };
    }
  }

  if (cab.type === 'sink_base') {
    return {
      role: 'sink',
      openProjectionMm: cab.doorConfig.count > 0 ? roundMm(cab.width / Math.max(1, cab.doorConfig.count)) : 0,
      lateralSwingClearanceMm: 20,
      openActionLabel: 'sink base doors',
      closedHandleProjectionMm: 36,
    };
  }

  if (cab.type === 'induction_cooktop_base') {
    return {
      role: 'cooktop',
      openProjectionMm: cab.drawerStack.some((d) => d.slotType === 'drawer') ? 550 : 420,
      lateralSwingClearanceMm: 24,
      openActionLabel: '22" extended cookware drawer',
      closedHandleProjectionMm: 38,
    };
  }

  const hasDrawers =
    cab.type !== 'tall' &&
    (cab.drawerStack.some((d) => d.slotType === 'drawer') ||
      /trash|pull[\s-]?out|recycle|garbage|spice/.test(lower));
  if (hasDrawers) {
    // Full-extension Blum 21" (533mm) slide extends ~555mm (22") from front face!
    const slideExt = Math.min(560, Math.max(380, cab.depth - 50));
    return {
      role: 'drawer_or_pullout',
      openProjectionMm: slideExt,
      lateralSwingClearanceMm: 20,
      openActionLabel: /trash|recycle|garbage/.test(lower)
        ? `${Math.round(slideExt / 25.4)}" extended trash pull-out`
        : `${Math.round(slideExt / 25.4)}" extended drawer`,
      closedHandleProjectionMm: 38,
    };
  }

  if (cab.doorConfig.count > 0) {
    const leafW = roundMm(cab.width / cab.doorConfig.count);
    return {
      role: 'door_cabinet',
      openProjectionMm: leafW,
      lateralSwingClearanceMm: 25,
      openActionLabel: `${Math.round(leafW / 25.4)}" door swing`,
      closedHandleProjectionMm: 36,
    };
  }

  return {
    role: 'other',
    openProjectionMm: 0,
    lateralSwingClearanceMm: 0,
    openActionLabel: '',
    closedHandleProjectionMm: 0,
  };
}

/**
 * Builds world-space 2D closed footprints & dynamic open/extended sweep envelopes
 * for every floor/tall cabinet and appliance in the room.
 */
export function computeRoomWorldEnvelopes(
  room: Room,
  cabinets: Cabinet[],
): WorldUnitEnvelope[] {
  const frames = buildRoomWallFrames(room);
  const frameByWallId = new Map(frames.map((f) => [f.wall.id, f]));
  const envelopes: WorldUnitEnvelope[] = [];

  for (const cab of cabinets) {
    if (isElevatedWallUnit(cab)) continue;
    const wallId = cab.wallId ?? room.walls[0]?.id;
    const frame = wallId ? frameByWallId.get(wallId) : undefined;
    if (!frame) continue;

    const minLX = roundMm(cab.position?.x ?? 0);
    const maxLX = roundMm(minLX + getCabinetTotalWidthMm(cab));
    const depthZ = getCabinetFootprintDepthMm(cab);
    const rotDeg = frame.isIsland ? getNormalizedRotationDeg(cab) : 0;

    // Local opening direction vector before wall rotation:
    // 0° -> (0, +1), 180° -> (0, -1), 90° -> (+1, 0), 270° -> (-1, 0)
    const localDir =
      rotDeg === 180
        ? { x: 0, z: -1 }
        : rotDeg === 90
          ? { x: 1, z: 0 }
          : rotDeg === 270
            ? { x: -1, z: 0 }
            : { x: 0, z: 1 };

    const cos = Math.cos(frame.rotationY);
    const sin = Math.sin(frame.rotationY);
    const openDirX = Math.round((localDir.x * cos + localDir.z * sin) * 100) / 100;
    const openDirZ = Math.round((-localDir.x * sin + localDir.z * cos) * 100) / 100;

    const closedRect = rectFromLocalBox(frame, minLX, maxLX, 0, depthZ);
    const info = classifyUnitOpening(cab);

    // Compute dynamic open sweep box in local coordinates (inset slightly by fillers so it tracks the real drawer/door face!)
    let openSweepRect: WorldRect2D | null = null;
    if (info.openProjectionMm > 0) {
      const leftF = cab.leftFillerWidth ?? 0;
      const rightF = cab.rightFillerWidth ?? 0;
      if (rotDeg === 0) {
        openSweepRect = rectFromLocalBox(
          frame,
          minLX + leftF,
          maxLX - rightF,
          depthZ,
          depthZ + info.openProjectionMm,
        );
      } else if (rotDeg === 180) {
        openSweepRect = rectFromLocalBox(
          frame,
          minLX + rightF,
          maxLX - leftF,
          -info.openProjectionMm,
          0,
        );
      } else if (rotDeg === 90) {
        openSweepRect = rectFromLocalBox(
          frame,
          maxLX,
          maxLX + info.openProjectionMm,
          0,
          depthZ,
        );
      } else {
        openSweepRect = rectFromLocalBox(
          frame,
          minLX - info.openProjectionMm,
          minLX,
          0,
          depthZ,
        );
      }
    }

    envelopes.push({
      cab,
      wall: frame.wall,
      isIsland: frame.isIsland,
      friendlyName: cab.name || cab.label,
      closedRect,
      openDirX,
      openDirZ,
      openProjectionMm: info.openProjectionMm,
      openSweepRect,
      lateralSwingClearanceMm: info.lateralSwingClearanceMm,
      openActionLabel: info.openActionLabel,
      role: info.role,
      closedHandleProjectionMm: info.closedHandleProjectionMm,
    });
  }

  return envelopes;
}

/**
 * Dynamic Kitchen Clearance & Workflow Simulation:
 * Tests EVERY cabinet & appliance when its doors, drawers, and pull-outs are ACTUALLY OPENED/EXTENDED:
 * 1. Fridge Door Panel Opening Into Adjacent Deep Appliances (Double Wall Oven / Range / Coffee Tower) on the same wall
 * 2. Extended Drawer / Trash Pull-Out / Dishwasher / Fridge Sweeping Into Perpendicular Units or Handles in 3D World Space
 * 3. Cross-Aisle Opposing Collisions (Island Drawers vs. Open Oven / Dishwasher / Fridge across the alleyway!)
 * 4. Island Cabinets Accidentally Facing the Bar-Stool Seating Overhang Side (drawers hit stools!)
 * 5. Dishwasher Blocking Perpendicular Corner Drawers / Trash Pull-Out When Open for Unloading
 * 6. Oven / Fridge Workflow Landing-Zone Check (nowhere within 48" to set a hot roasting pan or groceries)
 */
export function analyzeDynamicClearancesAndWorkflow(
  room: Room,
  cabinets: Cabinet[],
  specs: ShopSpecs,
): TrimRecommendation[] {
  const recs: TrimRecommendation[] = [];
  const u = specs.unit;
  const envelopes = computeRoomWorldEnvelopes(room, cabinets);
  if (envelopes.length === 0) return recs;

  const seenPairs = new Set<string>();
  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  // 1. SAME-WALL FRIDGE DOOR PANEL OPENING INTO ADJACENT DEEP APPLIANCE (Double Oven / Pro Range / Appliance Tower)
  for (const wall of room.walls) {
    if (isIslandWall(wall)) continue;
    const onWall = envelopes
      .filter((e) => e.wall.id === wall.id)
      .sort((a, b) => (a.cab.position?.x ?? 0) - (b.cab.position?.x ?? 0));

    for (let i = 0; i < onWall.length - 1; i++) {
      const left = onWall[i];
      const right = onWall[i + 1];
      const boxL = getCabinetLocalBox(left.cab);
      const boxR = getCabinetLocalBox(right.cab);
      const gapBetweenCabs = roundMm(boxR.minX - boxL.maxX);
      const combinedFillerBetween =
        (left.cab.rightFillerWidth ?? 0) + (right.cab.leftFillerWidth ?? 0) + Math.max(0, gapBetweenCabs);

      // Fridge directly next to Wall Oven / Pro Range / Deep Appliance Tower!
      const fridgeEnv =
        left.role === 'refrigerator'
          ? left
          : right.role === 'refrigerator'
            ? right
            : null;
      const otherEnv = fridgeEnv === left ? right : fridgeEnv === right ? left : null;

      if (
        fridgeEnv &&
        otherEnv &&
        (otherEnv.role === 'wall_oven' ||
          otherEnv.role === 'range' ||
          otherEnv.cab.type === 'appliance_cabinet') &&
        combinedFillerBetween < 50
      ) {
        const fridgeSide: 'left' | 'right' = fridgeEnv === left ? 'right' : 'left';
        const reqMm = otherEnv.closedHandleProjectionMm >= 70 ? 76 : 50;
        recs.push({
          id: `fridge-adjacent-app-${fridgeEnv.cab.id}-${otherEnv.cab.id}`,
          severity: 'action',
          kind: 'appliance_clearance',
          wallId: wall.id,
          wallName: wall.name,
          cabinetId: fridgeEnv.cab.id,
          cabinetLabel: fridgeEnv.cab.label,
          cabinetName: fridgeEnv.friendlyName,
          locationHint: `Between ${fridgeEnv.friendlyName} & ${otherEnv.friendlyName}`,
          side: fridgeSide,
          title: `${fridgeEnv.friendlyName} door will bang into ${otherEnv.friendlyName} handle`,
          reason: `When ${fridgeEnv.friendlyName}'s door swings past 90° (needed to pull out crisper drawers), its outer door/panel edge kicks laterally and slams into ${otherEnv.friendlyName}'s proud ${formatDimension(otherEnv.closedHandleProjectionMm, u, 1)} handle/trim. Putting a fridge directly beside an oven also adds heat load.`,
          recommendation: `Insert a ${formatDimension(reqMm, u, 0)} spacer/filler strip (or a 12"+ narrow pantry/spice pull-out) between ${fridgeEnv.friendlyName} and ${otherEnv.friendlyName} so the fridge door opens past 90° cleanly.`,
          preview3D: {
            cabinetId: fridgeEnv.cab.id,
            wallId: wall.id,
            side: fridgeSide,
            visualKind: 'handle_clearance',
            previewWidthMm: reqMm,
            changeSummary: `Adds ${formatDimension(reqMm, u, 0)} clearance spacer between ${fridgeEnv.friendlyName} & ${otherEnv.friendlyName}`,
          },
          quickFixes: [
            {
              label: `+ ${reqMm >= 70 ? '3"' : '2"'} Door-Swing Spacer`,
              patch:
                fridgeSide === 'right'
                  ? { rightFillerWidth: reqMm }
                  : { leftFillerWidth: reqMm },
            },
          ],
        });
      }
    }
  }

  // 2. TRUE WORLD-SPACE EXTENDED SWEEP COLLISIONS (Cross-Wall 90° Corners AND Cross-Aisle Island vs. Perimeter!)
  for (let i = 0; i < envelopes.length; i++) {
    const a = envelopes[i];
    if (!a.openSweepRect) continue;

    for (let j = 0; j < envelopes.length; j++) {
      if (i === j) continue;
      const b = envelopes[j];
      if (a.wall.id === b.wall.id) continue; // Same-wall checks handled separately

      // 2A. Does A's EXTENDED drawer / open door / open dishwasher physically hit B's CLOSED cabinet or proud handle?!
      const bClosedWithHandle: WorldRect2D = {
        minX: b.closedRect.minX - (b.openDirX < -0.5 ? b.closedHandleProjectionMm : 0),
        maxX: b.closedRect.maxX + (b.openDirX > 0.5 ? b.closedHandleProjectionMm : 0),
        minZ: b.closedRect.minZ - (b.openDirZ < -0.5 ? b.closedHandleProjectionMm : 0),
        maxZ: b.closedRect.maxZ + (b.openDirZ > 0.5 ? b.closedHandleProjectionMm : 0),
      };

      const hitsClosedBody = rectsOverlap(a.openSweepRect, bClosedWithHandle, -8);
      if (hitsClosedBody) {
        const key = `hit-closed-${a.cab.id}-${b.cab.id}`;
        if (!seenPairs.has(key)) {
          seenPairs.add(key);
          const isCrossAisle = a.isIsland !== b.isIsland;
          recs.push({
            id: `workflow-sweep-hit-${a.cab.id}-${b.cab.id}`,
            severity: 'action',
            kind: isCrossAisle ? 'layout_gotcha' : 'handle_clearance',
            wallId: a.wall.id,
            wallName: a.wall.name,
            cabinetId: a.cab.id,
            cabinetLabel: a.cab.label,
            cabinetName: a.friendlyName,
            locationHint: isCrossAisle
              ? `Aisle Clash · ${a.wall.name} ↔ ${b.wall.name}`
              : `Extended Path · ${a.wall.name} → ${b.friendlyName}`,
            title: isCrossAisle
              ? `${a.friendlyName} (${a.openActionLabel}) hits ${b.friendlyName} across the aisle`
              : `${a.friendlyName}'s ${a.openActionLabel} collides with ${b.friendlyName}`,
            reason: isCrossAisle
              ? `When ${a.friendlyName} is opened (${formatDimension(a.openProjectionMm, u, 0)} extension), it physically bangs into ${b.friendlyName} across the walkway.`
              : `When you pull out ${a.friendlyName}'s ${a.openActionLabel} (${formatDimension(a.openProjectionMm, u, 0)} forward), its path runs straight into ${b.friendlyName}'s front/handle.`,
            recommendation: isCrossAisle
              ? `Widen the island alleyway to at least 42"–48" (${formatDimension(1067, u, 0)}–${formatDimension(1219, u, 0)}) in Room & Island Studio so ${a.friendlyName} opens with room to stand.`
              : `Add a 3"–4" corner filler strip or shift ${a.friendlyName} clear of ${b.friendlyName}'s front projection.`,
          });
        }
        continue;
      }

      // 2B. TWO ACTIVE UNITS OPEN AT THE SAME TIME COLLIDING IN THE AISLE OR 90° WORK ZONE!
      //     (e.g., Open Dishwasher blocking a perpendicular corner Trash Pull-Out / Drawer,
      //      OR Open Oven/Fridge/Dishwasher clashing with an Island Drawer directly across the aisle!)
      if (i < j && b.openSweepRect && rectsOverlap(a.openSweepRect, b.openSweepRect, -15)) {
        const isOppositeAisle =
          a.openDirX * b.openDirX + a.openDirZ * b.openDirZ < -0.5;
        const isPerpendicularCorner =
          Math.abs(a.openDirX * b.openDirX + a.openDirZ * b.openDirZ) < 0.25;

        const highImpactRole = (r: WorldUnitEnvelope['role']) =>
          r === 'dishwasher' || r === 'refrigerator' || r === 'wall_oven' || r === 'range';

        const key = pairKey(a.cab.id, b.cab.id);
        if (seenPairs.has(key)) continue;

        if (isOppositeAisle && (highImpactRole(a.role) || highImpactRole(b.role) || (a.role === 'drawer_or_pullout' && b.role === 'drawer_or_pullout'))) {
          seenPairs.add(key);
          const aisleGapMm = rectDistanceMm(a.closedRect, b.closedRect);
          const minIdealAisle = highImpactRole(a.role) && highImpactRole(b.role) ? 1219 : 1143;
          if (aisleGapMm < minIdealAisle) {
            recs.push({
              id: `aisle-open-clash-${a.cab.id}-${b.cab.id}`,
              severity: aisleGapMm < 1016 ? 'action' : 'recommended',
              kind: 'layout_gotcha',
              wallId: a.isIsland ? a.wall.id : b.wall.id,
              wallName: a.isIsland ? a.wall.name : b.wall.name,
              cabinetId: a.cab.id,
              cabinetLabel: a.cab.label,
              cabinetName: a.friendlyName,
              locationHint: `Workflow Aisle (${formatDimension(aisleGapMm, u, 0)}) · ${a.friendlyName} ↔ ${b.friendlyName}`,
              title: `Tight aisle: ${a.friendlyName} & ${b.friendlyName} collide when open`,
              reason: `Your ${formatDimension(aisleGapMm, u, 0)} aisle is tighter than ${a.friendlyName}'s ${a.openActionLabel} (${formatDimension(a.openProjectionMm, u, 0)}) + ${b.friendlyName}'s ${b.openActionLabel} (${formatDimension(b.openProjectionMm, u, 0)}). Opening both—or standing in front of one while the other is open—causes collisions and traps the cook.`,
              recommendation: `Widen the island alleyway to at least ${formatDimension(minIdealAisle, u, 0)} (45"–48" NKBA 2-cook / opposing-appliance standard) or offset ${a.friendlyName} and ${b.friendlyName} so they aren't directly opposite each other.`,
            });
          }
        } else if (
          isPerpendicularCorner &&
          (a.role === 'dishwasher' || b.role === 'dishwasher' || a.role === 'wall_oven' || b.role === 'wall_oven' || a.role === 'refrigerator' || b.role === 'refrigerator') &&
          (a.role === 'drawer_or_pullout' || b.role === 'drawer_or_pullout' || (highImpactRole(a.role) && highImpactRole(b.role)))
        ) {
          seenPairs.add(key);
          const appUnit = highImpactRole(a.role) ? a : b;
          const otherUnit = appUnit === a ? b : a;
          recs.push({
            id: `corner-workflow-block-${appUnit.cab.id}-${otherUnit.cab.id}`,
            severity: 'recommended',
            kind: 'layout_gotcha',
            wallId: appUnit.wall.id,
            wallName: appUnit.wall.name,
            cabinetId: appUnit.cab.id,
            cabinetLabel: appUnit.cab.label,
            cabinetName: appUnit.friendlyName,
            locationHint: `90° Corner Workflow · ${appUnit.friendlyName} & ${otherUnit.friendlyName}`,
            title: `Workflow pinch: open ${appUnit.friendlyName} blocks ${otherUnit.friendlyName}`,
            reason: `When ${appUnit.friendlyName}'s ${appUnit.openActionLabel} is open, it swings directly across the front of ${otherUnit.friendlyName} (${otherUnit.openActionLabel}) at the 90° corner — you won't be able to unload or pull out ${otherUnit.friendlyName} at the same time.`,
            recommendation:
              appUnit.role === 'dishwasher'
                ? `If possible, swap ${appUnit.friendlyName} to the opposite side of the sink (away from the 90° corner) so unloading dishes doesn't block ${otherUnit.friendlyName}.`
                : `Keep high-traffic drawers/trash pull-outs at least 24" clear of ${appUnit.friendlyName}'s open door swing.`,
          });
        }
      }
    }
  }

  // 3. ISLAND ORIENTATION CHECK: Catch island drawers/doors facing the 12" Bar-Stool Seating Overhang!
  for (const wall of room.walls) {
    if (!isIslandWall(wall)) continue;
    const overhang = wall.islandDesign?.seatingOverhangMm ?? 305;
    if (overhang < 180) continue;
    const islandEnvs = envelopes.filter((e) => e.wall.id === wall.id);
    if (islandEnvs.length < 2) continue;

    // Majority orientation defines the kitchen work side vs seating side
    const facingKitchenCount = islandEnvs.filter(
      (e) => getNormalizedRotationDeg(e.cab) === 180,
    ).length;
    if (facingKitchenCount === 0 || facingKitchenCount === islandEnvs.length) continue;

    const majorityRot = facingKitchenCount >= islandEnvs.length / 2 ? 180 : 0;
    for (const env of islandEnvs) {
      const rot = getNormalizedRotationDeg(env.cab);
      if (rot === 90 || rot === 270) continue;
      if (rot !== majorityRot && (env.role === 'drawer_or_pullout' || env.role === 'dishwasher' || env.role === 'door_cabinet')) {
        recs.push({
          id: `island-wrong-side-${env.cab.id}`,
          severity: 'action',
          kind: 'layout_gotcha',
          wallId: wall.id,
          wallName: wall.name,
          cabinetId: env.cab.id,
          cabinetLabel: env.cab.label,
          cabinetName: env.friendlyName,
          locationHint: `${wall.name} · Facing Bar Stools`,
          title: `${env.friendlyName} opens into the ${formatDimension(overhang, u, 0)} bar-stool overhang`,
          reason: `${env.friendlyName} is rotated ${rot}° while the rest of ${wall.name} faces ${majorityRot}° — pulling out its ${env.openActionLabel || 'doors'} hits the seated overhang & bar stools.`,
          recommendation: `Flip ${env.friendlyName} to ${majorityRot}° so it opens cleanly into the kitchen work aisle.`,
          quickFixes: [
            {
              label: `Flip to ${majorityRot}° (Work Aisle)`,
              patch: {
                position: { ...env.cab.position, rotationY: majorityRot },
              },
            },
          ],
        });
      }
    }
  }

  // 4. WORKFLOW LANDING COUNTER CHECK FOR WALL OVENS & REFRIGERATORS (NKBA: ≥15" landing counter within 48"!)
  const counterBearingEnvs = envelopes.filter(
    (e) =>
      e.role !== 'refrigerator' &&
      e.role !== 'wall_oven' &&
      e.role !== 'range' &&
      e.cab.type !== 'tall' &&
      e.cab.height <= 1050,
  );
  if (counterBearingEnvs.length > 0) {
    for (const env of envelopes) {
      if (env.role !== 'wall_oven' && env.role !== 'refrigerator') continue;
      const nearestCounterDist = Math.min(
        ...counterBearingEnvs.map((c) => rectDistanceMm(env.closedRect, c.closedRect)),
      );
      if (nearestCounterDist > 1250) {
        recs.push({
          id: `landing-zone-${env.cab.id}`,
          severity: 'recommended',
          kind: 'layout_gotcha',
          wallId: env.wall.id,
          wallName: env.wall.name,
          cabinetId: env.cab.id,
          cabinetLabel: env.cab.label,
          cabinetName: env.friendlyName,
          locationHint: `Workflow Landing Zone · ${env.wall.name}`,
          title: `No nearby landing counter for ${env.friendlyName}`,
          reason:
            env.role === 'wall_oven'
              ? `The nearest countertop is ${formatDimension(nearestCounterDist, u, 0)} away — NKBA recommends a landing counter within 48" (1219mm) of a wall oven to safely set down hot pans.`
              : `The nearest countertop is ${formatDimension(nearestCounterDist, u, 0)} away — NKBA recommends a landing counter within 48" of the fridge for unloading groceries.`,
          recommendation:
            'Place an island edge or at least a 15"–18" base cabinet within 48" of this appliance.',
        });
      }
    }
  }

  return recs;
}
