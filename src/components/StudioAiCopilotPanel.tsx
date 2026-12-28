import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import type { Cabinet, Room } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import {
  askStudio3DCopilot,
  testGeminiConnection,
  type GeminiConnectionTestResult,
} from '../engine/geminiService';
import type { Studio3DCommand } from '../engine/studioCommandEngine';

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

interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  appliedSummaries?: string[];
}

const STARTER_VOICE_COMMANDS = [
  'Check for awkward door swings, drawer handle clashes, or appliance clearance issues and fix them',
  'Flip all island cabinets 180° so they face the kitchen',
  'Put a 48" window behind the sink',
  'Add a white farmhouse sink with brushed brass faucet on the sink base',
  'Paint the cabinets Sage Green with Calacatta Gold quartz countertops',
  'Run upper cabinets to the ceiling with Shaker crown',
];

interface StudioAiCopilotPanelProps {
  room: Room | undefined;
  cabinets: Cabinet[];
  specs: ShopSpecs;
  selectedCabinetId: string | null;
  geminiApiKey: string;
  canUndo: boolean;
  onUndo: () => Promise<void>;
  onExecuteCommands: (commands: Studio3DCommand[], undoLabel: string) => Promise<string[]>;
  onOpenApiKeySettings: () => void;
}

export function StudioAiCopilotPanel({
  room,
  cabinets,
  specs,
  selectedCabinetId,
  geminiApiKey,
  canUndo,
  onUndo,
  onExecuteCommands,
  onOpenApiKeySettings,
}: StudioAiCopilotPanelProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastInteractionId, setLastInteractionId] = useState<string | undefined>(undefined);
  const [isListening, setIsListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<GeminiConnectionTestResult | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);

  const hasApiKey = geminiApiKey.trim().length > 0;
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleSend = async (promptOverride?: string) => {
    const prompt = (promptOverride ?? inputText).trim();
    if (!prompt || !room) return;
    if (!hasApiKey) {
      setErrorMsg('Paste your Gemini API key in Shop Specs first to talk to your 3D model.');
      return;
    }

    setErrorMsg(null);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: prompt },
    ]);
    setInputText('');
    setBusy(true);

    try {
      const { result, interactionId } = await askStudio3DCopilot({
        apiKey: geminiApiKey,
        model: 'gemini-helium',
        userMessage: prompt,
        room,
        cabinets,
        specs,
        selectedCabinetId,
        previousInteractionId: lastInteractionId,
      });

      if (interactionId) setLastInteractionId(interactionId);

      let appliedSummaries: string[] = [];
      if (result.commands.length > 0) {
        appliedSummaries = await onExecuteCommands(
          result.commands,
          `AI: ${prompt.slice(0, 36)}`,
        );
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: result.reply,
          appliedSummaries,
        },
      ]);

      if (speakReplies && result.reply && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(result.reply);
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gemini call failed. Check your API key and connection.',
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleVoiceListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorMsg('Microphone dictation is not available in this browser — type or use iPad keyboard mic.');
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
        setErrorMsg(`Mic error (${ev.error}). Check iPad Safari microphone permission.`);
      }
    };
    rec.onend = () => {
      setIsListening(false);
      if (finalTranscript && hasApiKey) {
        void handleSend(finalTranscript);
      }
    };
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  return (
    <div className="flex h-full min-h-[380px] flex-col gap-2.5 text-xs">
      {/* Compact Live Connection & Controls Strip */}
      <div className="flex items-center justify-between gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-950">
        {hasApiKey ? (
          <button
            type="button"
            disabled={testingKey}
            onClick={async () => {
              setTestingKey(true);
              const res = await testGeminiConnection(geminiApiKey, 'gemini-helium');
              setTestResult(res);
              setTestingKey(false);
            }}
            className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
              testResult?.ok
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : testResult && !testResult.ok
                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300'
            }`}
          >
            <Wifi className={`h-3 w-3 ${testingKey ? 'animate-pulse' : ''}`} />
            {testingKey
              ? 'Testing...'
              : testResult?.ok
                ? `Gemini Live (${testResult.latencyMs}ms)`
                : 'Gemini Ready · Test'}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenApiKeySettings}
            className="flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-1 text-[10px] font-bold text-zinc-950"
          >
            <KeyRound className="h-3 w-3" />
            Add Gemini Key
          </button>
        )}

        <div className="flex items-center gap-1">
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
            title={speakReplies ? 'Mute spoken replies' : 'Read AI replies aloud'}
            className={`flex h-7 w-7 items-center justify-center rounded border ${
              speakReplies
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-zinc-200 bg-white text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900'
            }`}
          >
            {speakReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setLastInteractionId(undefined);
                setErrorMsg(null);
              }}
              title="Reset AI conversation"
              className="flex h-7 w-7 items-center justify-center rounded border border-zinc-200 bg-white text-zinc-500 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {testResult && !testResult.ok && (
        <div className="flex items-center gap-1.5 rounded border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] font-semibold text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{testResult.message}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-1.5 rounded border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] font-semibold text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Scrollable Live Conversation Feed */}
      <div className="flex-1 space-y-2.5 overflow-y-auto pr-0.5">
        {messages.length === 0 ? (
          <div className="space-y-2.5">
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-900 dark:text-white">
                <Sparkles className="h-3.5 w-3.5 text-sky-500" />
                Talk Directly to Your 3D Model
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                Tap the mic or type any change — Gemini edits your live 3D kitchen immediately with
                full 1-tap Undo.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
                Try Saying or Tapping
              </div>
              {STARTER_VOICE_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSend(cmd)}
                  className="block w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-left text-[11px] font-medium text-zinc-700 transition hover:border-zinc-900 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-500"
                >
                  &ldquo;{cmd}&rdquo;
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl px-3 py-2.5 text-[11px] leading-relaxed ${
                m.role === 'user'
                  ? 'ml-5 bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                  : 'mr-2 border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200'
              }`}
            >
              <div className="whitespace-pre-wrap">{m.text}</div>
              {m.appliedSummaries && m.appliedSummaries.length > 0 && (
                <div className="mt-2 space-y-1 border-t border-zinc-200 pt-2 dark:border-zinc-800">
                  {m.appliedSummaries.map((sum, idx) => (
                    <div
                      key={`${m.id}-s-${idx}`}
                      className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400"
                    >
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      <span>{sum}</span>
                    </div>
                  ))}
                  {canUndo && (
                    <button
                      type="button"
                      onClick={() => void onUndo()}
                      className="mt-1 inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-700 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                    >
                      <Undo2 className="h-2.5 w-2.5" />
                      Undo Edit
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}

        {busy && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] font-semibold text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
            <Sparkles className="h-3.5 w-3.5 animate-spin text-sky-600" />
            <span>Updating 3D model...</span>
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Sticky Voice + Text Input Bar */}
      <div className="flex items-center gap-1.5 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
        {speechSupported && (
          <button
            type="button"
            onClick={toggleVoiceListening}
            title={isListening ? 'Tap to stop listening' : 'Tap and talk to edit your 3D kitchen'}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition ${
              isListening
                ? 'animate-pulse border-rose-600 bg-rose-600 text-white shadow-md'
                : 'border-zinc-300 bg-white text-zinc-800 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200'
            }`}
          >
            {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !busy) void handleSend();
          }}
          placeholder={isListening ? 'Listening... speak now' : 'Tell Gemini what to change...'}
          className="h-10 min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
        />
        <button
          type="button"
          disabled={busy || !inputText.trim()}
          onClick={() => void handleSend()}
          aria-label="Send command to 3D model"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white disabled:opacity-40 dark:bg-white dark:text-zinc-950"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
