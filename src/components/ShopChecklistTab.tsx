import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, CheckSquare, Filter, RotateCcw } from 'lucide-react';
import { db } from '../db/database';
import type { Cabinet, ChecklistPartState, CutPart } from '../types/cabinet';
import { formatJoineryLabel, type ShopSpecs } from '../types/specs';
import { buildCabinet } from '../engine/cabinetEngine';
import { formatDimension } from '../utils/units';

interface ShopChecklistTabProps {
  cabinets: Cabinet[];
  specs: ShopSpecs;
}

type GroupMode = 'cabinet' | 'material';

function materialBucket(part: CutPart): string {
  if (part.materialGroup === 'carcass_ply' || part.materialGroup === 'carcass_back_thin') {
    return 'Carcasses (3/4" & Back Ply)';
  }
  if (
    part.materialGroup === 'drawer_box_maple' ||
    part.materialGroup === 'drawer_bottom_ply'
  ) {
    return 'Maple Drawer Boxes (1/2" & 1/4")';
  }
  return '5-Piece Shaker Doors, Fronts & Fillers';
}

export function ShopChecklistTab({ cabinets, specs }: ShopChecklistTabProps) {
  const [groupMode, setGroupMode] = useState<GroupMode>('cabinet');
  const [hideCompleted, setHideCompleted] = useState(false);

  const checklistRows = useLiveQuery(() => db.checklistItems.toArray(), []) ?? [];
  const stateMap = useMemo(() => {
    const map = new Map<string, ChecklistPartState>();
    for (const row of checklistRows) {
      map.set(row.partId, row);
    }
    return map;
  }, [checklistRows]);

  const allParts = useMemo(
    () => cabinets.flatMap((c) => buildCabinet(c, specs).parts),
    [cabinets, specs],
  );

  const toggleStage = async (
    part: CutPart,
    stage: 'cut' | 'milled' | 'assembled',
  ) => {
    const existing = stateMap.get(part.id);
    const next: ChecklistPartState = {
      id: existing?.id ?? part.id,
      cabinetId: part.cabinetId,
      partId: part.id,
      cut: existing?.cut ?? false,
      milled: existing?.milled ?? false,
      assembled: existing?.assembled ?? false,
      updatedAt: Date.now(),
    };

    const targetVal = !next[stage];
    next[stage] = targetVal;
    // Smart cascade: checking Assembled implies Cut & Milled; checking Milled implies Cut
    if (stage === 'assembled' && targetVal) {
      next.cut = true;
      next.milled = true;
    } else if (stage === 'milled' && targetVal) {
      next.cut = true;
    }

    await db.checklistItems.put(next);
  };

  const resetRoomChecklist = async () => {
    const ids = allParts.map((p) => p.id);
    await db.checklistItems.bulkDelete(ids);
  };

  const totalSteps = allParts.length * 3;
  const completedSteps = allParts.reduce((sum, p) => {
    const s = stateMap.get(p.id);
    if (!s) return sum;
    return sum + (s.cut ? 1 : 0) + (s.milled ? 1 : 0) + (s.assembled ? 1 : 0);
  }, 0);
  const overallPct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;

  const groups = useMemo(() => {
    const map = new Map<string, { title: string; subtitle: string; parts: CutPart[] }>();

    for (const part of allParts) {
      const s = stateMap.get(part.id);
      const isFullyDone = Boolean(s?.cut && s?.milled && s?.assembled);
      if (hideCompleted && isFullyDone) continue;

      if (groupMode === 'cabinet') {
        const cab = cabinets.find((c) => c.id === part.cabinetId);
        const key = part.cabinetId;
        const entry = map.get(key) ?? {
          title: cab?.name ? `${cab.name} (${part.cabinetLabel})` : part.cabinetLabel,
          subtitle: cab
            ? `${formatDimension(cab.width, specs.unit, 0)} W × ${formatDimension(cab.height, specs.unit, 0)} H × ${formatDimension(cab.depth, specs.unit, 0)} D · ${formatJoineryLabel(cab.joineryMethod)}`
            : '',
          parts: [],
        };
        entry.parts.push(part);
        map.set(key, entry);
      } else {
        const key = materialBucket(part);
        const entry = map.get(key) ?? { title: key, subtitle: '', parts: [] };
        entry.parts.push(part);
        map.set(key, entry);
      }
    }

    return Array.from(map.values());
  }, [allParts, cabinets, groupMode, hideCompleted, stateMap, specs.unit]);

  return (
    <div className="space-y-5">
      {/* Garage Mode Header & Master Progress */}
      <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold tracking-wide text-zinc-950 uppercase dark:text-white">
              <CheckSquare className="h-4 w-4" />
              Shop Checklist — Garage Mode
            </div>
            <p className="mt-0.5 text-xs text-zinc-500">
              High-contrast workbench checkboxes · Auto-saved offline to IndexedDB
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded border border-zinc-300 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => setGroupMode('cabinet')}
                className={`min-h-10 rounded px-3 text-xs font-bold ${
                  groupMode === 'cabinet'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                By Cabinet
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('material')}
                className={`min-h-10 rounded px-3 text-xs font-bold ${
                  groupMode === 'material'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                By Material
              </button>
            </div>

            <button
              type="button"
              onClick={() => setHideCompleted((v) => !v)}
              className={`flex min-h-10 items-center gap-1.5 rounded border px-3 text-xs font-bold ${
                hideCompleted
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                  : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              {hideCompleted ? 'Remaining Only' : 'Show All'}
            </button>

            <button
              type="button"
              onClick={() => void resetRoomChecklist()}
              className="flex min-h-10 items-center gap-1.5 rounded border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Overall Progress Bar */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
            <span className="text-zinc-600 dark:text-zinc-300">
              Room Completion ({completedSteps} / {totalSteps} stages)
            </span>
            <span className="font-mono font-bold text-zinc-950 dark:text-white">
              {overallPct}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full bg-zinc-900 transition-all duration-300 dark:bg-white"
              style={{ width: `${overallPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Grouped Component Checklists */}
      <div className="space-y-4">
        {groups.map((grp) => {
          const grpTotal = grp.parts.length * 3;
          const grpDone = grp.parts.reduce((sum, p) => {
            const s = stateMap.get(p.id);
            return sum + (s?.cut ? 1 : 0) + (s?.milled ? 1 : 0) + (s?.assembled ? 1 : 0);
          }, 0);
          const grpPct = grpTotal > 0 ? Math.round((grpDone / grpTotal) * 100) : 0;

          return (
            <div
              key={grp.title}
              className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#18181b] px-4 py-2.5 text-white">
                <div>
                  <h3 className="text-xs font-bold tracking-wider uppercase">{grp.title}</h3>
                  {grp.subtitle && (
                    <p className="font-mono text-[11px] text-zinc-400">{grp.subtitle}</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-2 w-24 overflow-hidden rounded-full bg-zinc-700">
                    <div
                      className="h-full bg-white transition-all"
                      style={{ width: `${grpPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-xs font-bold">{grpPct}%</span>
                </div>
              </div>

              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {grp.parts.map((part) => {
                  const st = stateMap.get(part.id);
                  const isCut = Boolean(st?.cut);
                  const isMilled = Boolean(st?.milled);
                  const isAssembled = Boolean(st?.assembled);

                  return (
                    <div
                      key={part.id}
                      className={`flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between ${
                        isAssembled ? 'bg-zinc-50/80 dark:bg-zinc-950/50' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white dark:bg-white dark:text-zinc-950">
                            {part.cabinetLabel}
                          </span>
                          <span className="text-sm font-bold text-zinc-950 dark:text-white">
                            {part.name}
                          </span>
                          <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-bold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                            ×{part.quantity}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                          {formatDimension(part.length, specs.unit, 0)} ×{' '}
                          {formatDimension(part.width, specs.unit, 0)} ×{' '}
                          {formatDimension(part.thickness, specs.unit, 1)} ·{' '}
                          <span className="font-sans font-normal text-zinc-500">
                            {part.millingNotes[0] ?? part.materialLabel}
                          </span>
                        </div>
                      </div>

                      {/* Large Garage-Friendly 3-Stage Buttons (>= 48px tall) */}
                      <div className="grid grid-cols-3 gap-2 lg:w-[400px]">
                        {(
                          [
                            ['cut', 'Cut', isCut],
                            ['milled', 'Milled', isMilled],
                            ['assembled', 'Assembled', isAssembled],
                          ] as const
                        ).map(([stageKey, label, active]) => (
                          <button
                            key={stageKey}
                            type="button"
                            onClick={() => void toggleStage(part, stageKey)}
                            className={`flex min-h-11 items-center justify-center gap-1.5 rounded border px-3 text-xs font-bold tracking-wider uppercase transition active:scale-95 ${
                              active
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
                            }`}
                          >
                            {active && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
