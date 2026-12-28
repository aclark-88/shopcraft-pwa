import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Refrigerator,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ApplianceCategory,
  AppliancePanelLayout,
  Cabinet,
  RoomWall,
} from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import {
  buildCabinetFromAppliance,
  CURATED_APPLIANCE_PRESETS,
  type ApplianceSpecPreset,
  lookupApplianceSpecs,
} from '../engine/applianceService';
import { buildCabinet } from '../engine/cabinetEngine';
import { formatDimension } from '../utils/units';
import { DimensionInput } from './DimensionInput';

interface ApplianceModalProps {
  open: boolean;
  onClose: () => void;
  roomId: string;
  walls: RoomWall[];
  defaultWallId: string;
  existingCabinets: Cabinet[];
  specs: ShopSpecs;
  geminiApiKey: string;
  onAddAppliance: (cabinet: Cabinet) => Promise<void>;
}

const PANEL_LAYOUT_OPTIONS: { id: AppliancePanelLayout; label: string }[] = [
  { id: 'single', label: 'Single Panel' },
  { id: 'french_door', label: 'French Door + Freezer' },
  { id: 'bottom_freezer', label: 'Door + Bottom Freezer' },
  { id: 'drawer_split', label: '2-Drawer Split' },
];

export function ApplianceModal({
  open,
  onClose,
  roomId,
  walls,
  defaultWallId,
  existingCabinets,
  specs,
  geminiApiKey,
  onAddAppliance,
}: ApplianceModalProps) {
  const [queryOrUrl, setQueryOrUrl] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState<string | null>(null);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(CURATED_APPLIANCE_PRESETS[0].id);
  const [name, setName] = useState(CURATED_APPLIANCE_PRESETS[0].name);
  const [brandModel, setBrandModel] = useState(CURATED_APPLIANCE_PRESETS[0].brandModel);
  const [sourceUrl, setSourceUrl] = useState('');
  const [category, setCategory] = useState<ApplianceCategory>(CURATED_APPLIANCE_PRESETS[0].category);
  const [installMode, setInstallMode] = useState<'opening' | 'cabinet_cutout'>(
    CURATED_APPLIANCE_PRESETS[0].installMode,
  );
  const [widthMm, setWidthMm] = useState(CURATED_APPLIANCE_PRESETS[0].overallWidthMm);
  const [heightMm, setHeightMm] = useState(CURATED_APPLIANCE_PRESETS[0].overallHeightMm);
  const [depthMm, setDepthMm] = useState(CURATED_APPLIANCE_PRESETS[0].overallDepthMm);
  const [cutoutWidthMm, setCutoutWidthMm] = useState(560);
  const [cutoutHeightMm, setCutoutHeightMm] = useState(450);
  const [panelReady, setPanelReady] = useState(CURATED_APPLIANCE_PRESETS[0].panelReadyDefault);
  const [panelLayout, setPanelLayout] = useState<AppliancePanelLayout>(
    CURATED_APPLIANCE_PRESETS[0].defaultPanelLayout,
  );
  const [applianceFinish, setApplianceFinish] = useState<
    'stainless' | 'black_stainless' | 'matte_black'
  >(CURATED_APPLIANCE_PRESETS[0].defaultFinish);
  const [leftEndPanel, setLeftEndPanel] = useState(false);
  const [rightEndPanel, setRightEndPanel] = useState(true);
  const [clearanceNotes, setClearanceNotes] = useState(
    CURATED_APPLIANCE_PRESETS[0].clearanceNotes,
  );
  const [wallId, setWallId] = useState(defaultWallId);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (open) {
      setWallId(defaultWallId);
    }
  }, [open, defaultWallId]);

  const applyPreset = (p: ApplianceSpecPreset) => {
    setSelectedPresetId(p.id);
    setName(p.name);
    setBrandModel(p.brandModel);
    setSourceUrl(p.sourceUrl ?? '');
    setCategory(p.category);
    setInstallMode(p.installMode);
    setWidthMm(p.overallWidthMm);
    setHeightMm(p.overallHeightMm);
    setDepthMm(p.overallDepthMm);
    if (p.cutoutWidthMm) setCutoutWidthMm(p.cutoutWidthMm);
    if (p.cutoutHeightMm) setCutoutHeightMm(p.cutoutHeightMm);
    setPanelReady(p.panelReadyDefault);
    setPanelLayout(p.defaultPanelLayout);
    setApplianceFinish(p.defaultFinish);
    setLeftEndPanel(p.category === 'refrigerator' || p.category === 'wine_fridge');
    setRightEndPanel(true);
    setClearanceNotes(p.clearanceNotes);
    setFetchMsg(null);
  };

  const handleAutoFetch = async () => {
    if (!queryOrUrl.trim()) return;
    setFetching(true);
    setFetchMsg(null);
    try {
      const spec = await lookupApplianceSpecs({
        apiKey: geminiApiKey,
        queryOrUrl,
      });
      setSelectedPresetId('fetched');
      setName(spec.name);
      setBrandModel(spec.brandModel);
      setSourceUrl(spec.sourceUrl ?? '');
      setCategory(spec.category);
      setInstallMode(spec.installMode);
      setWidthMm(spec.overallWidthMm);
      setHeightMm(spec.overallHeightMm);
      setDepthMm(spec.overallDepthMm);
      if (spec.cutoutWidthMm) setCutoutWidthMm(spec.cutoutWidthMm);
      if (spec.cutoutHeightMm) setCutoutHeightMm(spec.cutoutHeightMm);
      setPanelReady(spec.panelReadyCapable);
      setPanelLayout(spec.recommendedPanelLayout);
      setClearanceNotes(spec.clearanceNotes);
      setFetchMsg(
        spec.sourceMethod === 'gemini_live_search'
          ? `Fetched live specs for ${spec.brandModel} (${formatDimension(spec.overallWidthMm, specs.unit, 0)} W × ${formatDimension(spec.overallHeightMm, specs.unit, 0)} H × ${formatDimension(spec.overallDepthMm, specs.unit, 0)} D).`
          : 'Parsed dimensions offline from link/model. Add a Gemini API key in Shop Specs for live Home Depot / Lowe’s spec-sheet lookup.',
      );
    } catch (err) {
      setFetchMsg(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setFetching(false);
    }
  };

  const previewCabinet = useMemo(() => {
    const prefixMap: Record<ApplianceCategory, string> = {
      dishwasher: 'DW',
      refrigerator: 'REF',
      wine_fridge: 'FR',
      range: 'RNG',
      cooktop: 'IC',
      coffee_machine: 'APP',
      wall_oven: 'OV',
      microwave_drawer: 'MW',
      range_hood: 'HD',
      other: 'APP',
    };
    const prefix = prefixMap[category] || 'APP';
    const nextNum = existingCabinets.filter((c) => c.label.startsWith(prefix)).length + 1;
    return buildCabinetFromAppliance({
      roomId,
      wallId: wallId || walls[0]?.id || 'wall-default',
      label: `${prefix}${nextNum}`,
      name,
      brandModel,
      sourceUrl: sourceUrl.trim() || undefined,
      category,
      installMode,
      widthMm,
      heightMm,
      depthMm,
      cutoutWidthMm,
      cutoutHeightMm,
      leftEndPanel,
      rightEndPanel,
      panelReady,
      panelLayout,
      applianceFinish,
      clearanceNotes,
      joineryMethod: specs.defaultJoineryMethod,
      specs,
    });
  }, [
    category,
    existingCabinets,
    roomId,
    wallId,
    walls,
    name,
    brandModel,
    sourceUrl,
    installMode,
    widthMm,
    heightMm,
    depthMm,
    cutoutWidthMm,
    cutoutHeightMm,
    leftEndPanel,
    rightEndPanel,
    panelReady,
    panelLayout,
    applianceFinish,
    clearanceNotes,
    specs,
  ]);

  const liveBuild = useMemo(() => buildCabinet(previewCabinet, specs), [previewCabinet, specs]);

  if (!open) return null;

  const handleConfirm = async () => {
    setAdding(true);
    try {
      await onAddAppliance(previewCabinet);
      onClose();
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 backdrop-blur-xs sm:p-5">
      <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 bg-[#18181b] px-5 py-3.5 text-white dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <Refrigerator className="h-4 w-4 text-zinc-300" />
            <div>
              <h2 className="text-sm font-bold tracking-wider uppercase">
                Appliance Studio &amp; Auto Spec Lookup
              </h2>
              <p className="text-[11px] text-zinc-400">
                Paste a Home Depot / Lowe&apos;s URL or model # to auto-grab cutout specs · Toggle Panel-Ready on any appliance
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Appliance Studio"
            className="flex h-9 w-9 items-center justify-center rounded border border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Home Depot / Lowe's / Model # Live Lookup Bar */}
        <div className="border-b border-zinc-200 bg-zinc-50 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Globe className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={queryOrUrl}
                onChange={(e) => setQueryOrUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAutoFetch();
                }}
                placeholder='Paste Home Depot / Lowe’s URL or model # (e.g. "Bosch SHV78CM3N" or "Sub-Zero DET3650CI")'
                className="h-10 w-full rounded border border-zinc-300 bg-white pr-3 pl-9 text-xs font-medium text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>
            <button
              type="button"
              disabled={fetching || !queryOrUrl.trim()}
              onClick={() => void handleAutoFetch()}
              className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded bg-zinc-900 px-4 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950"
            >
              {fetching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {fetching ? 'Fetching Specs...' : 'Auto-Fetch Specs'}
            </button>
          </div>
          {fetchMsg && (
            <div className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {fetchMsg}
            </div>
          )}
        </div>

        {/* Body: Left Curated Offline Catalog + Right Customizer & Panel-Ready Options */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800 md:grid-cols-12 md:divide-x md:divide-y-0">
          {/* Left: Offline Curated Appliance Catalog */}
          <div className="space-y-2 p-4 md:col-span-5 md:overflow-y-auto">
            <div className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
              Offline Standard Appliances ({CURATED_APPLIANCE_PRESETS.length})
            </div>
            {CURATED_APPLIANCE_PRESETS.map((p) => {
              const active = selectedPresetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`w-full rounded border p-2.5 text-left transition ${
                    active
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'border-zinc-200 bg-white hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{p.name}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </div>
                  <div className={`mt-0.5 text-[10px] ${active ? 'opacity-75' : 'text-zinc-500'}`}>
                    {p.brandModel}
                  </div>
                  <div className="mt-1 flex items-center justify-between font-mono text-[10px] opacity-80">
                    <span>
                      {formatDimension(p.overallWidthMm, specs.unit, 0)} ×{' '}
                      {formatDimension(p.overallHeightMm, specs.unit, 0)} ×{' '}
                      {formatDimension(p.overallDepthMm, specs.unit, 0)}
                    </span>
                    {p.panelReadyDefault && (
                      <span className="rounded bg-emerald-600/20 px-1.5 py-0.5 font-sans text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                        Panel-Ready
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Exact Dimensions + Panel-Ready Overlay Configurator */}
          <div className="space-y-4 p-4 md:col-span-7 md:overflow-y-auto">
            {/* Identity + Target Wall */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                  Appliance Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                  Brand / Model #
                </label>
                <input
                  type="text"
                  value={brandModel}
                  onChange={(e) => setBrandModel(e.target.value)}
                  placeholder="e.g. Bosch SHV78CM3N"
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                  Install Type
                </label>
                <select
                  value={installMode}
                  onChange={(e) =>
                    setInstallMode(e.target.value as 'opening' | 'cabinet_cutout')
                  }
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                >
                  <option value="opening">Opening / Rough Bay (DW, Fridge, Wine, Range)</option>
                  <option value="cabinet_cutout">Built-In Housing Cabinet (Coffee, Oven, Micro)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-500">
                  Target Wall
                </label>
                <select
                  value={wallId}
                  onChange={(e) => setWallId(e.target.value)}
                  className="h-9 w-full rounded border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                >
                  {walls.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatDimension(w.lengthMm, specs.unit, 0)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Rough Opening / Housing Dimensions */}
            <div className="space-y-2 rounded border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                  Dimensions (Rough Opening / Cabinet Housing)
                </span>
                {sourceUrl && (
                  <a
                    href={sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-600 underline hover:text-zinc-950"
                  >
                    Spec Link <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <DimensionInput
                  compact
                  label="Width"
                  valueMm={widthMm}
                  unit={specs.unit}
                  minMm={250}
                  maxMm={1800}
                  onChangeMm={setWidthMm}
                />
                <DimensionInput
                  compact
                  label="Height"
                  valueMm={heightMm}
                  unit={specs.unit}
                  minMm={300}
                  maxMm={2500}
                  onChangeMm={setHeightMm}
                />
                <DimensionInput
                  compact
                  label="Depth"
                  valueMm={depthMm}
                  unit={specs.unit}
                  minMm={300}
                  maxMm={1000}
                  onChangeMm={setDepthMm}
                />
              </div>

              {installMode === 'cabinet_cutout' ? (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <DimensionInput
                    compact
                    label="Appliance Cutout Width"
                    valueMm={cutoutWidthMm}
                    unit={specs.unit}
                    minMm={200}
                    maxMm={1200}
                    onChangeMm={setCutoutWidthMm}
                  />
                  <DimensionInput
                    compact
                    label="Appliance Cutout Height"
                    valueMm={cutoutHeightMm}
                    unit={specs.unit}
                    minMm={150}
                    maxMm={1500}
                    onChangeMm={setCutoutHeightMm}
                  />
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                  <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                    <input
                      type="checkbox"
                      checked={leftEndPanel}
                      onChange={(e) => setLeftEndPanel(e.target.checked)}
                      className="h-4 w-4 accent-zinc-900"
                    />
                    3/4&quot; Left Flanking End Panel
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                    <input
                      type="checkbox"
                      checked={rightEndPanel}
                      onChange={(e) => setRightEndPanel(e.target.checked)}
                      className="h-4 w-4 accent-zinc-900"
                    />
                    3/4&quot; Right Flanking End Panel
                  </label>
                </div>
              )}
            </div>

            {/* PANEL-READY OPTION (Works on EVERY Appliance!) */}
            <div className="space-y-2.5 rounded border border-zinc-900 bg-white p-3.5 dark:border-zinc-600 dark:bg-zinc-900">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-zinc-950 dark:text-white">
                    Panel-Ready Appliance (Custom Matching Cabinet Front)
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Generates exact overlay door/drawer cut parts matching your active Door Style &amp; Finish and renders paneled in 3D.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={panelReady}
                  onChange={(e) => setPanelReady(e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-emerald-600"
                />
              </label>

              {panelReady ? (
                <div>
                  <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                    Custom Overlay Panel Layout
                  </label>
                  <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                    {PANEL_LAYOUT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPanelLayout(opt.id)}
                        className={`min-h-8 rounded border px-2 text-[10px] font-bold transition ${
                          panelLayout === opt.id
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                    Exposed Appliance Finish (3D Look)
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['stainless', 'Stainless Steel'],
                        ['black_stainless', 'Black Stainless'],
                        ['matte_black', 'Matte Black'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setApplianceFinish(id)}
                        className={`min-h-8 rounded border px-2 text-[10px] font-bold transition ${
                          applianceFinish === id
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Live Overlay Panel Cut Preview */}
              {liveBuild.shakerFronts.length > 0 && (
                <div className="rounded border border-zinc-200 bg-zinc-50 p-2 text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="font-bold text-zinc-700 dark:text-zinc-300">
                    Auto-Generated Custom Panel Cuts ({liveBuild.shakerFronts.length} zone
                    {liveBuild.shakerFronts.length > 1 ? 's' : ''}):
                  </div>
                  <div className="mt-1 space-y-0.5 font-mono text-[10px] text-zinc-600 dark:text-zinc-400">
                    {liveBuild.shakerFronts.map((f) => (
                      <div key={f.id} className="flex justify-between gap-2">
                        <span className="truncate font-sans">{f.label}</span>
                        <span className="shrink-0 font-bold text-zinc-900 dark:text-white">
                          {formatDimension(f.frontWidth, specs.unit)} W ×{' '}
                          {formatDimension(f.frontHeight, specs.unit)} H
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {clearanceNotes && (
              <div className="rounded border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                <strong>Installation Note:</strong> {clearanceNotes}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs text-zinc-500">
            Adding <strong className="text-zinc-900 dark:text-white">{previewCabinet.label}</strong>{' '}
            — {name} ({panelReady ? 'Panel-Ready' : applianceFinish.replace('_', ' ')})
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded border border-zinc-300 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={adding}
              onClick={() => void handleConfirm()}
              className="flex h-10 items-center gap-1.5 rounded bg-zinc-900 px-5 text-xs font-bold tracking-wider text-white uppercase hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950"
            >
              <Plus className="h-4 w-4" />
              Add Appliance to Room
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
