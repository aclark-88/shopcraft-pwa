import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  KeyRound,
  Mail,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Share,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  Wifi,
} from 'lucide-react';
import { db } from '../db/database';
import type { Cabinet, Room } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import {
  askCabinetArchitect,
  editPhotorealisticRender,
  generatePhotorealisticRender,
  testGeminiConnection,
  type AiArchitectResponse,
  type GeminiArchitectModel,
  type GeminiConnectionTestResult,
  type GeminiImageModel,
} from '../engine/geminiService';
import {
  dataUrlToFileSync,
  emailWithOptionalFile,
  shareImageDataUrl,
} from '../utils/ipadShare';

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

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
  const [model, setModel] = useState<GeminiArchitectModel>('gemini-helium');
  const [imageModel, setImageModel] = useState<GeminiImageModel>('gemini-nano-banana-2.1');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastInteractionId, setLastInteractionId] = useState<string | undefined>(undefined);

  // Live API Key Connection Status & Hands-Free Voice Talk-to-Gemini State
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<GeminiConnectionTestResult | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());
  const hasApiKey = geminiApiKey.trim().length > 0;
  const maskedKey = hasApiKey
    ? `${geminiApiKey.trim().slice(0, 6)}…${geminiApiKey.trim().slice(-4)}`
    : '';

  useEffect(() => {
    setTestResult(null);
  }, [geminiApiKey, model]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleTestConnection = async () => {
    setTestingKey(true);
    setErrorMsg(null);
    const res = await testGeminiConnection(geminiApiKey, model);
    setTestResult(res);
    setTestingKey(false);
  };

  const toggleVoiceListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorMsg('Voice dictation is not supported in this browser. Use iPad keyboard dictation or Safari.');
      return;
    }
    setErrorMsg(null);
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'en-US';
    let finalTranscript = '';

    rec.onresult = (ev) => {
      let combined = '';
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = res[0]?.transcript ?? '';
        combined += txt;
        if (res.isFinal) finalTranscript = combined.trim();
      }
      setInputText(combined);
    };
    rec.onerror = (ev) => {
      setIsListening(false);
      if (ev.error && ev.error !== 'no-speech' && ev.error !== 'aborted') {
        setErrorMsg(`Microphone dictation error (${ev.error}). Check iPad Safari microphone permission.`);
      }
    };
    rec.onend = () => {
      setIsListening(false);
      if (finalTranscript && geminiApiKey.trim()) {
        void handleSend(finalTranscript);
      }
    };
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  // Photorealistic Clay-to-Render studio state
  const [paintColor, setPaintColor] = useState('Sherwin-Williams Evergreen Fog (muted sage green) satin Shaker');
  const [woodSpecies, setWoodSpecies] = useState('Natural rift-sawn white oak');
  const [countertop, setCountertop] = useState('Honed Taj Mahal quartzite with eased edge');
  const [backsplash, setBacksplash] = useState('Textured natural stone ledgestone backsplash');
  const [ceilingLighting, setCeilingLighting] = useState(
    'Vaulted knotty pine tongue-and-groove ceiling, warm lakehouse morning sunlight through large lakeside windows, matte brass hardware',
  );
  const [extraRenderNotes, setExtraRenderNotes] = useState('');
  const [renderedImageUrl, setRenderedImageUrl] = useState<string | null>(null);
  const [renderHistory, setRenderHistory] = useState<{ url: string; label: string }[]>([]);
  const [renderLoading, setRenderLoading] = useState(false);
  const [renderEditLoading, setRenderEditLoading] = useState(false);
  const [renderTweakText, setRenderTweakText] = useState('');
  const [renderShareMsg, setRenderShareMsg] = useState<string | null>(null);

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

      if (speakReplies && result.reply && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(result.reply);
        utter.rate = 1.04;
        window.speechSynthesis.speak(utter);
      }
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
        extraNotes: extraRenderNotes.trim() || undefined,
      });
      setRenderedImageUrl(res.imageDataUrl);
      setRenderHistory([{ url: res.imageDataUrl, label: 'Initial' }]);
      setRenderShareMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Photorealistic render failed.',
      );
    } finally {
      setRenderLoading(false);
    }
  };

  const handleTweakRender = async (overrideText?: string) => {
    const instructions = (overrideText ?? renderTweakText).trim();
    if (!renderedImageUrl) {
      setErrorMsg('Generate a photorealistic render first before applying tweaks.');
      return;
    }
    if (!instructions) {
      setErrorMsg('Type specific edit instructions for the current render.');
      return;
    }
    if (!geminiApiKey.trim()) {
      setErrorMsg('Add your Gemini API key in My Shop Specs to edit renders.');
      return;
    }
    setErrorMsg(null);
    setRenderShareMsg(null);
    setRenderEditLoading(true);
    try {
      const res = await editPhotorealisticRender({
        apiKey: geminiApiKey.trim(),
        model: imageModel,
        currentRenderDataUrl: renderedImageUrl,
        tweakInstructions: instructions,
      });
      setRenderedImageUrl(res.imageDataUrl);
      setRenderHistory((prev) => [
        ...prev,
        {
          url: res.imageDataUrl,
          label: instructions.length > 26 ? `${instructions.slice(0, 26)}…` : instructions,
        },
      ]);
      setRenderTweakText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Render tweak failed.');
    } finally {
      setRenderEditLoading(false);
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
              <option value="gemini-helium">Gemini Helium (Fast &amp; Smart Default)</option>
              <option value="gemini-4-neon">Gemini 4 Neon (Deep Layout Reasoning)</option>
              <option value="gemini-4-carbon">Gemini 4 Carbon (Frontier Reasoning)</option>
            </select>
          ) : (
            <select
              aria-label="Gemini Image Render Model"
              value={imageModel}
              onChange={(e) => setImageModel(e.target.value as GeminiImageModel)}
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="gemini-nano-banana-2.1">Nano Banana 2.1 (Recommended · 2K Render)</option>
              <option value="gemini-3.1-flash-lite-image">Nano Banana 2 Lite (Fastest Render)</option>
              <option value="gemini-nano-banana-3">Nano Banana 3 (Paid · Max Precision)</option>
            </select>
          )}

          {hasApiKey ? (
            <button
              type="button"
              disabled={testingKey}
              onClick={() => void handleTestConnection()}
              className={`flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                testResult?.ok
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : testResult && !testResult.ok
                    ? 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    : 'border-emerald-300 bg-emerald-50/70 text-emerald-900 hover:border-emerald-600 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
              }`}
            >
              <Wifi className={`h-3.5 w-3.5 ${testingKey ? 'animate-pulse' : ''}`} />
              {testingKey
                ? 'Testing...'
                : testResult?.ok
                  ? `Connected (${testResult.latencyMs}ms)`
                  : `Key Saved (${maskedKey}) · Test`}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenSpecs}
              className="flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-500 bg-amber-500/15 px-3 text-xs font-bold text-amber-700 dark:text-amber-300"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Add Gemini API Key
            </button>
          )}
        </div>
      </div>

      {/* Live API Connection Test Result Banner */}
      {testResult && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            testResult.ok
              ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {testResult.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{testResult.message}</span>
          </div>
          {!testResult.ok && (
            <button
              type="button"
              onClick={onOpenSpecs}
              className="shrink-0 rounded bg-rose-600 px-2.5 py-1 text-[10px] font-bold text-white uppercase"
            >
              Edit Key
            </button>
          )}
        </div>
      )}

      {/* Helpful Local-Key Notice when no key is detected in THIS browser / PWA container */}
      {!hasApiKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          <div>
            <strong>No Gemini API key detected on this device/app container yet.</strong> Note: iPad
            Safari and your Home Screen ShopCraft app store local keys separately for security —
            paste your key once in Shop Specs and tap <em>Test</em>.
          </div>
          <button
            type="button"
            onClick={onOpenSpecs}
            className="min-h-8 shrink-0 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950"
          >
            Enter Key Now
          </button>
        </div>
      )}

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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 bg-white px-3.5 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            <div className="text-zinc-600 dark:text-zinc-300">
              Auto-synced context: <strong>{room?.name}</strong> ({cabinets.length} cabinets) ·{' '}
              <strong>{specs.carcassThickness}mm</strong> ply ·{' '}
              <strong>{specs.blumSlideSeries === 'tandem_563h' ? 'Blum Tandem 563H' : 'Blum Movento'}</strong> ·{' '}
              <strong>{specs.shopTools.filter((t) => t.enabled).length} shop tools</strong> (No CNC)
            </div>
            {attachedSketchPng && (
              <div className="flex items-center gap-2 rounded border border-zinc-300 bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                <ImageIcon className="h-3.5 w-3.5" />
                Field Sketch Attached
                <button type="button" onClick={onClearSketch} aria-label="Remove sketch">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Messages Area */}
          <div className="min-h-[340px] space-y-3 rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            {messages.length === 0 && (
              <div className="space-y-3 py-4">
                <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">
                  Ask ShopCraft AI to lay out walls, add specialized cabinets, or audit clearances. All final cut-list &amp; Blum math stays 100% deterministic.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => void handleSend(qp)}
                      className="min-h-12 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-left text-xs font-medium text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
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
                className={`rounded-lg p-3.5 text-sm ${
                  m.role === 'user'
                    ? 'ml-auto max-w-2xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'max-w-3xl border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200'
                }`}
              >
                <div className="mb-1 text-[10px] font-bold uppercase tracking-wider opacity-60">
                  {m.role === 'user' ? 'You' : 'ShopCraft AI Architect'}
                  {m.sketchIncluded ? ' · + Field Sketch PNG' : ''}
                </div>
                <div className="whitespace-pre-wrap leading-relaxed">{m.text}</div>

                {/* Structured JSON Proposal + Deterministic Conflict Verification */}
                {m.proposal && m.proposal.cabinets.length > 0 && (
                  <div className="mt-3 space-y-2.5 rounded-md border border-zinc-300 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-zinc-900 dark:text-white">
                        Proposed Cabinet Layout ({m.proposal.cabinets.length} cabinet
                        {m.proposal.cabinets.length === 1 ? '' : 's'} ·{' '}
                        {m.proposal.action === 'replace_room_cabinets'
                          ? 'Replace Room Run'
                          : 'Add to Room'}
                        )
                      </div>
                      {m.applied ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-4 w-4" />
                          Applied to Room
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleApplyProposal(m.id, m.proposal!)}
                          className="min-h-9 rounded bg-zinc-900 px-3.5 text-xs font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                        >
                          Apply to Room &amp; Recalculate Cut List
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {m.proposal.cabinets.map((c) => (
                        <div
                          key={c.id}
                          className="rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950"
                        >
                          <strong className="text-zinc-950 dark:text-white">{c.name}</strong>{' '}
                          <span className="text-zinc-500">({c.label})</span> — {Math.round(c.width)}×{Math.round(c.height)}×{Math.round(c.depth)}mm
                        </div>
                      ))}
                    </div>

                    {m.proposal.deterministicIssues.length > 0 && (
                      <div className="space-y-1 rounded border border-zinc-200 bg-zinc-50 p-2 text-[11px] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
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
              <div className="animate-pulse rounded-md bg-zinc-100 p-3 text-xs font-semibold text-zinc-500 dark:bg-zinc-950">
                ShopCraft AI is designing 32mm frameless cabinetry &amp; validating clearances...
              </div>
            )}
          </div>

          {/* Chat Input Bar + Hands-Free Voice Talk-to-Gemini Microphone */}
          <div className="flex items-center gap-2">
            {speechSupported && (
              <button
                type="button"
                onClick={toggleVoiceListening}
                title={
                  isListening
                    ? 'Stop listening and send'
                    : 'Tap and talk to Gemini (iPad & Desktop voice input)'
                }
                className={`flex h-12 shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 text-xs font-bold transition ${
                  isListening
                    ? 'animate-pulse border-rose-600 bg-rose-600 text-white shadow-md'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-zinc-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                }`}
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span className="hidden sm:inline">{isListening ? 'Listening...' : 'Talk'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSpeakReplies((v) => {
                  if (v && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                  }
                  return !v;
                });
              }}
              title={speakReplies ? 'Mute spoken Gemini replies' : 'Read Gemini replies aloud'}
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition ${
                speakReplies
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-slate-300 bg-white text-slate-500 hover:border-zinc-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
              }`}
            >
              {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !loading) void handleSend();
              }}
              placeholder={
                isListening
                  ? 'Listening... speak your cabinet design question or request'
                  : 'Ask Gemini anything about your kitchen, cabinets, clearances, or tap Talk...'
              }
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
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                  Specific Custom Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  value={extraRenderNotes}
                  onChange={(e) => setExtraRenderNotes(e.target.value)}
                  placeholder="e.g., Warm plaster vent hood with thick oak mantel beam, woven rattan stools, clear glass brass pendants, white range with gold knobs..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={renderLoading || renderEditLoading || !attachedClayPng}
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
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  2. Generated Photorealistic Render
                </h3>
                {renderHistory.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {renderHistory.map((item, idx) => {
                      const isCurrent = item.url === renderedImageUrl;
                      return (
                        <button
                          key={`ver-${idx}`}
                          type="button"
                          title={item.label}
                          onClick={() => setRenderedImageUrl(item.url)}
                          className={`rounded px-2 py-0.5 text-[10px] font-bold transition ${
                            isCurrent
                              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                              : 'border border-slate-300 bg-slate-50 text-slate-600 hover:border-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          v{idx + 1}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        const prev = renderHistory[renderHistory.length - 2];
                        if (prev) setRenderedImageUrl(prev.url);
                      }}
                      title="Revert to previous render"
                      className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:border-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Prev
                    </button>
                  </div>
                )}
              </div>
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
              <div className="mt-4 space-y-3">
                {/* Iterative Tweak Box for Specific Edits to the Current Rendering */}
                <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                  <label className="block text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
                    Tweak This Rendering (Specific Edits Only)
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {[
                      'Add 2 glass & brass pendants over island',
                      'Swap bar stools to woven rattan',
                      'Make wood hood beam darker walnut',
                      'Switch cabinet pulls & faucet to brushed brass',
                      'Warm golden afternoon lake sunlight',
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={renderEditLoading || renderLoading}
                        onClick={() =>
                          setRenderTweakText((prev) =>
                            prev.trim() ? `${prev.trim()}; ${chip}` : chip,
                          )
                        }
                        className="rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <textarea
                      rows={2}
                      value={renderTweakText}
                      onChange={(e) => setRenderTweakText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleTweakRender();
                        }
                      }}
                      placeholder="Describe exact tweaks to apply to THIS image (e.g., 'Keep everything the same, just change the range to white with brass knobs and add woven rattan bar stools')..."
                      className="min-h-11 flex-1 rounded-lg border border-zinc-300 bg-white p-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={renderEditLoading || renderLoading || !renderTweakText.trim()}
                      onClick={() => void handleTweakRender()}
                      className="flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      {renderEditLoading ? 'Tweaking…' : 'Apply Tweak'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const roomSlug = (room?.name ?? 'kitchen')
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '');
                      const filename = `shopcraft-render-${roomSlug}-${new Date().toISOString().slice(0, 10)}.png`;
                      const outcome = await shareImageDataUrl(renderedImageUrl, filename, {
                        title: `${room?.name ?? 'ShopCraft'} — Photorealistic Render`,
                        mode: 'photos',
                      });
                      if (outcome === 'shared') {
                        setRenderShareMsg('Share Sheet opened — tap "Save Image" to save straight to iPad Photos.');
                      } else if (outcome === 'downloaded') {
                        setRenderShareMsg(`Saved ${filename}`);
                      }
                    }}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-3 text-xs font-bold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                  >
                    <Share className="h-4 w-4" />
                    Save to Photos / Share
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const roomName = room?.name ?? 'Kitchen Design';
                      const roomSlug = roomName
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '');
                      const filename = `shopcraft-render-${roomSlug}-${new Date().toISOString().slice(0, 10)}.png`;
                      const file = dataUrlToFileSync(renderedImageUrl, filename, 'image/png');
                      const outcome = await emailWithOptionalFile({
                        subject: `ShopCraft Photorealistic Render — ${roomName}`,
                        body: `Attached is the photorealistic render for ${roomName}.\n\nPaint: ${paintColor}\nWood: ${woodSpecies}\nCountertop: ${countertop}\nBacksplash: ${backsplash}\nCeiling & Lighting: ${ceilingLighting}`,
                        file,
                      });
                      if (outcome === 'shared') {
                        setRenderShareMsg('Select Mail or Gmail in Share Sheet — the render PNG is already attached.');
                      } else if (outcome === 'emailed') {
                        setRenderShareMsg('Opened email draft and saved PNG file for attachment.');
                      }
                    }}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 hover:border-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <Mail className="h-4 w-4" />
                    Email Render
                  </button>
                </div>
                {renderShareMsg && (
                  <p className="text-center text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    {renderShareMsg}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
