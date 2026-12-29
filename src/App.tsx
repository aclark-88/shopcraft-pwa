import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Cloud,
  CloudOff,
  Flame,
  FolderKanban,
  Moon,
  RefreshCw,
  Share,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  clearStudioCopilotBanner,
  useStudioCopilotGlobalStatus,
} from './engine/studioCopilotStore';
import {
  createBackupSnapshot,
  db,
  ensureDailyLocalSnapshot,
  ensureInitialData,
  updateShopSpecs,
} from './db/database';
import { GitHubRateLimitError, smartSyncWithPrivateGist } from './db/gistSync';
import { DEFAULT_SHOP_SPECS, type ShopSpecs } from './types/specs';
import { ShopSpecsDrawer } from './components/ShopSpecsDrawer';
import { ProjectRoomManagerModal } from './components/ProjectRoomManagerModal';
import { AiArchitectTab } from './components/AiArchitectTab';
import { Viewer3DTab } from './components/Viewer3DTab';
import { CutListOptimizerTab } from './components/CutListOptimizerTab';
import { ShopChecklistTab } from './components/ShopChecklistTab';

type AppTab =
  | 'model3d'
  | 'elevations'
  | 'lists'
  | 'sheets'
  | 'checklist'
  | 'ai';

type SyncState = 'unconfigured' | 'idle' | 'pending' | 'syncing' | 'synced' | 'error';

const NAV_TABS: { id: AppTab; label: string }[] = [
  { id: 'model3d', label: '3D Model' },
  { id: 'elevations', label: 'Plans & Elevations' },
  { id: 'lists', label: 'Cut List & Materials' },
  { id: 'sheets', label: 'Sheet Optimizer' },
  { id: 'checklist', label: 'Shop Checklist' },
  { id: 'ai', label: 'AI Architect' },
];

export function App() {
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('model3d');
  const [specsOpen, setSpecsOpen] = useState(false);
  const [focusSyncSection, setFocusSyncSection] = useState(false);
  const [projectManagerOpen, setProjectManagerOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [attachedSketchPng, setAttachedSketchPng] = useState<string | null>(null);
  const [attachedClayPng, setAttachedClayPng] = useState<string | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('unconfigured');
  const [syncError, setSyncError] = useState<string | null>(null);
  const aiBgStatus = useStudioCopilotGlobalStatus();

  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);
  const syncInFlightRef = useRef(false);
  const hasLocalChangesRef = useRef(false);
  const suppressNextDirtyRef = useRef(false);
  const lastFingerprintRef = useRef<string | null>(null);
  const autoPushTimerRef = useRef<number | null>(null);
  const autoSnapshotTimerRef = useRef<number | null>(null);
  const initialSyncDoneRef = useRef(false);
  const rateLimitUntilRef = useRef<number>(0);
  const lastPushAtRef = useRef<number>(0);
  const lastVisibilityCheckAtRef = useRef<number>(0);

  useEffect(() => {
    void ensureInitialData().then(() => setReady(true));
    if (navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {});
    }
    const ua = navigator.userAgent;
    const isAppleTouch =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isAppleTouch && !isStandalone) {
      setShowInstallBanner(true);
    }
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const settings = useLiveQuery(() => db.settings.get('singleton'), []);
  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const allRooms = useLiveQuery(() => db.rooms.toArray(), []) ?? [];
  const allCabinets = useLiveQuery(() => db.cabinets.toArray(), []) ?? [];
  const allSketches = useLiveQuery(() => db.sketches.toArray(), []) ?? [];
  const allChecklist = useLiveQuery(() => db.checklistItems.toArray(), []) ?? [];

  const activeProjectId = settings?.activeProjectId ?? projects[0]?.id;
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const rooms = useMemo(
    () => allRooms.filter((r) => r.projectId === activeProject?.id),
    [allRooms, activeProject?.id],
  );
  const activeRoomId = settings?.activeRoomId ?? rooms[0]?.id;
  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? rooms[0];

  const activeProjectRoomIds = useMemo(() => new Set(rooms.map((r) => r.id)), [rooms]);
  const allProjectCabinets = useMemo(
    () => allCabinets.filter((c) => activeProjectRoomIds.has(c.roomId)),
    [allCabinets, activeProjectRoomIds],
  );
  const activeRoomCabinets = useMemo(
    () => allProjectCabinets.filter((c) => c.roomId === activeRoom?.id),
    [allProjectCabinets, activeRoom?.id],
  );

  const specs: ShopSpecs = useMemo(
    () => ({
      ...DEFAULT_SHOP_SPECS,
      ...(settings?.shopSpecs ?? {}),
      shopTools:
        settings?.shopSpecs?.shopTools && settings.shopSpecs.shopTools.length > 0
          ? settings.shopSpecs.shopTools
          : DEFAULT_SHOP_SPECS.shopTools,
      pricing: {
        ...DEFAULT_SHOP_SPECS.pricing,
        ...(settings?.shopSpecs?.pricing ?? {}),
      },
      countertop: {
        ...DEFAULT_SHOP_SPECS.countertop,
        ...Object.fromEntries(
          Object.entries(settings?.shopSpecs?.countertop ?? {}).filter(
            ([, v]) => v !== undefined,
          ),
        ),
      },
    }),
    [settings?.shopSpecs],
  );
  const theme = settings?.theme ?? 'light';
  const gistToken = settings?.githubGistToken ?? '';
  const gistId = settings?.githubGistId ?? '';
  const autoSyncEnabled = Boolean(settings?.autoSyncEnabled && gistToken.trim());

  // Deterministic fingerprint of user design data (excludes sync timestamps so syncing never loops)
  const dataFingerprint = useMemo(
    () =>
      JSON.stringify({
        p: projects,
        r: allRooms,
        c: allCabinets,
        s: allSketches.map((sk) => ({ id: sk.id, u: sk.updatedAt })),
        ch: allChecklist,
        sp: settings?.shopSpecs,
      }),
    [projects, allRooms, allCabinets, allSketches, allChecklist, settings?.shopSpecs],
  );

  const runSmartSync = useCallback(
    async (forcePush = false, isManual = false) => {
      if (!gistToken.trim() || !navigator.onLine || syncInFlightRef.current) return;
      const now = Date.now();
      if (!isManual && now < rateLimitUntilRef.current) {
        return;
      }
      syncInFlightRef.current = true;
      setSyncState('syncing');
      setSyncError(null);
      try {
        const res = await smartSyncWithPrivateGist({
          token: gistToken,
          gistId,
          hasLocalChanges: forcePush || hasLocalChangesRef.current,
          lastRemoteGistUpdatedAt: settings?.lastRemoteGistUpdatedAt,
        });
        if (res.action === 'pulled') {
          suppressNextDirtyRef.current = true;
        }
        if (res.action === 'pushed') {
          lastPushAtRef.current = Date.now();
        }
        hasLocalChangesRef.current = false;
        rateLimitUntilRef.current = 0;
        setSyncState('synced');
      } catch (err) {
        if (err instanceof GitHubRateLimitError) {
          rateLimitUntilRef.current = err.resetAt;
          if (autoPushTimerRef.current) window.clearTimeout(autoPushTimerRef.current);
          // Automatically retry once after GitHub's cooldown clears if local edits are still waiting
          if (hasLocalChangesRef.current) {
            autoPushTimerRef.current = window.setTimeout(() => {
              void runSmartSync(true);
            }, err.retryAfterMs + 1500);
          }
        }
        const msg = err instanceof Error ? err.message : 'Auto-sync failed';
        setSyncError(msg);
        setSyncState('error');
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [gistToken, gistId, settings?.lastRemoteGistUpdatedAt],
  );

  // Reflect unconfigured vs synced status when token changes
  useEffect(() => {
    if (!gistToken.trim()) {
      setSyncState('unconfigured');
    } else if (syncState === 'unconfigured') {
      setSyncState(settings?.lastGistSyncAt ? 'synced' : 'idle');
    }
  }, [gistToken, settings?.lastGistSyncAt, syncState]);

  // Initial sync on app startup when auto-sync is enabled & online
  useEffect(() => {
    if (!ready || !autoSyncEnabled || !isOnline || initialSyncDoneRef.current) return;
    initialSyncDoneRef.current = true;
    void runSmartSync(false);
  }, [ready, autoSyncEnabled, isOnline, runSmartSync]);

  // Sync automatically whenever iPad/PC wakes up (at most once per 60s; uses 0-quota ETag 304) or reconnects to Wi-Fi
  useEffect(() => {
    if (!autoSyncEnabled) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        const now = Date.now();
        if (now - lastVisibilityCheckAtRef.current < 60_000) return;
        lastVisibilityCheckAtRef.current = now;
        void runSmartSync(false);
      }
    };
    const onReconnect = () => {
      void runSmartSync(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onReconnect);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onReconnect);
    };
  }, [autoSyncEnabled, runSmartSync]);

  // Initial startup safety baseline + guaranteed Daily Local Backup (works 100% offline on PC & iPad!)
  useEffect(() => {
    if (!ready) return;
    void ensureDailyLocalSnapshot().catch(() => {});
    void createBackupSnapshot('Session Startup Checkpoint', { minIntervalMs: 600_000 }).catch(() => {});
    // Also check once per hour while app stays open so crossing midnight / end-of-day always snapshots
    const hourly = window.setInterval(() => {
      void ensureDailyLocalSnapshot().catch(() => {});
    }, 3_600_000);
    return () => window.clearInterval(hourly);
  }, [ready]);

  // Batched auto-push + automatic local rolling snapshots (even offline in the lakehouse!)
  useEffect(() => {
    if (!ready) return;
    if (lastFingerprintRef.current === null) {
      lastFingerprintRef.current = dataFingerprint;
      return;
    }
    if (lastFingerprintRef.current === dataFingerprint) return;
    lastFingerprintRef.current = dataFingerprint;

    if (suppressNextDirtyRef.current) {
      suppressNextDirtyRef.current = false;
      return;
    }

    // Layer 1 + 3: Always schedule a local rolling IndexedDB snapshot + localStorage mirror (independent of Wi-Fi / Gist!)
    if (autoSnapshotTimerRef.current) window.clearTimeout(autoSnapshotTimerRef.current);
    autoSnapshotTimerRef.current = window.setTimeout(() => {
      void createBackupSnapshot('Auto-Checkpoint', { minIntervalMs: 180_000 }).catch(() => {});
    }, 8_000);

    hasLocalChangesRef.current = true;
    if (!autoSyncEnabled) return;

    setSyncState('pending');
    if (autoPushTimerRef.current) window.clearTimeout(autoPushTimerRef.current);
    if (isOnline) {
      const now = Date.now();
      const waitForCooldown = Math.max(0, rateLimitUntilRef.current - now + 1500);
      const waitForMinInterval = Math.max(0, lastPushAtRef.current + 45_000 - now);
      const delayMs = Math.max(30_000, waitForCooldown, waitForMinInterval);
      autoPushTimerRef.current = window.setTimeout(() => {
        void runSmartSync(true);
      }, delayMs);
    }
  }, [dataFingerprint, ready, autoSyncEnabled, isOnline, runSmartSync]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const toggleWakeLock = async () => {
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<{
          release: () => Promise<void>;
          addEventListener?: (e: string, cb: () => void) => void;
        }>;
      };
    };
    if (wakeLockActive && wakeLockSentinelRef.current) {
      await wakeLockSentinelRef.current.release().catch(() => {});
      wakeLockSentinelRef.current = null;
      setWakeLockActive(false);
      return;
    }
    if (!nav.wakeLock) return;
    try {
      const sentinel = await nav.wakeLock.request('screen');
      wakeLockSentinelRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener?.('release', () => {
        setWakeLockActive(false);
        wakeLockSentinelRef.current = null;
      });
    } catch {
      setWakeLockActive(false);
    }
  };

  const handleUpdateSpecs = useCallback(async (patch: Partial<ShopSpecs>) => {
    await updateShopSpecs(patch);
  }, []);

  const handleUpdateSpecsSync = useCallback(
    (patch: Partial<ShopSpecs>) => {
      void handleUpdateSpecs(patch);
    },
    [handleUpdateSpecs],
  );

  const handleSendClayToRender = useCallback((png: string) => {
    setAttachedClayPng(png);
    setActiveTab('ai');
  }, []);

  const handleOpenApiKeySettings = useCallback(() => {
    setFocusSyncSection(true);
    setSpecsOpen(true);
  }, []);

  const toggleTheme = async () => {
    const current = await ensureInitialData();
    await db.settings.put({
      ...current,
      theme: current.theme === 'dark' ? 'light' : 'dark',
      updatedAt: Date.now(),
    });
  };

  const toggleUnit = async () => {
    await updateShopSpecs({ unit: specs.unit === 'mm' ? 'in' : 'mm' });
  };

  const handleSelectProject = async (projectId: string) => {
    const current = await ensureInitialData();
    const projectRooms = await db.rooms.where('projectId').equals(projectId).toArray();
    await db.settings.put({
      ...current,
      activeProjectId: projectId,
      activeRoomId: projectRooms[0]?.id,
      updatedAt: Date.now(),
    });
  };

  const handleSelectRoom = async (roomId: string) => {
    const current = await ensureInitialData();
    await db.settings.put({
      ...current,
      activeRoomId: roomId,
      updatedAt: Date.now(),
    });
  };

  const handleUpdateGeminiKey = async (key: string) => {
    const current = await ensureInitialData();
    await db.settings.put({
      ...current,
      geminiApiKey: key,
      updatedAt: Date.now(),
    });
  };

  const handleUpdateGistConfig = async (patch: {
    githubGistToken?: string;
    githubGistId?: string;
    autoSyncEnabled?: boolean;
  }) => {
    const current = await ensureInitialData();
    await db.settings.put({
      ...current,
      ...patch,
      updatedAt: Date.now(),
    });
  };

  if (!ready) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#f6f5f2] text-sm font-medium text-zinc-600">
        Loading ShopCraft Studio...
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#f6f5f2] text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Architectural Jet-Black Top Brand Bar (Safe-area aware for iPadOS standalone mode) */}
      <header className="safe-top z-30 shrink-0 bg-[#18181b] pb-2.5 text-white print:hidden">
        <div className="flex items-center justify-between gap-2.5">
          {/* Left: Brand Monogram + Active Project & Room Switcher */}
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex shrink-0 items-center gap-2 rounded bg-white px-2.5 py-1.5 text-zinc-950">
              <span className="font-mono text-sm font-black tracking-tighter">S/C</span>
              <div className="hidden border-l border-zinc-300 pl-2 leading-none md:block">
                <div className="text-[10px] font-black tracking-[0.14em] uppercase">
                  ShopCraft
                </div>
                <div className="mt-0.5 text-[8px] font-semibold tracking-[0.16em] text-zinc-500 uppercase">
                  Millwork Studio
                </div>
              </div>
            </div>

            {/* Project Manager Trigger + Quick Room Selector */}
            <div className="flex min-w-0 items-center gap-2 border-l border-zinc-700 pl-2.5">
              <button
                type="button"
                onClick={() => setProjectManagerOpen(true)}
                title="Manage projects, rooms & wall lengths"
                className="flex min-w-0 items-center gap-2 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-left transition hover:border-zinc-500"
              >
                <FolderKanban className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                <div className="min-w-0 leading-tight">
                  <div className="text-[8px] font-semibold tracking-[0.16em] text-zinc-400 uppercase">
                    Project ({projects.length})
                  </div>
                  <div className="max-w-[120px] truncate text-xs font-bold text-white sm:max-w-[180px]">
                    {activeProject?.name ?? 'Untitled Project'}
                  </div>
                </div>
              </button>

              {rooms.length > 0 && (
                <div className="hidden min-w-0 sm:block">
                  <div className="text-[8px] font-semibold tracking-[0.16em] text-zinc-400 uppercase">
                    Room
                  </div>
                  <select
                    aria-label="Active Room"
                    value={activeRoom?.id ?? ''}
                    onChange={(e) => void handleSelectRoom(e.target.value)}
                    className="max-w-[165px] truncate bg-transparent text-xs font-bold tracking-wide text-white uppercase focus:outline-none"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id} className="bg-zinc-900 text-white">
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Right: Live Background AI Pill + Sync Pill + Minimal Studio Controls */}
          <div className="flex shrink-0 items-center gap-1.5">
            {aiBgStatus.runningCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('model3d')}
                title={`AI working in background: ${aiBgStatus.runningPrompt ?? ''}`}
                className="flex h-9 items-center gap-1.5 rounded border border-zinc-600 bg-zinc-800 px-2.5 text-[11px] font-semibold tracking-wider text-white uppercase"
              >
                <Sparkles className="h-3.5 w-3.5 animate-spin text-zinc-200" />
                <span className="hidden md:inline">AI Working</span>
              </button>
            )}
            {aiBgStatus.runningCount === 0 && aiBgStatus.lastBanner && (
              <button
                type="button"
                onClick={() => clearStudioCopilotBanner()}
                title={aiBgStatus.lastBanner.text}
                className={`hidden h-9 max-w-[240px] items-center gap-1.5 rounded border px-2.5 text-[10px] font-semibold md:flex ${
                  aiBgStatus.lastBanner.isError
                    ? 'border-rose-500/70 bg-rose-950/60 text-rose-200'
                    : 'border-emerald-700/70 bg-zinc-900 text-emerald-300'
                }`}
              >
                <span className="truncate">{aiBgStatus.lastBanner.text}</span>
                <X className="h-3 w-3 shrink-0 opacity-70" />
              </button>
            )}
            {/* Live Auto-Sync Status Pill */}
            <button
              type="button"
              onClick={() => {
                if (!gistToken.trim() || syncState === 'error') {
                  setFocusSyncSection(true);
                  setSpecsOpen(true);
                } else {
                  void runSmartSync(false);
                }
              }}
              title={
                syncError
                  ? `Sync error: ${syncError}`
                  : !gistToken.trim()
                    ? 'Set up automatic PC ↔ iPad Private Gist sync'
                    : 'Tap to sync now'
              }
              className={`flex h-9 items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold tracking-wider uppercase transition ${
                !isOnline
                  ? 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  : syncState === 'error'
                    ? 'border-rose-500/70 bg-rose-950/60 text-rose-200'
                    : syncState === 'synced'
                      ? 'border-emerald-700/70 bg-zinc-900 text-emerald-300 hover:border-emerald-500'
                      : syncState === 'pending' || syncState === 'syncing'
                        ? 'border-amber-600/70 bg-zinc-900 text-amber-300'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500 hover:text-white'
              }`}
            >
              {!isOnline ? (
                <>
                  <CloudOff className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Offline</span>
                </>
              ) : syncState === 'syncing' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span className="hidden md:inline">Syncing</span>
                </>
              ) : syncState === 'synced' ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span className="hidden md:inline">Synced</span>
                </>
              ) : syncState === 'pending' ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  <span className="hidden md:inline">Saving</span>
                </>
              ) : syncState === 'error' ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  <span className="hidden md:inline">Sync Err</span>
                </>
              ) : (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Auto-Sync</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void toggleWakeLock()}
              title="Keep iPad screen awake in the shop"
              className={`flex h-9 items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold tracking-wider uppercase transition ${
                wakeLockActive
                  ? 'border-white bg-white text-zinc-950'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500 hover:text-white'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{wakeLockActive ? 'Awake' : 'Wake'}</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleUnit()}
              title="Toggle Metric (mm) / Imperial (1/16 in)"
              className="flex h-9 min-w-11 items-center justify-center rounded border border-zinc-700 bg-zinc-900 px-2 font-mono text-[11px] font-bold text-zinc-200 hover:border-zinc-500 hover:text-white"
            >
              {specs.unit === 'mm' ? 'MM' : 'IN'}
            </button>

            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label="Toggle studio light or dark mode"
              className="flex h-9 w-9 items-center justify-center rounded border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500 hover:text-white"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setFocusSyncSection(false);
                setSpecsOpen(true);
              }}
              title="Open Master Project Settings (carcass assembly, toe-kick/feet, materials, joinery & style)"
              className="flex h-9 items-center gap-1.5 rounded bg-amber-400 px-3 text-[11px] font-extrabold tracking-wider text-zinc-950 uppercase hover:bg-amber-300"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Master Settings</span>
            </button>
          </div>
        </div>
      </header>

      {/* Crisp Architectural Top Navigation Strip */}
      <nav className="safe-x z-20 shrink-0 border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 print:hidden">
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto sm:gap-5">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex h-11 shrink-0 items-center gap-1.5 px-2 text-[11px] font-bold tracking-[0.09em] uppercase transition ${
                  active
                    ? 'text-zinc-950 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {tab.label}
                {tab.id === 'ai' && (
                  <span
                    title={
                      settings?.geminiApiKey?.trim()
                        ? 'Gemini API key saved on this device'
                        : 'Gemini API key not set on this device yet'
                    }
                    className={`h-2 w-2 rounded-full ${
                      settings?.geminiApiKey?.trim() ? 'bg-emerald-500' : 'bg-amber-400'
                    }`}
                  />
                )}
                {active && (
                  <span className="absolute right-0 bottom-0 left-0 h-[2.5px] bg-zinc-950 dark:bg-white" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* iPadOS Standalone Install Protection Banner */}
      {showInstallBanner && (
        <div className="safe-x shrink-0 border-b border-zinc-200 bg-zinc-100 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 print:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Share className="h-3.5 w-3.5 shrink-0" />
              <span>
                Tap Safari&apos;s <strong>Share → Add to Home Screen</strong> for true full-screen
                offline storage on iPad.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowInstallBanner(false)}
              aria-label="Dismiss install reminder"
              className="flex h-7 w-7 items-center justify-center rounded hover:bg-zinc-200 dark:hover:bg-zinc-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Studio Workspace */}
      <main
        className={`safe-bottom min-h-0 flex-1 overflow-y-auto overscroll-contain ${
          activeTab === 'model3d'
            ? ''
            : 'safe-x py-5'
        }`}
      >
        {(activeTab === 'model3d' || activeTab === 'elevations') && (
          <Viewer3DTab
            room={activeRoom}
            cabinets={activeRoomCabinets}
            specs={specs}
            geminiApiKey={settings?.geminiApiKey ?? ''}
            forcedMode={activeTab === 'elevations' ? 'elevations' : '3d'}
            onUpdateSpecs={handleUpdateSpecsSync}
            onSendClayToRender={handleSendClayToRender}
            onOpenApiKeySettings={handleOpenApiKeySettings}
          />
        )}

        {(activeTab === 'lists' || activeTab === 'sheets') && (
          <div className="mx-auto max-w-7xl">
            <CutListOptimizerTab
              rooms={rooms}
              activeRoomId={activeRoom?.id}
              allCabinets={allProjectCabinets}
              specs={specs}
              initialSubView={activeTab === 'sheets' ? 'optimizer' : 'calculator'}
              onUpdateSpecs={(patch) => void handleUpdateSpecs(patch)}
            />
          </div>
        )}

        {activeTab === 'checklist' && (
          <div className="mx-auto max-w-7xl">
            <ShopChecklistTab cabinets={activeRoomCabinets} specs={specs} />
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="mx-auto max-w-6xl">
            <AiArchitectTab
              room={activeRoom}
              cabinets={activeRoomCabinets}
              specs={specs}
              geminiApiKey={settings?.geminiApiKey ?? ''}
              attachedSketchPng={attachedSketchPng}
              attachedClayPng={attachedClayPng}
              onClearSketch={() => setAttachedSketchPng(null)}
              onClearClay={() => setAttachedClayPng(null)}
              onOpenSpecs={() => {
                setFocusSyncSection(true);
                setSpecsOpen(true);
              }}
            />
          </div>
        )}
      </main>

      {/* Projects, Rooms & Wall Dimensions Manager Modal */}
      <ProjectRoomManagerModal
        open={projectManagerOpen}
        onClose={() => setProjectManagerOpen(false)}
        projects={projects}
        activeProject={activeProject}
        rooms={rooms}
        activeRoom={activeRoom}
        allProjectCabinets={allProjectCabinets}
        specs={specs}
        onSelectProject={(id) => void handleSelectProject(id)}
        onSelectRoom={(id) => void handleSelectRoom(id)}
      />

      {/* My Shop Specs Slide-Over Drawer */}
      <ShopSpecsDrawer
        open={specsOpen}
        focusSyncSection={focusSyncSection}
        onClose={() => {
          setSpecsOpen(false);
          setFocusSyncSection(false);
        }}
        specs={specs}
        geminiApiKey={settings?.geminiApiKey ?? ''}
        githubGistToken={gistToken}
        githubGistId={gistId}
        autoSyncEnabled={Boolean(settings?.autoSyncEnabled)}
        lastGistSyncAt={settings?.lastGistSyncAt}
        lastRemoteGistUpdatedAt={settings?.lastRemoteGistUpdatedAt}
        syncError={syncError}
        onUpdateSpecs={(patch) => void handleUpdateSpecs(patch)}
        onUpdateGeminiKey={(key) => void handleUpdateGeminiKey(key)}
        onUpdateGistConfig={(patch) => void handleUpdateGistConfig(patch)}
        onSyncCompleted={() => {
          hasLocalChangesRef.current = false;
          setSyncError(null);
          setSyncState('synced');
        }}
      />
    </div>
  );
}

export default App;
