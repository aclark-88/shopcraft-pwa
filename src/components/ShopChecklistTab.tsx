import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, CheckSquare, Filter, RotateCcw } from 'lucide-react';
import { db } from '../db/database';
import type { Cabinet, ChecklistPartState, CutPart } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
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
          title: `[${part.cabinetLabel}] ${cab?.name ?? ''}`,
          subtitle: cab
            ? `${formatDimension(cab.width, specs.unit)} W × ${formatDimension(cab.height, specs.unit)} H × ${formatDimension(cab.depth, specs.unit)} D`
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
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-base font-black text-slate-900 dark:text-white">
              <CheckSquare className="h-5 w-5 text-amber-500" />
              Garage Mode — Shop Workbench Checklist
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              High-contrast large tap targets · Auto-saved offline to iPad IndexedDB
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setGroupMode('cabinet')}
                className={`min-h-11 rounded-lg px-3.5 text-xs font-bold ${
                  groupMode === 'cabinet'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                By Cabinet
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('material')}
                className={`min-h-11 rounded-lg px-3.5 text-xs font-bold ${
                  groupMode === 'material'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                By Material
              </button>
            </div>

            <button
              type="button"
              onClick={() => setHideCompleted((v) => !v)}
              className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold ${
                hideCompleted
                  ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Filter className="h-4 w-4" />
              {hideCompleted ? 'Remaining Only' : 'Show All'}
            </button>

            <button
              type="button"
              onClick={() => void resetRoomChecklist()}
              className="flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
          </div>
        </div>

        {/* Overall Progress Bar */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
            <span className="text-slate-600 dark:text-slate-300">
              Room Build Progress ({completedSteps} / {totalSteps} stages)
            </span>
            <span className="font-mono text-amber-600 dark:text-amber-400">
              {overallPct}%
            </span>
          </div>
          <div className="h-4 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-300"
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
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    {grp.title}
                  </h3>
                  {grp.subtitle && (
                    <p className="font-mono text-xs text-slate-500">{grp.subtitle}</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-2.5 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{ width: `${grpPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
                    {grpPct}%
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {grp.parts.map((part) => {
                  const st = stateMap.get(part.id);
                  const isCut = Boolean(st?.cut);
                  const isMilled = Boolean(st?.milled);
                  const isAssembled = Boolean(st?.assembled);

                  return (
                    <div
                      key={part.id}
                      className={`flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between ${
                        isAssembled ? 'bg-emerald-500/5' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-black text-amber-700 dark:text-amber-300">
                            {part.cabinetLabel}
                          </span>
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {part.name}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold dark:bg-slate-800">
                            ×{part.quantity}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {formatDimension(part.length, specs.unit)} ×{' '}
                          {formatDimension(part.width, specs.unit)} ×{' '}
                          {formatDimension(part.thickness, specs.unit, 2)} ·{' '}
                          <span className="font-sans font-normal text-slate-500">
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
                            className={`flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 px-3 text-sm font-extrabold transition active:scale-95 ${
                              active
                                ? 'border-emerald-500 bg-emerald-500 text-slate-950 shadow-xs'
                                : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {active && <Check className="h-4 w-4 stroke-[3]" />}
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
