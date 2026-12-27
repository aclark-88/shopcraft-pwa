import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  KeyRound,
  Send,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { db } from '../db/database';
import type { Cabinet, Room } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import {
  askCabinetArchitect,
  generatePhotorealisticRender,
  type AiArchitectResponse,
  type GeminiArchitectModel,
  type GeminiImageModel,
} from '../engine/geminiService';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sketchIncluded?: boolean;
  proposal?: AiArchitectResponse;
  applied?: boolean;
}

interface AiArchitectTabProps {
  room: Room | undefined;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  geminiApiKey: string;
  attachedSketchPng: string | null;
  attachedClayPng: string | null;
  onClearSketch: () => void;
  onClearClay: () => void;
  onOpenSpecs: () => void;
}

const QUICK_PROMPTS = [
  'Audit my current room cabinets for 32mm conflicts, wall fillers, Blum slide clearances, and ledgestone backsplash issues.',
  'Design a 4200mm Lakehouse Kitchen wall with a 36" induction cooktop base, two 30" 3-drawer banks, 36" sink base, and matching Shaker wall uppers.',
  'Design a 2400mm Living Room Bar with a 24" wine/beer fridge opening (flanking panels), two bar base cabinets with top drawers, and glass-ready uppers.',
  'Add a 610mm island end dog feeding station niche (460mm open niche height, moisture-resistant finish) with a 6U top leash drawer.',
];

export function AiArchitectTab({
  room,
  cabinets,
  specs,
  geminiApiKey,
  attachedSketchPng,
  attachedClayPng,
  onClearSketch,
  onClearClay,
  onOpenSpecs,
}: AiArchitectTabProps) {
  const [mode, setMode] = useState<'chat' | 'render'>(() =>
    attachedClayPng ? 'render' : 'chat',
  );
  const [model, setModel] = useState<GeminiArchitectModel>('gemini-4-hydrogen');
  const [imageModel, setImageModel] = useState<GeminiImageModel>('gemini-nano-banana-3');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastInteractionId, setLastInteractionId] = useState<string | undefined>(undefined);

  // Photorealistic Clay-to-Render studio state
  const [paintColor, setPaintColor] = useState('Sherwin-Williams Evergreen Fog (muted sage green) satin Shaker');
  const [woodSpecies, setWoodSpecies] = useState('Natural rift-sawn white oak');
  const [countertop, setCountertop] = useState('Honed Taj Mahal quartzite with eased edge');
  const [backsplash, setBacksplash] = useState('Textured natural stone ledgestone backsplash');
  const [ceilingLighting, setCeilingLighting] = useState(
    'Vaulted knotty pine tongue-and-groove ceiling, warm lakehouse morning sunlight through large lakeside windows, matte brass hardware',
  );
  const [renderedImageUrl, setRenderedImageUrl] = useState<string | null>(null);
  const [renderLoading, setRenderLoading] = useState(false);

  const handleSend = async (promptOverride?: string) => {
    const prompt = (promptOverride ?? inputText).trim();
    if (!prompt || !room) return;
    if (!geminiApiKey.trim()) {
      setErrorMsg('Add your Gemini API key in My Shop Specs (stored locally in IndexedDB).');
      return;
    }

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: prompt,
      sketchIncluded: Boolean(attachedSketchPng),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setLoading(true);

    try {
      const { result, interactionId } = await askCabinetArchitect({
        apiKey: geminiApiKey.trim(),
        model,
        userMessage: prompt,
        room,
        existingCabinets: cabinets,
        specs,
        sketchPngDataUrl: attachedSketchPng,
        previousInteractionId: lastInteractionId,
      });

      if (interactionId) setLastInteractionId(interactionId);

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: result.reply,
          proposal: result,
        },
      ]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gemini API call failed. Check your API key and network.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleApplyProposal = async (msgId: string, proposal: AiArchitectResponse) => {
    if (!room || proposal.cabinets.length === 0) return;
    await db.transaction('rw', [db.cabinets], async () => {
      if (proposal.action === 'replace_room_cabinets') {
        await db.cabinets.where('roomId').equals(room.id).delete();
      }
      await db.cabinets.bulkPut(proposal.cabinets);
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: true } : m)),
    );
  };

  const handleRunRender = async () => {
    if (!attachedClayPng) {
      setErrorMsg('Capture a 3D Clay screenshot from Tab 3 ("3D & Elevations") first.');
      return;
    }
    if (!geminiApiKey.trim()) {
      setErrorMsg('Add your Gemini API key in My Shop Specs to run photorealistic rendering.');
      return;
    }
    setErrorMsg(null);
    setRenderLoading(true);
    try {
      const res = await generatePhotorealisticRender({
        apiKey: geminiApiKey.trim(),
        model: imageModel,
        clayPngDataUrl: attachedClayPng,
        woodSpecies,
        paintColor,
        countertop,
        backsplash,
        ceilingAndLighting: ceilingLighting,
      });
      setRenderedImageUrl(res.imageDataUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Photorealistic render failed.',
      );
    } finally {
      setRenderLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Mode & Model Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex rounded border border-zinc-300 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => setMode('chat')}
            className={`flex min-h-9 items-center gap-1.5 rounded px-3 text-xs font-bold ${
              mode === 'chat'
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                : 'text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI Cabinet Architect
          </button>
          <button
            type="button"
            onClick={() => setMode('render')}
            className={`flex min-h-9 items-center gap-1.5 rounded px-3 text-xs font-bold ${
              mode === 'render'
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                : 'text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" />
            Clay → Photorealistic Render
            {attachedClayPng && (
              <span className="ml-1 rounded-full bg-zinc-700 px-1.5 py-0.5 text-[10px] text-white">
                1
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'chat' ? (
            <select
              aria-label="Gemini Architect Model"
              value={model}
              onChange={(e) => setModel(e.target.value as GeminiArchitectModel)}
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Fast &amp; Balanced)</option>
              <option value="gemini-4-neon">Gemini 4 Neon (Deep Layout Reasoning)</option>
            </select>
          ) : (
            <select
              aria-label="Gemini Image Render Model"
              value={imageModel}
              onChange={(e) => setImageModel(e.target.value as GeminiImageModel)}
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="gemini-nano-banana-3">Nano Banana 3 (Paid · 2K Architectural)</option>
              <option value="gemini-nano-banana-2.1">Nano Banana 2.1 (Fast Image Edit)</option>
            </select>
          )}

          {!geminiApiKey.trim() && (
            <button
              type="button"
              onClick={onOpenSpecs}
              className="flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-500 bg-amber-500/15 px-3 text-xs font-bold text-amber-700 dark:text-amber-300"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Set Gemini API Key
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-xs font-semibold text-rose-800 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
          {errorMsg}
        </div>
      )}

      {/* MODE 1: CONTEXT-AWARE CABINET ARCHITECT CHAT */}
      {mode === 'chat' && (
        <div className="space-y-4">
          {/* Context Badge Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="text-slate-600 dark:text-slate-300">
              Auto-synced context: <strong>{room?.name}</strong> ({cabinets.length} cabinets) ·{' '}
              <strong>{specs.carcassThickness}mm</strong> ply ·{' '}
              <strong>{specs.blumSlideSeries === 'tandem_563h' ? 'Blum Tandem 563H' : 'Blum Movento'}</strong> ·{' '}
              <strong>{specs.shopTools.filter((t) => t.enabled).length} shop tools</strong> (No CNC)
            </div>
            {attachedSketchPng && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-700 dark:text-amber-300">
                <ImageIcon className="h-3.5 w-3.5" />
                Field Sketch Attached
                <button type="button" onClick={onClearSketch} aria-label="Remove sketch">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Messages Area */}
          <div className="min-h-[340px] space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            {messages.length === 0 && (
              <div className="space-y-3 py-4">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Ask ShopCraft AI to lay out walls, add specialized cabinets, or audit clearances. All final cut-list &amp; Blum math stays 100% deterministic.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => void handleSend(qp)}
                      className="min-h-12 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs font-medium text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-2xl p-3.5 text-sm ${
                  m.role === 'user'
                    ? 'ml-auto max-w-2xl bg-amber-500/15 text-slate-900 dark:text-amber-100'
                    : 'max-w-3xl border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                }`}
              >
                <div className="mb-1 text-[10px] font-bold uppercase tracking-wider opacity-60">
                  {m.role === 'user' ? 'You' : 'ShopCraft AI Architect'}
                  {m.sketchIncluded ? ' · + Field Sketch PNG' : ''}
                </div>
                <div className="whitespace-pre-wrap leading-relaxed">{m.text}</div>

                {/* Structured JSON Proposal + Deterministic Conflict Verification */}
                {m.proposal && m.proposal.cabinets.length > 0 && (
                  <div className="mt-3 space-y-2.5 rounded-xl border border-amber-500/40 bg-white p-3 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Proposed Cabinet JSON ({m.proposal.cabinets.length} cabinet
                        {m.proposal.cabinets.length === 1 ? '' : 's'} ·{' '}
                        {m.proposal.action === 'replace_room_cabinets'
                          ? 'Replace Room Run'
                          : 'Add to Room'}
                        )
                      </div>
                      {m.applied ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-4 w-4" />
                          Applied to Room
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleApplyProposal(m.id, m.proposal!)}
                          className="min-h-10 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-slate-950"
                        >
                          Apply to Room &amp; Recalculate Cut List
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {m.proposal.cabinets.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-mono text-[11px] dark:bg-slate-950"
                        >
                          <strong className="text-amber-600 dark:text-amber-400">[{c.label}]</strong>{' '}
                          {c.name} — {c.width}×{c.height}×{c.depth}mm
                        </div>
                      ))}
                    </div>

                    {m.proposal.deterministicIssues.length > 0 && (
                      <div className="space-y-1 rounded-lg bg-amber-500/10 p-2 text-[11px] text-amber-900 dark:text-amber-200">
                        <div className="font-bold">
                          Deterministic Engine Check ({m.proposal.deterministicIssues.length} item
                          {m.proposal.deterministicIssues.length === 1 ? '' : 's'}):
                        </div>
                        {m.proposal.deterministicIssues.slice(0, 5).map((iss) => (
                          <div key={iss.id}>
                            • [{iss.severity.toUpperCase()}] {iss.message}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="animate-pulse rounded-xl bg-slate-100 p-3 text-xs font-semibold text-slate-500 dark:bg-slate-950">
                ShopCraft AI is designing 32mm frameless cabinetry &amp; validating clearances...
              </div>
            )}
          </div>

          {/* Chat Input Bar */}
          <div className="flex gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !loading) void handleSend();
              }}
              placeholder="Describe cabinets to design, resize, or check against your shop specs..."
              className="h-12 flex-1 rounded-2xl border border-slate-300 bg-white px-4 text-sm focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="button"
              disabled={loading || !inputText.trim()}
              onClick={() => void handleSend()}
              className="flex h-12 items-center gap-2 rounded-md bg-zinc-900 px-5 text-xs font-bold tracking-wider text-white uppercase disabled:opacity-50 dark:bg-white dark:text-zinc-950"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: CLAY-TO-PHOTOREALISTIC RENDER STUDIO */}
      {mode === 'render' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                1. Source 3D Clay Capture &amp; Finish Prompt
              </h3>
              {attachedClayPng && (
                <button
                  type="button"
                  onClick={onClearClay}
                  className="text-xs font-semibold text-slate-500 underline"
                >
                  Clear Clay
                </button>
              )}
            </div>

            {attachedClayPng ? (
              <img
                src={attachedClayPng}
                alt="3D Clay Capture"
                className="h-48 w-full rounded-xl border border-slate-200 object-contain bg-slate-950 dark:border-slate-700"
              />
            ) : (
              <div className="flex h-40 items-center justify-center rounded-xl border-2 border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                Open Tab 3 (&quot;3D &amp; Elevations&quot;), frame your angle, and tap &quot;Send Clay to AI Render&quot;.
              </div>
            )}

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                  Cabinet Paint / Finish
                </label>
                <input
                  type="text"
                  value={paintColor}
                  onChange={(e) => setPaintColor(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                  Wood Species Accents
                </label>
                <input
                  type="text"
                  value={woodSpecies}
                  onChange={(e) => setWoodSpecies(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                  Countertop
                </label>
                <input
                  type="text"
                  value={countertop}
                  onChange={(e) => setCountertop(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                  Backsplash
                </label>
                <input
                  type="text"
                  value={backsplash}
                  onChange={(e) => setBacksplash(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                  Vaulted Ceiling &amp; Lakehouse Lighting
                </label>
                <textarea
                  rows={2}
                  value={ceilingLighting}
                  onChange={(e) => setCeilingLighting(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={renderLoading || !attachedClayPng}
              onClick={() => void handleRunRender()}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-zinc-900 text-xs font-bold tracking-wider text-white uppercase disabled:opacity-50 dark:bg-white dark:text-zinc-950"
            >
              <Wand2 className="h-4 w-4" />
              {renderLoading
                ? 'Rendering 2K Photorealistic Scene...'
                : 'Generate Photorealistic Render'}
            </button>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                2. Generated Photorealistic Render
              </h3>
              {renderedImageUrl ? (
                <img
                  src={renderedImageUrl}
                  alt="Photorealistic Lakehouse Render"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 p-6 text-center text-xs text-slate-500 dark:bg-slate-950">
                  Your photorealistic lakehouse kitchen/bar render will appear here.
                </div>
              )}
            </div>

            {renderedImageUrl && (
              <a
                href={renderedImageUrl}
                download={`shopcraft-render-${new Date().toISOString().slice(0, 10)}.png`}
                className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <Download className="h-4 w-4" />
                Save Render PNG to iPad Photos
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
