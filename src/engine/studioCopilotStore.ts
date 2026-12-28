import { useSyncExternalStore } from 'react';
import { db, ensureInitialData, updateShopSpecs } from '../db/database';
import { DEFAULT_SHOP_SPECS, type ShopSpecs } from '../types/specs';
import {
  askStudio3DCopilot,
  type GeminiArchitectModel,
} from './geminiService';
import { executeStudioCommands } from './studioCommandEngine';

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  appliedSummaries?: string[];
  modelUsed?: string;
  latencyMs?: number;
}

export type CopilotSpeedMode = 'fast' | 'deep';

export interface CopilotBackgroundStatus {
  runningCount: number;
  runningPrompt: string | null;
  lastBanner: {
    id: string;
    text: string;
    isError?: boolean;
    timestamp: number;
  } | null;
}

interface CopilotStoreState {
  messagesByRoom: Record<string, CopilotMessage[]>;
  interactionIdByRoom: Record<string, string | undefined>;
  errorByRoom: Record<string, string | null>;
  runningTasksByRoom: Record<string, { taskId: string; prompt: string }[]>;
  speedMode: CopilotSpeedMode;
  speakReplies: boolean;
  lastBanner: CopilotBackgroundStatus['lastBanner'];
}

let state: CopilotStoreState = {
  messagesByRoom: {},
  interactionIdByRoom: {},
  errorByRoom: {},
  runningTasksByRoom: {},
  speedMode: 'fast',
  speakReplies: false,
  lastBanner: null,
};

let bannerClearTimer: number | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function setState(updater: (prev: CopilotStoreState) => CopilotStoreState) {
  state = updater(state);
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): CopilotStoreState {
  return state;
}

function resolveSpecs(raw?: Partial<ShopSpecs>): ShopSpecs {
  return {
    ...DEFAULT_SHOP_SPECS,
    ...(raw ?? {}),
    shopTools:
      raw?.shopTools && raw.shopTools.length > 0
        ? raw.shopTools
        : DEFAULT_SHOP_SPECS.shopTools,
    pricing: {
      ...DEFAULT_SHOP_SPECS.pricing,
      ...(raw?.pricing ?? {}),
    },
    countertop: {
      ...DEFAULT_SHOP_SPECS.countertop,
      ...Object.fromEntries(
        Object.entries(raw?.countertop ?? {}).filter(
          ([, v]) => v !== undefined && v !== null,
        ),
      ),
    },
  };
}

function setTransientBanner(text: string, isError = false) {
  if (bannerClearTimer !== null) {
    window.clearTimeout(bannerClearTimer);
    bannerClearTimer = null;
  }
  const id = `banner-${Date.now()}`;
  setState((prev) => ({
    ...prev,
    lastBanner: { id, text, isError, timestamp: Date.now() },
  }));
  if (typeof window !== 'undefined') {
    bannerClearTimer = window.setTimeout(() => {
      setState((prev) =>
        prev.lastBanner?.id === id ? { ...prev, lastBanner: null } : prev,
      );
      bannerClearTimer = null;
    }, 6500);
  }
}

export function clearStudioCopilotBanner() {
  if (bannerClearTimer !== null) {
    window.clearTimeout(bannerClearTimer);
    bannerClearTimer = null;
  }
  setState((prev) => ({ ...prev, lastBanner: null }));
}

export function setStudioCopilotSpeedMode(mode: CopilotSpeedMode) {
  setState((prev) => ({ ...prev, speedMode: mode }));
}

export function setStudioCopilotSpeakReplies(enabled: boolean) {
  if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  setState((prev) => ({ ...prev, speakReplies: enabled }));
}

export function resetStudioCopilotRoom(roomId: string) {
  setState((prev) => ({
    ...prev,
    messagesByRoom: { ...prev.messagesByRoom, [roomId]: [] },
    interactionIdByRoom: { ...prev.interactionIdByRoom, [roomId]: undefined },
    errorByRoom: { ...prev.errorByRoom, [roomId]: null },
  }));
}

/**
 * Runs a live 3D AI Talk task completely decoupled from React component mount lifecycle.
 * - Survives switching inspector tabs (Edit / Trim / Check / AI Talk), opening modals,
 *   or switching top-level tabs (Cut List / Sheet Optimizer / Sketchpad).
 * - Always re-reads the FRESH current room & cabinets from IndexedDB right before applying
 *   commands, so any manual cabinet you added while waiting is NEVER overwritten!
 */
export async function runStudioCopilotTask(params: {
  roomId: string;
  prompt: string;
  apiKey: string;
  selectedCabinetId: string | null;
  onBeforeApplyUndoSnapshot?: (label: string) => void;
}): Promise<void> {
  const { roomId, prompt, apiKey, selectedCabinetId, onBeforeApplyUndoSnapshot } = params;
  const trimmed = prompt.trim();
  if (!trimmed || !roomId) return;

  if (!apiKey.trim()) {
    setState((prev) => ({
      ...prev,
      errorByRoom: {
        ...prev.errorByRoom,
        [roomId]: 'Paste your Gemini API key in Shop Specs first to talk to your 3D model.',
      },
    }));
    return;
  }

  const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const userMsg: CopilotMessage = {
    id: `u-${Date.now()}`,
    role: 'user',
    text: trimmed,
  };

  setState((prev) => ({
    ...prev,
    errorByRoom: { ...prev.errorByRoom, [roomId]: null },
    messagesByRoom: {
      ...prev.messagesByRoom,
      [roomId]: [...(prev.messagesByRoom[roomId] ?? []), userMsg],
    },
    runningTasksByRoom: {
      ...prev.runningTasksByRoom,
      [roomId]: [...(prev.runningTasksByRoom[roomId] ?? []), { taskId, prompt: trimmed }],
    },
  }));

  try {
    // 1. Snapshot live state from IndexedDB to send to Gemini
    const initialRoom = await db.rooms.get(roomId);
    if (!initialRoom) throw new Error('Active room could not be loaded.');
    const initialCabinets = await db.cabinets.where('roomId').equals(roomId).toArray();
    const initialSettings = await ensureInitialData();
    const initialSpecs = resolveSpecs(initialSettings.shopSpecs);

    const model: GeminiArchitectModel =
      state.speedMode === 'fast' ? 'gemini-3.5-flash-lite' : 'gemini-helium';
    const thinkingLevel = state.speedMode === 'fast' ? 'minimal' : 'low';
    const prevInteractionId = state.interactionIdByRoom[roomId];

    const { result, interactionId, modelUsed, latencyMs } = await askStudio3DCopilot({
      apiKey,
      model,
      thinkingLevel,
      userMessage: trimmed,
      room: initialRoom,
      cabinets: initialCabinets,
      specs: initialSpecs,
      selectedCabinetId,
      previousInteractionId: prevInteractionId,
    });

    if (interactionId) {
      setState((prev) => ({
        ...prev,
        interactionIdByRoom: { ...prev.interactionIdByRoom, [roomId]: interactionId },
      }));
    }

    // 2. Re-read FRESH IndexedDB state before applying commands so parallel edits (like adding a cabinet
    //    while AI was thinking!) are preserved cleanly and NEVER clobbered!
    let appliedSummaries: string[] = [];
    if (result.commands.length > 0) {
      try {
        onBeforeApplyUndoSnapshot?.(`AI: ${trimmed.slice(0, 36)}`);
      } catch {
        // Ignore if originating component unmounted while task ran in background
      }

      const freshRoom = (await db.rooms.get(roomId)) ?? initialRoom;
      const freshCabinets = await db.cabinets.where('roomId').equals(roomId).toArray();
      const freshSettings = await ensureInitialData();
      const freshSpecs = resolveSpecs(freshSettings.shopSpecs);

      const exec = executeStudioCommands({
        room: freshRoom,
        cabinets: freshCabinets,
        specs: freshSpecs,
        commands: result.commands,
      });

      await db.transaction('rw', [db.rooms, db.cabinets], async () => {
        await db.rooms.put({ ...exec.nextRoom, updatedAt: Date.now() });
        if (exec.deletedCabinetIds.length > 0) {
          await db.cabinets.bulkDelete(exec.deletedCabinetIds);
        }
        if (exec.nextCabinets.length > 0) {
          await db.cabinets.bulkPut(exec.nextCabinets);
        }
      });

      if (Object.keys(exec.specsPatch).length > 0) {
        await updateShopSpecs(exec.specsPatch);
      }

      appliedSummaries = exec.appliedSummaries;
    }

    const assistantMsg: CopilotMessage = {
      id: `a-${Date.now()}`,
      role: 'assistant',
      text: result.reply,
      appliedSummaries,
      modelUsed,
      latencyMs,
    };

    setState((prev) => ({
      ...prev,
      messagesByRoom: {
        ...prev.messagesByRoom,
        [roomId]: [...(prev.messagesByRoom[roomId] ?? []), assistantMsg],
      },
    }));

    setTransientBanner(
      appliedSummaries.length > 0
        ? `AI applied (${(latencyMs / 1000).toFixed(1)}s): ${appliedSummaries.join(' · ')}`
        : `AI replied (${(latencyMs / 1000).toFixed(1)}s)`,
      false,
    );

    if (
      state.speakReplies &&
      result.reply &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(result.reply);
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    }
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Gemini call failed. Check your API key and connection.';
    setState((prev) => ({
      ...prev,
      errorByRoom: { ...prev.errorByRoom, [roomId]: msg },
    }));
    setTransientBanner(`AI Talk error: ${msg}`, true);
  } finally {
    setState((prev) => ({
      ...prev,
      runningTasksByRoom: {
        ...prev.runningTasksByRoom,
        [roomId]: (prev.runningTasksByRoom[roomId] ?? []).filter((t) => t.taskId !== taskId),
      },
    }));
  }
}

export function useStudioCopilot(roomId: string | undefined) {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const key = roomId ?? '__none__';
  const runningTasks = snap.runningTasksByRoom[key] ?? [];
  return {
    messages: snap.messagesByRoom[key] ?? [],
    errorMsg: snap.errorByRoom[key] ?? null,
    busy: runningTasks.length > 0,
    runningTasks,
    speedMode: snap.speedMode,
    speakReplies: snap.speakReplies,
  };
}

export function useStudioCopilotGlobalStatus(): CopilotBackgroundStatus {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const allRunning = Object.values(snap.runningTasksByRoom).flat();
  return {
    runningCount: allRunning.length,
    runningPrompt: allRunning[allRunning.length - 1]?.prompt ?? null,
    lastBanner: snap.lastBanner,
  };
}
