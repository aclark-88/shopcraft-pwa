import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Download,
  ExternalLink,
  Hammer,
  HardDrive,
  History,
  KeyRound,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DOOR_STYLE_OPTIONS,
  getBlumSlideSpec,
  JOINERY_OPTIONS,
  mergeDefaultShopTools,
  PAINT_COLOR_PRESETS,
  WOOD_SPECIES_OPTIONS,
  type ShopSpecs,
} from '../types/specs';
import { calculateDoorOverlay } from '../engine/math';
import {
  testGeminiConnection,
  type GeminiConnectionTestResult,
} from '../engine/geminiService';
import { formatDimension } from '../utils/units';
import { shareOrDownloadFile } from '../utils/ipadShare';
import {
  applyJoineryToAllCabinets,
  createBackupSnapshot,
  deleteBackupSnapshot,
  exportDatabaseToJson,
  getBackupSnapshotPayload,
  getEmergencyMirrorInfo,
  importDatabaseFromJson,
  listBackupSnapshots,
  resetShopSpecs,
  restoreBackupSnapshot,
  restoreFromEmergencyMirror,
  syncFloorCabinetHeightsToToeKick,
  toggleSnapshotPin,
  type BackupSnapshotSummary,
} from '../db/database';
import {
  LAST_KNOWN_GOOD_FILENAME,
  listGistRevisions,
  pullBackupFromPrivateGist,
  pushBackupToPrivateGist,
  restoreGistFileOrRevision,
  smartSyncWithPrivateGist,
  type GistRevisionItem,
} from '../db/gistSync';
import { DimensionInput } from './DimensionInput';

interface ShopSpecsDrawerProps {
  open: boolean;
  focusSyncSection?: boolean;
  onClose: () => void;
  specs: ShopSpecs;
  geminiApiKey: string;
  githubGistToken: string;
  githubGistId: string;
  autoSyncEnabled: boolean;
  lastGistSyncAt?: number;
  lastRemoteGistUpdatedAt?: string;
  syncError?: string | null;
  onUpdateSpecs: (patch: Partial<ShopSpecs>) => void;
  onUpdateGeminiKey: (key: string) => void;
  onUpdateGistConfig: (patch: {
    githubGistToken?: string;
    githubGistId?: string;
    autoSyncEnabled?: boolean;
  }) => void;
  onSyncCompleted?: () => void;
}

export function ShopSpecsDrawer({
  open,
  focusSyncSection = false,
  onClose,
  specs,
  geminiApiKey,
  githubGistToken,
  githubGistId,
  autoSyncEnabled,
  lastGistSyncAt,
  lastRemoteGistUpdatedAt,
  syncError,
  onUpdateSpecs,
  onUpdateGeminiKey,
  onUpdateGistConfig,
  onSyncCompleted,
}: ShopSpecsDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const syncSectionRef = useRef<HTMLElement>(null);
  const [activeCategory, setActiveCategory] = useState<
    'all' | 'carcass' | 'materials' | 'drawers' | 'style' | 'tools'
  >('all');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [joineryApplyMsg, setJoineryApplyMsg] = useState<string | null>(null);
  const [toeKickSyncMsg, setToeKickSyncMsg] = useState<string | null>(null);
  const [gistBusy, setGistBusy] = useState(false);
  const [geminiTesting, setGeminiTesting] = useState(false);
  const [geminiTestResult, setGeminiTestResult] = useState<GeminiConnectionTestResult | null>(null);
  const [newToolName, setNewToolName] = useState('');
  const [storageInfo, setStorageInfo] = useState<{
    persisted: boolean;
    usageMb: number;
  } | null>(null);
  const [snapshots, setSnapshots] = useState<BackupSnapshotSummary[]>([]);
  const [mirrorInfo, setMirrorInfo] = useState(() => getEmergencyMirrorInfo());
  const [recoveryTab, setRecoveryTab] = useState<'local' | 'cloud'>('local');
  const [cloudHistoryLoading, setCloudHistoryLoading] = useState(false);
  const [cloudRevisions, setCloudRevisions] = useState<GistRevisionItem[]>([]);
  const [cloudDailyFiles, setCloudDailyFiles] = useState<string[]>([]);
  const [cloudHasLastKnownGood, setCloudHasLastKnownGood] = useState(false);
  const [resolvedCloudGistId, setResolvedCloudGistId] = useState<string>('');

  const refreshLocalRecovery = async () => {
    const list = await listBackupSnapshots().catch(() => []);
    setSnapshots(list);
    setMirrorInfo(getEmergencyMirrorInfo());
  };

  useEffect(() => {
    if (!open) return;
    void refreshLocalRecovery();
  }, [open]);

  const handleSaveManualCheckpoint = async () => {
    const created = await createBackupSnapshot('Manual Checkpoint', {
      pinned: true,
      forceDuplicate: true,
    });
    await refreshLocalRecovery();
    if (created) {
      setBackupStatus(
        `Saved pinned checkpoint (${created.roomsCount} rooms · ${created.wallsCount} walls · ${created.cabinetsCount} cabinets) + refreshed emergency mirror.`,
      );
    }
  };

  const handleRestoreLocalSnapshot = async (snap: BackupSnapshotSummary) => {
    if (
      !window.confirm(
        `Restore snapshot from ${new Date(snap.createdAt).toLocaleString()} (${snap.roomsCount} rooms, ${snap.wallsCount} walls, ${snap.cabinetsCount} cabinets)?\n\nA safety snapshot of your current state will be saved first.`,
      )
    ) {
      return;
    }
    try {
      const sum = await restoreBackupSnapshot(snap.id);
      await refreshLocalRecovery();
      setBackupStatus(
        `Restored local snapshot: ${sum.projects} project(s), ${sum.rooms} room(s), ${sum.cabinets} cabinet(s).`,
      );
      onSyncCompleted?.();
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Snapshot restore failed.');
    }
  };

  const handleDownloadSnapshot = async (snap: BackupSnapshotSummary) => {
    const json = await getBackupSnapshotPayload(snap.id);
    if (!json) return;
    const stamp = new Date(snap.createdAt).toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const file = new File([json], `shopcraft-snapshot-${stamp}.json`, {
      type: 'application/json',
    });
    await shareOrDownloadFile(file, {
      title: `ShopCraft Snapshot (${stamp})`,
      preferDownloadOnDesktop: true,
    });
  };

  const handleLoadCloudHistory = async () => {
    if (!githubGistToken.trim()) {
      setBackupStatus('Enter your GitHub Personal Access Token first to browse Cloud History.');
      return;
    }
    setCloudHistoryLoading(true);
    try {
      const res = await listGistRevisions(githubGistToken, githubGistId, 15);
      setResolvedCloudGistId(res.gistId);
      setCloudRevisions(res.revisions);
      setCloudDailyFiles(res.dailyFiles);
      setCloudHasLastKnownGood(res.hasLastKnownGood);
      setRecoveryTab('cloud');
      setBackupStatus(
        `Loaded ${res.revisions.length} cloud Gist revision(s) & ${res.dailyFiles.length} daily archive(s).`,
      );
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Could not load cloud history.');
    } finally {
      setCloudHistoryLoading(false);
    }
  };

  const handleRestoreCloud = async (opts: { version?: string; filename?: string; label: string }) => {
    const targetGistId = resolvedCloudGistId || githubGistId;
    if (!githubGistToken.trim() || !targetGistId) return;
    if (
      !window.confirm(
        `Restore "${opts.label}" from your Private GitHub Gist?\n\nA local safety checkpoint of your current state will be saved first.`,
      )
    ) {
      return;
    }
    setGistBusy(true);
    try {
      const sum = await restoreGistFileOrRevision({
        token: githubGistToken,
        gistId: targetGistId,
        version: opts.version,
        filename: opts.filename,
      });
      await refreshLocalRecovery();
      setBackupStatus(
        `Restored cloud backup (${opts.label}): ${sum.projects} project(s), ${sum.rooms} room(s), ${sum.cabinets} cabinet(s). Click "Force Push" if you want this restored state to become the active cloud HEAD.`,
      );
      onSyncCompleted?.();
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Cloud restore failed.');
    } finally {
      setGistBusy(false);
    }
  };

  useEffect(() => {
    if (open && focusSyncSection) {
      window.setTimeout(() => {
        syncSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  }, [open, focusSyncSection]);

  useEffect(() => {
    if (!open || !navigator.storage) return;
    let active = true;
    Promise.all([
      navigator.storage.persisted?.().catch(() => false) ?? Promise.resolve(false),
      navigator.storage.estimate?.().catch(() => ({ usage: 0 })) ?? Promise.resolve({ usage: 0 }),
    ]).then(([persisted, est]) => {
      if (!active) return;
      setStorageInfo({
        persisted: Boolean(persisted),
        usageMb: Math.round(((est.usage ?? 0) / (1024 * 1024)) * 10) / 10,
      });
    });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const handleSmartSync = async () => {
    if (!githubGistToken.trim()) {
      setBackupStatus('Paste your GitHub Personal Access Token (gist scope) first.');
      return;
    }
    setGistBusy(true);
    try {
      const res = await smartSyncWithPrivateGist({
        token: githubGistToken,
        gistId: githubGistId,
        hasLocalChanges: false,
        lastRemoteGistUpdatedAt,
      });
      setBackupStatus(res.message);
      onSyncCompleted?.();
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setGistBusy(false);
    }
  };

  const handleGistPush = async () => {
    if (!githubGistToken.trim()) {
      setBackupStatus('Enter a GitHub Personal Access Token (with "gist" scope) first.');
      return;
    }
    setGistBusy(true);
    try {
      const res = await pushBackupToPrivateGist(githubGistToken, githubGistId);
      setBackupStatus(`Pushed to private Gist ${res.gistId} (${new Date(res.syncedAt).toLocaleTimeString()}).`);
      onSyncCompleted?.();
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Gist push failed.');
    } finally {
      setGistBusy(false);
    }
  };

  const handleGistPull = async () => {
    if (!githubGistToken.trim()) {
      setBackupStatus('Enter your GitHub token first — ShopCraft will auto-find your backup Gist.');
      return;
    }
    setGistBusy(true);
    try {
      const sum = await pullBackupFromPrivateGist(githubGistToken, githubGistId);
      setBackupStatus(
        `Pulled backup from Gist ${sum.gistId}: ${sum.projects} project(s), ${sum.rooms} room(s), ${sum.cabinets} cabinet(s).`,
      );
      onSyncCompleted?.();
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Gist pull failed.');
    } finally {
      setGistBusy(false);
    }
  };

  const toggleTool = (toolId: string) => {
    const next = specs.shopTools.map((t) =>
      t.id === toolId ? { ...t, enabled: !t.enabled } : t,
    );
    onUpdateSpecs({ shopTools: next });
  };

  const addCustomTool = () => {
    const trimmed = newToolName.trim();
    if (!trimmed) return;
    onUpdateSpecs({
      shopTools: [
        ...specs.shopTools,
        {
          id: `custom-${Date.now()}`,
          name: trimmed,
          category: 'saws',
          enabled: true,
          notes: 'Custom shop tool',
        },
      ],
    });
    setNewToolName('');
  };

  const removeCustomTool = (toolId: string) => {
    onUpdateSpecs({
      shopTools: specs.shopTools.filter((t) => t.id !== toolId),
    });
  };

  const overlay = calculateDoorOverlay(specs);
  const blum = getBlumSlideSpec(specs);
  const ctThick = specs.countertop?.enabled !== false ? (specs.countertop?.thicknessMm ?? 38) : 0;
  const standardTotalBaseH = 768 + specs.toeKickHeight;
  const finishedCounterH = standardTotalBaseH + ctThick;
  const showSec = (cat: 'carcass' | 'materials' | 'drawers' | 'style' | 'tools') =>
    activeCategory === 'all' || activeCategory === cat;

  const handleToeKickHeightChange = async (nextHeightMm: number) => {
    const prev = specs.toeKickHeight;
    onUpdateSpecs({ toeKickHeight: nextHeightMm });
    if (Math.abs(nextHeightMm - prev) >= 0.1) {
      const updatedCount = await syncFloorCabinetHeightsToToeKick(prev, nextHeightMm);
      if (updatedCount > 0) {
        setToeKickSyncMsg(
          `Synced ${updatedCount} floor cabinet(s) so carcass boxes stay locked at 768mm (32mm grid) + ${nextHeightMm}mm base.`,
        );
        window.setTimeout(() => setToeKickSyncMsg(null), 4500);
      }
    }
  };

  const handleApplyStandard32mmPreset = async () => {
    const prevTk = specs.toeKickHeight;
    onUpdateSpecs({
      bottomStyle: 'between_sides',
      backStyle: 'captured_nailers',
      backGrooveDepthMm: 6,
      backNailerInsetMm: specs.carcassThickness,
      backRecessMm: 0,
      toeKickStyle: 'separate_ladder',
      toeKickHeight: 100,
      toeKickDepth: 75,
      defaultJoineryMethod: 'screw_staple',
      drawerJoineryMethod: 'pocket_hole',
    });
    if (prevTk !== 100) {
      await syncFloorCabinetHeightsToToeKick(prevTk, 100);
    }
    setToeKickSyncMsg(
      'Applied Standard 32mm Preset: 768mm Captured-Bottom Box · 100mm Separate Toe-Kick Ladder · 1/4" Grooved Back + 3/4" Inset Nailers.',
    );
    window.setTimeout(() => setToeKickSyncMsg(null), 4500);
  };

  const handleExport = async () => {
    const json = await exportDatabaseToJson();
    const filename = `shopcraft-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([json], filename, { type: 'application/json' });
    const out = await shareOrDownloadFile(file, {
      title: `ShopCraft Offline Backup (${filename})`,
      preferDownloadOnDesktop: true,
    });
    if (out === 'shared') {
      setBackupStatus('Opened Share Sheet — save to iCloud Drive, AirDrop, or Email your backup.');
    } else if (out === 'downloaded') {
      setBackupStatus('Exported full offline backup JSON.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const summary = await importDatabaseFromJson(text);
      setBackupStatus(
        `Restored ${summary.projects} project(s), ${summary.rooms} room(s), ${summary.cabinets} cabinet(s).`,
      );
    } catch (err) {
      setBackupStatus(
        err instanceof Error ? `Import failed: ${err.message}` : 'Import failed.',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleReset = async () => {
    await resetShopSpecs();
    setBackupStatus('Reset My Shop Specs to default 32mm frameless calipered values.');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-2xl flex-col bg-slate-50 shadow-2xl dark:bg-slate-900">
        {/* Header (Safe-area aware for iPadOS standalone top status bar) */}
        <div className="safe-top flex shrink-0 items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Master Project Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Project-wide carcass assembly, toe-kick/feet, materials, joinery &amp; style
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Master Project Settings"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sticky Live Project Standards Bar + Quick Section Tabs */}
        <div className="shrink-0 space-y-2 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900 px-3 py-2 text-[11px] text-white dark:bg-slate-950">
            <div className="font-mono">
              <span className="text-amber-400 font-bold">768mm Box</span> (24×32mm) +{' '}
              <span className="font-bold">{specs.toeKickHeight}mm</span>{' '}
              {specs.toeKickStyle === 'separate_ladder'
                ? 'Separate Ladder'
                : specs.toeKickStyle === 'axilo_legs'
                  ? 'AXILO Feet'
                  : 'Notched'}{' '}
              = <span className="font-bold">{standardTotalBaseH}mm</span>
              {ctThick > 0 && (
                <span className="text-slate-300">
                  {' '}
                  · +{ctThick}mm Top = <strong className="text-emerald-300">{finishedCounterH}mm</strong>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleApplyStandard32mmPreset()}
              className="rounded bg-amber-400 px-2.5 py-1 text-[10px] font-extrabold text-slate-950 uppercase hover:bg-amber-300"
            >
              Apply 32mm Standard
            </button>
          </div>

          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
            {(
              [
                ['all', 'All Settings'],
                ['carcass', 'Carcass & Toe-Kick'],
                ['materials', 'Materials'],
                ['drawers', 'Drawers & 32mm'],
                ['style', 'Doors & Style'],
                ['tools', 'Tools & Sync'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveCategory(key)}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  activeCategory === key
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="safe-bottom flex-1 space-y-6 overflow-y-auto p-4 pb-12">
          {toeKickSyncMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              {toeKickSyncMsg}
            </div>
          )}

          {/* Live Hinge Overlay Guard Banner */}
          <div
            className={`flex items-start gap-3 rounded-xl border p-3.5 ${
              overlay.exceeded
                ? 'border-amber-500/60 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            {overlay.exceeded ? (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
            )}
            <div className="text-sm">
              <div className="font-semibold">
                Calculated Door Overlay:{' '}
                <span className="font-mono">
                  {formatDimension(overlay.overlayMm, specs.unit, 2)}
                </span>{' '}
                (Limit: {formatDimension(overlay.maxAllowedMm, specs.unit, 1)})
              </div>
              <p className="mt-0.5 text-xs opacity-85">
                {overlay.exceeded
                  ? 'Exceeds standard Blum Clip Top Blumotion 110° full-overlay limit (17.5mm). Increase reveal gap or verify carcass plywood thickness.'
                  : `Carcass (${specs.carcassThickness}mm) − Edge Reveal (${overlay.edgeRevealPerSide}mm/side) is within Blum 110° full-overlay hinge capacity.`}
              </p>
            </div>
          </div>

          {/* Section 1: Master Carcass Assembly, Toe-Kick Base & Joinery */}
          {showSec('carcass') && (
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. Master Carcass Assembly, Toe-Kick Base &amp; Joinery
            </h3>

            {/* Toe-Kick / Base System (Separate Ladder Default vs Hafele AXILO Feet vs Notched) */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="mb-1 text-sm font-medium text-slate-800 dark:text-slate-100">
                Toe-Kick / Base Leveling System
              </div>
              <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
                Standard base carcasses stay locked at <strong>768mm (24 × 32mm)</strong> atop your chosen toe-kick or leveling foot height.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ toeKickStyle: 'separate_ladder' })}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                    specs.toeKickStyle === 'separate_ladder'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div>Separate Toe-Kick Ladder</div>
                  <div className="font-normal opacity-80">Level once · Ribs aligned directly under 768mm sides</div>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ toeKickStyle: 'axilo_legs' })}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                    specs.toeKickStyle === 'axilo_legs'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div>Hafele AXILO Leveling Feet</div>
                  <div className="font-normal opacity-80">Adjustable feet + clip-on fascia (accounts for foot height)</div>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ toeKickStyle: 'integrated_notched' })}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                    specs.toeKickStyle === 'integrated_notched'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div>Integrated Notched Sides</div>
                  <div className="font-normal opacity-80">Full-height sides w/ front bottom cutout</div>
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <DimensionInput
                  label={
                    specs.toeKickStyle === 'axilo_legs'
                      ? 'Leveling Foot Height (AXILO)'
                      : 'Separate Toe-Kick Ladder Height'
                  }
                  helper="Auto-keeps floor carcass boxes locked at 768mm (32mm grid)"
                  valueMm={specs.toeKickHeight}
                  unit={specs.unit}
                  minMm={75}
                  maxMm={150}
                  stepMm={5}
                  onChangeMm={(v) => void handleToeKickHeightChange(v)}
                />
                <DimensionInput
                  label="Toe-Kick Setback Depth"
                  helper="Standard 75mm (3 in.) toe recess"
                  valueMm={specs.toeKickDepth}
                  unit={specs.unit}
                  minMm={50}
                  maxMm={120}
                  stepMm={5}
                  onChangeMm={(v) => onUpdateSpecs({ toeKickDepth: v })}
                />
              </div>
            </div>

            {/* Carcass Bottom Panel Style Toggle (Captured Between Sides Default vs Sides on Bottom) */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="mb-2 text-sm font-medium text-slate-800 dark:text-slate-100">
                Base &amp; Tall Bottom Construction
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ bottomStyle: 'between_sides' })}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                    (specs.bottomStyle ?? 'between_sides') === 'between_sides'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div>Captured Bottom Between Sides</div>
                  <div className="font-normal opacity-80">Full-height 768mm sides · Direct load into toe-kick ladder</div>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ bottomStyle: 'sides_on_bottom' })}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                    specs.bottomStyle === 'sides_on_bottom'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div>Sides on Top of Bottom</div>
                  <div className="font-normal opacity-80">Full-width bottom under sides (optional for AXILO feet)</div>
                </button>
              </div>
            </div>

            {/* Carcass Back Panel Style Toggle (1/4" Grooved + 3/4" Inset Nailers Default vs Full 3/4") */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="mb-2 text-sm font-medium text-slate-800 dark:text-slate-100">
                Carcass Back Construction
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ backStyle: 'captured_nailers' })}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                    specs.backStyle === 'captured_nailers'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div>1/4&quot; Grooved Back + 3/4&quot; Inset Nailers</div>
                  <div className="font-normal opacity-80">6mm dado groove · 3/4&quot; rear inset for flush nailers · Saves ply</div>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ backStyle: 'full_inset' })}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                    specs.backStyle === 'full_inset'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div>Full-Thickness Inset (3/4&quot;)</div>
                  <div className="font-normal opacity-80">Zero dadoes · Uses 3–4 more sheets of 3/4&quot; ply</div>
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {specs.backStyle === 'full_inset' ? (
                  <DimensionInput
                    label="Full Inset Back Thickness"
                    valueMm={specs.fullBackThickness}
                    unit={specs.unit}
                    minMm={12}
                    maxMm={25}
                    stepMm={0.25}
                    onChangeMm={(v) => onUpdateSpecs({ fullBackThickness: v })}
                  />
                ) : (
                  <>
                    <DimensionInput
                      label='1/4" Back Thickness'
                      valueMm={specs.thinBackThickness}
                      unit={specs.unit}
                      minMm={3}
                      maxMm={12}
                      stepMm={0.5}
                      onChangeMm={(v) => onUpdateSpecs({ thinBackThickness: v })}
                    />
                    <DimensionInput
                      label='Back Dado Groove Depth (1/4")'
                      helper="Cut into sides & bottom (+2×depth − 1mm on back cut)"
                      valueMm={specs.backGrooveDepthMm ?? 6}
                      unit={specs.unit}
                      minMm={0}
                      maxMm={10}
                      stepMm={0.5}
                      onChangeMm={(v) => onUpdateSpecs({ backGrooveDepthMm: v })}
                    />
                    <DimensionInput
                      label='Rear Nailer Inset (3/4")'
                      helper="Inset behind 1/4 in. back so 3/4 in. nailers sit flush"
                      valueMm={specs.backNailerInsetMm ?? specs.carcassThickness}
                      unit={specs.unit}
                      minMm={12}
                      maxMm={25}
                      stepMm={0.5}
                      onChangeMm={(v) => onUpdateSpecs({ backNailerInsetMm: v })}
                    />
                    <DimensionInput
                      label='3/4" Nailer Strip Width'
                      valueMm={specs.nailerStripWidth}
                      unit={specs.unit}
                      minMm={50}
                      maxMm={150}
                      stepMm={5}
                      onChangeMm={(v) => onUpdateSpecs({ nailerStripWidth: v })}
                    />
                  </>
                )}
                <DimensionInput
                  label="Extra Rear Scribe Lip"
                  helper="0mm flush with nailers, or 10mm lip for wavy walls"
                  valueMm={specs.backRecessMm ?? 0}
                  unit={specs.unit}
                  minMm={0}
                  maxMm={20}
                  stepMm={1}
                  onChangeMm={(v) => onUpdateSpecs({ backRecessMm: v })}
                />
              </div>
            </div>

            {/* Default Carcass Joinery Method */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="mb-1 text-sm font-medium text-slate-800 dark:text-slate-100">
                Default Carcass Joinery
              </div>
              <p className="mb-2.5 text-xs text-slate-500 dark:text-slate-400">
                Used for new cabinets, Hardware BOM, and milling notes. Can also be overridden per cabinet in the 3D Model inspector.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {JOINERY_OPTIONS.map((opt) => {
                  const active = specs.defaultJoineryMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSpecs({ defaultJoineryMethod: opt.id })}
                      className={`min-h-12 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                        active
                          ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      <div>{opt.label}</div>
                      <div className="mt-0.5 font-normal opacity-80">{opt.detail}</div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const count = await applyJoineryToAllCabinets(specs.defaultJoineryMethod);
                    const label =
                      JOINERY_OPTIONS.find((o) => o.id === specs.defaultJoineryMethod)?.label ??
                      specs.defaultJoineryMethod;
                    setJoineryApplyMsg(`Updated all ${count} cabinet(s) to ${label}.`);
                    window.setTimeout(() => setJoineryApplyMsg(null), 3500);
                  }}
                  className="min-h-9 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 hover:border-slate-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                >
                  Apply to All Existing Cabinets
                </button>
                {joineryApplyMsg && (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {joineryApplyMsg}
                  </span>
                )}
              </div>
            </div>

            {/* Project Drawer Box Joinery Method */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="mb-2 text-sm font-medium text-slate-800 dark:text-slate-100">
                Drawer Box Joinery (1/2&quot; UV Maple Blanks)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    ['pocket_hole', 'Pocket Holes (Spotless Sides)', 'Captured front/back · 1" fine SML-F1 ≥32mm up'],
                    ['rabbet_staple', 'Rabbet + ±15° Staples', '6×12.7mm rabbet on front/back · front/rear staples'],
                    ['butt_staple', 'Butt + Side Staples', 'Fastest shop box · staples through outer sides'],
                  ] as const
                ).map(([id, label, desc]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdateSpecs({ drawerJoineryMethod: id })}
                    className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                      (specs.drawerJoineryMethod ?? 'pocket_hole') === id
                        ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <div>{label}</div>
                    <div className="mt-0.5 font-normal opacity-80">{desc}</div>
                  </button>
                ))}
              </div>
            </div>
          </section>
          )}

          {/* Section 2: Project Materials & Calipered Thicknesses */}
          {showSec('materials') && (
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              2. Project Materials &amp; Actual Calipered Thicknesses
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DimensionInput
                label='Carcass Plywood (3/4" Nom.)'
                helper="Typical actuals: 18.0, 18.25, 18.5, 19.0mm"
                valueMm={specs.carcassThickness}
                unit={specs.unit}
                minMm={12}
                maxMm={25}
                stepMm={0.25}
                onChangeMm={(v) => onUpdateSpecs({ carcassThickness: v })}
              />
              <DimensionInput
                label="Edge Banding Thickness"
                helper="Standard 0.5mm or 1.0mm wood/PVC veneer"
                valueMm={specs.edgeBandingThickness}
                unit={specs.unit}
                minMm={0}
                maxMm={3}
                stepMm={0.5}
                onChangeMm={(v) => onUpdateSpecs({ edgeBandingThickness: v })}
              />
              <DimensionInput
                label='Drawer Box Stock (1/2" UV Maple)'
                helper="Used for Blum outside drawer width math"
                valueMm={specs.drawerBoxThickness}
                unit={specs.unit}
                minMm={9}
                maxMm={16}
                stepMm={0.1}
                onChangeMm={(v) => onUpdateSpecs({ drawerBoxThickness: v })}
              />
              <DimensionInput
                label='Drawer Box Bottom (1/4" UV Maple)'
                valueMm={specs.drawerBottomThickness}
                unit={specs.unit}
                minMm={4}
                maxMm={10}
                stepMm={0.5}
                onChangeMm={(v) => onUpdateSpecs({ drawerBottomThickness: v })}
              />
              <DimensionInput
                label="Top Stretcher Width (Base Cabs)"
                helper="Standard 100mm front & rear stretchers"
                valueMm={specs.topStretcherWidth}
                unit={specs.unit}
                minMm={60}
                maxMm={150}
                stepMm={5}
                onChangeMm={(v) => onUpdateSpecs({ topStretcherWidth: v })}
              />
              <DimensionInput
                label="Festool Track-Saw Blade Kerf"
                valueMm={specs.bladeKerf}
                unit={specs.unit}
                minMm={1.5}
                maxMm={4}
                stepMm={0.1}
                onChangeMm={(v) => onUpdateSpecs({ bladeKerf: v })}
              />
            </div>
          </section>
          )}

          {/* Section 3: Blum Undermount Slide Engine */}
          {showSec('drawers') && (
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              3. Blum Undermount Slide Engine
            </h3>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSpecs({
                      blumSlideSeries: 'tandem_563h',
                      tipOnBlumotion: false,
                    })
                  }
                  className={`min-h-12 rounded-xl border px-3 py-2 text-left transition ${
                    specs.blumSlideSeries === 'tandem_563h'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">Blum Tandem 563H</div>
                  <div className="text-[11px] opacity-80">1/2"–5/8" · Open −42mm</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSpecs({
                      blumSlideSeries: 'tandem_563f',
                      tipOnBlumotion: false,
                    })
                  }
                  className={`min-h-12 rounded-xl border px-3 py-2 text-left transition ${
                    specs.blumSlideSeries === 'tandem_563f'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">Blum Tandem 563F</div>
                  <div className="text-[11px] opacity-80">5/8"–3/4" · Open −49mm</div>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ blumSlideSeries: 'movento_763' })}
                  className={`min-h-12 rounded-xl border px-3 py-2 text-left transition ${
                    specs.blumSlideSeries === 'movento_763'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">Blum Movento 763</div>
                  <div className="text-[11px] opacity-80">1/2"–5/8" · Open −42mm</div>
                </button>
              </div>

              {specs.blumSlideSeries === 'movento_763' && (
                <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                  <div>
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      TIP-ON BLUMOTION Enabled
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Expands rear notch width from 50mm to 125mm per side
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={specs.tipOnBlumotion}
                    onChange={(e) => onUpdateSpecs({ tipOnBlumotion: e.target.checked })}
                    className="h-5 w-5 accent-amber-500"
                  />
                </label>
              )}

              {specs.drawerBoxThickness > blum.maxSideThicknessMm && (
                <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                  ⚠ Drawer side thickness ({specs.drawerBoxThickness}mm) exceeds {blum.label} max ({blum.maxSideThicknessMm}mm). Switch to 1/2"–5/8" stock or select Blum Tandem 563F (−49mm).
                </div>
              )}

              {/* Live Official Blum Spec Constants Card */}
              <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg bg-slate-100 p-3 font-mono text-[11px] text-slate-700 dark:bg-slate-900/90 dark:text-slate-300 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <span className="text-slate-500">Sub-Front &amp; Back Cut (= Inside W):</span>{' '}
                  <strong className="text-slate-950 dark:text-white">
                    Opening − {blum.insideWidthDeduction}mm
                  </strong>{' '}
                  ({blum.insideWidthDeduction === 42 ? '1-21/32"' : '1-15/16"'})
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500">Outside Box W (@ {specs.drawerBoxThickness}mm sides):</span>{' '}
                  <strong className="text-slate-950 dark:text-white">
                    Opening − {Math.round((blum.insideWidthDeduction - 2 * specs.drawerBoxThickness) * 10) / 10}mm
                  </strong>{' '}
                  ({Math.round(((blum.insideWidthDeduction - 2 * specs.drawerBoxThickness) / 2) * 10) / 10}mm gap/side)
                </div>
                <div>
                  <span className="text-slate-500">Max Side / Min IDW:</span> ≤{blum.maxSideThicknessMm}mm / {blum.minInsideWidthMm}mm
                </div>
                <div>
                  <span className="text-slate-500">Bottom Recess / Max H:</span> {blum.bottomRecess}mm / −{blum.verticalClearance}mm
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500">Rear Notch:</span> {blum.rearNotchWidth}×{blum.rearNotchHeight}mm from outside (cut{' '}
                  {Math.ceil(Math.max(0, blum.rearNotchWidth - specs.drawerBoxThickness) + 2)}×{blum.rearNotchHeight}mm on captured back) ·{' '}
                  <span className="text-slate-500">Hook Bore:</span> Ø{blum.rearHookBore.diameter}×{blum.rearHookBore.depth}mm ({blum.rearHookBore.heightFromBottomUnderside}mm up / {blum.rearHookBore.insetFromInsideSide}mm in)
                </div>
              </div>
            </div>
          </section>
          )}

          {/* Section 4: Doors, Finish Style, Countertops, Faux-Inset & Reveals */}
          {showSec('style') && (
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              4. Doors, Finish Style &amp; Countertops
            </h3>

            {/* Project-Wide Door Style & Finish */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DOOR_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSpecs({ doorStyle: opt.id })}
                    className={`min-h-10 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                      specs.doorStyle === opt.id
                        ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ finishType: 'painted' })}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    specs.finishType === 'painted'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  Painted Enamel
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSpecs({ finishType: 'wood_grain' })}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    specs.finishType === 'wood_grain'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  Natural Wood Grain
                </button>
                {specs.finishType === 'painted' ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PAINT_COLOR_PRESETS.slice(0, 8).map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.name}
                        onClick={() => onUpdateSpecs({ paintColorHex: c.hex })}
                        style={{ backgroundColor: c.hex }}
                        className={`h-6 w-6 rounded-full border-2 ${
                          specs.paintColorHex === c.hex
                            ? 'border-amber-500 ring-2 ring-amber-400'
                            : 'border-slate-300'
                        }`}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {WOOD_SPECIES_OPTIONS.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onUpdateSpecs({ woodSpecies: w.id })}
                        className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                          specs.woodSpecies === w.id
                            ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-2.5 dark:border-slate-700/70 sm:grid-cols-2">
                <DimensionInput
                  label="Countertop Slab Thickness"
                  helper="30mm (3cm) or 38mm (1-1/2 in.)"
                  valueMm={specs.countertop?.thicknessMm ?? 38}
                  unit={specs.unit}
                  minMm={20}
                  maxMm={50}
                  stepMm={2}
                  onChangeMm={(v) =>
                    onUpdateSpecs({
                      countertop: { ...specs.countertop, thicknessMm: v },
                    })
                  }
                />
                <DimensionInput
                  label="Countertop Front Overhang"
                  helper="Default 38mm (1-1/2 in. past carcass)"
                  valueMm={specs.countertop?.frontOverhangMm ?? 38}
                  unit={specs.unit}
                  minMm={15}
                  maxMm={60}
                  stepMm={2}
                  onChangeMm={(v) =>
                    onUpdateSpecs({
                      countertop: { ...specs.countertop, frontOverhangMm: v },
                    })
                  }
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-300">
              <div className="font-semibold text-slate-800 dark:text-slate-100">
                Door Joinery: Router Table — Matched Tenon &amp; Groove Bit Set
              </div>
              <div className="mt-1 font-mono text-[11px]">
                Stiles: full-length {formatDimension(specs.shakerPanelThickness, specs.unit, 1)} W ×{' '}
                {formatDimension(specs.shakerGrooveDepth, specs.unit, 1)} D groove · Rails: +
                {formatDimension(specs.shakerGrooveDepth * 2, specs.unit, 1)} automatically added to
                rail cut length for both stub tenons
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DimensionInput
                label="Stile & Rail Thickness"
                valueMm={specs.shakerThickness}
                unit={specs.unit}
                minMm={15}
                maxMm={25}
                stepMm={0.5}
                onChangeMm={(v) => onUpdateSpecs({ shakerThickness: v })}
              />
              <DimensionInput
                label='Center Panel Thickness (1/4")'
                valueMm={specs.shakerPanelThickness}
                unit={specs.unit}
                minMm={4}
                maxMm={10}
                stepMm={0.5}
                onChangeMm={(v) => onUpdateSpecs({ shakerPanelThickness: v })}
              />
              <DimensionInput
                label="Stile Width"
                valueMm={specs.shakerStileWidth}
                unit={specs.unit}
                minMm={35}
                maxMm={100}
                stepMm={1}
                onChangeMm={(v) => onUpdateSpecs({ shakerStileWidth: v })}
              />
              <DimensionInput
                label="Standard Rail Width"
                valueMm={specs.shakerRailWidth}
                unit={specs.unit}
                minMm={35}
                maxMm={100}
                stepMm={1}
                onChangeMm={(v) => onUpdateSpecs({ shakerRailWidth: v })}
              />
              <DimensionInput
                label='Router Groove / Tenon Depth (3/8")'
                valueMm={specs.shakerGrooveDepth}
                unit={specs.unit}
                minMm={6}
                maxMm={16}
                stepMm={0.5}
                onChangeMm={(v) => onUpdateSpecs({ shakerGrooveDepth: v })}
              />
              <DimensionInput
                label="Panel Expansion Clearance (Total)"
                helper="Split equally across left/right and top/bottom"
                valueMm={specs.shakerPanelClearance}
                unit={specs.unit}
                minMm={0}
                maxMm={6}
                stepMm={0.5}
                onChangeMm={(v) => onUpdateSpecs({ shakerPanelClearance: v })}
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/80 dark:bg-slate-800/70">
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Narrow Rails on Shallow Top Drawers
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Automatically switch to narrower rails on drawer fronts shorter than threshold
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={specs.useNarrowTopDrawerRails}
                  onChange={(e) =>
                    onUpdateSpecs({ useNarrowTopDrawerRails: e.target.checked })
                  }
                  className="h-5 w-5 accent-amber-500"
                />
              </label>
              {specs.useNarrowTopDrawerRails && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <DimensionInput
                    label="Narrow Rail Width"
                    valueMm={specs.narrowRailWidth}
                    unit={specs.unit}
                    minMm={25}
                    maxMm={65}
                    stepMm={1}
                    onChangeMm={(v) => onUpdateSpecs({ narrowRailWidth: v })}
                  />
                  <DimensionInput
                    label="Shallow Drawer Threshold"
                    valueMm={specs.shallowDrawerThreshold}
                    unit={specs.unit}
                    minMm={100}
                    maxMm={220}
                    stepMm={5}
                    onChangeMm={(v) => onUpdateSpecs({ shallowDrawerThreshold: v })}
                  />
                </div>
              )}
            </div>
          </section>
          )}

          {/* Section 4B: Faux-Inset Illusion, Reveals & Saw Rules */}
          {showSec('style') && (
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              5. Faux-Inset Illusion, Reveals &amp; Backsplash
            </h3>

            {/* Faux-Inset Illusion Card */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/80 dark:bg-slate-800/70">
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Faux-Inset Illusion Mode (Frameless with Inset Look)
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Pulls fillers, divider stiles, exposed end panels, and top/bottom framing rails flush (+{specs.shakerThickness + (specs.doorBumperGap ?? 2)}mm) with closed Shaker doors — inset look with full 32mm frameless Blum hardware.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(specs.fauxInsetMode)}
                  onChange={(e) => onUpdateSpecs({ fauxInsetMode: e.target.checked })}
                  className="h-5 w-5 shrink-0 accent-amber-500"
                />
              </label>

              {specs.fauxInsetMode && (
                <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 dark:border-slate-700/70 sm:grid-cols-2">
                  <DimensionInput
                    label="Door Bumper Standoff Gap"
                    helper="Flush trim = box depth + door + bumper"
                    valueMm={specs.doorBumperGap ?? 2}
                    unit={specs.unit}
                    minMm={0}
                    maxMm={5}
                    stepMm={0.5}
                    onChangeMm={(v) => onUpdateSpecs({ doorBumperGap: v })}
                  />
                  <DimensionInput
                    label="Base Top/Bottom Frame Rail Height"
                    helper='Flush horizontal rail (e.g. 22mm / 7/8")'
                    valueMm={specs.fauxInsetBaseRailHeight ?? 22}
                    unit={specs.unit}
                    minMm={0}
                    maxMm={64}
                    stepMm={2}
                    onChangeMm={(v) => onUpdateSpecs({ fauxInsetBaseRailHeight: v })}
                  />
                  <DimensionInput
                    label="Upper Top Frame / Crown Starter"
                    valueMm={specs.fauxInsetUpperTopRailHeight ?? 38}
                    unit={specs.unit}
                    minMm={0}
                    maxMm={90}
                    stepMm={2}
                    onChangeMm={(v) => onUpdateSpecs({ fauxInsetUpperTopRailHeight: v })}
                  />
                  <DimensionInput
                    label="Upper Bottom Light / Frame Rail"
                    helper="Forms inset bottom bar & hides LEDs"
                    valueMm={specs.fauxInsetUpperBottomRailHeight ?? 38}
                    unit={specs.unit}
                    minMm={0}
                    maxMm={75}
                    stepMm={2}
                    onChangeMm={(v) => onUpdateSpecs({ fauxInsetUpperBottomRailHeight: v })}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DimensionInput
                label="Door / Drawer Reveal Gap"
                helper="1/2 reveal at cabinet outer edges"
                valueMm={specs.revealGap}
                unit={specs.unit}
                minMm={1}
                maxMm={6}
                stepMm={0.5}
                onChangeMm={(v) => onUpdateSpecs({ revealGap: v })}
              />
              <DimensionInput
                label="Max Blum Hinge Overlay Warning"
                helper="Blum 110° full-overlay limit = 17.5mm"
                valueMm={specs.maxHingeOverlay}
                unit={specs.unit}
                minMm={14}
                maxMm={20}
                stepMm={0.5}
                onChangeMm={(v) => onUpdateSpecs({ maxHingeOverlay: v })}
              />
              <DimensionInput
                label="Ledgestone Backsplash Allowance"
                helper="15–25mm wall-offset/scribe clearance"
                valueMm={specs.backsplashAllowance}
                unit={specs.unit}
                minMm={0}
                maxMm={40}
                stepMm={1}
                onChangeMm={(v) => onUpdateSpecs({ backsplashAllowance: v })}
              />
              <DimensionInput
                label='DeWalt 10" Table Saw Blade Kerf'
                helper="3.2mm full-kerf or 2.4mm thin-kerf"
                valueMm={specs.tableSawKerf}
                unit={specs.unit}
                minMm={2.0}
                maxMm={4.0}
                stepMm={0.1}
                onChangeMm={(v) => onUpdateSpecs({ tableSawKerf: v })}
              />
              <DimensionInput
                label="Sheet Factory Edge Trim Margin"
                helper="0mm default, or 5–10mm to square edges"
                valueMm={specs.sheetTrimMargin}
                unit={specs.unit}
                minMm={0}
                maxMm={20}
                stepMm={1}
                onChangeMm={(v) => onUpdateSpecs({ sheetTrimMargin: v })}
              />
            </div>
          </section>
          )}

          {/* Section 6: My Shop Tools (Full Cabinet Shop, No CNC) */}
          {showSec('tools') && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Hammer className="h-3.5 w-3.5 text-amber-500" />
                6. My Shop Tools ({specs.shopTools.filter((t) => t.enabled).length} Active — No CNC)
              </h3>
              <button
                type="button"
                onClick={() => {
                  onUpdateSpecs({ shopTools: mergeDefaultShopTools(specs.shopTools) });
                  setBackupStatus(
                    'Synced My Shop Tools with your latest Rockler cart, Festool CSC SYS 50, BORA/TrackTubes & UK jig loadout.',
                  );
                }}
                className="rounded-lg border border-amber-400/70 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
              >
                Sync Latest Tool Loadout
              </button>
            </div>
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/80 dark:bg-slate-800/70">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pre-loaded from your confirmed workshop + Rockler onsite kit. Fed into cut-sequence recommendations and the AI Cabinet Architect.
              </p>
              <div className="space-y-1.5">
                {specs.shopTools.map((tool) => (
                  <div
                    key={tool.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <label className="flex flex-1 cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={tool.enabled}
                        onChange={() => toggleTool(tool.id)}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-amber-500"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {tool.name}
                        </div>
                        {tool.notes && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tool.notes}
                          </div>
                        )}
                      </div>
                    </label>
                    {tool.id.startsWith('custom-') && (
                      <button
                        type="button"
                        onClick={() => removeCustomTool(tool.id)}
                        aria-label={`Remove ${tool.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newToolName}
                  onChange={(e) => setNewToolName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addCustomTool();
                  }}
                  placeholder="Add tool (e.g., DeWalt DW735 Planer, 8 in. Jointer, Bandsaw...)"
                  className="h-11 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={addCustomTool}
                  className="flex h-11 items-center gap-1 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950"
                >
                  <Plus className="h-4 w-4" />
                  Add
                </button>
              </div>
            </div>
          </section>
          )}

          {/* Section 7: Gemini API Key, Automatic Private GitHub Gist Sync & Offline Backups */}
          {(showSec('tools') || focusSyncSection) && (
          <section ref={syncSectionRef} className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              7. Auto Cloud Sync (PC ↔ iPad), AI Key &amp; Backups
            </h3>

            {storageInfo && (
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-slate-700/80 dark:bg-slate-800/70">
                <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                  <HardDrive className="h-4 w-4 text-emerald-500" />
                  Offline IndexedDB Storage
                </div>
                <div className="font-mono text-slate-500 dark:text-slate-400">
                  {storageInfo.usageMb} MB used ·{' '}
                  <span
                    className={
                      storageInfo.persisted
                        ? 'font-bold text-emerald-600 dark:text-emerald-400'
                        : 'font-bold text-amber-600 dark:text-amber-400'
                    }
                  >
                    {storageInfo.persisted ? 'Persistent' : 'Standard (Install PWA)'}
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Automatic PC ↔ iPad Sync (Private GitHub Gist)
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Auto-backs up edits 4 seconds after changes when online, queues offline in the garage, and pulls newer edits when you switch devices.
                  </p>
                </div>
                <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900">
                  <input
                    type="checkbox"
                    checked={autoSyncEnabled}
                    onChange={(e) =>
                      onUpdateGistConfig({ autoSyncEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Auto-Sync
                </label>
              </div>

              {/* 1-Click GitHub Token Creation Link */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>1-Time Setup:</strong> Create a token with only{' '}
                    <code className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-800">gist</code>{' '}
                    checked, then paste the same token on your PC and iPad.
                  </span>
                  <a
                    href="https://github.com/settings/tokens/new?scopes=gist&description=ShopCraft+PC+iPad+AutoSync"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950"
                  >
                    Create GitHub Token
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="password"
                  value={githubGistToken}
                  onChange={(e) =>
                    onUpdateGistConfig({
                      githubGistToken: e.target.value,
                      autoSyncEnabled: e.target.value.trim().length > 0 ? true : autoSyncEnabled,
                    })
                  }
                  placeholder="Paste GitHub Token (ghp_...)"
                  className="h-11 rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={githubGistId}
                  onChange={(e) => onUpdateGistConfig({ githubGistId: e.target.value })}
                  placeholder="Gist ID (auto-discovered — leave blank)"
                  className="h-11 rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={gistBusy}
                  onClick={() => void handleSmartSync()}
                  className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950"
                >
                  <RefreshCw className={`h-4 w-4 ${gistBusy ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
                <button
                  type="button"
                  disabled={gistBusy}
                  onClick={() => void handleGistPush()}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                >
                  <CloudUpload className="h-4 w-4" />
                  Force Push
                </button>
                <button
                  type="button"
                  disabled={gistBusy}
                  onClick={() => void handleGistPull()}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                >
                  <CloudDownload className="h-4 w-4" />
                  Force Pull
                </button>
              </div>

              {(lastGistSyncAt || syncError) && (
                <div className="space-y-1 font-mono text-[11px]">
                  {lastGistSyncAt && (
                    <div className="text-emerald-700 dark:text-emerald-400">
                      Last synced: {new Date(lastGistSyncAt).toLocaleString()}
                    </div>
                  )}
                  {syncError && (
                    <div className="text-rose-600 dark:text-rose-400">
                      Last sync error: {syncError}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 4-Layer Redundant Backups & Time-Machine Recovery */}
            <div className="space-y-3 rounded-xl border border-emerald-300/80 bg-white p-3.5 dark:border-emerald-800/70 dark:bg-slate-800/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Redundant Backups &amp; Time-Machine Recovery
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      4 layers: Rolling local snapshots (25×) · Emergency localStorage mirror · Protected Gist last-known-good · 7-day cloud archives &amp; commit history
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveManualCheckpoint()}
                  className="flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  <Pin className="h-3.5 w-3.5" />
                  Save Checkpoint Now
                </button>
              </div>

              {/* Layer Health Pills */}
              <div className="grid grid-cols-1 gap-2 font-mono text-[11px] sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900">
                  <div className="text-[10px] font-bold uppercase text-slate-500">1. Local Snapshots</div>
                  <div className="mt-0.5 font-bold text-slate-900 dark:text-white">
                    {snapshots.length} saved ({snapshots.filter((s) => s.pinned).length} pinned)
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900">
                  <div className="text-[10px] font-bold uppercase text-slate-500">2. Emergency Mirror</div>
                  <div className="mt-0.5 font-bold text-slate-900 dark:text-white">
                    {mirrorInfo.available
                      ? `Active · ${mirrorInfo.wallsCount ?? 0}W / ${mirrorInfo.cabinetsCount ?? 0}C (${mirrorInfo.sizeKb ?? 0} KB)`
                      : 'Pending first save'}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900">
                  <div className="text-[10px] font-bold uppercase text-slate-500">3. Cloud Guardrail</div>
                  <div className="mt-0.5 font-bold text-slate-900 dark:text-white">
                    {githubGistToken.trim() ? 'Daily + Last-Known-Good' : 'Add Gist token above'}
                  </div>
                </div>
              </div>

              {/* Local vs Cloud Recovery Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-700">
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRecoveryTab('local')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      recoveryTab === 'local'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Local Snapshots ({snapshots.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryTab('cloud');
                      if (cloudRevisions.length === 0 && githubGistToken.trim()) {
                        void handleLoadCloudHistory();
                      }
                    }}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                      recoveryTab === 'cloud'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" />
                    Cloud Gist History
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  {mirrorInfo.available && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm('Restore from the emergency localStorage mirror? A safety snapshot will be saved first.')) return;
                        try {
                          const sum = await restoreFromEmergencyMirror();
                          await refreshLocalRecovery();
                          setBackupStatus(`Restored emergency mirror: ${sum.rooms} room(s), ${sum.cabinets} cabinet(s).`);
                          onSyncCompleted?.();
                        } catch (err) {
                          setBackupStatus(err instanceof Error ? err.message : 'Mirror restore failed.');
                        }
                      }}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200"
                    >
                      Restore Mirror
                    </button>
                  )}
                  {recoveryTab === 'cloud' && (
                    <button
                      type="button"
                      disabled={cloudHistoryLoading}
                      onClick={() => void handleLoadCloudHistory()}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
                    >
                      {cloudHistoryLoading ? 'Loading...' : 'Refresh Cloud'}
                    </button>
                  )}
                </div>
              </div>

              {recoveryTab === 'local' ? (
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {snapshots.length === 0 ? (
                    <p className="py-2 text-xs text-slate-500 dark:text-slate-400">
                      No local snapshots yet — click <strong>Save Checkpoint Now</strong> or make any edit to record your first snapshot.
                    </p>
                  ) : (
                    snapshots.map((snap) => (
                      <div
                        key={snap.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                            {snap.pinned && <Pin className="h-3 w-3 text-amber-500" />}
                            <span className="truncate">{snap.reason}</span>
                          </div>
                          <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {new Date(snap.createdAt).toLocaleString()} · {snap.roomsCount}R · {snap.wallsCount}W · {snap.cabinetsCount} Cabs
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleRestoreLocalSnapshot(snap)}
                            className="rounded bg-slate-900 px-2 py-1 text-[11px] font-bold text-white hover:bg-slate-700 dark:bg-white dark:text-slate-950"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            title={snap.pinned ? 'Unpin snapshot' : 'Pin snapshot (keep forever)'}
                            onClick={async () => {
                              await toggleSnapshotPin(snap.id);
                              await refreshLocalRecovery();
                            }}
                            className={`rounded border p-1 ${
                              snap.pinned
                                ? 'border-amber-400 bg-amber-50 text-amber-600 dark:bg-amber-950/40'
                                : 'border-slate-300 text-slate-500 dark:border-slate-600'
                            }`}
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Download JSON"
                            onClick={() => void handleDownloadSnapshot(snap)}
                            className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-200 dark:border-slate-600 dark:text-slate-300"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete snapshot"
                            onClick={async () => {
                              await deleteBackupSnapshot(snap.id);
                              await refreshLocalRecovery();
                            }}
                            className="rounded border border-slate-300 p-1 text-slate-500 hover:text-rose-600 dark:border-slate-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {cloudHasLastKnownGood && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-xs dark:border-emerald-800 dark:bg-emerald-950/40">
                      <div>
                        <div className="font-bold text-emerald-900 dark:text-emerald-200">
                          Protected Last-Known-Good Backup
                        </div>
                        <div className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                          {LAST_KNOWN_GOOD_FILENAME} — immune to accidental wall/cabinet wipes
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={gistBusy}
                        onClick={() =>
                          void handleRestoreCloud({
                            filename: LAST_KNOWN_GOOD_FILENAME,
                            label: 'Protected Last-Known-Good',
                          })
                        }
                        className="shrink-0 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-600 disabled:opacity-50"
                      >
                        Restore
                      </button>
                    </div>
                  )}

                  {cloudDailyFiles.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Daily Cloud Archives
                      </div>
                      {cloudDailyFiles.map((fname) => (
                        <div
                          key={fname}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                            {fname}
                          </span>
                          <button
                            type="button"
                            disabled={gistBusy}
                            onClick={() => void handleRestoreCloud({ filename: fname, label: fname })}
                            className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950"
                          >
                            Restore
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {cloudRevisions.length === 0 ? (
                    <p className="py-2 text-xs text-slate-500 dark:text-slate-400">
                      {cloudHistoryLoading
                        ? 'Fetching GitHub Gist commit history...'
                        : 'Click "Refresh Cloud" above to load your full GitHub Gist commit history.'}
                    </p>
                  ) : (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Recent GitHub Gist Revisions (Full Time Machine)
                      </div>
                      {cloudRevisions.map((rev, idx) => (
                        <div
                          key={rev.version}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          <div className="font-mono text-[11px]">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {new Date(rev.committedAt).toLocaleString()}
                            </span>{' '}
                            {idx === 0 && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                CURRENT
                              </span>
                            )}
                            <div className="text-[10px] text-slate-500">
                              #{rev.version.slice(0, 7)} · +{rev.additions} / −{rev.deletions} lines
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={gistBusy}
                            onClick={() =>
                              void handleRestoreCloud({
                                version: rev.version,
                                label: `Gist Revision ${new Date(rev.committedAt).toLocaleString()}`,
                              })
                            }
                            className="shrink-0 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-white dark:text-slate-950"
                          >
                            Restore
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100">
                  <KeyRound className="h-4 w-4 text-amber-500" />
                  Gemini API Key (Stored Locally Only)
                </label>
                {geminiApiKey.trim() ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Saved · {geminiApiKey.trim().slice(0, 6)}…{geminiApiKey.trim().slice(-4)}
                  </span>
                ) : (
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 underline dark:text-amber-400"
                  >
                    Get API Key
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={geminiApiKey}
                  onChange={(e) => {
                    setGeminiTestResult(null);
                    onUpdateGeminiKey(e.target.value);
                  }}
                  placeholder="AIza..."
                  className="h-11 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  disabled={geminiTesting || !geminiApiKey.trim()}
                  onClick={async () => {
                    setGeminiTesting(true);
                    const res = await testGeminiConnection(geminiApiKey, 'gemini-helium');
                    setGeminiTestResult(res);
                    setGeminiTesting(false);
                  }}
                  className="min-h-11 shrink-0 rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950"
                >
                  {geminiTesting ? 'Testing...' : 'Test Key'}
                </button>
              </div>
              {geminiTestResult && (
                <div
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                    geminiTestResult.ok
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  {geminiTestResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <span>{geminiTestResult.message}</span>
                </div>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Saved only in this device/app&apos;s IndexedDB (never exported to GitHub Gist or JSON backups). If you use the iPad Home Screen app, paste your key once inside the Home Screen app and tap <strong>Test Key</strong>.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Download className="h-4 w-4" />
                Export JSON Backup
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Upload className="h-4 w-4" />
                Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={handleImportFile}
              />
              <button
                type="button"
                onClick={handleReset}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
              >
                <RotateCcw className="h-4 w-4" />
                Reset Defaults
              </button>
            </div>
            {backupStatus && (
              <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                {backupStatus}
              </p>
            )}
          </section>
          )}
        </div>
      </div>
    </div>
  );
}
