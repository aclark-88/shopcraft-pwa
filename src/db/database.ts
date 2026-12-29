import Dexie, { type Table } from 'dexie';
import type {
  AppSettingsRecord,
  Cabinet,
  ChecklistPartState,
  Project,
  Room,
  SketchData,
} from '../types/cabinet';
import { DEFAULT_SHOP_SPECS, mergeDefaultShopTools, type ShopSpecs } from '../types/specs';

export class ShopCraftDatabase extends Dexie {
  projects!: Table<Project, string>;
  rooms!: Table<Room, string>;
  cabinets!: Table<Cabinet, string>;
  sketches!: Table<SketchData, string>;
  checklistItems!: Table<ChecklistPartState, string>;
  settings!: Table<AppSettingsRecord, 'singleton'>;

  constructor() {
    super('ShopCraftDB');
    this.version(1).stores({
      projects: 'id, name, updatedAt',
      rooms: 'id, projectId, name, updatedAt',
      cabinets: 'id, roomId, label, type',
      sketches: 'id, roomId, updatedAt',
      checklistItems: 'id, cabinetId, partId, cut, milled, assembled',
      settings: 'id',
    });
  }
}

export const db = new ShopCraftDatabase();

const SEED_PROJECT_ID = 'proj-lakehouse-main';
const SEED_KITCHEN_ROOM_ID = 'room-lakehouse-kitchen';
const SEED_BAR_ROOM_ID = 'room-living-bar';

export function buildSeedData(): {
  project: Project;
  rooms: Room[];
  cabinets: Cabinet[];
} {
  const now = Date.now();

  const project: Project = {
    id: SEED_PROJECT_ID,
    name: 'Lakehouse Kitchen & Living Room Bar',
    description:
      'Custom 32mm European frameless cabinetry — 3/4" ply carcasses, Blum undermount slides, 1/2" maple boxes, 5-piece Shaker fronts.',
    createdAt: now,
    updatedAt: now,
  };

  const rooms: Room[] = [
    {
      id: SEED_KITCHEN_ROOM_ID,
      projectId: SEED_PROJECT_ID,
      name: 'Lakehouse Kitchen',
      ceilingHeightMm: 2743,
      layoutPreset: 'l_shape_right',
      walls: [
        {
          id: 'wall-north',
          name: 'Range & Cooktop Wall',
          zone: 'perimeter_wall',
          lengthMm: 4200,
          hasLedgestoneBacksplash: true,
        },
        {
          id: 'wall-east',
          name: 'Coffee & Tall Appliance Wall',
          zone: 'perimeter_wall',
          lengthMm: 2600,
          hasLedgestoneBacksplash: true,
        },
        {
          id: 'wall-island',
          name: 'Center Island Run',
          zone: 'freestanding_island',
          lengthMm: 2700,
          hasLedgestoneBacksplash: false,
          islandDesign: {
            panelStyle: 'vertical_v_groove',
            seatingOverhangMm: 305,
            endSupportColumns: true,
          },
        },
      ],
      notes: 'Natural stone ledgestone backsplash on perimeter walls (allow 20mm scribe clearance).',
      updatedAt: now,
    },
    {
      id: SEED_BAR_ROOM_ID,
      projectId: SEED_PROJECT_ID,
      name: 'Living Room Bar',
      ceilingHeightMm: 2743,
      walls: [
        {
          id: 'wall-bar',
          name: 'Bar Credenza Wall',
          zone: 'perimeter_wall',
          lengthMm: 2400,
          hasLedgestoneBacksplash: true,
        },
      ],
      notes: 'Includes 24" wine/beer fridge opening and matching Shaker glassware uppers.',
      updatedAt: now,
    },
  ];

  const cabinets: Cabinet[] = [
    {
      id: 'cab-db1',
      roomId: SEED_KITCHEN_ROOM_ID,
      label: 'DB1',
      name: '30" 3-Drawer Base Bank',
      type: 'base_drawer_bank',
      width: 762,
      height: 868, // 100mm toe kick + 768mm (24 x 32mm) box
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      wallId: 'wall-north',
      doorConfig: { count: 0 },
      drawerStack: [
        { id: 'slot-db1-1', moduleUnits32mm: 5, slotType: 'drawer', label: 'Top Utensil Drawer' },
        { id: 'slot-db1-2', moduleUnits32mm: 9, slotType: 'drawer', label: 'Middle Prep Drawer' },
        { id: 'slot-db1-3', moduleUnits32mm: 10, slotType: 'drawer', label: 'Deep Pot Drawer' },
      ],
      shelfCount: 0,
      joineryMethod: 'screw_staple',
      leftFillerWidth: 38,
      againstWallSide: 'left',
      adjacentToBacksplash: true,
    },
    {
      id: 'cab-ic1',
      roomId: SEED_KITCHEN_ROOM_ID,
      label: 'IC1',
      name: '36" Induction Cooktop Base',
      type: 'induction_cooktop_base',
      width: 914,
      height: 868,
      depth: 610,
      position: { x: 800, y: 0, z: 0, rotationY: 0 },
      wallId: 'wall-north',
      doorConfig: { count: 0 },
      drawerStack: [
        { id: 'slot-ic1-1', moduleUnits32mm: 5, slotType: 'false_front', label: 'Induction Airflow Zone' },
        { id: 'slot-ic1-2', moduleUnits32mm: 9, slotType: 'drawer', label: 'Skillet Drawer' },
        { id: 'slot-ic1-3', moduleUnits32mm: 10, slotType: 'drawer', label: 'Dutch Oven Drawer' },
      ],
      shelfCount: 0,
      joineryMethod: 'screw_staple',
      inductionConfig: {
        topZoneType: 'false_front',
        airflowClearanceHeight: 140,
      },
      notes: 'Reserve top zone for 36" induction chassis & underside ventilation.',
    },
    {
      id: 'cab-sb1',
      roomId: SEED_KITCHEN_ROOM_ID,
      label: 'SB1',
      name: '36" Farm Sink Base',
      type: 'sink_base',
      width: 914,
      height: 868,
      depth: 610,
      position: { x: 1714, y: 0, z: 0, rotationY: 0 },
      wallId: 'wall-north',
      doorConfig: { count: 2, swing: 'pair' },
      drawerStack: [
        { id: 'slot-sb1-1', moduleUnits32mm: 5, slotType: 'false_front', label: 'Sink Apron False Front' },
      ],
      shelfCount: 0,
      joineryMethod: 'screw_staple',
      sinkConfig: {
        enabled: true,
        style: 'apron_farmhouse',
        finish: 'white_fireclay',
        widthMm: 762,
        depthMm: 457,
        bowlDepthMm: 229,
        faucetFinish: 'brushed_nickel',
      },
    },
    {
      id: 'cab-w1',
      roomId: SEED_KITCHEN_ROOM_ID,
      label: 'W1',
      name: '30" Shaker Wall Cabinet',
      type: 'wall',
      width: 762,
      height: 928, // 29 x 32mm
      depth: 330,
      position: { x: 0, y: 1372, z: 0, rotationY: 0 },
      wallId: 'wall-north',
      doorConfig: { count: 2, swing: 'pair' },
      drawerStack: [],
      shelfCount: 2,
      joineryMethod: 'screw_staple',
      leftFillerWidth: 38,
      againstWallSide: 'left',
      adjacentToBacksplash: true,
    },
    {
      id: 'cab-app1',
      roomId: SEED_KITCHEN_ROOM_ID,
      label: 'APP1',
      name: 'Built-In Coffee Machine Tall',
      type: 'appliance_cabinet',
      width: 660,
      height: 2148, // 100mm toe kick + 2048mm (64 x 32mm) box
      depth: 610,
      // Anchor tall coffee tower cleanly at the far outer end of wall-east (keeps 90° corner open!)
      position: { x: 1902, y: 0, z: 0, rotationY: 0 },
      wallId: 'wall-east',
      doorConfig: { count: 2, swing: 'pair' },
      drawerStack: [
        { id: 'slot-app1-1', moduleUnits32mm: 10, slotType: 'drawer', label: 'Lower Coffee Supplies' },
        { id: 'slot-app1-2', moduleUnits32mm: 10, slotType: 'drawer', label: 'Lower Mugs & Beans' },
      ],
      shelfCount: 2,
      joineryMethod: 'screw_staple',
      rightFillerWidth: 38,
      againstWallSide: 'right',
      adjacentToBacksplash: true,
      applianceConfig: {
        applianceName: 'Built-In Espresso / Coffee Machine',
        cutoutWidth: 560,
        cutoutHeight: 450,
        cutoutElevationFromBottom: 640,
        ventilatedBack: true,
        reinforcedShelf: true,
      },
    },
    {
      id: 'cab-fn1',
      roomId: SEED_KITCHEN_ROOM_ID,
      label: 'FN1',
      name: 'Island Dog Feeding Station Niche',
      type: 'island_feeding_niche',
      width: 610,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      wallId: 'wall-island',
      doorConfig: { count: 0 },
      drawerStack: [
        { id: 'slot-fn1-1', moduleUnits32mm: 6, slotType: 'drawer', label: 'Leash & Treat Drawer' },
      ],
      shelfCount: 0,
      joineryMethod: 'screw_staple',
      feedingNicheConfig: {
        nicheHeight: 460,
        recessedToeKick: true,
        moistureResistantFinish: true,
        topDrawerUnits32mm: 6,
      },
    },
    {
      id: 'cab-bar-b1',
      roomId: SEED_BAR_ROOM_ID,
      label: 'BAR1',
      name: '24" Bar Base with Top Drawer',
      type: 'base_door',
      width: 610,
      height: 868,
      depth: 610,
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      wallId: 'wall-bar',
      doorConfig: { count: 1, swing: 'left' },
      drawerStack: [
        { id: 'slot-bar1-1', moduleUnits32mm: 5, slotType: 'drawer', label: 'Bar Tools Drawer' },
      ],
      shelfCount: 1,
      joineryMethod: 'screw_staple',
      leftFillerWidth: 30,
      againstWallSide: 'left',
      adjacentToBacksplash: true,
    },
    {
      id: 'cab-bar-fr1',
      roomId: SEED_BAR_ROOM_ID,
      label: 'FR1',
      name: '24" Beverage / Wine Fridge Opening',
      type: 'undercounter_appliance_opening',
      width: 616,
      height: 868,
      depth: 610,
      position: { x: 640, y: 0, z: 0, rotationY: 0 },
      wallId: 'wall-bar',
      doorConfig: { count: 0 },
      drawerStack: [],
      shelfCount: 0,
      joineryMethod: 'screw_staple',
      undercounterConfig: {
        applianceName: '24" Beverage / Wine Fridge',
        leftEndPanel: true,
        rightEndPanel: true,
      },
    },
  ];

  return { project, rooms, cabinets };
}

export async function ensureInitialData(): Promise<AppSettingsRecord> {
  const existingSettings = await db.settings.get('singleton');
  const projectCount = await db.projects.count();

  if (projectCount === 0) {
    const seed = buildSeedData();
    await db.transaction('rw', [db.projects, db.rooms, db.cabinets], async () => {
      await db.projects.put(seed.project);
      await db.rooms.bulkPut(seed.rooms);
      await db.cabinets.bulkPut(seed.cabinets);
    });
  }

  if (!existingSettings) {
    const fresh: AppSettingsRecord = {
      id: 'singleton',
      shopSpecs: { ...DEFAULT_SHOP_SPECS },
      theme: 'light',
      geminiApiKey: '',
      activeProjectId: SEED_PROJECT_ID,
      activeRoomId: SEED_KITCHEN_ROOM_ID,
      updatedAt: Date.now(),
    };
    await db.settings.put(fresh);
    return fresh;
  }

  // Merge with DEFAULT_SHOP_SPECS so newly added spec fields & new shop tools always populate
  const mergedSpecs: ShopSpecs = {
    ...DEFAULT_SHOP_SPECS,
    ...existingSettings.shopSpecs,
    shopTools: mergeDefaultShopTools(existingSettings.shopSpecs?.shopTools),
    pricing: {
      ...DEFAULT_SHOP_SPECS.pricing,
      ...(existingSettings.shopSpecs?.pricing ?? {}),
    },
  };
  if (JSON.stringify(mergedSpecs) !== JSON.stringify(existingSettings.shopSpecs)) {
    const updated = { ...existingSettings, shopSpecs: mergedSpecs, updatedAt: Date.now() };
    await db.settings.put(updated);
    return updated;
  }

  return existingSettings;
}

export async function updateShopSpecs(patch: Partial<ShopSpecs>): Promise<ShopSpecs> {
  const current = await ensureInitialData();
  const cleanCountertopPatch = patch.countertop
    ? Object.fromEntries(
        Object.entries(patch.countertop).filter(([, v]) => v !== undefined),
      )
    : undefined;
  const cleanPricingPatch = patch.pricing
    ? Object.fromEntries(
        Object.entries(patch.pricing).filter(([, v]) => v !== undefined),
      )
    : undefined;

  const nextSpecs: ShopSpecs = {
    ...current.shopSpecs,
    ...patch,
    ...(cleanCountertopPatch
      ? {
          countertop: {
            ...DEFAULT_SHOP_SPECS.countertop,
            ...(current.shopSpecs.countertop ?? {}),
            ...cleanCountertopPatch,
          },
        }
      : {}),
    ...(cleanPricingPatch
      ? {
          pricing: {
            ...DEFAULT_SHOP_SPECS.pricing,
            ...(current.shopSpecs.pricing ?? {}),
            ...cleanPricingPatch,
          },
        }
      : {}),
  };
  await db.settings.put({
    ...current,
    shopSpecs: nextSpecs,
    updatedAt: Date.now(),
  });
  return nextSpecs;
}

export async function applyJoineryToAllCabinets(
  method: Cabinet['joineryMethod'],
): Promise<number> {
  const all = await db.cabinets.toArray();
  if (all.length === 0) return 0;
  await db.cabinets.bulkPut(all.map((c) => ({ ...c, joineryMethod: method })));
  return all.length;
}

/**
 * Keeps every floor cabinet's carcass box height locked on the 32mm grid (e.g., 768mm = 24×32mm for bases)
 * when the user adjusts project-wide toe-kick / leveling-foot height in Master Settings.
 */
export async function syncFloorCabinetHeightsToToeKick(
  prevToeKickHeightMm: number,
  nextToeKickHeightMm: number,
): Promise<number> {
  const delta = nextToeKickHeightMm - prevToeKickHeightMm;
  if (Math.abs(delta) < 0.01) return 0;
  const all = await db.cabinets.toArray();
  const floorCabs = all.filter(
    (c) =>
      c.type !== 'wall' &&
      c.type !== 'floating_shelf' &&
      c.type !== 'range_hood' &&
      c.type !== 'undercounter_appliance_opening',
  );
  if (floorCabs.length === 0) return 0;
  await db.cabinets.bulkPut(
    floorCabs.map((c) => ({
      ...c,
      height: Math.round((c.height + delta) * 10) / 10,
    })),
  );
  return floorCabs.length;
}

export async function resetShopSpecs(): Promise<ShopSpecs> {
  const current = await ensureInitialData();
  const nextSpecs: ShopSpecs = { ...DEFAULT_SHOP_SPECS };
  await db.settings.put({
    ...current,
    shopSpecs: nextSpecs,
    updatedAt: Date.now(),
  });
  return nextSpecs;
}

export interface ShopCraftBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  settings: Omit<AppSettingsRecord, 'geminiApiKey' | 'githubGistToken'>;
  projects: Project[];
  rooms: Room[];
  cabinets: Cabinet[];
  sketches: SketchData[];
  checklistItems: ChecklistPartState[];
}

export async function exportDatabaseToJson(): Promise<string> {
  const settings = await ensureInitialData();
  const {
    geminiApiKey: _omitKey,
    githubGistToken: _omitGistToken,
    ...safeSettings
  } = settings;
  const payload: ShopCraftBackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    settings: safeSettings,
    projects: await db.projects.toArray(),
    rooms: await db.rooms.toArray(),
    cabinets: await db.cabinets.toArray(),
    sketches: await db.sketches.toArray(),
    checklistItems: await db.checklistItems.toArray(),
  };
  return JSON.stringify(payload, null, 2);
}

export async function importDatabaseFromJson(jsonText: string): Promise<{
  projects: number;
  rooms: number;
  cabinets: number;
}> {
  const parsed = JSON.parse(jsonText) as Partial<ShopCraftBackupPayload>;
  if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.projects) || !Array.isArray(parsed.rooms) || !Array.isArray(parsed.cabinets)) {
    throw new Error('Invalid ShopCraft backup JSON format.');
  }

  const existing = await ensureInitialData();

  await db.transaction(
    'rw',
    [db.projects, db.rooms, db.cabinets, db.sketches, db.checklistItems, db.settings],
    async () => {
      await db.projects.clear();
      await db.rooms.clear();
      await db.cabinets.clear();
      await db.sketches.clear();
      await db.checklistItems.clear();

      await db.projects.bulkPut(parsed.projects!);
      await db.rooms.bulkPut(parsed.rooms!);
      await db.cabinets.bulkPut(parsed.cabinets!);
      if (Array.isArray(parsed.sketches)) await db.sketches.bulkPut(parsed.sketches);
      if (Array.isArray(parsed.checklistItems)) await db.checklistItems.bulkPut(parsed.checklistItems);

      if (parsed.settings?.shopSpecs) {
        await db.settings.put({
          ...existing,
          ...parsed.settings,
          id: 'singleton',
          geminiApiKey: existing.geminiApiKey,
          githubGistToken: existing.githubGistToken,
          githubGistId: existing.githubGistId ?? parsed.settings.githubGistId,
          autoSyncEnabled: existing.autoSyncEnabled ?? parsed.settings.autoSyncEnabled,
          shopSpecs: {
            ...DEFAULT_SHOP_SPECS,
            ...parsed.settings.shopSpecs,
            shopTools: mergeDefaultShopTools(parsed.settings.shopSpecs.shopTools),
          },
          updatedAt: Date.now(),
        });
      }
    },
  );

  return {
    projects: parsed.projects.length,
    rooms: parsed.rooms.length,
    cabinets: parsed.cabinets.length,
  };
}

// --- Multi-Project & Multi-Room Management Helpers ---

export type RoomLayoutPreset = 'straight' | 'l_shape_island' | 'u_shape';

export function buildPresetWalls(preset: RoomLayoutPreset): Room['walls'] {
  const uid = Date.now().toString(36);
  if (preset === 'l_shape_island') {
    return [
      { id: `wall-${uid}-1`, name: 'Primary Wall', lengthMm: 3658, hasLedgestoneBacksplash: false },
      { id: `wall-${uid}-2`, name: 'Return Wall (L)', lengthMm: 2438, hasLedgestoneBacksplash: false },
      { id: `wall-${uid}-3`, name: 'Center Island', lengthMm: 2438, hasLedgestoneBacksplash: false },
    ];
  }
  if (preset === 'u_shape') {
    return [
      { id: `wall-${uid}-1`, name: 'Back Wall', lengthMm: 3658, hasLedgestoneBacksplash: false },
      { id: `wall-${uid}-2`, name: 'Right Wall', lengthMm: 2743, hasLedgestoneBacksplash: false },
      { id: `wall-${uid}-3`, name: 'Left Wall', lengthMm: 2743, hasLedgestoneBacksplash: false },
    ];
  }
  return [
    { id: `wall-${uid}-1`, name: 'Main Cabinet Wall', lengthMm: 3048, hasLedgestoneBacksplash: false },
  ];
}

export async function createProjectWithStarterRoom(input: {
  name: string;
  description?: string;
  firstRoomName?: string;
  preset?: RoomLayoutPreset;
}): Promise<{ project: Project; room: Room }> {
  const now = Date.now();
  const projectId = `proj-${now}`;
  const roomId = `room-${now}`;
  const project: Project = {
    id: projectId,
    name: input.name.trim() || 'Untitled Project',
    description: input.description?.trim() || 'Custom 32mm frameless cabinetry project',
    createdAt: now,
    updatedAt: now,
  };
  const room: Room = {
    id: roomId,
    projectId,
    name: input.firstRoomName?.trim() || 'Main Room',
    ceilingHeightMm: 2743,
    walls: buildPresetWalls(input.preset ?? 'straight'),
    updatedAt: now,
  };

  const currentSettings = await ensureInitialData();
  await db.transaction('rw', [db.projects, db.rooms, db.settings], async () => {
    await db.projects.put(project);
    await db.rooms.put(room);
    await db.settings.put({
      ...currentSettings,
      activeProjectId: projectId,
      activeRoomId: roomId,
      updatedAt: now,
    });
  });

  return { project, room };
}

export async function duplicateProject(sourceProjectId: string): Promise<Project | null> {
  const source = await db.projects.get(sourceProjectId);
  if (!source) return null;
  const now = Date.now();
  const newProjId = `proj-${now}`;
  const newProj: Project = {
    ...source,
    id: newProjId,
    name: `${source.name} (Copy)`,
    createdAt: now,
    updatedAt: now,
  };

  const sourceRooms = await db.rooms.where('projectId').equals(sourceProjectId).toArray();
  const roomIdMap = new Map<string, string>();
  const newRooms: Room[] = sourceRooms.map((r, i) => {
    const newId = `room-${now}-${i}`;
    roomIdMap.set(r.id, newId);
    return { ...r, id: newId, projectId: newProjId, updatedAt: now };
  });

  const sourceRoomIds = sourceRooms.map((r) => r.id);
  const sourceCabinets =
    sourceRoomIds.length > 0
      ? await db.cabinets.where('roomId').anyOf(sourceRoomIds).toArray()
      : [];
  const newCabinets: Cabinet[] = sourceCabinets.map((c, i) => ({
    ...c,
    id: `cab-${now}-${i}`,
    roomId: roomIdMap.get(c.roomId) ?? newRooms[0]?.id ?? c.roomId,
  }));

  const sourceSketches =
    sourceRoomIds.length > 0
      ? await db.sketches.where('roomId').anyOf(sourceRoomIds).toArray()
      : [];
  const newSketches: SketchData[] = sourceSketches.map((s, i) => ({
    ...s,
    id: `sketch-${now}-${i}`,
    roomId: roomIdMap.get(s.roomId) ?? newRooms[0]?.id ?? s.roomId,
    updatedAt: now,
  }));

  const currentSettings = await ensureInitialData();
  await db.transaction(
    'rw',
    [db.projects, db.rooms, db.cabinets, db.sketches, db.settings],
    async () => {
      await db.projects.put(newProj);
      if (newRooms.length > 0) await db.rooms.bulkPut(newRooms);
      if (newCabinets.length > 0) await db.cabinets.bulkPut(newCabinets);
      if (newSketches.length > 0) await db.sketches.bulkPut(newSketches);
      await db.settings.put({
        ...currentSettings,
        activeProjectId: newProjId,
        activeRoomId: newRooms[0]?.id,
        updatedAt: now,
      });
    },
  );

  return newProj;
}

export async function deleteProjectCascade(projectId: string): Promise<boolean> {
  const allProjects = await db.projects.toArray();
  if (allProjects.length <= 1) return false;

  const rooms = await db.rooms.where('projectId').equals(projectId).toArray();
  const roomIds = rooms.map((r) => r.id);
  const cabinets =
    roomIds.length > 0 ? await db.cabinets.where('roomId').anyOf(roomIds).toArray() : [];
  const cabIds = cabinets.map((c) => c.id);

  const fallbackProject = allProjects.find((p) => p.id !== projectId)!;
  const fallbackRooms = await db.rooms.where('projectId').equals(fallbackProject.id).toArray();
  const currentSettings = await ensureInitialData();

  await db.transaction(
    'rw',
    [db.projects, db.rooms, db.cabinets, db.sketches, db.checklistItems, db.settings],
    async () => {
      if (cabIds.length > 0) {
        await db.checklistItems.where('cabinetId').anyOf(cabIds).delete();
        await db.cabinets.bulkDelete(cabIds);
      }
      if (roomIds.length > 0) {
        await db.sketches.where('roomId').anyOf(roomIds).delete();
        await db.rooms.bulkDelete(roomIds);
      }
      await db.projects.delete(projectId);

      if (currentSettings.activeProjectId === projectId) {
        await db.settings.put({
          ...currentSettings,
          activeProjectId: fallbackProject.id,
          activeRoomId: fallbackRooms[0]?.id,
          updatedAt: Date.now(),
        });
      }
    },
  );

  return true;
}

export async function createRoomInProject(input: {
  projectId: string;
  name: string;
  ceilingHeightMm?: number;
  preset?: RoomLayoutPreset;
}): Promise<Room> {
  const now = Date.now();
  const room: Room = {
    id: `room-${now}`,
    projectId: input.projectId,
    name: input.name.trim() || 'New Room',
    ceilingHeightMm: input.ceilingHeightMm ?? 2743,
    walls: buildPresetWalls(input.preset ?? 'straight'),
    updatedAt: now,
  };
  const currentSettings = await ensureInitialData();
  await db.transaction('rw', [db.rooms, db.settings], async () => {
    await db.rooms.put(room);
    await db.settings.put({
      ...currentSettings,
      activeProjectId: input.projectId,
      activeRoomId: room.id,
      updatedAt: now,
    });
  });
  return room;
}

export async function deleteRoomCascade(roomId: string): Promise<boolean> {
  const room = await db.rooms.get(roomId);
  if (!room) return false;
  const siblingRooms = await db.rooms.where('projectId').equals(room.projectId).toArray();
  if (siblingRooms.length <= 1) return false;

  const cabinets = await db.cabinets.where('roomId').equals(roomId).toArray();
  const cabIds = cabinets.map((c) => c.id);
  const fallbackRoom = siblingRooms.find((r) => r.id !== roomId)!;
  const currentSettings = await ensureInitialData();

  await db.transaction(
    'rw',
    [db.rooms, db.cabinets, db.sketches, db.checklistItems, db.settings],
    async () => {
      if (cabIds.length > 0) {
        await db.checklistItems.where('cabinetId').anyOf(cabIds).delete();
        await db.cabinets.bulkDelete(cabIds);
      }
      await db.sketches.where('roomId').equals(roomId).delete();
      await db.rooms.delete(roomId);

      if (currentSettings.activeRoomId === roomId) {
        await db.settings.put({
          ...currentSettings,
          activeRoomId: fallbackRoom.id,
          updatedAt: Date.now(),
        });
      }
    },
  );
  return true;
}
