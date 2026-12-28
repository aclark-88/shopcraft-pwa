import { useState } from 'react';
import {
  Check,
  Copy,
  FolderKanban,
  Home,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  createProjectWithStarterRoom,
  createRoomInProject,
  db,
  deleteProjectCascade,
  deleteRoomCascade,
  duplicateProject,
  type RoomLayoutPreset,
} from '../db/database';
import type { Cabinet, Project, Room, RoomWall } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { formatDimension } from '../utils/units';
import { DimensionInput } from './DimensionInput';

interface ProjectRoomManagerModalProps {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  activeProject: Project | undefined;
  rooms: Room[];
  activeRoom: Room | undefined;
  allProjectCabinets: Cabinet[];
  specs: ShopSpecs;
  onSelectProject: (projectId: string) => void;
  onSelectRoom: (roomId: string) => void;
}

export function ProjectRoomManagerModal({
  open,
  onClose,
  projects,
  activeProject,
  rooms,
  activeRoom,
  allProjectCabinets,
  specs,
  onSelectProject,
  onSelectRoom,
}: ProjectRoomManagerModalProps) {
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectFirstRoom, setNewProjectFirstRoom] = useState('');
  const [newProjectPreset, setNewProjectPreset] = useState<RoomLayoutPreset>('l_shape_island');
  const [showNewProject, setShowNewProject] = useState(false);

  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomPreset, setNewRoomPreset] = useState<RoomLayoutPreset>('straight');
  const [showNewRoom, setShowNewRoom] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 3200);
  };

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return;
    const { project } = await createProjectWithStarterRoom({
      name: newProjectName,
      firstRoomName: newProjectFirstRoom || 'Main Room',
      preset: newProjectPreset,
    });
    setNewProjectName('');
    setNewProjectFirstRoom('');
    setShowNewProject(false);
    flash(`Created project "${project.name}".`);
  };

  const handleRenameProject = async (project: Project, name: string) => {
    await db.projects.put({ ...project, name, updatedAt: Date.now() });
  };

  const handleDuplicateProject = async (projectId: string) => {
    const copy = await duplicateProject(projectId);
    if (copy) flash(`Duplicated as "${copy.name}".`);
  };

  const handleDeleteProject = async (project: Project) => {
    if (projects.length <= 1) {
      flash('At least one project must remain.');
      return;
    }
    if (!window.confirm(`Delete project "${project.name}" and all of its rooms & cabinets?`)) {
      return;
    }
    await deleteProjectCascade(project.id);
    flash(`Deleted "${project.name}".`);
  };

  const handleCreateRoom = async () => {
    if (!activeProject || !newRoomName.trim()) return;
    const room = await createRoomInProject({
      projectId: activeProject.id,
      name: newRoomName,
      preset: newRoomPreset,
    });
    setNewRoomName('');
    setShowNewRoom(false);
    flash(`Added room "${room.name}".`);
  };

  const handleDeleteRoom = async (room: Room) => {
    if (rooms.length <= 1) {
      flash('A project needs at least one room.');
      return;
    }
    if (!window.confirm(`Delete room "${room.name}" and its cabinets?`)) {
      return;
    }
    await deleteRoomCascade(room.id);
    flash(`Deleted room "${room.name}".`);
  };

  const updateActiveRoom = async (patch: Partial<Room>) => {
    if (!activeRoom) return;
    await db.rooms.put({
      ...activeRoom,
      ...patch,
      updatedAt: Date.now(),
    });
  };

  const handleUpdateWall = async (wallId: string, patch: Partial<RoomWall>) => {
    if (!activeRoom) return;
    const nextWalls = activeRoom.walls.map((w) =>
      w.id === wallId ? { ...w, ...patch } : w,
    );
    await updateActiveRoom({ walls: nextWalls });
  };

  const handleAddWall = async () => {
    if (!activeRoom) return;
    const nextWalls: RoomWall[] = [
      ...activeRoom.walls,
      {
        id: `wall-${Date.now()}`,
        name: `Wall ${activeRoom.walls.length + 1}`,
        lengthMm: 2438,
        hasLedgestoneBacksplash: false,
      },
    ];
    await updateActiveRoom({ walls: nextWalls });
  };

  const handleRemoveWall = async (wallId: string) => {
    if (!activeRoom || activeRoom.walls.length <= 1) return;
    const fallbackWallId = activeRoom.walls.find((w) => w.id !== wallId)!.id;
    const nextWalls = activeRoom.walls.filter((w) => w.id !== wallId);
    // Reassign any cabinets on the removed wall to the fallback wall
    const affected = allProjectCabinets.filter(
      (c) => c.roomId === activeRoom.id && c.wallId === wallId,
    );
    if (affected.length > 0) {
      await db.cabinets.bulkPut(affected.map((c) => ({ ...c, wallId: fallbackWallId })));
    }
    await updateActiveRoom({ walls: nextWalls });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-6">
      <div className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 bg-[#18181b] px-5 py-3.5 text-white dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <FolderKanban className="h-4 w-4 text-zinc-300" />
            <div>
              <h2 className="text-sm font-bold tracking-wider uppercase">
                Projects, Rooms &amp; Wall Dimensions
              </h2>
              <p className="text-[11px] text-zinc-400">
                Organize builds (Kitchen, Bar, Closets, Built-ins) &amp; edit exact wall lengths
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Project Manager"
            className="flex h-9 w-9 items-center justify-center rounded border border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body: 2 Columns (Left: Projects, Right: Active Project Rooms & Walls) */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800 md:grid-cols-12 md:divide-x md:divide-y-0">
          {/* Left Column: Projects List */}
          <div className="space-y-3 p-4 md:col-span-5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                All Projects ({projects.length})
              </span>
              <button
                type="button"
                onClick={() => setShowNewProject((v) => !v)}
                className="flex h-8 items-center gap-1 rounded bg-zinc-900 px-2.5 text-[11px] font-bold text-white uppercase hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
              >
                <Plus className="h-3.5 w-3.5" />
                New Project
              </button>
            </div>

            {showNewProject && (
              <div className="space-y-2 rounded border border-zinc-900 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-900">
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Project name (e.g., Master Closet Built-ins)"
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
                <input
                  type="text"
                  value={newProjectFirstRoom}
                  onChange={(e) => setNewProjectFirstRoom(e.target.value)}
                  placeholder="First room name (e.g., Walk-In Closet)"
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
                <select
                  value={newProjectPreset}
                  onChange={(e) => setNewProjectPreset(e.target.value as RoomLayoutPreset)}
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                >
                  <option value="straight">Starter Layout: Single Wall Run</option>
                  <option value="l_shape_island">Starter Layout: L-Shape + Island</option>
                  <option value="u_shape">Starter Layout: U-Shape (3 Walls)</option>
                </select>
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowNewProject(false)}
                    className="h-8 rounded border border-zinc-300 px-3 text-xs font-semibold text-zinc-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateProject()}
                    className="h-8 rounded bg-zinc-900 px-3 text-xs font-bold text-white dark:bg-white dark:text-zinc-950"
                  >
                    Create
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {projects.map((p) => {
                const isActive = activeProject?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`rounded border p-3 transition ${
                      isActive
                        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-zinc-100 dark:text-zinc-950'
                        : 'border-zinc-200 bg-white hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectProject(p.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          {isActive && <Check className="h-3.5 w-3.5 shrink-0" />}
                          <span className="truncate text-xs font-bold">{p.name}</span>
                        </div>
                        <div
                          className={`mt-0.5 text-[10px] ${
                            isActive ? 'opacity-70' : 'text-zinc-400'
                          }`}
                        >
                          Updated {new Date(p.updatedAt).toLocaleDateString()}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          title="Duplicate project (try an alternate layout)"
                          onClick={() => void handleDuplicateProject(p.id)}
                          className={`flex h-7 w-7 items-center justify-center rounded ${
                            isActive
                              ? 'hover:bg-white/15'
                              : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800'
                          }`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {projects.length > 1 && (
                          <button
                            type="button"
                            title="Delete project"
                            onClick={() => void handleDeleteProject(p)}
                            className={`flex h-7 w-7 items-center justify-center rounded ${
                              isActive
                                ? 'hover:bg-rose-500/30'
                                : 'text-zinc-400 hover:bg-rose-50 hover:text-rose-600'
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {activeProject && (
              <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
                <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                  Rename Active Project
                </label>
                <input
                  type="text"
                  value={activeProject.name}
                  onChange={(e) => void handleRenameProject(activeProject, e.target.value)}
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                />
              </div>
            )}
          </div>

          {/* Right Column: Rooms & Editable Walls in Active Project */}
          <div className="space-y-4 p-4 md:col-span-7">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                <Home className="h-3.5 w-3.5" />
                Rooms in {activeProject?.name ?? 'Project'} ({rooms.length})
              </span>
              <button
                type="button"
                onClick={() => setShowNewRoom((v) => !v)}
                className="flex h-8 items-center gap-1 rounded border border-zinc-900 bg-white px-2.5 text-[11px] font-bold text-zinc-900 uppercase hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Room
              </button>
            </div>

            {showNewRoom && (
              <div className="grid grid-cols-1 gap-2 rounded border border-zinc-300 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-900 sm:grid-cols-12">
                <input
                  type="text"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="Room name (e.g., Mudroom Bench, Pantry)"
                  className="h-9 rounded border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-900 sm:col-span-6 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
                <select
                  value={newRoomPreset}
                  onChange={(e) => setNewRoomPreset(e.target.value as RoomLayoutPreset)}
                  className="h-9 rounded border border-zinc-300 bg-white px-2 text-xs font-medium text-zinc-900 sm:col-span-4 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                >
                  <option value="straight">Single Wall</option>
                  <option value="l_shape_island">L-Shape + Island</option>
                  <option value="u_shape">U-Shape</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleCreateRoom()}
                  className="h-9 rounded bg-zinc-900 px-3 text-xs font-bold text-white sm:col-span-2 dark:bg-white dark:text-zinc-950"
                >
                  Add
                </button>
              </div>
            )}

            {/* Room Pills */}
            <div className="flex flex-wrap gap-1.5">
              {rooms.map((r) => {
                const isActive = activeRoom?.id === r.id;
                const cabCount = allProjectCabinets.filter((c) => c.roomId === r.id).length;
                return (
                  <div
                    key={r.id}
                    className={`flex items-center rounded border text-xs font-semibold ${
                      isActive
                        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                        : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectRoom(r.id)}
                      className="px-3 py-1.5"
                    >
                      {r.name}{' '}
                      <span className="font-mono text-[10px] opacity-70">({cabCount})</span>
                    </button>
                    {rooms.length > 1 && (
                      <button
                        type="button"
                        title={`Delete ${r.name}`}
                        onClick={() => void handleDeleteRoom(r)}
                        className="border-l border-current/20 px-2 py-1.5 opacity-60 hover:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Active Room Details & Exact Wall Lengths */}
            {activeRoom && (
              <div className="space-y-3 rounded border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                      Room Name
                    </label>
                    <input
                      type="text"
                      value={activeRoom.name}
                      onChange={(e) => void updateActiveRoom({ name: e.target.value })}
                      className="h-9 w-full rounded border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                    />
                  </div>
                  <DimensionInput
                    compact
                    label="Ceiling Height"
                    valueMm={activeRoom.ceilingHeightMm}
                    unit={specs.unit}
                    minMm={2100}
                    maxMm={4500}
                    onChangeMm={(v) => void updateActiveRoom({ ceilingHeightMm: v })}
                  />
                </div>

                {/* Walls Editor */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                      Room Walls &amp; Island Runs ({activeRoom.walls.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleAddWall()}
                      className="flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-1 text-[10px] font-bold text-zinc-700 uppercase hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      <Plus className="h-3 w-3" />
                      Add Wall
                    </button>
                  </div>

                  <div className="space-y-2">
                    {activeRoom.walls.map((w) => (
                      <div
                        key={w.id}
                        className="grid grid-cols-1 items-end gap-2 rounded border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950 sm:grid-cols-12"
                      >
                        <div className="sm:col-span-5">
                          <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                            Wall / Island Name
                          </label>
                          <input
                            type="text"
                            value={w.name}
                            onChange={(e) =>
                              void handleUpdateWall(w.id, { name: e.target.value })
                            }
                            className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <DimensionInput
                            compact
                            label="Length"
                            valueMm={w.lengthMm}
                            unit={specs.unit}
                            minMm={600}
                            maxMm={10000}
                            onChangeMm={(v) =>
                              void handleUpdateWall(w.id, { lengthMm: v })
                            }
                          />
                          {w.name.toLowerCase().includes('island') && (
                            <div className="mt-1.5">
                              <DimensionInput
                                compact
                                label="Alleyway (Aisle)"
                                valueMm={w.islandAisleMm ?? 1140}
                                unit={specs.unit}
                                minMm={762}
                                maxMm={2438}
                                onChangeMm={(v) =>
                                  void handleUpdateWall(w.id, { islandAisleMm: v })
                                }
                              />
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 pb-1 sm:col-span-3">
                          <label className="flex cursor-pointer items-center gap-1.5 text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
                            <input
                              type="checkbox"
                              checked={Boolean(w.hasLedgestoneBacksplash)}
                              onChange={(e) =>
                                void handleUpdateWall(w.id, {
                                  hasLedgestoneBacksplash: e.target.checked,
                                })
                              }
                              className="h-4 w-4 accent-zinc-900"
                            />
                            Stone ({formatDimension(specs.backsplashAllowance, specs.unit, 0)})
                          </label>
                          {activeRoom.walls.length > 1 && (
                            <button
                              type="button"
                              title="Remove wall"
                              onClick={() => void handleRemoveWall(w.id)}
                              className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-5 py-3 text-xs dark:border-zinc-800 dark:bg-zinc-900">
          <span className="font-medium text-zinc-600 dark:text-zinc-400">
            {statusMsg ?? 'All changes save offline to IndexedDB and auto-sync when Gist Sync is enabled.'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded bg-zinc-900 px-4 text-xs font-bold tracking-wider text-white uppercase dark:bg-white dark:text-zinc-950"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
