import { GoogleGenAI } from '@google/genai';
import type { Cabinet, Room, ValidationIssue } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { buildCabinet } from './cabinetEngine';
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
    const ai = new GoogleGenAI({ apiKey: cleanKey });
    const interaction = await ai.interactions.create({
      model,
      input: 'Reply with exactly the two words: ShopCraft Ready',
      store: false,
    });
    const latencyMs = Math.round(performance.now() - startedAt);
    const replyText = (interaction.output_text ?? '').trim();
    return {
      ok: true,
      model,
      latencyMs,
      message: replyText
        ? `Connected to ${model} (${latencyMs}ms) — "${replyText.slice(0, 60)}"`
        : `Connected to ${model} (${latencyMs}ms).`,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    const raw = err instanceof Error ? err.message : String(err);
    let friendly = raw;
    if (/401|403|API_KEY_INVALID|permission/i.test(raw)) {
      friendly = 'API key was rejected (401/403). Double-check your key in Google AI Studio.';
    } else if (/404|not found/i.test(raw)) {
      friendly = `Model "${model}" was not found for this key (404). Try switching models.`;
    } else if (/429|quota|RESOURCE_EXHAUSTED/i.test(raw)) {
      friendly = 'Rate limit or quota reached (429). Check your Google AI Studio billing/quota.';
    }
    return {
      ok: false,
      model,
      latencyMs,
      message: friendly,
    };
  }
}

const CABINET_ARCHITECT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Clear cabinetmaking guidance and explanation of design decisions.',
    },
    action: {
      type: 'string',
      enum: ['advice_only', 'replace_room_cabinets', 'add_cabinets'],
      description:
        'Whether to only answer a question, replace the room cabinet list, or append new cabinets.',
    },
    aiWarnings: {
      type: 'array',
      items: { type: 'string' },
      description:
        'Potential clearances, backsplash, filler, appliance ventilation, or 32mm conflicts spotted.',
    },
    cabinets: {
      type: 'array',
      description: 'Updated or added cabinets using exact millimeters and 32mm system rules.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          name: { type: 'string' },
          type: {
            type: 'string',
            enum: [
              'base_door',
              'base_drawer_bank',
              'sink_base',
              'wall',
              'tall',
              'induction_cooktop_base',
              'appliance_cabinet',
              'island_feeding_niche',
              'undercounter_appliance_opening',
              'floating_shelf',
            ],
          },
          width: { type: 'number' },
          height: { type: 'number' },
          depth: { type: 'number' },
          wallId: { type: 'string' },
          doorCount: { type: 'number', enum: [0, 1, 2] },
          doorSwing: { type: 'string', enum: ['left', 'right', 'pair'] },
          shelfCount: { type: 'number' },
          joineryMethod: { type: 'string', enum: ['screw_staple', 'domino', 'zeta_p2'] },
          leftFillerWidth: { type: 'number' },
          rightFillerWidth: { type: 'number' },
          adjacentToBacksplash: { type: 'boolean' },
          againstWallSide: { type: 'string', enum: ['left', 'right', 'both', 'none'] },
          drawerStack: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                moduleUnits32mm: { type: 'number' },
                slotType: { type: 'string', enum: ['drawer', 'false_front'] },
                label: { type: 'string' },
              },
              required: ['moduleUnits32mm', 'slotType'],
            },
          },
          inductionConfig: {
            type: 'object',
            properties: {
              topZoneType: { type: 'string', enum: ['false_front', 'shallow_drawer'] },
              airflowClearanceHeight: { type: 'number' },
            },
          },
          applianceConfig: {
            type: 'object',
            properties: {
              applianceName: { type: 'string' },
              cutoutWidth: { type: 'number' },
              cutoutHeight: { type: 'number' },
              cutoutElevationFromBottom: { type: 'number' },
              ventilatedBack: { type: 'boolean' },
              reinforcedShelf: { type: 'boolean' },
            },
          },
          feedingNicheConfig: {
            type: 'object',
            properties: {
              nicheHeight: { type: 'number' },
              recessedToeKick: { type: 'boolean' },
              moistureResistantFinish: { type: 'boolean' },
              topDrawerUnits32mm: { type: 'number' },
            },
          },
          undercounterConfig: {
            type: 'object',
            properties: {
              applianceName: { type: 'string' },
              leftEndPanel: { type: 'boolean' },
              rightEndPanel: { type: 'boolean' },
            },
          },
          notes: { type: 'string' },
        },
        required: ['label', 'name', 'type', 'width', 'height', 'depth'],
      },
    },
  },
  required: ['reply', 'action', 'cabinets', 'aiWarnings'],
};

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

  const ai = new GoogleGenAI({ apiKey });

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
3. Return strict JSON matching the response schema.`;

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

  const inputParts: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: 'image/png' | 'image/jpeg' }
  > = [
    {
      type: 'text',
      text: `CURRENT ROOM & CABINETS JSON:\n${contextBlock}\n\nUSER REQUEST:\n${userMessage}`,
    },
  ];

  if (sketchPngDataUrl) {
    const img = extractBase64(sketchPngDataUrl);
    inputParts.push({
      type: 'image',
      data: img.data,
      mime_type: img.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png',
    });
  }

  const response = await ai.interactions.create({
    model,
    system_instruction: systemInstruction,
    previous_interaction_id: previousInteractionId,
    input: inputParts,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: CABINET_ARCHITECT_RESPONSE_SCHEMA,
    },
  });

  const rawText = (response.output_text ?? '').trim();
  let parsed: {
    reply?: string;
    action?: AiArchitectResponse['action'];
    cabinets?: RawAiCabinet[];
    aiWarnings?: string[];
  };
  try {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    parsed = JSON.parse(cleaned || '{}');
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
    interactionId: response.id,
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
