import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Flame,
  Moon,
  Share,
  SlidersHorizontal,
  Sun,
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

type AppTab =
  | 'model3d'
  | 'elevations'
  | 'lists'
  | 'sheets'
  | 'checklist'
  | 'sketchpad'
  | 'ai';

const NAV_TABS: { id: AppTab; label: string }[] = [
  { id: 'model3d', label: '3D Model' },
  { id: 'elevations', label: 'Plans & Elevations' },
  { id: 'lists', label: 'Cut List & Materials' },
  { id: 'sheets', label: 'Sheet Optimizer' },
  { id: 'checklist', label: 'Shop Checklist' },
  { id: 'sketchpad', label: 'Field Sketchpad' },
  { id: 'ai', label: 'AI Architect' },
];

export function App() {
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('model3d');
  const [specsOpen, setSpecsOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [attachedSketchPng, setAttachedSketchPng] = useState<string | null>(null);
  const [attachedClayPng, setAttachedClayPng] = useState<string | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);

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
  // Default to Josh's crisp Architectural Studio Light theme
  const theme = settings?.theme ?? 'light';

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
      <div className="flex h-dvh items-center justify-center bg-[#f6f5f2] text-sm font-medium text-zinc-600">
        Loading ShopCraft Studio...
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#f6f5f2] text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Architectural Jet-Black Top Brand Bar (Safe-area aware for iPadOS standalone mode) */}
      <header className="safe-top z-30 shrink-0 bg-[#18181b] pb-2.5 text-white print:hidden">
        <div className="flex items-center justify-between gap-3">
          {/* Left: Clean Brand Monogram + Active Job/Room Selector */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex shrink-0 items-center gap-2.5 rounded bg-white px-2.5 py-1.5 text-zinc-950">
              <span className="font-mono text-sm font-black tracking-tighter">S/C</span>
              <div className="hidden border-l border-zinc-300 pl-2 leading-none sm:block">
                <div className="text-[10px] font-black tracking-[0.14em] uppercase">
                  ShopCraft
                </div>
                <div className="mt-0.5 text-[8px] font-semibold tracking-[0.16em] text-zinc-500 uppercase">
                  Millwork Studio
                </div>
              </div>
            </div>

            <div className="min-w-0 border-l border-zinc-700 pl-3">
              <div className="text-[9px] font-semibold tracking-[0.18em] text-zinc-400 uppercase">
                Active Room
              </div>
              {rooms.length > 0 && (
                <select
                  aria-label="Active Room"
                  value={activeRoom?.id ?? ''}
                  onChange={(e) => void handleSelectRoom(e.target.value)}
                  className="max-w-[190px] truncate bg-transparent text-sm font-bold tracking-wide text-white uppercase focus:outline-none sm:max-w-xs"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id} className="bg-zinc-900 text-white">
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Right: Minimal Studio Controls */}
          <div className="flex shrink-0 items-center gap-1.5">
            {!isOnline && (
              <span className="hidden items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-300 md:flex">
                <WifiOff className="h-3.5 w-3.5" />
                Offline
              </span>
            )}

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
              <span className="hidden lg:inline">{wakeLockActive ? 'Awake' : 'Wake'}</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleUnit()}
              title="Toggle Metric (mm) / Imperial (1/16 in)"
              className="flex h-9 min-w-12 items-center justify-center rounded border border-zinc-700 bg-zinc-900 px-2.5 font-mono text-[11px] font-bold text-zinc-200 hover:border-zinc-500 hover:text-white"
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
              onClick={() => setSpecsOpen(true)}
              className="flex h-9 items-center gap-1.5 rounded bg-white px-3 text-[11px] font-bold tracking-wider text-zinc-950 uppercase hover:bg-zinc-200"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Shop Specs</span>
            </button>
          </div>
        </div>
      </header>

      {/* Crisp Architectural Top Navigation Strip (Directly below Header, No Clunky Bottom Bar!) */}
      <nav className="safe-x z-20 shrink-0 border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 print:hidden">
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto sm:gap-5">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex h-11 shrink-0 items-center px-2 text-[11px] font-bold tracking-[0.09em] uppercase transition ${
                  active
                    ? 'text-zinc-950 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {tab.label}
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

      {/* Main Studio Workspace (Full-bleed for 3D Model & Sketchpad, Crisp Padded Pages for Docs/Tables) */}
      <main
        className={`safe-bottom min-h-0 flex-1 overflow-y-auto overscroll-contain ${
          activeTab === 'model3d' || activeTab === 'sketchpad'
            ? ''
            : 'safe-x py-5'
        }`}
      >
        {(activeTab === 'model3d' || activeTab === 'elevations') && (
          <Viewer3DTab
            roomId={activeRoom?.id}
            cabinets={activeRoomCabinets}
            specs={specs}
            forcedMode={activeTab === 'elevations' ? 'elevations' : '3d'}
            onSendClayToRender={(png) => {
              setAttachedClayPng(png);
              setActiveTab('ai');
            }}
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
              onOpenSpecs={() => setSpecsOpen(true)}
            />
          </div>
        )}
      </main>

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
