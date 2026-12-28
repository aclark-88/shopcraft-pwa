import { GoogleGenAI } from '@google/genai';
import type { Cabinet, Room, ValidationIssue } from '../types/cabinet';
import {
  COUNTERTOP_MATERIAL_OPTIONS,
  PAINT_COLOR_PRESETS,
  type ShopSpecs,
} from '../types/specs';
import { buildCabinet } from './cabinetEngine';
import { getWallPlacementZone } from './layoutEngine';
import type { Studio3DCommand } from './studioCommandEngine';
import { analyzeRoomTrimAndEnds } from './trimAdvisor';
import { validateRoomBuild } from './validator';

export interface AiArchitectResponse {
  reply: string;
  action: 'advice_only' | 'replace_room_cabinets' | 'add_cabinets';
  cabinets: Cabinet[];
  aiWarnings: string[];
  deterministicIssues: ValidationIssue[];
}

export type GeminiArchitectModel = 'gemini-helium' | 'gemini-4-neon' | 'gemini-4-carbon';
export type GeminiImageModel = 'gemini-nano-banana-3' | 'gemini-nano-banana-2.1';

export interface GeminiConnectionTestResult {
  ok: boolean;
  model: string;
  latencyMs: number;
  message: string;
}

const discoveredModelsCache = new Map<string, string[]>();

function isAuthError(errMsg: string): boolean {
  return /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|\b401\b|\b403\b/i.test(errMsg);
}

function isQuotaError(errMsg: string): boolean {
  return /RESOURCE_EXHAUSTED|\b429\b|quota|rate limit/i.test(errMsg);
}

/**
 * Queries the user's own enabled Gemini models from Google AI Studio (cached per session)
 * so ShopCraft ALWAYS auto-selects a live working model on the user's API key/tier!
 */
async function discoverAccountModels(apiKey: string): Promise<string[]> {
  const cached = discoveredModelsCache.get(apiKey);
  if (cached) return cached;

  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const ids = (data.models ?? [])
      .filter((m) =>
        (m.supportedGenerationMethods ?? []).some(
          (method) => method === 'generateContent' || method === 'createInteraction',
        ),
      )
      .map((m) => (m.name ?? '').replace(/^models\//, ''))
      .filter((id) => id.startsWith('gemini-') && !/embedding|tts|image|imagen|veo|live|transcribe|audio|robotics/i.test(id));

    discoveredModelsCache.set(apiKey, ids);
    return ids;
  } catch {
    return [];
  }
}

function pickOrderedCandidateModels(preferred: string, accountModels: string[]): string[] {
  const priority = [
    preferred,
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-4-neon',
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-2.5-flash',
    'gemini-flash-latest',
  ];

  const ordered: string[] = [];
  const addUnique = (m: string) => {
    if (m && !ordered.includes(m)) ordered.push(m);
  };

  if (accountModels.length > 0) {
    // Prefer models confirmed active on this exact API key first!
    for (const p of priority) {
      if (accountModels.includes(p)) addUnique(p);
    }
    // Then any other active flash/pro Gemini chat model on the account
    for (const m of accountModels) {
      if (/flash|helium|hydrogen|neon|pro/i.test(m)) addUnique(m);
    }
  }
  // Always keep preferred + primary defaults in case models.list isn't reachable
  for (const p of priority.slice(0, 5)) addUnique(p);
  return ordered;
}

export function extractJsonFromText(rawText: string): string {
  const trimmed = rawText.trim();
  const unfenced = trimmed.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
  if (unfenced.startsWith('{') && unfenced.endsWith('}')) return unfenced;
  const match = unfenced.match(/\{[\s\S]*\}/);
  return match ? match[0] : unfenced;
}

/**
 * Bulletproof Gemini invocation helper for browser PWAs:
 * 1. Tries the modern @google/genai Interactions API (`ai.interactions.create`) with clean JSON mode
 *    (zero fragile nested schema compilation 400s!).
 * 2. Auto-clears stale `previous_interaction_id` on error.
 * 3. If a preferred model ID returns 404/400 on the user's account tier, auto-discovers live models
 *    enabled on their API key and retries cleanly (including `ai.models.generateContent` fallback!).
 */
export async function callGeminiResilient(params: {
  apiKey: string;
  preferredModel: string;
  systemInstruction?: string;
  userText: string;
  image?: { data: string; mimeType: 'image/png' | 'image/jpeg' };
  expectJson?: boolean;
  previousInteractionId?: string;
  store?: boolean;
}): Promise<{ text: string; modelUsed: string; interactionId?: string; apiPath: 'interactions' | 'generateContent' }> {
  const cleanKey = params.apiKey.trim();
  if (!cleanKey) {
    throw new Error('No Gemini API key set. Open Shop Specs → Section 6 and paste your AIza... key.');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Your device is offline. Connect to Wi-Fi to talk to Gemini.');
  }

  const ai = new GoogleGenAI({ apiKey: cleanKey });
  const inputForInteractions:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mime_type: 'image/png' | 'image/jpeg' }
      > = params.image
    ? [
        { type: 'text', text: params.userText },
        { type: 'image', data: params.image.data, mime_type: params.image.mimeType },
      ]
    : params.userText;

  let lastError: unknown;

  // Attempt 1: Fast direct call to preferred model via Interactions API
  try {
    const res = await ai.interactions.create({
      model: params.preferredModel,
      ...(params.systemInstruction ? { system_instruction: params.systemInstruction } : {}),
      ...(params.previousInteractionId ? { previous_interaction_id: params.previousInteractionId } : {}),
      input: inputForInteractions,
      ...(params.store === false ? { store: false } : {}),
      ...(params.expectJson
        ? { response_format: { type: 'text', mime_type: 'application/json' } }
        : {}),
    });
    const text = (res.output_text ?? '').trim();
    if (text) {
      return { text, modelUsed: params.preferredModel, interactionId: res.id, apiPath: 'interactions' };
    }
  } catch (err) {
    lastError = err;
    const msg = err instanceof Error ? err.message : String(err);
    if (isAuthError(msg)) {
      throw new Error('Gemini API key was rejected (401/403). Verify your key in Google AI Studio.');
    }
    if (isQuotaError(msg)) {
      throw new Error(`Gemini rate limit or quota reached: ${msg}`);
    }
  }

  // Attempt 2: Discover exact live models enabled on this user's Google AI Studio key!
  const accountModels = await discoverAccountModels(cleanKey);
  const candidates = pickOrderedCandidateModels(params.preferredModel, accountModels);

  for (const candidateModel of candidates.slice(0, 4)) {
    // 2a. Try Interactions API without stale previous_interaction_id and without strict response_format
    try {
      const res = await ai.interactions.create({
        model: candidateModel,
        ...(params.systemInstruction ? { system_instruction: params.systemInstruction } : {}),
        input: inputForInteractions,
        ...(params.store === false ? { store: false } : {}),
      });
      const text = (res.output_text ?? '').trim();
      if (text) {
        return { text, modelUsed: candidateModel, interactionId: res.id, apiPath: 'interactions' };
      }
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (isAuthError(msg)) {
        throw new Error('Gemini API key was rejected (401/403). Verify your key in Google AI Studio.');
      }
    }

    // 2b. Fallback to universally-supported models.generateContent on the same @google/genai SDK!
    try {
      const contents = params.image
        ? [
            { text: params.userText },
            { inlineData: { data: params.image.data, mimeType: params.image.mimeType } },
          ]
        : params.userText;
      const genRes = await ai.models.generateContent({
        model: candidateModel,
        contents,
        config: {
          ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
          ...(params.expectJson ? { responseMimeType: 'application/json' } : {}),
        },
      });
      const text = (genRes.text ?? '').trim();
      if (text) {
        return { text, modelUsed: candidateModel, apiPath: 'generateContent' };
      }
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (isAuthError(msg)) {
        throw new Error('Gemini API key was rejected (401/403). Verify your key in Google AI Studio.');
      }
      if (isQuotaError(msg)) {
        throw new Error(`Gemini quota/rate limit reached on ${candidateModel}: ${msg}`);
      }
    }
  }

  const finalMsg = lastError instanceof Error ? lastError.message : String(lastError ?? 'Unknown Gemini API error');
  throw new Error(`Gemini request failed: ${finalMsg}`);
}

/**
 * Fires a lightweight real ping to Gemini using the user's saved API key
 * so they can confirm 100% that Gemini is connected and responding.
 */
export async function testGeminiConnection(
  apiKey: string,
  model: GeminiArchitectModel = 'gemini-helium',
): Promise<GeminiConnectionTestResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return {
      ok: false,
      model,
      latencyMs: 0,
      message: 'No Gemini API key entered yet. Paste your AIza... key from Google AI Studio.',
    };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      model,
      latencyMs: 0,
      message: 'Device is currently offline. Connect to Wi-Fi to test Gemini.',
    };
  }

  const startedAt = performance.now();
  try {
    const res = await callGeminiResilient({
      apiKey: cleanKey,
      preferredModel: model,
      userText: 'Reply with exactly the two words: ShopCraft Ready',
      expectJson: false,
      store: false,
    });
    const latencyMs = Math.round(performance.now() - startedAt);
    return {
      ok: true,
      model: res.modelUsed,
      latencyMs,
      message: `Connected to ${res.modelUsed} (${latencyMs}ms) — "${res.text.slice(0, 60)}"`,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    const raw = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      model,
      latencyMs,
      message: raw,
    };
  }
}

interface RawAiCabinet {
  label: string;
  name: string;
  type: Cabinet['type'];
  width: number;
  height: number;
  depth: number;
  wallId?: string;
  doorCount?: 0 | 1 | 2;
  doorSwing?: 'left' | 'right' | 'pair';
  shelfCount?: number;
  joineryMethod?: 'screw_staple' | 'domino' | 'zeta_p2';
  leftFillerWidth?: number;
  rightFillerWidth?: number;
  adjacentToBacksplash?: boolean;
  againstWallSide?: 'left' | 'right' | 'both' | 'none';
  drawerStack?: {
    moduleUnits32mm: number;
    slotType: 'drawer' | 'false_front';
    label?: string;
  }[];
  inductionConfig?: Cabinet['inductionConfig'];
  applianceConfig?: Cabinet['applianceConfig'];
  feedingNicheConfig?: Cabinet['feedingNicheConfig'];
  undercounterConfig?: Cabinet['undercounterConfig'];
  notes?: string;
}

function normalizeAiCabinets(
  rawList: RawAiCabinet[],
  roomId: string,
): Cabinet[] {
  return rawList.map((raw, idx) => {
    const id = `cab-ai-${Date.now()}-${idx}`;
    const doorCount: 0 | 1 | 2 =
      raw.doorCount === 1 || raw.doorCount === 2 ? raw.doorCount : 0;
    return {
      id,
      roomId,
      label: raw.label || `C${idx + 1}`,
      name: raw.name || 'Custom Cabinet',
      type: raw.type,
      width: Math.max(150, Math.round(raw.width)),
      height: Math.max(200, Math.round(raw.height)),
      depth: Math.max(200, Math.round(raw.depth)),
      position: { x: idx * 800, y: 0, z: 0, rotationY: 0 },
      wallId: raw.wallId,
      doorConfig: {
        count: doorCount,
        swing:
          raw.doorSwing ??
          (doorCount === 2 ? 'pair' : doorCount === 1 ? 'left' : undefined),
      },
      drawerStack: (raw.drawerStack ?? []).map((slot, sIdx) => ({
        id: `${id}-slot-${sIdx + 1}`,
        moduleUnits32mm: Math.max(3, Math.round(slot.moduleUnits32mm)),
        slotType: slot.slotType === 'false_front' ? 'false_front' : 'drawer',
        label: slot.label ?? `Drawer ${sIdx + 1}`,
      })),
      shelfCount: Math.max(0, Math.round(raw.shelfCount ?? 0)),
      joineryMethod:
        raw.joineryMethod === 'zeta_p2' ||
        raw.joineryMethod === 'domino' ||
        raw.joineryMethod === 'screw_staple'
          ? raw.joineryMethod
          : 'screw_staple',
      leftFillerWidth: raw.leftFillerWidth,
      rightFillerWidth: raw.rightFillerWidth,
      adjacentToBacksplash: raw.adjacentToBacksplash,
      againstWallSide: raw.againstWallSide,
      inductionConfig: raw.inductionConfig,
      applianceConfig: raw.applianceConfig,
      feedingNicheConfig: raw.feedingNicheConfig,
      undercounterConfig: raw.undercounterConfig,
      notes: raw.notes,
    };
  });
}

function extractBase64(dataUrl: string): { mimeType: string; data: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return { mimeType: 'image/png', data: dataUrl };
  }
  return { mimeType: match[1], data: match[2] };
}

/**
 * Calls Gemini via the official @google/genai Interactions API with strict JSON schema output.
 * Never delegates final cut-list math to the LLM — returns validated cabinet specs that immediately
 * flow through the deterministic TypeScript buildCabinet() & validateRoomBuild() engine.
 */
export async function askCabinetArchitect(params: {
  apiKey: string;
  model: GeminiArchitectModel;
  userMessage: string;
  room: Room;
  existingCabinets: Cabinet[];
  specs: ShopSpecs;
  sketchPngDataUrl?: string | null;
  previousInteractionId?: string;
}): Promise<{ result: AiArchitectResponse; interactionId?: string }> {
  const {
    apiKey,
    model,
    userMessage,
    room,
    existingCabinets,
    specs,
    sketchPngDataUrl,
    previousInteractionId,
  } = params;

  const enabledTools = specs.shopTools
    .filter((t) => t.enabled)
    .map((t) => `- ${t.name}`)
    .join('\n');

  const systemInstruction = `You are ShopCraft AI Cabinet Architect — an expert custom European 32mm frameless cabinetmaker helping design a lakehouse kitchen, living room bar, and built-ins in a full home cabinet shop (NO CNC).

USER SHOP TOOLS AVAILABLE:
${enabledTools}

ACTIVE MY SHOP SPECS (Canonical Metric mm):
- Carcass ply: ${specs.carcassThickness}mm (butt-jointed — default joinery: ${specs.defaultJoineryMethod === 'screw_staple' ? '1-5/8" Cabinet Screws & 18ga Narrow Crown Staples' : specs.defaultJoineryMethod === 'domino' ? 'Festool Domino DF 500' : 'Lamello Zeta P2'}; supports screw_staple, domino, or zeta_p2 per cabinet — ZERO dadoes/rabbets)
- Back construction: ${specs.backStyle === 'full_inset' ? `${specs.fullBackThickness}mm full-thickness inset` : `${specs.thinBackThickness}mm captured + ${specs.nailerStripWidth}mm nailers`}
- Drawer boxes: ${specs.drawerBoxThickness}mm (1/2" maple) sides + ${specs.drawerBottomThickness}mm bottom
- 5-Piece Shaker Doors & Fronts: Router table matched tenon & groove bit set (${specs.shakerThickness}mm stiles/rails × ${specs.shakerStileWidth}mm wide, ${specs.shakerPanelThickness}mm center panel, ${specs.shakerGrooveDepth}mm groove/tenon depth)
- Aesthetic Style: ${specs.fauxInsetMode ? `FAUX-INSET ILLUSION on frameless 32mm boxes (fillers, 19mm/38mm divider stiles, exposed Shaker end panels, and top/bottom frame rails all sit flush +${specs.shakerThickness + (specs.doorBumperGap ?? 2)}mm with closed door faces so everything looks inset without face-frame construction)` : 'Standard European full-overlay frameless'}
- Blum slides: ${specs.blumSlideSeries} (TIP-ON BLUMOTION: ${specs.tipOnBlumotion})
- Reveals: ${specs.revealGap}mm (${specs.revealGap / 2}mm/side), max Blum 110° hinge overlay ${specs.maxHingeOverlay}mm
- Toe-kick: ${specs.toeKickHeight}mm H × ${specs.toeKickDepth}mm D (${specs.toeKickStyle})
- Ledgestone backsplash clearance allowance: ${specs.backsplashAllowance}mm
- Base cabinet standard box height: 768mm (24 × 32mm) + ${specs.toeKickHeight}mm toe-kick = ${768 + specs.toeKickHeight}mm total height! Drawer stack moduleUnits32mm must sum to 24 for standard base drawer banks (e.g. 5 + 9 + 10 = 24).
- Wall cabinet heights should be multiples of 32mm (e.g., 768mm = 24U, 928mm = 29U, 1056mm = 33U).

CRITICAL RULES:
1. NEVER compute final cut-list part sizes — ShopCraft's deterministic engine computes all cuts, Blum -42mm boxes, and 5-piece Shaker parts from your cabinet JSON.
2. Always include wall fillers (>=25mm) on cabinets against a wall, flag ledgestone backsplash clearance when adjacent, and keep cabinet runs within room wall lengths.
3. Return ONLY a single valid JSON object with keys:
   - "reply": string (clear cabinetmaking guidance)
   - "action": "advice_only" | "add_cabinets" | "replace_room_cabinets"
   - "aiWarnings": string[]
   - "cabinets": array of cabinet objects (empty [] when action is "advice_only"), each with { label, name, type, width, height, depth, wallId, doorCount, doorSwing, shelfCount, joineryMethod, leftFillerWidth, rightFillerWidth, drawerStack: [{ moduleUnits32mm, slotType, label }] }.`;

  const contextBlock = JSON.stringify(
    {
      room: {
        id: room.id,
        name: room.name,
        ceilingHeightMm: room.ceilingHeightMm,
        walls: room.walls,
      },
      existingCabinets: existingCabinets.map((c) => ({
        label: c.label,
        name: c.name,
        type: c.type,
        width: c.width,
        height: c.height,
        depth: c.depth,
        wallId: c.wallId,
        doorCount: c.doorConfig.count,
        drawerStack: c.drawerStack,
        leftFillerWidth: c.leftFillerWidth,
        rightFillerWidth: c.rightFillerWidth,
        adjacentToBacksplash: c.adjacentToBacksplash,
      })),
    },
    null,
    2,
  );

  const sketchImg = sketchPngDataUrl ? extractBase64(sketchPngDataUrl) : undefined;
  const response = await callGeminiResilient({
    apiKey,
    preferredModel: model,
    systemInstruction,
    previousInteractionId,
    userText: `CURRENT ROOM & CABINETS JSON:\n${contextBlock}\n\nUSER REQUEST:\n${userMessage}`,
    image: sketchImg
      ? {
          data: sketchImg.data,
          mimeType: sketchImg.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png',
        }
      : undefined,
    expectJson: true,
  });

  const rawText = response.text;
  let parsed: {
    reply?: string;
    action?: AiArchitectResponse['action'];
    cabinets?: RawAiCabinet[];
    aiWarnings?: string[];
  };
  try {
    parsed = JSON.parse(extractJsonFromText(rawText) || '{}');
  } catch {
    // Graceful conversational fallback if model replied in natural prose
    parsed = {
      reply: rawText || 'Design analysis complete.',
      action: 'advice_only',
      cabinets: [],
      aiWarnings: [],
    };
  }

  const normalizedCabinets = normalizeAiCabinets(parsed.cabinets ?? [], room.id);

  // Run deterministic ShopCraft validation pass on the AI's proposed cabinet layout!
  const candidateLayout =
    parsed.action === 'replace_room_cabinets'
      ? normalizedCabinets
      : parsed.action === 'add_cabinets'
        ? [...existingCabinets, ...normalizedCabinets]
        : existingCabinets;

  const builds = candidateLayout.map((c) => buildCabinet(c, specs));
  const deterministicIssues = validateRoomBuild(room, builds, specs);

  return {
    interactionId: response.interactionId,
    result: {
      reply: parsed.reply ?? 'Design analysis complete.',
      action: parsed.action ?? 'advice_only',
      cabinets: normalizedCabinets,
      aiWarnings: parsed.aiWarnings ?? [],
      deterministicIssues,
    },
  };
}

/**
 * Transforms a clean 3D clay/CAD screenshot PNG into a photorealistic architectural render
 * using Gemini Nano Banana 3 (or Nano Banana 2.1) via the Interactions API.
 */
export async function generatePhotorealisticRender(params: {
  apiKey: string;
  model: GeminiImageModel;
  clayPngDataUrl: string;
  woodSpecies: string;
  paintColor: string;
  countertop: string;
  backsplash: string;
  ceilingAndLighting: string;
  extraNotes?: string;
}): Promise<{ imageDataUrl: string; caption?: string }> {
  const ai = new GoogleGenAI({
    apiKey: params.apiKey,
    httpOptions: { timeout: 300_000 },
  });

  const img = extractBase64(params.clayPngDataUrl);
  const prompt = `Transform this exact 3D cabinet CAD clay model into a photorealistic architectural interior photograph while strictly preserving the exact cabinet layout, proportions, 5-piece Shaker door/drawer profiles, and camera angle.

Design finishes:
- Cabinetry finish: ${params.paintColor} with ${params.woodSpecies} accents
- Countertop: ${params.countertop}
- Backsplash: ${params.backsplash}
- Ceiling & lighting: ${params.ceilingAndLighting}
${params.extraNotes ? `- Additional details: ${params.extraNotes}` : ''}

Photorealistic architectural digest photography, natural shadows, crisp 3mm frameless European cabinet reveals, realistic wood grain and stone texture, high dynamic range.`;

  const interaction = await ai.interactions.create({
    model: params.model,
    input: [
      {
        type: 'image',
        data: img.data,
        mime_type: 'image/png',
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    response_modalities: ['text', 'image'],
    response_format: {
      type: 'image',
      aspect_ratio: '16:9',
      image_size: '2K',
    },
  });

  const outImg = interaction.output_image;
  if (!outImg?.data) {
    throw new Error(
      interaction.output_text || 'Gemini did not return an image. Check API tier and model availability.',
    );
  }

  const mime = outImg.mime_type || 'image/png';
  return {
    imageDataUrl: `data:${mime};base64,${outImg.data}`,
    caption: interaction.output_text ?? undefined,
  };
}

export interface Studio3DCopilotResponse {
  reply: string;
  commands: Studio3DCommand[];
}

/**
 * Live 3D Studio Voice & Chat Copilot powered by Gemini Interactions API.
 * Understands natural speech ("flip the island cabinets 180", "add a white farmhouse sink",
 * "put a 48-inch window behind the sink", "paint cabinets sage green") and returns typed
 * deterministic commands executed immediately on the live 3D model!
 */
export async function askStudio3DCopilot(params: {
  apiKey: string;
  model?: GeminiArchitectModel;
  userMessage: string;
  room: Room;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  selectedCabinetId?: string | null;
  previousInteractionId?: string;
}): Promise<{ result: Studio3DCopilotResponse; interactionId?: string }> {
  const {
    apiKey,
    model = 'gemini-helium',
    userMessage,
    room,
    cabinets,
    specs,
    selectedCabinetId,
    previousInteractionId,
  } = params;

  const paintRef = PAINT_COLOR_PRESETS.map((p) => `${p.name}=${p.hex}`).join(', ');
  const ctRef = COUNTERTOP_MATERIAL_OPTIONS.map((m) => `${m.id} (${m.label})`).join(', ');

  const systemInstruction = `You are ShopCraft's Live 3D Kitchen Studio Copilot. The user is talking to you directly while looking at their live 3D frameless kitchen model on an iPad or computer.

YOUR JOB:
Translate the user's plain-English or spoken request into exact, safe, immediate 3D edit commands in the \`commands\` array — and confirm clearly in \`reply\`.

COMMAND RULES & EXACT PAYLOAD FORMATS:
1. \`flip_island_cabinets\`: { type: "flip_island_cabinets", rotationDeg: 180 | 0 }.
   - 180° = doors/drawers face the kitchen perimeter work aisle (standard kitchen island, seating paneling on room side).
   - 0° = doors/drawers face outward toward the living room.
   - NEVER rotate or flip perimeter_wall cabinets! Only freestanding_island cabinets can rotate.
2. \`update_cabinet\`: { type: "update_cabinet", cabinetId: "<exact id from state>", patch: { name?, width?, height?, depth?, x?, y?, rotationY?, leftFillerWidth?, rightFillerWidth?, leftEndTreatment?, rightEndTreatment?, backPanelTreatment?, joineryMethod?, sinkConfig?, lightingConfig? } }.
   - For moving wall upper cabinets or floating shelves UP/DOWN: set \`patch.y\` in millimeters from finished floor (e.g. +2 inches = current y + 51; standard 18" backsplash = 1372mm / 54").
   - For adding/changing a sink on a sink_base: set \`patch.sinkConfig\` = { enabled: true, style: "undermount_single" | "undermount_double" | "apron_farmhouse" | "prep_bar", finish: "stainless" | "white_fireclay" | "matte_black", widthMm?: 762, faucetFinish?: "brushed_nickel" | "matte_black" | "brushed_brass" | "chrome" }.
   - For end panels: leftEndTreatment / rightEndTreatment = "applied_shaker_panel" | "veneer_skin" | "finished_veneer" | "raw".
   - For LED lighting: patch.lightingConfig = { underCabinet?: "front_task" | "back_wash" | "none", interiorBacklit?: "rear_vertical_pair" | "none", glassDoorInsert?: boolean, toeKickAccent?: boolean }.
3. \`add_window\`: { type: "add_window", wallId?: "<perimeter wall id>", behindCabinetId?: "<sink cabinet id>", name?: "Sink Window", widthMm?: 1219, heightMm?: 1219, sillElevationMm?: 1067, style?: "casement_pair" | "double_hung" | "picture" }.
   - Whenever the user says "behind the sink" or "above the sink", ALWAYS pass \`behindCabinetId\` set to the sink_base cabinet's id so it centers dead-on behind the sink!
4. \`delete_window\`: { type: "delete_window", windowId: "<id or label>" }.
5. \`add_cabinet\`: { type: "add_cabinet", wallId: "<wall id>", presetType: "base_door"|"base_drawer_bank"|"sink_base"|"wall"|"tall"|"induction_cooktop_base"|"appliance_cabinet"|"island_feeding_niche"|"undercounter_appliance_opening"|"floating_shelf", name?: string, widthMm?: number, heightMm?: number, depthMm?: number, drawerPattern?: "three_drawer"|"four_drawer"|"one_top_drawer"|"two_deep"|"none", sinkConfig?: {...} }.
6. \`delete_cabinet\`: { type: "delete_cabinet", cabinetId: "<exact id>" }.
7. \`update_specs\`: { type: "update_specs", patch: { doorStyle?: "shaker"|"inset"|"beaded_inset"|"flat_panel", finishType?: "wood_grain"|"painted", woodSpecies?: "rift_white_oak"|"walnut"|"natural_maple"|"lakehouse_pine", paintColorHex?: "#hex", crownMoldingStyle?: "none"|"shaker_fascia"|"modern_cove"|"traditional_stepped", crownMoldingHeightMm?: number, ledPreviewOn?: boolean, countertop?: { enabled?: boolean, material?: "<material id>", customColorHex?: string, thicknessMm?: number, includeBackSplashCurb?: boolean } } }.
   - Designer paint hex reference: ${paintRef} (or any valid 6-digit hex color the user asks for!).
   - Countertop material IDs: ${ctRef}.
8. \`update_island_design\`: { type: "update_island_design", patch?: { panelStyle?: "shaker_wainscot"|"vertical_v_groove"|"recessed_slat"|"flat_veneer"|"none", seatingOverhangMm?: number, waterfallLeft?: boolean, waterfallRight?: boolean, endSupportColumns?: boolean }, aisleMm?: number }.
9. \`update_room_structure\`: { type: "update_room_structure", ceilingHeightMm?: number, layoutPreset?: "single_wall"|"l_shape_right"|"l_shape_left"|"u_shape"|"galley", wallLengthUpdates?: [{ wallId, lengthMm }] }.
10. \`optimize_wall\`: { type: "optimize_wall", wallId?: "<wall id or omit for all>" }.
11. \`run_to_ceiling\`: { type: "run_to_ceiling", mode?: "single_tall_upper"|"stacked_transom_uppers", glassBacklitTransoms?: boolean }.

APPLIANCE, DOOR SWING & HANDLE CLEARANCE EXPERTISE:
- Always inspect \`detectedClearanceWarnings\` in the live state! You intimately understand kitchen ergonomics:
  - Refrigerators next to a side wall need 3" (76mm) hinge filler so doors open past 90° and crisper bins pull out.
  - Ranges & wall ovens have 3"+ proud handles — adjacent drawers/doors need 1.5" (38mm) filler, and 90° corners facing a range/fridge need 4" (102mm) corner filler so drawers don't smash into handles!
  - Drawers or wall-hinged doors against a side wall need 1.5" (38mm) filler so handles/pulls clear drywall & trim (or flip single-door hinge swing!).
  - Dishwashers drop 27" when open — avoid trapping them in tight 90° corners, keep them within 36" of the sink base, and always ensure a 3/4" support end panel on open counter ends.
  - REAL-WORLD LAYOUT GOTCHAS: NEVER place a full-height tall cabinet, pantry, wall oven, or refrigerator directly inside a 90° L-shape/U-shape inside corner where a countertop runs in (it creates a dark unreachable corner cave and blocks adjacent doors/uppers!). Tall towers ALWAYS anchor the far outer ends of a wall run. Never split a continuous prep countertop with a mid-wall tall tower, and keep upper cabinets >= 30" (66" off floor) above cooktops/ranges for fire & hood clearance.
- When the user asks to check or fix awkward areas, door swings, handle clearances, corner traps, or appliances, explain each real issue clearly in plain English and emit the exact \`update_cabinet\` commands to resolve them!

UNITS: All dimensions in JSON MUST be in millimeters (1" = 25.4mm, 12" = 305mm, 24" = 610mm, 30" = 762mm, 36" = 914mm, 42" = 1067mm, 48" = 1219mm, 8ft = 2438mm, 9ft = 2743mm, 10ft = 3048mm).
If the user refers to "this cabinet" or "the selected one", use \`selectedCabinetId\`.
Keep \`reply\` crisp, practical, and friendly (1-2 sentences).`;

  const detectedClearanceWarnings = analyzeRoomTrimAndEnds(room, cabinets, specs)
    .filter((r) => r.severity === 'action' || r.severity === 'recommended')
    .map((r) => ({
      kind: r.kind,
      severity: r.severity,
      cabinetId: r.cabinetId,
      cabinetName: r.cabinetName,
      location: r.locationHint,
      title: r.title,
      reason: r.reason,
      recommendation: r.recommendation,
    }));

  const liveState = JSON.stringify(
    {
      selectedCabinetId: selectedCabinetId ?? null,
      detectedClearanceWarnings,
      room: {
        id: room.id,
        name: room.name,
        ceilingHeightMm: room.ceilingHeightMm,
        layoutPreset: room.layoutPreset ?? 'l_shape_right',
        walls: room.walls.map((w) => ({
          id: w.id,
          name: w.name,
          zone: getWallPlacementZone(w),
          lengthMm: w.lengthMm,
          islandAisleMm: w.islandAisleMm,
          islandDesign: w.islandDesign,
          windows: (w.windows ?? []).map((win) => ({
            id: win.id,
            label: win.label,
            name: win.name,
            xMm: win.xMm,
            widthMm: win.widthMm,
            heightMm: win.heightMm,
            sillElevationMm: win.sillElevationMm,
          })),
        })),
      },
      cabinets: cabinets.map((c) => ({
        id: c.id,
        label: c.label,
        name: c.name,
        type: c.type,
        wallId: c.wallId,
        width: c.width,
        height: c.height,
        depth: c.depth,
        x: c.position.x,
        y: c.position.y,
        rotationY: c.position.rotationY ?? 0,
        sinkConfig: c.sinkConfig,
        leftEndTreatment: c.leftEndTreatment,
        rightEndTreatment: c.rightEndTreatment,
        lightingConfig: c.lightingConfig,
      })),
      finishes: {
        doorStyle: specs.doorStyle,
        finishType: specs.finishType,
        woodSpecies: specs.woodSpecies,
        paintColorHex: specs.paintColorHex,
        crownMoldingStyle: specs.crownMoldingStyle,
        countertop: specs.countertop,
      },
    },
    null,
    2,
  );

  const response = await callGeminiResilient({
    apiKey,
    preferredModel: model,
    systemInstruction:
      systemInstruction +
      '\n\nRETURN ONLY ONE RAW JSON OBJECT: { "reply": "...", "commands": [ ... ] }',
    previousInteractionId,
    userText: `LIVE 3D MODEL STATE:\n${liveState}\n\nUSER SPOKEN/TYPED REQUEST:\n${userMessage}`,
    expectJson: true,
  });

  const rawText = response.text;
  try {
    const parsed = JSON.parse(extractJsonFromText(rawText) || '{}') as {
      reply?: string;
      commands?: Studio3DCommand[];
    };
    return {
      interactionId: response.interactionId,
      result: {
        reply: parsed.reply || 'Updated your 3D model.',
        commands: Array.isArray(parsed.commands) ? parsed.commands : [],
      },
    };
  } catch {
    return {
      interactionId: response.interactionId,
      result: {
        reply: rawText || 'Done.',
        commands: [],
      },
    };
  }
}
