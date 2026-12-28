import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Camera,
  Eraser,
  Hand,
  MapPin,
  Minus,
  PenTool,
  Plus,
  RotateCcw,
  Share,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { db } from '../db/database';
import type { Room } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { formatDimension, parseDimensionInput } from '../utils/units';
import { shareImageDataUrl } from '../utils/ipadShare';

interface Point {
  x: number;
  y: number;
  p?: number; // Apple Pencil pressure
}

interface FreehandStroke {
  id: string;
  color: string;
  width: number;
  points: Point[];
}

interface WallSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lengthMm: number;
  label: string;
}

interface CalloutNote {
  id: string;
  x: number;
  y: number;
  kind: 'outlet' | 'plumbing' | 'window' | 'appliance' | 'ledgestone' | 'note';
  text: string;
}

interface AttachedPhoto {
  id: string;
  name: string;
  dataUrl: string;
  addedAt: number;
}

type SketchTool = 'pen' | 'wall' | 'callout' | 'eraser' | 'pan';

interface FieldSketchpadTabProps {
  projectId: string | undefined;
  room: Room | undefined;
  specs: ShopSpecs;
  onSelectRoom: (roomId: string) => void;
  onSendSketchToAi: (pngDataUrl: string) => void;
}

const CALLOUT_PRESETS: { kind: CalloutNote['kind']; label: string; color: string }[] = [
  { kind: 'outlet', label: 'Outlet / 240V', color: '#f59e0b' },
  { kind: 'plumbing', label: 'Plumbing / Drain', color: '#38bdf8' },
  { kind: 'window', label: 'Window', color: '#22c55e' },
  { kind: 'appliance', label: 'Appliance', color: '#a855f7' },
  { kind: 'ledgestone', label: 'Ledgestone Wall', color: '#f43f5e' },
  { kind: 'note', label: 'Custom Note', color: '#e2e8f0' },
];

const PEN_COLORS = ['#18181b', '#b45309', '#1d4ed8', '#dc2626', '#15803d'];

function snapAngle(x1: number, y1: number, x2: number, y2: number): { x: number; y: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return { x: x2, y: y2 };
  const angle = Math.atan2(dy, dx);
  const step = Math.PI / 4; // 45° / 90° snap
  const snapped = Math.round(angle / step) * step;
  return {
    x: x1 + Math.cos(snapped) * dist,
    y: y1 + Math.sin(snapped) * dist,
  };
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function FieldSketchpadTab({
  projectId,
  room,
  specs,
  onSelectRoom,
  onSendSketchToAi,
}: FieldSketchpadTabProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [tool, setTool] = useState<SketchTool>('wall');
  const [penColor, setPenColor] = useState('#18181b');
  const [palmRejection, setPalmRejection] = useState(true);
  const [calloutPreset, setCalloutPreset] = useState<CalloutNote['kind']>('outlet');
  const [calloutDraft, setCalloutDraft] = useState('240V Induction');

  const [strokes, setStrokes] = useState<FreehandStroke[]>([]);
  const [walls, setWalls] = useState<WallSegment[]>([]);
  const [callouts, setCallouts] = useState<CalloutNote[]>([]);
  const [photos, setPhotos] = useState<AttachedPhoto[]>([]);

  // Viewport transform (pan & zoom)
  const [view, setView] = useState({ x: 60, y: 60, scale: 1 });

  // Tap-to-type dimension modal for a newly placed or tapped wall
  const [editingWallId, setEditingWallId] = useState<string | null>(null);
  const [wallDimDraft, setWallDimDraft] = useState('');
  const [wallLabelDraft, setWallLabelDraft] = useState('');

  // New Room quick-creator
  const [newRoomName, setNewRoomName] = useState('');
  const [showAddRoom, setShowAddRoom] = useState(false);

  // Active pointer tracking (for Apple Pencil palm rejection + 2-finger pinch/pan)
  const activePointersRef = useRef<Map<number, { x: number; y: number; type: string }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; midX: number; midY: number; view: { x: number; y: number; scale: number } } | null>(null);
  const drawingStrokeRef = useRef<FreehandStroke | null>(null);
  const drawingWallRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const savedSketch = useLiveQuery(
    () => (room?.id ? db.sketches.where('roomId').equals(room.id).first() : undefined),
    [room?.id],
  );

  // Load sketch from IndexedDB when switching rooms
  const loadedRoomIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!room?.id) return;
    if (loadedRoomIdRef.current === room.id && savedSketch === undefined) return;
    loadedRoomIdRef.current = room.id;

    if (savedSketch) {
      try {
        setStrokes(JSON.parse(savedSketch.strokesJson || '[]'));
        setWalls(JSON.parse(savedSketch.wallsJson || '[]'));
        setCallouts(JSON.parse(savedSketch.calloutsJson || '[]'));
        setPhotos(JSON.parse(savedSketch.photosJson || '[]'));
      } catch {
        setStrokes([]);
        setWalls([]);
        setCallouts([]);
        setPhotos([]);
      }
    } else {
      setStrokes([]);
      setWalls([]);
      setCallouts([]);
      setPhotos([]);
    }
  }, [room?.id, savedSketch]);

  const persistSketch = useCallback(
    async (
      nextStrokes: FreehandStroke[],
      nextWalls: WallSegment[],
      nextCallouts: CalloutNote[],
      nextPhotos: AttachedPhoto[],
    ) => {
      if (!room?.id) return;
      await db.sketches.put({
        id: `sketch-${room.id}`,
        roomId: room.id,
        strokesJson: JSON.stringify(nextStrokes),
        wallsJson: JSON.stringify(nextWalls),
        calloutsJson: JSON.stringify(nextCallouts),
        photosJson: JSON.stringify(nextPhotos),
        updatedAt: Date.now(),
      });
    },
    [room?.id],
  );

  // Convert client pointer coords to infinite canvas world coords
  const clientToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - view.x) / view.scale,
      y: (sy - view.y) / view.scale,
    };
  };

  // Render canvas whenever geometry or view changes
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Apply pan/zoom
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);

    // Subtle architectural drafting paper grid
    const gridStep = 40;
    const left = -view.x / view.scale;
    const top = -view.y / view.scale;
    const right = left + w / view.scale;
    const bottom = top + h / view.scale;

    ctx.strokeStyle = 'rgba(24, 24, 27, 0.06)';
    ctx.lineWidth = 1 / view.scale;
    ctx.beginPath();
    for (let x = Math.floor(left / gridStep) * gridStep; x < right; x += gridStep) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
    }
    for (let y = Math.floor(top / gridStep) * gridStep; y < bottom; y += gridStep) {
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
    }
    ctx.stroke();

    // Freehand Apple Pencil strokes
    for (const s of [...strokes, ...(drawingStrokeRef.current ? [drawingStrokeRef.current] : [])]) {
      if (s.points.length < 2) continue;
      ctx.strokeStyle = s.color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < s.points.length; i++) {
        const p0 = s.points[i - 1];
        const p1 = s.points[i];
        const pressure = p1.p && p1.p > 0 ? p1.p : 0.5;
        ctx.lineWidth = Math.max(1.2, s.width * (0.5 + pressure * 1.3));
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    }

    // Straight Snapped Wall Segments with Crisp Architectural Dimension Badges
    for (const wall of walls) {
      const isEditing = wall.id === editingWallId;
      ctx.strokeStyle = isEditing ? '#1d4ed8' : '#18181b';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wall.x1, wall.y1);
      ctx.lineTo(wall.x2, wall.y2);
      ctx.stroke();

      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.arc(wall.x1, wall.y1, 4.5, 0, Math.PI * 2);
      ctx.arc(wall.x2, wall.y2, 4.5, 0, Math.PI * 2);
      ctx.fill();

      const midX = (wall.x1 + wall.x2) / 2;
      const midY = (wall.y1 + wall.y2) / 2;
      const dimText = `${wall.label ? `${wall.label}: ` : ''}${formatDimension(wall.lengthMm, specs.unit, 0)}`;
      ctx.font = 'bold 12px ui-monospace, monospace';
      const tw = ctx.measureText(dimText).width + 16;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = isEditing ? '#1d4ed8' : '#18181b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(midX - tw / 2, midY - 24, tw, 22, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#18181b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(dimText, midX, midY - 13);
    }

    // Live wall rubber-band preview
    if (drawingWallRef.current) {
      const dw = drawingWallRef.current;
      const pxLen = Math.hypot(dw.x2 - dw.x1, dw.y2 - dw.y1);
      const estMm = Math.round(pxLen * 10);
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(dw.x1, dw.y1);
      ctx.lineTo(dw.x2, dw.y2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 12px ui-monospace, monospace';
      ctx.fillStyle = '#1d4ed8';
      ctx.textAlign = 'center';
      ctx.fillText(
        formatDimension(estMm, specs.unit, 0),
        (dw.x1 + dw.x2) / 2,
        (dw.y1 + dw.y2) / 2 - 14,
      );
    }

    // Callout Pins
    for (const c of callouts) {
      const preset = CALLOUT_PRESETS.find((p) => p.kind === c.kind);
      const col = preset?.color ?? '#18181b';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = 'bold 12px sans-serif';
      const tw = ctx.measureText(c.text).width + 14;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(c.x + 12, c.y - 12, tw, 24, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#18181b';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.text, c.x + 19, c.y);
    }

    ctx.restore();
  }, [strokes, walls, callouts, view, specs.unit, editingWallId]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  // Native non-passive touch listener prevents iPadOS Safari Scribble & bounce-scroll hijacking
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blockSafariGestures = (e: TouchEvent) => {
      e.preventDefault();
    };
    canvas.addEventListener('touchstart', blockSafariGestures, { passive: false });
    canvas.addEventListener('touchmove', blockSafariGestures, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', blockSafariGestures);
      canvas.removeEventListener('touchmove', blockSafariGestures);
    };
  }, []);

  const eraseAt = (wx: number, wy: number) => {
    const threshold = 18 / view.scale;
    const nextStrokes = strokes.filter(
      (s) => !s.points.some((p) => Math.hypot(p.x - wx, p.y - wy) < threshold),
    );
    const nextWalls = walls.filter(
      (w) => pointToSegmentDist(wx, wy, w.x1, w.y1, w.x2, w.y2) >= threshold,
    );
    const nextCallouts = callouts.filter(
      (c) => Math.hypot(c.x - wx, c.y - wy) >= threshold * 1.4,
    );
    if (
      nextStrokes.length !== strokes.length ||
      nextWalls.length !== walls.length ||
      nextCallouts.length !== callouts.length
    ) {
      setStrokes(nextStrokes);
      setWalls(nextWalls);
      setCallouts(nextCallouts);
      void persistSketch(nextStrokes, nextWalls, nextCallouts, photos);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      type: e.pointerType,
    });

    // Two-finger gesture -> always pan & pinch zoom!
    if (activePointersRef.current.size === 2) {
      drawingStrokeRef.current = null;
      drawingWallRef.current = null;
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = {
        dist: Math.max(10, dist),
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
        view: { ...view },
      };
      return;
    }

    // Apple Pencil Palm Rejection: ignore accidental single-finger touch when drawing
    if (palmRejection && e.pointerType === 'touch' && tool !== 'pan') {
      return;
    }

    if (tool === 'pan') {
      panStartRef.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      return;
    }

    const pt = clientToWorld(e.clientX, e.clientY);

    // Check if user tapped an existing wall's label to edit its dimension
    if (tool === 'wall') {
      const hitWall = walls.find(
        (w) => pointToSegmentDist(pt.x, pt.y, w.x1, w.y1, w.x2, w.y2) < 14 / view.scale,
      );
      if (hitWall) {
        setEditingWallId(hitWall.id);
        setWallDimDraft(formatDimension(hitWall.lengthMm, specs.unit, 0));
        setWallLabelDraft(hitWall.label);
        return;
      }
      drawingWallRef.current = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      redraw();
      return;
    }

    if (tool === 'pen') {
      drawingStrokeRef.current = {
        id: `st-${Date.now()}`,
        color: penColor,
        width: 3,
        points: [{ x: pt.x, y: pt.y, p: e.pressure }],
      };
      redraw();
      return;
    }

    if (tool === 'callout') {
      const preset = CALLOUT_PRESETS.find((p) => p.kind === calloutPreset);
      const text = calloutDraft.trim() || preset?.label || 'Note';
      const nextCallouts = [
        ...callouts,
        { id: `co-${Date.now()}`, x: pt.x, y: pt.y, kind: calloutPreset, text },
      ];
      setCallouts(nextCallouts);
      void persistSketch(strokes, walls, nextCallouts, photos);
      return;
    }

    if (tool === 'eraser') {
      eraseAt(pt.x, pt.y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      type: e.pointerType,
    });

    // 2-finger pinch-zoom & pan
    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const ratio = dist / pinchStartRef.current.dist;
      const nextScale = Math.max(0.35, Math.min(3.0, pinchStartRef.current.view.scale * ratio));
      const dx = midX - pinchStartRef.current.midX;
      const dy = midY - pinchStartRef.current.midY;
      setView({
        scale: nextScale,
        x: pinchStartRef.current.view.x + dx,
        y: pinchStartRef.current.view.y + dy,
      });
      return;
    }

    if (panStartRef.current) {
      setView((prev) => ({
        ...prev,
        x: panStartRef.current!.vx + (e.clientX - panStartRef.current!.x),
        y: panStartRef.current!.vy + (e.clientY - panStartRef.current!.y),
      }));
      return;
    }

    const pt = clientToWorld(e.clientX, e.clientY);

    if (drawingStrokeRef.current) {
      drawingStrokeRef.current.points.push({ x: pt.x, y: pt.y, p: e.pressure });
      redraw();
      return;
    }

    if (drawingWallRef.current) {
      const snapped = snapAngle(
        drawingWallRef.current.x1,
        drawingWallRef.current.y1,
        pt.x,
        pt.y,
      );
      drawingWallRef.current.x2 = snapped.x;
      drawingWallRef.current.y2 = snapped.y;
      redraw();
      return;
    }

    if (tool === 'eraser') {
      eraseAt(pt.x, pt.y);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    panStartRef.current = null;

    if (drawingStrokeRef.current) {
      const finished = drawingStrokeRef.current;
      drawingStrokeRef.current = null;
      if (finished.points.length > 1) {
        const next = [...strokes, finished];
        setStrokes(next);
        void persistSketch(next, walls, callouts, photos);
      }
    }

    if (drawingWallRef.current) {
      const dw = drawingWallRef.current;
      drawingWallRef.current = null;
      const distPx = Math.hypot(dw.x2 - dw.x1, dw.y2 - dw.y1);
      if (distPx > 14) {
        const estMm = Math.round(distPx * 10);
        const newWall: WallSegment = {
          id: `wall-${Date.now()}`,
          x1: dw.x1,
          y1: dw.y1,
          x2: dw.x2,
          y2: dw.y2,
          lengthMm: estMm,
          label: `Wall ${walls.length + 1}`,
        };
        const nextWalls = [...walls, newWall];
        setWalls(nextWalls);
        setEditingWallId(newWall.id);
        setWallDimDraft(formatDimension(estMm, specs.unit, 0));
        setWallLabelDraft(newWall.label);
        void persistSketch(strokes, nextWalls, callouts, photos);
      }
    }
  };

  const saveWallDimension = async () => {
    if (!editingWallId) return;
    const parsedMm = parseDimensionInput(wallDimDraft, specs.unit);
    const nextWalls = walls.map((w) =>
      w.id === editingWallId
        ? {
            ...w,
            lengthMm: parsedMm && parsedMm > 100 ? Math.round(parsedMm) : w.lengthMm,
            label: wallLabelDraft.trim() || w.label,
          }
        : w,
    );
    setWalls(nextWalls);
    setEditingWallId(null);
    await persistSketch(strokes, nextWalls, callouts, photos);

    // Also sync typed wall dimensions onto the active Room record for AI & validator!
    if (room) {
      await db.rooms.put({
        ...room,
        walls: nextWalls.map((w) => ({
          id: w.id,
          name: w.label,
          lengthMm: w.lengthMm,
          hasLedgestoneBacksplash: room.walls.find((rw) => rw.id === w.id)?.hasLedgestoneBacksplash,
        })),
        updatedAt: Date.now(),
      });
    }
  };

  const handlePhotoAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const off = document.createElement('canvas');
        off.width = Math.round(img.width * scale);
        off.height = Math.round(img.height * scale);
        off.getContext('2d')?.drawImage(img, 0, 0, off.width, off.height);
        const compressed = off.toDataURL('image/jpeg', 0.8);
        const nextPhotos: AttachedPhoto[] = [
          ...photos,
          { id: `ph-${Date.now()}`, name: file.name, dataUrl: compressed, addedAt: Date.now() },
        ];
        setPhotos(nextPhotos);
        void persistSketch(strokes, walls, callouts, nextPhotos);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddRoom = async () => {
    if (!projectId || !newRoomName.trim()) return;
    const id = `room-${Date.now()}`;
    await db.rooms.put({
      id,
      projectId,
      name: newRoomName.trim(),
      ceilingHeightMm: 2743,
      walls: [],
      updatedAt: Date.now(),
    });
    onSelectRoom(id);
    setNewRoomName('');
    setShowAddRoom(false);
  };

  const handleClearCanvas = () => {
    setStrokes([]);
    setWalls([]);
    setCallouts([]);
    setEditingWallId(null);
    void persistSketch([], [], [], photos);
  };

  const handleExportToAi = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onSendSketchToAi(canvas.toDataURL('image/png'));
  };

  const handleShareSketch = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const roomSlug = (room?.name ?? 'room')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    await shareImageDataUrl(
      canvas.toDataURL('image/png'),
      `shopcraft-sketch-${roomSlug}-${new Date().toISOString().slice(0, 10)}.png`,
      { title: `${room?.name ?? 'Field Sketch'} — ShopCraft`, mode: 'photos' },
    );
  };

  return (
    <div className="flex h-full flex-col bg-[#f6f5f2] dark:bg-zinc-950">
      {/* Crisp Architectural White Tool Strip (Matches Josh's Sketchpad Top Bar) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['wall', 'Wall Line', Minus],
              ['pen', 'Apple Pencil', PenTool],
              ['callout', 'Note', MapPin],
              ['pan', 'Pan', Hand],
              ['eraser', 'Eraser', Eraser],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTool(id)}
              className={`flex min-h-9 items-center gap-1.5 rounded border px-3 text-xs font-semibold transition ${
                tool === id
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPalmRejection((v) => !v)}
            className={`min-h-9 rounded border px-2.5 text-xs font-semibold ${
              palmRejection
                ? 'border-zinc-900 bg-zinc-100 text-zinc-900 dark:border-zinc-400 dark:bg-zinc-800 dark:text-white'
                : 'border-zinc-300 bg-white text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900'
            }`}
          >
            Palm Guard: {palmRejection ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className="flex min-h-9 items-center gap-1.5 rounded border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <Camera className="h-3.5 w-3.5" />
            Photos ({photos.length})
          </button>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handlePhotoAttach}
          />

          <button
            type="button"
            onClick={() => void handleShareSketch()}
            title="Save Sketch to iPad Photos or Email"
            className="flex min-h-9 items-center gap-1.5 rounded border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-800 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <Share className="h-3.5 w-3.5" />
            Save / Share
          </button>

          <button
            type="button"
            onClick={handleExportToAi}
            className="flex min-h-9 items-center gap-1.5 rounded bg-zinc-900 px-3 text-xs font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Send to AI
          </button>
        </div>
      </div>

      {/* Contextual Tool Options (Pen colors / Callout presets / Add Room) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          {tool === 'pen' && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500">Ink:</span>
              {PEN_COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setPenColor(col)}
                  aria-label={`Ink color ${col}`}
                  className={`h-8 w-8 rounded-full border-2 ${
                    penColor === col ? 'scale-110 border-amber-500' : 'border-slate-600'
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
            </div>
          )}

          {tool === 'callout' && (
            <div className="flex flex-wrap items-center gap-2">
              {CALLOUT_PRESETS.map((p) => (
                <button
                  key={p.kind}
                  type="button"
                  onClick={() => {
                    setCalloutPreset(p.kind);
                    setCalloutDraft(p.label);
                  }}
                  className={`min-h-9 rounded-lg border px-2.5 text-xs font-semibold ${
                    calloutPreset === p.kind
                      ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <input
                type="text"
                value={calloutDraft}
                onChange={(e) => setCalloutDraft(e.target.value)}
                placeholder="Callout text..."
                className="h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          )}

          {tool === 'wall' && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Drag to draw 90°/45° snapped walls · Tap any wall to type exact laser-measured dimensions
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, scale: Math.min(3, v.scale * 1.2) }))}
            aria-label="Zoom in"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, scale: Math.max(0.35, v.scale / 1.2) }))}
            aria-label="Zoom out"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setView({ x: 60, y: 60, scale: 1 })}
            aria-label="Reset view"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleClearCanvas}
            className="flex h-9 items-center gap-1 rounded-lg border border-rose-300 px-2.5 text-xs font-semibold text-rose-600 dark:border-rose-900 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={() => setShowAddRoom((v) => !v)}
            className="flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold dark:border-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
            New Room
          </button>
        </div>
      </div>

      {/* Add Room Inline Bar */}
      {showAddRoom && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
          <input
            type="text"
            value={newRoomName}
            onChange={(e) => setNewRoomName(e.target.value)}
            placeholder="Room name (e.g., Mudroom Built-Ins, Pantry)..."
            className="h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
          <button
            type="button"
            onClick={() => void handleAddRoom()}
            className="min-h-11 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950"
          >
            Create Room
          </button>
        </div>
      )}

      {/* Wall Dimension Tap-to-Type Editor */}
      {editingWallId && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-sky-500/50 bg-sky-500/10 p-3">
          <span className="text-xs font-bold text-sky-900 dark:text-sky-200">
            Wall Measurement:
          </span>
          <input
            type="text"
            value={wallLabelDraft}
            onChange={(e) => setWallLabelDraft(e.target.value)}
            placeholder="Wall Name"
            className="h-11 w-40 rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
          <input
            type="text"
            value={wallDimDraft}
            onChange={(e) => setWallDimDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void saveWallDimension();
            }}
            placeholder={specs.unit === 'mm' ? 'e.g. 4200' : 'e.g. 165-3/8"'}
            className="h-11 w-36 rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
          />
          <button
            type="button"
            onClick={() => void saveWallDimension()}
            className="min-h-11 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950"
          >
            Save Dimension
          </button>
          <button
            type="button"
            onClick={() => setEditingWallId(null)}
            className="min-h-11 rounded-xl border border-slate-300 px-3 text-xs font-semibold dark:border-slate-700"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Main Full-Bleed White Drafting Sheet Canvas */}
      <div className="relative flex-1 overflow-hidden bg-white">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="touch-canvas block h-full min-h-[460px] w-full cursor-crosshair"
        />
        <div className="pointer-events-none absolute bottom-3 left-3 rounded border border-zinc-300 bg-white/90 px-2.5 py-1 text-[11px] text-zinc-600 backdrop-blur-xs">
          Room: <strong>{room?.name ?? '—'}</strong> · {walls.length} wall(s) · {callouts.length} note(s) · 2-finger pinch/drag to zoom &amp; pan
        </div>
      </div>

      {/* Site Photo Strip (Stored Offline in IndexedDB) */}
      {photos.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
            On-Site Lakehouse Photos ({photos.length})
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {photos.map((p) => (
              <div
                key={p.id}
                className="group relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700"
              >
                <img src={p.dataUrl} alt={p.name} className="h-32 w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    const next = photos.filter((ph) => ph.id !== p.id);
                    setPhotos(next);
                    void persistSketch(strokes, walls, callouts, next);
                  }}
                  aria-label="Delete photo"
                  className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg bg-slate-950/75 text-white hover:bg-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
