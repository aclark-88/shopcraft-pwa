import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Box,
  CheckSquare,
  Flame,
  Moon,
  PenTool,
  Scissors,
  Share,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  db,
  ensureInitialData,
  updateShopSpecs,
} from './db/database';
import { DEFAULT_SHOP_SPECS, type ShopSpecs } from './types/specs';
import { ShopSpecsDrawer } from './components/ShopSpecsDrawer';
import { FieldSketchpadTab } from './components/FieldSketchpadTab';
import { AiArchitectTab } from './components/AiArchitectTab';
import { Viewer3DTab } from './components/Viewer3DTab';
import { CutListOptimizerTab } from './components/CutListOptimizerTab';
import { ShopChecklistTab } from './components/ShopChecklistTab';

type AppTab = 'sketchpad' | 'ai' | 'viewer3d' | 'cutlist' | 'checklist';

const TABS: {
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: typeof PenTool;
}[] = [
  { id: 'sketchpad', label: 'Field Sketchpad', shortLabel: 'Sketch', icon: PenTool },
  { id: 'ai', label: 'AI Architect', shortLabel: 'AI Chat', icon: Sparkles },
  { id: 'viewer3d', label: '3D & Elevations', shortLabel: '3D View', icon: Box },
  { id: 'cutlist', label: 'Cut List & Materials', shortLabel: 'Cut List', icon: Scissors },
  { id: 'checklist', label: 'Shop Checklist', shortLabel: 'Garage', icon: CheckSquare },
];

export function App() {
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('viewer3d');
  const [specsOpen, setSpecsOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [attachedSketchPng, setAttachedSketchPng] = useState<string | null>(null);
  const [attachedClayPng, setAttachedClayPng] = useState<string | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    void ensureInitialData().then(() => setReady(true));
    // Request durable browser storage to resist eviction
    if (navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {});
    }
    // Detect iPadOS / iOS Safari running outside standalone Home Screen mode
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

  const toggleWakeLock = async () => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void>; addEventListener?: (e: string, cb: () => void) => void }> };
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
  const activeProjectId = settings?.activeProjectId ?? projects[0]?.id;
  const rooms =
    useLiveQuery(
      () =>
        activeProjectId
          ? db.rooms.where('projectId').equals(activeProjectId).toArray()
          : [],
      [activeProjectId],
    ) ?? [];
  const activeRoomId = settings?.activeRoomId ?? rooms[0]?.id;
  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? rooms[0];

  const allProjectCabinets =
    useLiveQuery(
      () => {
        const roomIds = rooms.map((r) => r.id);
        return roomIds.length > 0
          ? db.cabinets.where('roomId').anyOf(roomIds).toArray()
          : [];
      },
      [rooms.map((r) => r.id).join(',')],
    ) ?? [];

  const activeRoomCabinets = allProjectCabinets.filter(
    (c) => c.roomId === activeRoom?.id,
  );

  const specs: ShopSpecs = {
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
  };
  const theme = settings?.theme ?? 'dark';

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const handleUpdateSpecs = async (patch: Partial<ShopSpecs>) => {
    await updateShopSpecs(patch);
  };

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
      <div className="flex h-full items-center justify-center bg-slate-950 text-slate-200">
        Loading ShopCraft Offline Store...
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar (Safe-area aware for iPadOS standalone full-screen status bar) */}
      <header className="safe-top z-30 shrink-0 border-b border-slate-200 bg-white/95 pb-2.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          {/* Brand + Active Room Switcher */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-base font-black text-slate-950 shadow-xs">
                SC
              </div>
              <div className="hidden sm:block">
                <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                  ShopCraft
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  32mm Frameless · Full Shop PWA
                </div>
              </div>
            </div>

            {rooms.length > 0 && (
              <select
                aria-label="Active Room"
                value={activeRoom?.id ?? ''}
                onChange={(e) => void handleSelectRoom(e.target.value)}
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Right Controls: Offline badge, Wake Lock, mm/in toggle, Theme toggle, My Shop Specs */}
          <div className="flex items-center gap-2">
            <span
              title={isOnline ? 'Online (PWA cached for offline)' : 'Offline Garage Mode'}
              className={`hidden h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold md:flex ${
                isOnline
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {isOnline ? 'Offline-Ready' : 'Offline Mode'}
            </span>

            <button
              type="button"
              onClick={() => void toggleWakeLock()}
              title="Garage Mode: Keep iPad screen awake while cutting"
              className={`flex h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold active:scale-95 ${
                wakeLockActive
                  ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Flame className="h-4 w-4" />
              <span className="hidden lg:inline">
                {wakeLockActive ? 'Screen Awake' : 'Keep Awake'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void toggleUnit()}
              className="flex h-11 min-w-14 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs font-bold text-slate-800 hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-400"
              title="Toggle Metric (mm) / Imperial (1/16 in)"
            >
              {specs.unit === 'mm' ? 'MM' : 'IN 1/16"'}
            </button>

            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label="Toggle light/dark mode"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => setSpecsOpen(true)}
              className="flex h-11 items-center gap-2 rounded-xl bg-amber-500 px-3.5 text-sm font-bold text-slate-950 shadow-xs hover:bg-amber-400 active:scale-95"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">My Shop Specs</span>
              <span className="sm:hidden">Specs</span>
            </button>
          </div>
        </div>
      </header>

      {/* iPadOS Standalone Install Protection Banner */}
      {showInstallBanner && (
        <div className="border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 print:hidden">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Share className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Protect Offline Data on iPad:</strong> Tap Safari&apos;s{' '}
                <strong>Share → Add to Home Screen</strong> so iPadOS never clears your shop projects after 7 days.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowInstallBanner(false)}
              aria-label="Dismiss install reminder"
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-amber-500/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="safe-x min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 sm:py-5">
        <div className="mx-auto max-w-7xl">
          {activeTab === 'sketchpad' && (
            <FieldSketchpadTab
              projectId={activeProjectId}
              room={activeRoom}
              specs={specs}
              onSelectRoom={(id) => void handleSelectRoom(id)}
              onSendSketchToAi={(png) => {
                setAttachedSketchPng(png);
                setActiveTab('ai');
              }}
            />
          )}

          {activeTab === 'ai' && (
            <AiArchitectTab
              room={activeRoom}
              cabinets={activeRoomCabinets}
              specs={specs}
              geminiApiKey={settings?.geminiApiKey ?? ''}
              attachedSketchPng={attachedSketchPng}
              attachedClayPng={attachedClayPng}
              onClearSketch={() => setAttachedSketchPng(null)}
              onClearClay={() => setAttachedClayPng(null)}
              onOpenSpecs={() => setSpecsOpen(true)}
            />
          )}

          {activeTab === 'viewer3d' && (
            <Viewer3DTab
              roomId={activeRoom?.id}
              cabinets={activeRoomCabinets}
              specs={specs}
              onSendClayToRender={(png) => {
                setAttachedClayPng(png);
                setActiveTab('ai');
              }}
            />
          )}

          {activeTab === 'cutlist' && (
            <CutListOptimizerTab
              rooms={rooms}
              activeRoomId={activeRoom?.id}
              allCabinets={allProjectCabinets}
              specs={specs}
              onUpdateSpecs={(patch) => void handleUpdateSpecs(patch)}
            />
          )}

          {activeTab === 'checklist' && (
            <ShopChecklistTab cabinets={activeRoomCabinets} specs={specs} />
          )}
        </div>
      </main>

      {/* Bottom iPad-First 5-Tab Navigation Bar (Safe-area aware for iPad Home Indicator) */}
      <nav className="safe-bottom z-30 shrink-0 border-t border-slate-200 bg-white/95 pt-1.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 print:hidden">
        <div className="mx-auto grid max-w-4xl grid-cols-5 gap-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="truncate sm:hidden">{tab.shortLabel}</span>
                <span className="hidden truncate sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* My Shop Specs Slide-Over Drawer */}
      <ShopSpecsDrawer
        open={specsOpen}
        onClose={() => setSpecsOpen(false)}
        specs={specs}
        geminiApiKey={settings?.geminiApiKey ?? ''}
        githubGistToken={settings?.githubGistToken ?? ''}
        githubGistId={settings?.githubGistId ?? ''}
        lastGistSyncAt={settings?.lastGistSyncAt}
        onUpdateSpecs={(patch) => void handleUpdateSpecs(patch)}
        onUpdateGeminiKey={(key) => void handleUpdateGeminiKey(key)}
        onUpdateGistConfig={(patch) => void handleUpdateGistConfig(patch)}
      />
    </div>
  );
}

export default App;
