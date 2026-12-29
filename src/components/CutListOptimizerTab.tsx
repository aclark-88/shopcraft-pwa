import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  ExternalLink,
  Info,
  Layers,
  Lock,
  Mail,
  Scissors,
  Share,
  Store,
  Unlock,
  Wrench,
} from 'lucide-react';
import type {
  Cabinet,
  CabinetBuildResult,
  MaterialGroup,
  Room,
} from '../types/cabinet';
import {
  getBlumSlideSpec,
  type MaterialPricing,
  type ShopSpecs,
  type StandardSheetSize,
} from '../types/specs';
import { buildCabinet } from '../engine/cabinetEngine';
import { validateRoomBuild } from '../engine/validator';
import { calculateProjectMaterials } from '../engine/materialCalculator';
import { exportCutListToCsv } from '../engine/csvExport';
import { formatDimension } from '../utils/units';
import { emailWithOptionalFile, shareOrDownloadFile } from '../utils/ipadShare';
import { SheetDiagram } from './SheetDiagram';

interface CutListOptimizerTabProps {
  rooms: Room[];
  activeRoomId: string | undefined;
  allCabinets: Cabinet[];
  specs: ShopSpecs;
  initialSubView?: SubView;
  onUpdateSpecs: (patch: Partial<ShopSpecs>) => void;
}

type SubView = 'optimizer' | 'calculator' | 'cutlist';

const SUPPLIER_PRICING_PRESETS: {
  id: string;
  label: string;
  subtitle: string;
  pricing: Partial<MaterialPricing>;
}[] = [
  {
    id: 'homedepot',
    label: 'Home Depot (PureBond)',
    subtitle: '3/4" Birch $79 · 1/2" Birch $65 · 1/4" MDF $29',
    pricing: {
      carcassPlySheetUsd: 79,
      thinBackSheetUsd: 42,
      drawerMapleSheetUsd: 65,
      drawerBottomSheetUsd: 42,
      shakerPanelSheetUsd: 29,
      shakerHardwoodPerBdFtUsd: 7.5,
      edgeBandingPerMeterUsd: 0.45,
      blumSlidePairUsd: 36,
      blumHingeWithPlateUsd: 6.5,
    },
  },
  {
    id: 'lowes',
    label: "Lowe's (Cabinet Birch/MDF)",
    subtitle: '3/4" Birch $74 · 1/2" Birch $62 · 1/4" MDF $28',
    pricing: {
      carcassPlySheetUsd: 74,
      thinBackSheetUsd: 40,
      drawerMapleSheetUsd: 62,
      drawerBottomSheetUsd: 40,
      shakerPanelSheetUsd: 28,
      shakerHardwoodPerBdFtUsd: 7.0,
      edgeBandingPerMeterUsd: 0.45,
      blumSlidePairUsd: 36,
      blumHingeWithPlateUsd: 6.5,
    },
  },
  {
    id: 'lumberyard',
    label: 'Hardwood Dealer (UV Maple / 5×5 Baltic)',
    subtitle: '3/4" UV Maple $105 · 1/2" Baltic $78 · 4/4 Maple $8.50/bf',
    pricing: {
      carcassPlySheetUsd: 105,
      thinBackSheetUsd: 48,
      drawerMapleSheetUsd: 78,
      drawerBottomSheetUsd: 45,
      shakerPanelSheetUsd: 42,
      shakerHardwoodPerBdFtUsd: 8.5,
      edgeBandingPerMeterUsd: 0.65,
      blumSlidePairUsd: 42,
      blumHingeWithPlateUsd: 6.5,
    },
  },
];

function getRetailLookupUrls(group: MaterialGroup): { hd: string; lowes: string } {
  const queries: Record<MaterialGroup, string> = {
    carcass_ply: '3/4 in x 4 ft x 8 ft birch plywood purebond',
    carcass_back_thin: '1/4 in x 4 ft x 8 ft birch plywood',
    drawer_box_maple: '1/2 in x 4 ft x 8 ft maple birch plywood',
    drawer_bottom_ply: '1/4 in x 4 ft x 8 ft birch plywood',
    shaker_panel: '1/4 in x 4 ft x 8 ft mdf panel',
    shaker_frame_hardwood: '1x4 maple hardwood board',
  };
  const q = encodeURIComponent(queries[group]);
  return {
    hd: `https://www.homedepot.com/s/${q}`,
    lowes: `https://www.lowes.com/search?searchTerm=${q}`,
  };
}

export function CutListOptimizerTab({
  rooms,
  activeRoomId,
  allCabinets,
  specs,
  initialSubView = 'optimizer',
  onUpdateSpecs,
}: CutListOptimizerTabProps) {
  const [subView, setSubView] = useState<SubView>(initialSubView);

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>(() =>
    rooms.map((r) => r.id),
  );
  const [sheetSizeByGroup, setSheetSizeByGroup] = useState<
    Partial<Record<MaterialGroup, StandardSheetSize>>
  >({
    drawer_box_maple: '5x5',
  });
  const [selectedGroupTab, setSelectedGroupTab] = useState<MaterialGroup | 'all'>('all');
  const [sawMode, setSawMode] = useState<'track_saw' | 'table_saw'>('track_saw');

  // Keep room selection valid if rooms load after initial render
  const effectiveRoomIds = useMemo(() => {
    const valid = selectedRoomIds.filter((id) => rooms.some((r) => r.id === id));
    if (valid.length > 0) return valid;
    if (rooms.length > 0) return rooms.map((r) => r.id);
    return activeRoomId ? [activeRoomId] : [];
  }, [selectedRoomIds, rooms, activeRoomId]);

  const toggleRoom = (roomId: string) => {
    setSelectedRoomIds((prev) => {
      const base = prev.length > 0 ? prev : rooms.map((r) => r.id);
      if (base.includes(roomId)) {
        if (base.length === 1) return base; // keep at least 1 room selected
        return base.filter((id) => id !== roomId);
      }
      return [...base, roomId];
    });
  };

  const scopedCabinets = useMemo(
    () => allCabinets.filter((c) => effectiveRoomIds.includes(c.roomId)),
    [allCabinets, effectiveRoomIds],
  );

  const buildResults = useMemo<CabinetBuildResult[]>(
    () => scopedCabinets.map((c) => buildCabinet(c, specs)),
    [scopedCabinets, specs],
  );

  const activeKerf = sawMode === 'track_saw' ? specs.bladeKerf : specs.tableSawKerf;

  const materialCalc = useMemo(
    () =>
      calculateProjectMaterials(buildResults, specs, {
        sheetSizeByGroup,
        kerfMm: activeKerf,
        lockGrainDirection: specs.lockGrainDirection,
      }),
    [buildResults, specs, sheetSizeByGroup, activeKerf],
  );

  const allIssues = useMemo(() => {
    return rooms
      .filter((r) => effectiveRoomIds.includes(r.id))
      .flatMap((room) =>
        validateRoomBuild(
          room,
          buildResults.filter((b) => b.cabinet.roomId === room.id),
          specs,
        ),
      );
  }, [rooms, effectiveRoomIds, buildResults, specs]);

  const handleExportCsv = async () => {
    const csv = exportCutListToCsv(buildResults, specs);
    const filename = `shopcraft-cutlist-${new Date().toISOString().slice(0, 10)}.csv`;
    const file = new File([csv], filename, { type: 'text/csv;charset=utf-8' });
    await shareOrDownloadFile(file, {
      title: `ShopCraft Cut List (${filename})`,
      preferDownloadOnDesktop: true,
    });
  };

  const handleEmailShoppingList = async () => {
    const roomNames = rooms
      .filter((r) => effectiveRoomIds.includes(r.id))
      .map((r) => r.name)
      .join(' + ');
    const csv = exportCutListToCsv(buildResults, specs);
    const filename = `shopcraft-cutlist-${new Date().toISOString().slice(0, 10)}.csv`;
    const file = new File([csv], filename, { type: 'text/csv;charset=utf-8' });

    const sheetLines = materialCalc.sheetOrderLines.map(
      (l) =>
        `• ${l.materialLabel}: ${l.exactSheetsNeeded} sheets exact (${l.recommendedSheetsToBuy} recommended) — ~$${Math.round(l.estimatedCostUsd)}`,
    );
    const slideLines = Object.entries(materialCalc.hardware.slidesByLength)
      .filter(([, count]) => count > 0)
      .map(
        ([len, count]) =>
          `• ${len}mm Blum ${materialCalc.hardware.blumSlideSeriesLabel}: ${count} pairs`,
      );
    const edgeFeetWithWaste = Math.round(materialCalc.edgeBanding.withWasteLinearMeters * 3.28084);

    const body = [
      `ShopCraft Material & Cut List — ${roomNames || 'Project'}`,
      `Cabinets: ${buildResults.length} units · Total Cut Parts: ${materialCalc.totalPartsCount}`,
      '',
      'SHEET GOODS:',
      ...sheetLines,
      '',
      'HARDWOOD & EDGE BANDING:',
      `• Shaker Hardwood (${materialCalc.hardwood.nominalStock}): ${materialCalc.hardwood.grossBoardFeetToOrder} gross bd ft (${materialCalc.hardwood.totalLinearFeet} lin ft)`,
      `• Edge Banding: ${materialCalc.edgeBanding.rolls250FtNeeded} roll(s) (${edgeFeetWithWaste} lin ft w/ waste)`,
      '',
      'BLUM HARDWARE & JOINERY:',
      `• Blum Clip Top Blumotion 110° Hinges + Plates: ${materialCalc.hardware.hingesCount}`,
      ...slideLines,
      `• Connectors / Fasteners Est.: ${materialCalc.hardware.totalJoineryConnectors}`,
      '',
      `ESTIMATED TOTAL MATERIAL BUDGET: ~$${Math.round(materialCalc.subtotals.grandTotalUsd).toLocaleString()}`,
    ].join('\n');

    await emailWithOptionalFile({
      subject: `ShopCraft Cut List & Materials — ${roomNames || 'Project'}`,
      body,
      file,
    });
  };

  const updatePricing = (patch: Partial<MaterialPricing>) => {
    onUpdateSpecs({ pricing: { ...specs.pricing, ...patch } });
  };

  const totalSheetsExact = materialCalc.sheetOrderLines.reduce(
    (s, l) => s + l.exactSheetsNeeded,
    0,
  );
  const visibleOptimizations =
    selectedGroupTab === 'all'
      ? materialCalc.sheetOptimizations
      : materialCalc.sheetOptimizations.filter((o) => o.materialGroup === selectedGroupTab);

  return (
    <div className="space-y-5">
      {/* Multi-Room Scope Bar + Sub-View Switcher (Clean Architectural Style) */}
      <div className="flex flex-col gap-3 rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="mb-1.5 text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
            Multi-Room Scope (Combine Rooms to Minimize Sheet Waste)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {rooms.map((room) => {
              const checked = effectiveRoomIds.includes(room.id);
              const count = allCabinets.filter((c) => c.roomId === room.id).length;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => toggleRoom(room.id)}
                  className={`min-h-9 rounded border px-3 text-xs font-semibold transition ${
                    checked
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                      : 'border-zinc-300 bg-white text-zinc-600 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400'
                  }`}
                >
                  {checked ? '✓ ' : ''}
                  {room.name} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded border border-zinc-300 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-950">
            {(
              [
                ['calculator', 'Material Calculator', Calculator],
                ['cutlist', 'Cut List & Blum', Layers],
                ['optimizer', 'Sheet Optimizer', Scissors],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubView(key)}
                className={`flex min-h-9 items-center gap-1.5 rounded px-3 text-xs font-bold transition ${
                  subView === key
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="flex min-h-10 items-center gap-1.5 rounded border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <Share className="h-3.5 w-3.5" />
            Share / CSV
          </button>
          <button
            type="button"
            onClick={() => void handleEmailShoppingList()}
            className="flex min-h-10 items-center gap-1.5 rounded border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <Mail className="h-3.5 w-3.5" />
            Email List
          </button>
        </div>
      </div>

      {/* Live Master Construction Summary & Quick-Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold tracking-[0.12em] text-zinc-500 uppercase">
              Back:
            </span>
            <div className="inline-flex rounded border border-zinc-300 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => onUpdateSpecs({ backStyle: 'captured_nailers' })}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
                  specs.backStyle === 'captured_nailers'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                1/4&quot; Groove + 3/4&quot; Nailers
              </button>
              <button
                type="button"
                onClick={() => onUpdateSpecs({ backStyle: 'full_inset' })}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
                  specs.backStyle === 'full_inset'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Full 3/4&quot; Back
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold tracking-[0.12em] text-zinc-500 uppercase">
              Bottom:
            </span>
            <div className="inline-flex rounded border border-zinc-300 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => onUpdateSpecs({ bottomStyle: 'between_sides' })}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
                  (specs.bottomStyle ?? 'between_sides') === 'between_sides'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Captured Bottom (768mm Sides)
              </button>
              <button
                type="button"
                onClick={() => onUpdateSpecs({ bottomStyle: 'sides_on_bottom' })}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
                  specs.bottomStyle === 'sides_on_bottom'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Sides on Bottom
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold tracking-[0.12em] text-zinc-500 uppercase">
              Toe-Kick ({specs.toeKickHeight}mm):
            </span>
            <div className="inline-flex rounded border border-zinc-300 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => onUpdateSpecs({ toeKickStyle: 'separate_ladder' })}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
                  specs.toeKickStyle === 'separate_ladder'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Separate Ladder
              </button>
              <button
                type="button"
                onClick={() => onUpdateSpecs({ toeKickStyle: 'axilo_legs' })}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
                  specs.toeKickStyle === 'axilo_legs'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                AXILO Feet
              </button>
            </div>
          </div>
        </div>

        <div className="text-xs font-mono font-semibold text-zinc-600 dark:text-zinc-300">
          Base Box: <span className="text-zinc-950 dark:text-white">768mm</span> + {specs.toeKickHeight}mm Base ={' '}
          <span className="text-zinc-950 dark:text-white">{768 + specs.toeKickHeight}mm</span>
        </div>
      </div>

      {/* Crisp Architectural Summary Strip */}
      <div className="grid grid-cols-2 divide-x divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 lg:grid-cols-4">
        <div className="p-4">
          <div className="text-[10px] font-bold tracking-[0.12em] text-zinc-500 uppercase">
            Total Sheet Goods
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-zinc-950 dark:text-white">
            {totalSheetsExact} sheets
          </div>
          <div className="text-xs text-zinc-500">
            {materialCalc.totalPartsCount} cut pieces · {activeKerf}mm kerf
          </div>
        </div>

        <div className="p-4">
          <div className="text-[10px] font-bold tracking-[0.12em] text-zinc-500 uppercase">
            Shaker Hardwood ({materialCalc.hardwood.nominalStock.split(' ')[0]})
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-zinc-950 dark:text-white">
            {materialCalc.hardwood.grossBoardFeetToOrder} bd ft
          </div>
          <div className="text-xs text-zinc-500">
            {materialCalc.hardwood.netBoardFeet} net + {materialCalc.hardwood.millingWasteFactorPercent}% milling ·{' '}
            {materialCalc.hardwood.totalLinearFeet} lin ft
          </div>
        </div>

        <div className="p-4">
          <div className="text-[10px] font-bold tracking-[0.12em] text-zinc-500 uppercase">
            Hardware &amp; Banding
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-zinc-950 dark:text-white">
            {materialCalc.hardware.totalSlidePairs} slides · {materialCalc.hardware.hingesCount} hinges
          </div>
          <div className="text-xs text-zinc-500">
            {materialCalc.edgeBanding.withWasteLinearMeters}m banding ({materialCalc.edgeBanding.rolls50FtNeeded}×50ft)
            {materialCalc.hardware.axiloLegsCount > 0
              ? ` · ${materialCalc.hardware.axiloLegsCount} AXILO legs`
              : materialCalc.hardware.toeKickLadderBasesCount > 0
                ? ` · ${materialCalc.hardware.toeKickLadderBasesCount} ladder bases`
                : ''}
          </div>
        </div>

        <div className="bg-zinc-900 p-4 text-white dark:bg-zinc-100 dark:text-zinc-950">
          <div className="text-[10px] font-bold tracking-[0.12em] uppercase opacity-70">
            Est. Material Budget
          </div>
          <div className="mt-1 font-mono text-2xl font-bold">
            ${materialCalc.subtotals.grandTotalUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-xs opacity-75">
            Includes {specs.pricing.wasteContingencyPercent}% sheet contingency
          </div>
        </div>
      </div>

      {/* SUB-VIEW 1: SHEET BREAKDOWN OPTIMIZER */}
      {subView === 'optimizer' && (
        <div className="space-y-4">
          {/* Optimizer Controls (Unified Architectural Millwork Style) */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSawMode('track_saw')}
                className={`min-h-9 rounded border px-3 text-xs font-semibold transition ${
                  sawMode === 'track_saw'
                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                    : 'border-zinc-300 bg-white text-zinc-600 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                }`}
              >
                Festool Track Saw ({specs.bladeKerf}mm kerf)
              </button>
              <button
                type="button"
                onClick={() => setSawMode('table_saw')}
                className={`min-h-9 rounded border px-3 text-xs font-semibold transition ${
                  sawMode === 'table_saw'
                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                    : 'border-zinc-300 bg-white text-zinc-600 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                }`}
              >
                DeWalt 10&quot; Table Saw ({specs.tableSawKerf}mm kerf)
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSpecs({ lockGrainDirection: !specs.lockGrainDirection })
                }
                className={`flex min-h-9 items-center gap-1.5 rounded border px-3 text-xs font-semibold transition ${
                  specs.lockGrainDirection
                    ? 'border-zinc-900 bg-zinc-100 text-zinc-950 dark:border-zinc-400 dark:bg-zinc-800 dark:text-white'
                    : 'border-zinc-300 bg-white text-zinc-600 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                }`}
              >
                {specs.lockGrainDirection ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
                Grain Lock: {specs.lockGrainDirection ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Material Group Tabs */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedGroupTab('all')}
                className={`min-h-9 rounded border px-2.5 text-xs font-bold transition ${
                  selectedGroupTab === 'all'
                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                }`}
              >
                All Materials
              </button>
              {materialCalc.sheetOptimizations.map((opt) => (
                <button
                  key={opt.materialGroup}
                  type="button"
                  onClick={() => setSelectedGroupTab(opt.materialGroup)}
                  className={`min-h-9 rounded border px-2.5 text-xs font-bold transition ${
                    selectedGroupTab === opt.materialGroup
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                  }`}
                >
                  {opt.materialLabel.split('(')[0].trim()} ({opt.sheets.length})
                </button>
              ))}
            </div>
          </div>

          {/* Per-Material Sheet Diagrams */}
          {visibleOptimizations.map((group) => (
            <div key={group.materialGroup} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                    {group.materialLabel} — {group.sheets.length} Sheet
                    {group.sheets.length === 1 ? '' : 's'} ({group.overallYieldPercent}% yield ·{' '}
                    {group.overallWastePercent}% waste)
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {group.totalPartInstances} pieces nested using rip-first guillotine strips
                  </p>
                </div>

                {/* Per-material sheet size toggle (4x8 vs 5x5 Baltic Birch) */}
                <div className="flex rounded border border-zinc-300 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-950">
                  {(['4x8', '5x5'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() =>
                        setSheetSizeByGroup((prev) => ({
                          ...prev,
                          [group.materialGroup]: sz,
                        }))
                      }
                      className={`min-h-8 rounded px-3 text-xs font-bold transition ${
                        group.sheetSize === sz
                          ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {sz === '4x8' ? '4×8 Sheet' : '5×5 Baltic'}
                    </button>
                  ))}
                </div>
              </div>

              {group.unplacedParts.length > 0 && (
                <div className="rounded-md border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                  <strong>Oversized parts couldn&apos;t fit on {group.sheetSize}:</strong>{' '}
                  {group.unplacedParts
                    .map((u) => `[${u.cabinetLabel}] ${u.partName} (${Math.round(u.length)}×${Math.round(u.width)}mm)`)
                    .join(', ')}
                  . Switch to 4×8 sheet or disable Grain Lock.
                </div>
              )}

              <div className="grid grid-cols-1 gap-4">
                {group.sheets.map((sheet) => (
                  <SheetDiagram
                    key={`${group.materialGroup}-${sheet.sheetIndex}`}
                    sheet={sheet}
                    unit={specs.unit}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB-VIEW 2: MATERIAL & COST CALCULATOR */}
      {subView === 'calculator' && (
        <div className="space-y-5">
          {/* Live Retail Supplier Pricing Presets (Home Depot / Lowe's / Hardwood Dealer) */}
          <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="mb-2.5 flex items-center gap-2 text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
              <Store className="h-3.5 w-3.5 text-zinc-700 dark:text-zinc-300" />
              Supplier Price Presets (One-Tap Load + Live Store Lookup)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {SUPPLIER_PRICING_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updatePricing(preset.pricing)}
                  className="min-h-14 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-left transition hover:border-zinc-900 hover:bg-white dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-400"
                >
                  <div className="text-xs font-bold text-zinc-950 dark:text-white">
                    {preset.label}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-zinc-500">
                    {preset.subtitle}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Sheet Goods Shopping List */}
          <div className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                  1. Sheet Goods Order Sheet
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Driven by the rip-first sheet optimizer · Edit $/sheet to update budget
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-zinc-500">Contingency %:</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={specs.pricing.wasteContingencyPercent}
                  onChange={(e) =>
                    updatePricing({
                      wasteContingencyPercent: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="h-9 w-16 rounded border border-zinc-300 bg-zinc-50 px-2 font-mono font-bold dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="bg-[#18181b] text-[10px] font-bold tracking-[0.12em] text-white uppercase">
                    <th className="px-4 py-2.5">Material</th>
                    <th className="px-3 py-2.5">Size</th>
                    <th className="px-3 py-2.5">Exact</th>
                    <th className="px-3 py-2.5">Order Qty</th>
                    <th className="px-3 py-2.5">Net Sq Ft / Waste</th>
                    <th className="px-3 py-2.5">Store Check</th>
                    <th className="px-3 py-2.5">Unit ($)</th>
                    <th className="px-4 py-2.5 text-right">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-mono dark:divide-zinc-800/80">
                  {materialCalc.sheetOrderLines.map((line) => {
                    const links = getRetailLookupUrls(line.materialGroup);
                    return (
                    <tr key={line.materialGroup} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="px-4 py-2.5 font-sans font-semibold text-zinc-950 dark:text-white">
                        {line.materialLabel}
                      </td>
                      <td className="px-3 py-2.5">{line.sheetSize}</td>
                      <td className="px-3 py-2.5">{line.exactSheetsNeeded}</td>
                      <td className="px-3 py-2.5 font-bold text-zinc-950 dark:text-white">
                        {line.recommendedSheetsToBuy} sheets
                      </td>
                      <td className="px-3 py-2.5 text-zinc-500">
                        {line.netAreaSqFt} sq ft · {line.wastePercent}% waste
                      </td>
                      <td className="px-3 py-2.5 font-sans">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={links.hd}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-700 hover:border-zinc-900 hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                          >
                            HD <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                          <a
                            href={links.lowes}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-700 hover:border-zinc-900 hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                          >
                            Lowe&apos;s <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={line.unitPriceUsd}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            if (line.materialGroup === 'carcass_ply')
                              updatePricing({ carcassPlySheetUsd: val });
                            else if (line.materialGroup === 'carcass_back_thin')
                              updatePricing({ thinBackSheetUsd: val });
                            else if (line.materialGroup === 'drawer_box_maple')
                              updatePricing({ drawerMapleSheetUsd: val });
                            else if (line.materialGroup === 'drawer_bottom_ply')
                              updatePricing({ drawerBottomSheetUsd: val });
                            else if (line.materialGroup === 'shaker_panel')
                              updatePricing({ shakerPanelSheetUsd: val });
                          }}
                          className="h-8 w-20 rounded border border-zinc-300 bg-zinc-50 px-2 font-mono font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-zinc-950 dark:text-white">
                        ${line.estimatedCostUsd.toFixed(2)}
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Solid Hardwood Board-Foot Calculator */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                    2. Solid Hardwood ({materialCalc.hardwood.nominalStock})
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Shaker stiles, rails &amp; scribe fillers · Includes {materialCalc.hardwood.millingWasteFactorPercent}% rough milling waste
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-zinc-500">$/bf:</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={specs.pricing.shakerHardwoodPerBdFtUsd}
                    onChange={(e) =>
                      updatePricing({
                        shakerHardwoodPerBdFtUsd: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="h-8 w-20 rounded border border-zinc-300 bg-zinc-50 px-2 font-mono font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              </div>

              <div className="mb-3 grid grid-cols-3 divide-x divide-zinc-200 rounded border border-zinc-200 bg-zinc-50 py-2.5 text-center dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
                <div>
                  <div className="text-[10px] font-semibold text-zinc-500 uppercase">Net Bd Ft</div>
                  <div className="font-mono text-lg font-bold">{materialCalc.hardwood.netBoardFeet}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold text-zinc-500 uppercase">Order Gross</div>
                  <div className="font-mono text-lg font-bold text-zinc-950 dark:text-white">
                    {materialCalc.hardwood.grossBoardFeetToOrder} bf
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold text-zinc-500 uppercase">Est. Cost</div>
                  <div className="font-mono text-lg font-bold">
                    ${materialCalc.hardwood.estimatedCostUsd.toFixed(0)}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                {materialCalc.hardwood.byWidth.map((row) => (
                  <div
                    key={row.widthMm}
                    className="flex items-center justify-between rounded border border-zinc-100 bg-zinc-50 px-3 py-2 font-mono dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <span>
                      Width {formatDimension(row.widthMm, specs.unit, 0)} ({row.pieceCount} pcs)
                    </span>
                    <span className="text-zinc-600 dark:text-zinc-300">
                      {row.linearFeet} lin ft ({row.linearMeters}m) · {row.netBoardFeet} bf
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Hardware BOM & Edge Banding */}
            <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
                <Wrench className="h-4 w-4 text-zinc-600 dark:text-zinc-400" />
                3. Hardware BOM, Edge Banding &amp; Finish
              </h3>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded border border-zinc-100 bg-zinc-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div>
                    <div className="font-semibold text-zinc-950 dark:text-white">
                      {materialCalc.hardware.blumSlideSeriesLabel}
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500">
                      21&quot; (533mm): {materialCalc.hardware.slidesByLength[533]} · 18&quot; (457mm):{' '}
                      {materialCalc.hardware.slidesByLength[457]} · 15&quot; (381mm):{' '}
                      {materialCalc.hardware.slidesByLength[381]}
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold text-zinc-950 dark:text-white">
                      {materialCalc.hardware.totalSlidePairs} pairs
                    </div>
                    <div className="text-zinc-500">${materialCalc.hardware.slidesCostUsd.toFixed(2)}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded border border-zinc-100 bg-zinc-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div>
                    <div className="font-semibold text-zinc-950 dark:text-white">
                      Blum Clip Top Blumotion 110° Hinges + Plates
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Plus {materialCalc.hardware.shelfPinsCount}× 5mm shelf pins
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold">{materialCalc.hardware.hingesCount} sets</div>
                    <div className="text-zinc-500">${materialCalc.hardware.hingesCostUsd.toFixed(2)}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded border border-zinc-100 bg-zinc-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div>
                    <div className="font-semibold text-zinc-950 dark:text-white">
                      Carcass Joinery &amp; Fasteners
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500">
                      {[
                        materialCalc.hardware.screwStapleCount > 0
                          ? `Cabinet screws/staples: ~${materialCalc.hardware.screwStapleCount}`
                          : null,
                        materialCalc.hardware.dominoConnectorsCount > 0
                          ? `Domino tenons: ~${materialCalc.hardware.dominoConnectorsCount}`
                          : null,
                        materialCalc.hardware.zetaP2ConnectorsCount > 0
                          ? `Lamello Zeta P2: ~${materialCalc.hardware.zetaP2ConnectorsCount}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'No carcass joints'}
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold">{materialCalc.hardware.totalJoineryConnectors} pcs</div>
                    <div className="text-zinc-500">${materialCalc.hardware.connectorsCostUsd.toFixed(2)}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded border border-zinc-100 bg-zinc-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div>
                    <div className="font-semibold text-zinc-950 dark:text-white">
                      Edge Banding ({materialCalc.edgeBanding.thicknessMm}mm)
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500">
                      {materialCalc.edgeBanding.netLinearMeters}m net → {materialCalc.edgeBanding.withWasteLinearMeters}m w/ 15% trim
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold">
                      {materialCalc.edgeBanding.rolls50FtNeeded}×50ft (or {materialCalc.edgeBanding.rolls250FtNeeded}×250ft)
                    </div>
                    <div className="text-zinc-500">${materialCalc.edgeBanding.estimatedCostUsd.toFixed(2)}</div>
                  </div>
                </div>

                <div className="rounded border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                  <div className="font-semibold">Finish &amp; Glue Estimate</div>
                  <div className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                    Shaker fronts ({materialCalc.finishEstimate.shakerFrontSurfaceSqFt} sq ft):{' '}
                    <strong>{materialCalc.finishEstimate.recommendedPrimerQuarts} qt primer</strong>,{' '}
                    <strong>{materialCalc.finishEstimate.recommendedTopcoatQuarts} qt topcoat</strong> · Maple drawer clear coat:{' '}
                    <strong>{materialCalc.finishEstimate.recommendedDrawerClearQuarts} qt</strong> · Wood glue:{' '}
                    <strong>~{materialCalc.finishEstimate.estimatedWoodGlueOz} oz</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-VIEW 3: FULL CUT LIST, BLUM SPEC SHEET & VALIDATION */}
      {subView === 'cutlist' && (
        <div className="space-y-4">
          {allIssues.length > 0 && (
            <div className="space-y-2">
              {allIssues.map((issue) => (
                <div
                  key={issue.id}
                  className={`flex items-start gap-2.5 rounded-md border p-3 text-xs ${
                    issue.severity === 'error'
                      ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
                  }`}
                >
                  {issue.severity === 'info' ? (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-700 dark:text-zinc-300" />
                  )}
                  <div>
                    <div className="font-bold">
                      {issue.cabinetLabel ? `[${issue.cabinetLabel}] ` : ''}
                      {issue.message}
                    </div>
                    <div className="opacity-80">{issue.suggestion}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Blum Drawer Box Spec Table */}
          {buildResults.some((r) => r.drawers.length > 0) && (
            <div className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                  Blum Undermount Drawer Box Spec Sheet ({materialCalc.hardware.blumSlideSeriesLabel})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="bg-[#18181b] text-[10px] font-bold tracking-[0.12em] text-white uppercase">
                      <th className="px-4 py-2.5">Cab / Drawer</th>
                      <th className="px-3 py-2.5">32mm Front H</th>
                      <th className="px-3 py-2.5">
                        Slide Bottom H (Deck / Side Bot)
                      </th>
                      <th className="px-3 py-2.5">37mm Screw Line</th>
                      <th className="px-3 py-2.5">
                        Sub-Front &amp; Back W (Open −{getBlumSlideSpec(specs).insideWidthDeduction}mm)
                      </th>
                      <th className="px-3 py-2.5">Outside Box W</th>
                      <th className="px-3 py-2.5">Max Box H</th>
                      <th className="px-3 py-2.5">Slide / Rear Notch</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 font-mono dark:divide-zinc-800/80">
                    {buildResults.flatMap((r) =>
                      r.drawers.map((d) => (
                        <tr key={`${r.cabinet.id}-${d.slotId}`} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                          <td className="px-4 py-2.5 font-sans font-semibold text-zinc-950 dark:text-white">
                            [{r.cabinet.label}] #{d.drawerIndexFromBottom} {d.label}
                          </td>
                          <td className="px-3 py-2.5">{formatDimension(d.frontHeight, specs.unit, 0)}</td>
                          <td className="px-3 py-2.5 font-bold text-amber-700 dark:text-amber-400">
                            {formatDimension(d.slideBottomFromInsideDeckMm, specs.unit, 1)}{' '}
                            <span className="font-normal text-zinc-500">
                              ({formatDimension(d.slideBottomFromSideBottomMm, specs.unit, 1)})
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-zinc-700 dark:text-zinc-300">
                            {formatDimension(d.slideScrewLineFromSideBottomMm, specs.unit, 1)}
                          </td>
                          <td className="px-3 py-2.5 font-bold text-zinc-950 dark:text-white">
                            {formatDimension(d.insideWidth, specs.unit, 1)}
                          </td>
                          <td className="px-3 py-2.5">{formatDimension(d.outsideWidth, specs.unit, 1)}</td>
                          <td className="px-3 py-2.5">{formatDimension(d.maxBoxHeight, specs.unit, 1)}</td>
                          <td className="px-3 py-2.5 text-[11px] text-zinc-500">
                            {formatDimension(d.slideLength, specs.unit, 0)} · {Math.ceil(Math.max(0, d.rearNotchWidth - specs.drawerBoxThickness) + 2)}×{d.rearNotchHeight}mm back
                          </td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Full Parts Table (Signature Solid Charcoal Header Bar) */}
          <div className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="bg-[#18181b] text-[10px] font-bold tracking-[0.12em] text-white uppercase">
                    <th className="px-4 py-2.5">Cab</th>
                    <th className="px-3 py-2.5">Part</th>
                    <th className="px-3 py-2.5">Material</th>
                    <th className="px-3 py-2.5">Qty</th>
                    <th className="px-3 py-2.5">Length × Width × Thick</th>
                    <th className="px-3 py-2.5">Milling &amp; Finish Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {buildResults.flatMap((r) =>
                    r.parts.map((part) => (
                      <tr key={part.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="px-4 py-2.5 font-mono font-bold text-zinc-950 dark:text-white">
                          {part.cabinetLabel}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-zinc-900 dark:text-white">
                          {part.name}
                        </td>
                        <td className="px-3 py-2.5 text-zinc-500">{part.materialLabel}</td>
                        <td className="px-3 py-2.5 font-mono font-bold">×{part.quantity}</td>
                        <td className="px-3 py-2.5 font-mono">
                          {formatDimension(part.length, specs.unit, 0)} ×{' '}
                          {formatDimension(part.width, specs.unit, 0)} ×{' '}
                          {formatDimension(part.thickness, specs.unit, 1)}
                        </td>
                        <td className="px-3 py-2.5 text-zinc-500">
                          {part.millingNotes[0] ?? '—'}
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
