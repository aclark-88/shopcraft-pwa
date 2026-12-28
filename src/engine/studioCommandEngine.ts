import type {
  Cabinet,
  CabinetLightingConfig,
  CabinetType,
  ExposedEndTreatment,
  IslandDesignConfig,
  JoineryMethod,
  Room,
  RoomLayoutPreset,
  RoomWindow,
  SinkConfig,
  WindowStyle,
} from '../types/cabinet';
import type { CountertopSpec, ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';
import {
  buildCabinetFromCatalog,
  CABINET_CATALOG,
  type DrawerPresetPattern,
} from './cabinetCatalog';
import { buildRunToCeilingUpdates } from './ceilingEngine';
import {
  findNearestValidX,
  getCabinetTotalWidthMm,
  getWallInsideCornerReserves,
  isElevatedWallUnit,
  isIslandWall,
  optimizeWallRun,
} from './layoutEngine';

export type Studio3DCommand =
  | {
      type: 'flip_island_cabinets';
      rotationDeg: 0 | 180;
    }
  | {
      type: 'update_cabinet';
      cabinetId: string;
      patch: {
        name?: string;
        width?: number;
        height?: number;
        depth?: number;
        x?: number;
        y?: number;
        /** Only applied if cabinet is on a freestanding island! */
        rotationY?: 0 | 90 | 180 | 270;
        doorCount?: 0 | 1 | 2;
        doorSwing?: 'left' | 'right' | 'pair';
        shelfCount?: number;
        leftFillerWidth?: number;
        rightFillerWidth?: number;
        leftEndTreatment?: ExposedEndTreatment;
        rightEndTreatment?: ExposedEndTreatment;
        backPanelTreatment?: ExposedEndTreatment;
        crownMolding?: boolean;
        joineryMethod?: JoineryMethod;
        sinkConfig?: Partial<SinkConfig>;
        lightingConfig?: Partial<CabinetLightingConfig>;
      };
    }
  | {
      type: 'add_window';
      wallId?: string;
      /** When set (e.g. "behind the sink"), auto-centers window behind that cabinet! */
      behindCabinetId?: string;
      name?: string;
      widthMm?: number;
      heightMm?: number;
      sillElevationMm?: number;
      casingWidthMm?: number;
      style?: WindowStyle;
    }
  | {
      type: 'delete_window';
      windowId: string;
    }
  | {
      type: 'add_cabinet';
      wallId?: string;
      presetType: CabinetType;
      name?: string;
      widthMm?: number;
      heightMm?: number;
      depthMm?: number;
      xMm?: number;
      yMm?: number;
      drawerPattern?: DrawerPresetPattern;
      sinkConfig?: Partial<SinkConfig>;
    }
  | {
      type: 'delete_cabinet';
      cabinetId: string;
    }
  | {
      type: 'update_specs';
      patch: {
        doorStyle?: ShopSpecs['doorStyle'];
        finishType?: ShopSpecs['finishType'];
        woodSpecies?: ShopSpecs['woodSpecies'];
        paintColorHex?: string;
        crownMoldingStyle?: ShopSpecs['crownMoldingStyle'];
        crownMoldingHeightMm?: number;
        fauxInsetMode?: boolean;
        ledPreviewOn?: boolean;
        countertop?: Partial<CountertopSpec>;
      };
    }
  | {
      type: 'update_island_design';
      patch?: Partial<IslandDesignConfig>;
      aisleMm?: number;
    }
  | {
      type: 'update_room_structure';
      ceilingHeightMm?: number;
      layoutPreset?: RoomLayoutPreset;
      wallLengthUpdates?: { wallId: string; lengthMm: number }[];
    }
  | {
      type: 'optimize_wall';
      wallId?: string;
    }
  | {
      type: 'run_to_ceiling';
      mode?: 'single_tall_upper' | 'stacked_transom_uppers';
      glassBacklitTransoms?: boolean;
      includeTallCabinets?: boolean;
    };

export interface StudioCommandExecutionResult {
  nextRoom: Room;
  nextCabinets: Cabinet[];
  specsPatch: Partial<ShopSpecs>;
  selectedCabinetId?: string;
  selectedWindowRef?: { wallId: string; windowId: string };
  appliedSummaries: string[];
  deletedCabinetIds: string[];
}

function findMatchingPreset(presetType: CabinetType, name?: string, heightMm?: number) {
  if (presetType === 'appliance_cabinet') {
    const lower = (name ?? '').toLowerCase();
    if (lower.includes('microwave') || (heightMm !== undefined && heightMm <= 1100)) {
      return CABINET_CATALOG.find((p) => p.id === 'std-microwave-drawer-base')!;
    }
    if (lower.includes('oven')) {
      return CABINET_CATALOG.find((p) => p.id === 'std-oven-tall')!;
    }
    return CABINET_CATALOG.find((p) => p.id === 'std-coffee-tall')!;
  }
  return (
    CABINET_CATALOG.find((p) => p.type === presetType) ??
    CABINET_CATALOG.find((p) => p.id === 'std-base-single')!
  );
}

/**
 * Deterministically executes structured 3D Studio commands returned by Gemini AI Copilot.
 * Pure function — enforces real-world cabinetmaking rules (never flips perimeter wall cabinets,
 * auto-centers windows behind sink bases, clamps sink widths to carcass interior, preserves 32mm math).
 */
export function executeStudioCommands(params: {
  room: Room;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  commands: Studio3DCommand[];
}): StudioCommandExecutionResult {
  let nextRoom: Room = {
    ...params.room,
    walls: params.room.walls.map((w) => ({
      ...w,
      windows: w.windows ? w.windows.map((win) => ({ ...win })) : undefined,
      islandDesign: w.islandDesign ? { ...w.islandDesign } : undefined,
    })),
  };
  let nextCabinets: Cabinet[] = params.cabinets.map((c) => ({
    ...c,
    position: { ...c.position },
    sinkConfig: c.sinkConfig ? { ...c.sinkConfig } : undefined,
    lightingConfig: c.lightingConfig ? { ...c.lightingConfig } : undefined,
  }));
  let specsPatch: Partial<ShopSpecs> = {};
  let currentSpecs: ShopSpecs = { ...params.specs };
  const appliedSummaries: string[] = [];
  const deletedCabinetIds: string[] = [];
  let selectedCabinetId: string | undefined;
  let selectedWindowRef: { wallId: string; windowId: string } | undefined;

  const findCab = (idOrName: string): Cabinet | undefined => {
    const exact = nextCabinets.find((c) => c.id === idOrName);
    if (exact) return exact;
    const lower = idOrName.toLowerCase();
    return nextCabinets.find(
      (c) =>
        c.label.toLowerCase() === lower ||
        c.name.toLowerCase() === lower ||
        c.name.toLowerCase().includes(lower),
    );
  };

  for (const cmd of params.commands) {
    if (cmd.type === 'flip_island_cabinets') {
      const islandWall = nextRoom.walls.find((w) => isIslandWall(w));
      if (!islandWall) continue;
      const targetDeg: 0 | 180 = cmd.rotationDeg === 180 ? 180 : 0;
      let count = 0;
      nextCabinets = nextCabinets.map((c) => {
        if ((c.wallId ?? nextRoom.walls[0]?.id) === islandWall.id && c.type !== 'floating_shelf') {
          count += 1;
          return { ...c, position: { ...c.position, rotationY: targetDeg } };
        }
        return c;
      });
      if (count > 0) {
        appliedSummaries.push(
          `Flipped ${count} island cabinet${count === 1 ? '' : 's'} to ${targetDeg}° (${
            targetDeg === 180 ? 'facing kitchen work aisle' : 'facing room side'
          })`,
        );
      }
      continue;
    }

    if (cmd.type === 'update_cabinet') {
      const target = findCab(cmd.cabinetId);
      if (!target) continue;
      const wall = nextRoom.walls.find((w) => w.id === target.wallId) ?? nextRoom.walls[0];
      const onIsland = isIslandWall(wall);
      const p = cmd.patch;
      const updated: Cabinet = { ...target, position: { ...target.position } };

      if (typeof p.name === 'string' && p.name.trim()) updated.name = p.name.trim();
      if (typeof p.width === 'number' && p.width >= 150 && p.width <= 2400) {
        updated.width = roundMm(p.width);
      }
      if (typeof p.height === 'number' && p.height >= 32 && p.height <= 2600) {
        updated.height = roundMm(p.height);
      }
      if (typeof p.depth === 'number' && p.depth >= 150 && p.depth <= 900) {
        updated.depth = roundMm(p.depth);
      }
      if (typeof p.x === 'number') {
        updated.position.x = Math.max(0, roundMm(p.x));
      }
      if (typeof p.y === 'number' && isElevatedWallUnit(updated)) {
        const minY = 1016;
        const maxY = Math.max(minY, (nextRoom.ceilingHeightMm || 2743) - updated.height);
        updated.position.y = roundMm(Math.max(minY, Math.min(maxY, p.y)));
      }
      // Strictly enforce: NEVER flip/rotate perimeter wall cabinets!
      if (
        onIsland &&
        updated.type !== 'floating_shelf' &&
        (p.rotationY === 0 || p.rotationY === 90 || p.rotationY === 180 || p.rotationY === 270)
      ) {
        updated.position.rotationY = p.rotationY;
      }
      if (p.doorCount === 0 || p.doorCount === 1 || p.doorCount === 2) {
        updated.doorConfig = {
          ...updated.doorConfig,
          count: p.doorCount,
          swing:
            p.doorCount === 2
              ? 'pair'
              : p.doorCount === 1
                ? (p.doorSwing === 'right' ? 'right' : 'left')
                : undefined,
        };
      }
      if (p.doorSwing && updated.doorConfig.count > 0) {
        updated.doorConfig = { ...updated.doorConfig, swing: p.doorSwing };
      }
      if (typeof p.shelfCount === 'number' && p.shelfCount >= 0 && p.shelfCount <= 8) {
        updated.shelfCount = Math.round(p.shelfCount);
      }
      if (typeof p.leftFillerWidth === 'number' && !onIsland) {
        updated.leftFillerWidth = Math.max(0, Math.min(200, roundMm(p.leftFillerWidth)));
        if (updated.leftFillerWidth > 0) updated.leftEndTreatment = 'raw';
      }
      if (typeof p.rightFillerWidth === 'number' && !onIsland) {
        updated.rightFillerWidth = Math.max(0, Math.min(200, roundMm(p.rightFillerWidth)));
        if (updated.rightFillerWidth > 0) updated.rightEndTreatment = 'raw';
      }
      if (p.leftEndTreatment) {
        updated.leftEndTreatment = p.leftEndTreatment;
        if (p.leftEndTreatment !== 'raw') updated.leftFillerWidth = 0;
      }
      if (p.rightEndTreatment) {
        updated.rightEndTreatment = p.rightEndTreatment;
        if (p.rightEndTreatment !== 'raw') updated.rightFillerWidth = 0;
      }
      if (p.backPanelTreatment && onIsland) {
        updated.backPanelTreatment = p.backPanelTreatment;
      }
      if (typeof p.crownMolding === 'boolean') {
        updated.crownMolding = p.crownMolding;
      }
      if (p.joineryMethod) {
        updated.joineryMethod = p.joineryMethod;
      }
      if (p.sinkConfig) {
        const maxSinkW = Math.max(
          360,
          roundMm(updated.width - 2 * currentSpecs.carcassThickness - 32),
        );
        const baseSink: SinkConfig = updated.sinkConfig ?? {
          enabled: true,
          style: 'undermount_single',
          finish: 'stainless',
          widthMm: Math.min(maxSinkW, updated.width >= 860 ? 762 : 610),
          depthMm: 457,
          bowlDepthMm: 229,
          faucetFinish: 'brushed_nickel',
        };
        updated.sinkConfig = {
          ...baseSink,
          ...p.sinkConfig,
          widthMm: Math.min(
            maxSinkW,
            Math.max(320, roundMm(p.sinkConfig.widthMm ?? baseSink.widthMm)),
          ),
        };
      }
      if (p.lightingConfig) {
        updated.lightingConfig = {
          ...(updated.lightingConfig ?? {}),
          ...p.lightingConfig,
        };
      }

      nextCabinets = nextCabinets.map((c) => (c.id === target.id ? updated : c));
      selectedCabinetId = updated.id;
      appliedSummaries.push(`Updated ${updated.name}`);
      continue;
    }

    if (cmd.type === 'add_window') {
      let targetWall = nextRoom.walls.find((w) => w.id === cmd.wallId && !isIslandWall(w));
      const behindCab = cmd.behindCabinetId
        ? findCab(cmd.behindCabinetId)
        : nextCabinets.find((c) => c.type === 'sink_base');

      if (!targetWall && behindCab) {
        const cabWall = nextRoom.walls.find((w) => w.id === behindCab.wallId);
        if (cabWall && !isIslandWall(cabWall)) targetWall = cabWall;
      }
      if (!targetWall) {
        targetWall = nextRoom.walls.find((w) => !isIslandWall(w)) ?? nextRoom.walls[0];
      }
      if (!targetWall || isIslandWall(targetWall)) continue;

      const winW = roundMm(Math.max(450, Math.min(targetWall.lengthMm - 200, cmd.widthMm ?? 1219)));
      const winH = roundMm(Math.max(450, Math.min(1800, cmd.heightMm ?? 1219)));
      const sillY = roundMm(Math.max(940, Math.min(1800, cmd.sillElevationMm ?? 1067)));
      const casing = roundMm(Math.max(0, Math.min(150, cmd.casingWidthMm ?? 89)));

      let winX = roundMm((targetWall.lengthMm - winW) / 2);
      if (behindCab && behindCab.wallId === targetWall.id) {
        const cabCenterX =
          (behindCab.position?.x ?? 0) + getCabinetTotalWidthMm(behindCab) / 2;
        winX = roundMm(
          Math.max(casing + 20, Math.min(targetWall.lengthMm - winW - casing - 20, cabCenterX - winW / 2)),
        );
      }

      const existingCount = nextRoom.walls.reduce((s, w) => s + (w.windows?.length ?? 0), 0);
      const newWin: RoomWindow = {
        id: `win-ai-${Date.now()}-${existingCount + 1}`,
        label: `WIN${existingCount + 1}`,
        name: cmd.name?.trim() || (behindCab ? `Window Over ${behindCab.name}` : 'Kitchen Window'),
        xMm: winX,
        widthMm: winW,
        heightMm: winH,
        sillElevationMm: sillY,
        casingWidthMm: casing,
        style: cmd.style ?? 'casement_pair',
      };

      nextRoom = {
        ...nextRoom,
        walls: nextRoom.walls.map((w) =>
          w.id === targetWall!.id ? { ...w, windows: [...(w.windows ?? []), newWin] } : w,
        ),
      };
      selectedWindowRef = { wallId: targetWall.id, windowId: newWin.id };
      appliedSummaries.push(`Added ${newWin.name} on ${targetWall.name}`);
      continue;
    }

    if (cmd.type === 'delete_window') {
      let removedName = '';
      nextRoom = {
        ...nextRoom,
        walls: nextRoom.walls.map((w) => {
          const found = (w.windows ?? []).find(
            (win) =>
              win.id === cmd.windowId ||
              win.label.toLowerCase() === cmd.windowId.toLowerCase(),
          );
          if (found) removedName = found.name;
          return found
            ? { ...w, windows: (w.windows ?? []).filter((win) => win.id !== found.id) }
            : w;
        }),
      };
      if (removedName) appliedSummaries.push(`Removed window ${removedName}`);
      continue;
    }

    if (cmd.type === 'add_cabinet') {
      const targetWall =
        nextRoom.walls.find((w) => w.id === cmd.wallId) ??
        nextRoom.walls.find((w) => w.name.toLowerCase().includes((cmd.wallId ?? '').toLowerCase())) ??
        nextRoom.walls[0];
      if (!targetWall) continue;

      const nextNum = nextCabinets.length + 1;
      let created: Cabinet;
      if (cmd.presetType === 'floating_shelf') {
        created = {
          id: `cab-ai-${Date.now()}-${nextNum}`,
          roomId: nextRoom.id,
          wallId: targetWall.id,
          label: `FS${nextNum}`,
          name: cmd.name?.trim() || 'Floating Shelf',
          type: 'floating_shelf',
          width: roundMm(Math.max(300, Math.min(2400, cmd.widthMm ?? 914))),
          height: roundMm(Math.max(32, Math.min(100, cmd.heightMm ?? 50))),
          depth: roundMm(Math.max(150, Math.min(400, cmd.depthMm ?? 305))),
          position: {
            x: cmd.xMm ?? 0,
            y: cmd.yMm ?? 1473,
            z: 0,
            rotationY: 0,
          },
          doorConfig: { count: 0 },
          drawerStack: [],
          shelfCount: 0,
          joineryMethod: currentSpecs.defaultJoineryMethod,
          floatingShelfConfig: {
            construction: 'torsion_box',
            bracketType: 'hidden_steel_rods',
            shelfThicknessMm: roundMm(Math.max(32, Math.min(100, cmd.heightMm ?? 50))),
            lightingZone: 'under_back_wash',
          },
        };
      } else {
        const preset = findMatchingPreset(cmd.presetType, cmd.name, cmd.heightMm);
        const prefix = preset.code.replace(/\d+$/, '') || 'C';
        created = buildCabinetFromCatalog({
          preset,
          roomId: nextRoom.id,
          wallId: targetWall.id,
          label: `${prefix}${nextNum}`,
          customName: cmd.name,
          widthMm: cmd.widthMm ?? preset.defaultWidthMm,
          heightMm: cmd.heightMm ?? preset.defaultHeightMm,
          depthMm: cmd.depthMm ?? preset.defaultDepthMm,
          drawerPattern: cmd.drawerPattern ?? preset.defaultDrawerPattern,
          joineryMethod: currentSpecs.defaultJoineryMethod,
          specs: currentSpecs,
        });
        if (cmd.yMm !== undefined && isElevatedWallUnit(created)) {
          created.position.y = roundMm(cmd.yMm);
        }
        if (cmd.sinkConfig && created.type === 'sink_base') {
          created.sinkConfig = {
            ...(created.sinkConfig ?? {
              enabled: true,
              style: 'undermount_single',
              finish: 'stainless',
              widthMm: 762,
              depthMm: 457,
              bowlDepthMm: 229,
              faucetFinish: 'brushed_nickel',
            }),
            ...cmd.sinkConfig,
          };
        }
        // Match existing island facing orientation automatically!
        if (isIslandWall(targetWall)) {
          const existingIsland = nextCabinets.find(
            (c) => c.wallId === targetWall.id && c.type !== 'floating_shelf',
          );
          if (existingIsland) {
            created.position.rotationY = existingIsland.position.rotationY ?? 180;
          } else {
            created.position.rotationY = 180;
          }
        }
      }

      const peers = nextCabinets.filter((c) => (c.wallId ?? nextRoom.walls[0]?.id) === targetWall.id);
      const reserves = getWallInsideCornerReserves(nextRoom, targetWall);
      const cornerStart = isElevatedWallUnit(created)
        ? reserves.startUpperMm
        : reserves.startBaseMm;
      const sameTier = peers.filter((p) => isElevatedWallUnit(p) === isElevatedWallUnit(created));
      const fallbackStart = Math.max(
        cornerStart,
        sameTier.reduce((m, p) => Math.max(m, roundMm((p.position?.x ?? 0) + getCabinetTotalWidthMm(p))), 0),
      );
      const trackLen = isIslandWall(targetWall)
        ? Math.max(
            targetWall.lengthMm,
            nextRoom.walls.find((w) => !isIslandWall(w))?.lengthMm ?? targetWall.lengthMm,
          )
        : targetWall.lengthMm;

      const placed = findNearestValidX(
        created,
        cmd.xMm ?? fallbackStart,
        peers,
        trackLen,
        targetWall.windows ?? [],
      );
      created.position.x = placed.x;

      nextCabinets = [...nextCabinets, created];
      selectedCabinetId = created.id;
      appliedSummaries.push(`Added ${created.name} to ${targetWall.name}`);
      continue;
    }

    if (cmd.type === 'delete_cabinet') {
      const target = findCab(cmd.cabinetId);
      if (!target) continue;
      nextCabinets = nextCabinets.filter((c) => c.id !== target.id);
      deletedCabinetIds.push(target.id);
      appliedSummaries.push(`Removed ${target.name}`);
      continue;
    }

    if (cmd.type === 'update_specs') {
      const { countertop, ...rest } = cmd.patch;
      const mergedPatch: Partial<ShopSpecs> = { ...rest };
      if (countertop) {
        const cleanCt: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(countertop)) {
          if (v !== undefined && v !== null) cleanCt[k] = v;
        }
        const baseCt = currentSpecs.countertop ?? {
          enabled: true,
          material: 'calacatta_marble' as const,
          thicknessMm: 38,
          frontOverhangMm: 38,
          sideOverhangMm: 25,
          includeBackSplashCurb: false,
        };
        mergedPatch.countertop = {
          enabled: baseCt.enabled !== false,
          material: baseCt.material ?? 'calacatta_marble',
          thicknessMm:
            Number.isFinite(baseCt.thicknessMm) && baseCt.thicknessMm > 0
              ? baseCt.thicknessMm
              : 38,
          frontOverhangMm: Number.isFinite(baseCt.frontOverhangMm) ? baseCt.frontOverhangMm : 38,
          sideOverhangMm: Number.isFinite(baseCt.sideOverhangMm) ? baseCt.sideOverhangMm : 25,
          includeBackSplashCurb: Boolean(baseCt.includeBackSplashCurb),
          customColorHex: baseCt.customColorHex,
          ...(cleanCt as Partial<ShopSpecs['countertop']>),
        };
      }
      specsPatch = { ...specsPatch, ...mergedPatch };
      currentSpecs = { ...currentSpecs, ...mergedPatch };
      appliedSummaries.push('Updated finishes / countertop styling');
      continue;
    }

    if (cmd.type === 'update_island_design') {
      const islandWall = nextRoom.walls.find((w) => isIslandWall(w));
      if (!islandWall) continue;
      nextRoom = {
        ...nextRoom,
        walls: nextRoom.walls.map((w) =>
          w.id === islandWall.id
            ? {
                ...w,
                islandAisleMm:
                  typeof cmd.aisleMm === 'number'
                    ? roundMm(Math.max(762, Math.min(2438, cmd.aisleMm)))
                    : w.islandAisleMm,
                islandDesign: {
                  panelStyle: 'vertical_v_groove',
                  seatingOverhangMm: 305,
                  ...(w.islandDesign ?? {}),
                  ...(cmd.patch ?? {}),
                },
              }
            : w,
        ),
      };
      appliedSummaries.push('Updated island decorative paneling & seating');
      continue;
    }

    if (cmd.type === 'update_room_structure') {
      if (typeof cmd.ceilingHeightMm === 'number' && cmd.ceilingHeightMm >= 2100 && cmd.ceilingHeightMm <= 4200) {
        nextRoom = { ...nextRoom, ceilingHeightMm: roundMm(cmd.ceilingHeightMm) };
      }
      if (cmd.layoutPreset) {
        nextRoom = { ...nextRoom, layoutPreset: cmd.layoutPreset };
      }
      if (cmd.wallLengthUpdates && cmd.wallLengthUpdates.length > 0) {
        nextRoom = {
          ...nextRoom,
          walls: nextRoom.walls.map((w) => {
            const upd = cmd.wallLengthUpdates!.find((u) => u.wallId === w.id);
            return upd ? { ...w, lengthMm: roundMm(Math.max(900, Math.min(9000, upd.lengthMm))) } : w;
          }),
        };
      }
      appliedSummaries.push('Updated room walls / ceiling');
      continue;
    }

    if (cmd.type === 'optimize_wall') {
      const targetWalls = cmd.wallId
        ? nextRoom.walls.filter((w) => w.id === cmd.wallId)
        : nextRoom.walls;
      for (const w of targetWalls) {
        const onWall = nextCabinets.filter((c) => (c.wallId ?? nextRoom.walls[0]?.id) === w.id);
        if (onWall.length === 0) continue;
        const reserves = getWallInsideCornerReserves(nextRoom, w);
        const res = optimizeWallRun(w, onWall, currentSpecs, {
          minWallScribeMm: 38,
          balanceEndFillers: true,
          maxEndFillerMm: 90,
          startCornerBaseReserveMm: reserves.startBaseMm,
          startCornerUpperReserveMm: reserves.startUpperMm,
          endCornerBaseReserveMm: reserves.endBaseMm,
          endCornerUpperReserveMm: reserves.endUpperMm,
          customFitWidths: true,
        });
        const map = new Map(res.updatedCabinets.map((c) => [c.id, c]));
        nextCabinets = nextCabinets.map((c) => map.get(c.id) ?? c);
      }
      appliedSummaries.push('Optimized wall layout & fillers');
      continue;
    }

    if (cmd.type === 'run_to_ceiling') {
      const res = buildRunToCeilingUpdates({
        room: nextRoom,
        cabinets: nextCabinets,
        specs: currentSpecs,
        mode: cmd.mode ?? (nextRoom.ceilingHeightMm >= 2650 ? 'stacked_transom_uppers' : 'single_tall_upper'),
        glassBacklitTransoms: cmd.glassBacklitTransoms ?? true,
        includeTallCabinets: cmd.includeTallCabinets ?? true,
      });
      const updatedMap = new Map(res.updatedCabinets.map((c) => [c.id, c]));
      nextCabinets = [
        ...nextCabinets.map((c) => updatedMap.get(c.id) ?? c),
        ...res.newTransomCabinets,
      ];
      specsPatch = {
        ...specsPatch,
        crownMoldingStyle:
          currentSpecs.crownMoldingStyle === 'none'
            ? 'shaker_fascia'
            : currentSpecs.crownMoldingStyle,
        crownMoldingHeightMm: res.recommendedCrownHeightMm,
      };
      appliedSummaries.push('Ran cabinets to ceiling + crown');
    }
  }

  return {
    nextRoom: { ...nextRoom, updatedAt: Date.now() },
    nextCabinets,
    specsPatch,
    selectedCabinetId,
    selectedWindowRef,
    appliedSummaries,
    deletedCabinetIds,
  };
}
