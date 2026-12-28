import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '../db/database';
import type { Cabinet, Room, RoomWall } from '../types/cabinet';

export interface RoomHistorySnapshot {
  label: string;
  roomId: string;
  walls: RoomWall[];
  cabinets: Cabinet[];
  timestamp: number;
}

const MAX_HISTORY_STEPS = 40;

function cloneSnapshot(
  label: string,
  room: Room,
  cabinets: Cabinet[],
): RoomHistorySnapshot {
  return {
    label,
    roomId: room.id,
    walls: JSON.parse(JSON.stringify(room.walls)) as RoomWall[],
    cabinets: JSON.parse(JSON.stringify(cabinets)) as Cabinet[],
    timestamp: Date.now(),
  };
}

/**
 * Atomic, state-based Undo / Redo history manager for a room's cabinets & walls/windows.
 * - Excludes camera movement (never pollutes undo stack with 3D orbits).
 * - Restores full room cabinets & walls atomically in IndexedDB so 3D, Cut List, and Auto-Sync stay in lockstep.
 * - Automatically binds Cmd/Ctrl+Z (Undo) and Cmd/Ctrl+Shift+Z / Ctrl+Y (Redo).
 */
export function useRoomUndoRedo(
  room: Room | undefined,
  cabinets: Cabinet[],
  onNotify?: (message: string) => void,
) {
  const [undoStack, setUndoStack] = useState<RoomHistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<RoomHistorySnapshot[]>([]);
  const busyRef = useRef(false);

  // Reset stacks cleanly when switching to a different room
  useEffect(() => {
    setUndoStack([]);
    setRedoStack([]);
  }, [room?.id]);

  /**
   * Call immediately BEFORE applying any user mutation (add, edit, move, swap, delete, optimize, window change).
   */
  const pushUndoSnapshot = useCallback(
    (actionLabel: string) => {
      if (!room) return;
      const snap = cloneSnapshot(actionLabel, room, cabinets);
      setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY_STEPS - 1)), snap]);
      setRedoStack([]);
    },
    [room, cabinets],
  );

  const restoreSnapshot = useCallback(async (snap: RoomHistorySnapshot, currentRoom: Room) => {
    await db.transaction('rw', db.cabinets, db.rooms, async () => {
      const existingIds = await db.cabinets
        .where('roomId')
        .equals(snap.roomId)
        .primaryKeys();
      if (existingIds.length > 0) {
        await db.cabinets.bulkDelete(existingIds);
      }
      if (snap.cabinets.length > 0) {
        await db.cabinets.bulkPut(snap.cabinets);
      }
      await db.rooms.put({
        ...currentRoom,
        walls: snap.walls,
        updatedAt: Date.now(),
      });
    });
  }, []);

  const undo = useCallback(async () => {
    if (!room || busyRef.current || undoStack.length === 0) return;
    busyRef.current = true;
    try {
      const target = undoStack[undoStack.length - 1];
      const currentSnap = cloneSnapshot(target.label, room, cabinets);
      setUndoStack((prev) => prev.slice(0, -1));
      setRedoStack((prev) => [...prev.slice(-(MAX_HISTORY_STEPS - 1)), currentSnap]);
      await restoreSnapshot(target, room);
      onNotify?.(`Undid: ${target.label}`);
    } finally {
      busyRef.current = false;
    }
  }, [room, cabinets, undoStack, restoreSnapshot, onNotify]);

  const redo = useCallback(async () => {
    if (!room || busyRef.current || redoStack.length === 0) return;
    busyRef.current = true;
    try {
      const target = redoStack[redoStack.length - 1];
      const currentSnap = cloneSnapshot(target.label, room, cabinets);
      setRedoStack((prev) => prev.slice(0, -1));
      setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY_STEPS - 1)), currentSnap]);
      await restoreSnapshot(target, room);
      onNotify?.(`Redid: ${target.label}`);
    } finally {
      busyRef.current = false;
    }
  }, [room, cabinets, redoStack, restoreSnapshot, onNotify]);

  // Global keyboard shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y) when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!(e.metaKey || e.ctrlKey)) return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        void undo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        void redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    undoCount: undoStack.length,
    redoCount: redoStack.length,
    lastUndoLabel: undoStack[undoStack.length - 1]?.label ?? null,
    lastRedoLabel: redoStack[redoStack.length - 1]?.label ?? null,
    pushUndoSnapshot,
    undo,
    redo,
  };
}
