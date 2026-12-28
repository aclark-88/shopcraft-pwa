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
  Zap,
} from 'lucide-react';
import type { Cabinet, Room } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import {
  testGeminiConnection,
  type GeminiConnectionTestResult,
} from '../engine/geminiService';
import type { Studio3DCommand } from '../engine/studioCommandEngine';
import {
  resetStudioCopilotRoom,
  runStudioCopilotTask,
  setStudioCopilotSpeakReplies,
  setStudioCopilotSpeedMode,
  useStudioCopilot,
} from '../engine/studioCopilotStore';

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

const STARTER_VOICE_COMMANDS = [
  'Optimize all walls with custom widths around the window',
  'Check for awkward door swings, handle clashes, or hidden end panels and fix them',
  'Flip all island cabinets 180° so they face the kitchen',
  'Put a 48" window behind the sink',
  'Add a white farmhouse sink with brushed brass faucet on the sink base',
  'Paint the cabinets Sage Green with Calacatta Gold quartz countertops',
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
  onPushUndoSnapshot?: (label: string) => void;
}

export function StudioAiCopilotPanel({
  room,
  selectedCabinetId,
  geminiApiKey,
  canUndo,
  onUndo,
  onOpenApiKeySettings,
  onPushUndoSnapshot,
}: StudioAiCopilotPanelProps) {
  const { messages, errorMsg, busy, runningTasks, speedMode, speakReplies } =
    useStudioCopilot(room?.id);

  const [inputText, setInputText] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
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
      // Stop active microphone capture on unmount, but NEVER cancel in-flight Gemini tasks!
      recognitionRef.current?.stop();
    };
  }, []);

  const handleSend = (promptOverride?: string) => {
    const prompt = (promptOverride ?? inputText).trim();
    if (!prompt || !room) return;
    setMicError(null);
    setInputText('');
    void runStudioCopilotTask({
      roomId: room.id,
      prompt,
      apiKey: geminiApiKey,
      selectedCabinetId,
      onBeforeApplyUndoSnapshot: onPushUndoSnapshot,
    });
  };

  const toggleVoiceListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicError('Microphone dictation is not available in this browser — type or use iPad keyboard mic.');
      return;
    }
    setMicError(null);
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
        setMicError(`Mic error (${ev.error}). Check iPad Safari microphone permission.`);
      }
    };
    rec.onend = () => {
      setIsListening(false);
      if (finalTranscript && hasApiKey) {
        handleSend(finalTranscript);
      }
    };
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  const combinedError = micError ?? errorMsg;

  return (
    <div className="flex h-full min-h-[380px] flex-col gap-2.5 text-xs">
      {/* Compact Live Connection, Speed Mode (Fast Flash-Lite vs Deep) & Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-950">
        {hasApiKey ? (
          <button
            type="button"
            disabled={testingKey}
            onClick={async () => {
              setTestingKey(true);
              const res = await testGeminiConnection(
                geminiApiKey,
                speedMode === 'fast' ? 'gemini-3.5-flash-lite' : 'gemini-helium',
              );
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
                ? `Live (${testResult.latencyMs}ms)`
                : 'Gemini Ready'}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenApiKeySettings}
            className="flex items-center gap-1 rounded-md bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-white dark:bg-white dark:text-zinc-950"
          >
            <KeyRound className="h-3 w-3" />
            Add Gemini Key
          </button>
        )}

        <div className="flex items-center gap-1">
          {/* Fast (Flash-Lite) vs Deep (Helium) Toggle */}
          <div
            className="flex rounded-md border border-zinc-200 bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
            title="Fast uses Gemini Flash-Lite (~1–2s) for quick edits; Deep uses Gemini Helium for complex audits"
          >
            <button
              type="button"
              onClick={() => setStudioCopilotSpeedMode('fast')}
              className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                speedMode === 'fast'
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400'
              }`}
            >
              <Zap className="h-2.5 w-2.5" />
              Fast
            </button>
            <button
              type="button"
              onClick={() => setStudioCopilotSpeedMode('deep')}
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                speedMode === 'deep'
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400'
              }`}
            >
              Deep
            </button>
          </div>

          <button
            type="button"
            onClick={() => setStudioCopilotSpeakReplies(!speakReplies)}
            title={speakReplies ? 'Mute spoken replies' : 'Read AI replies aloud'}
            className={`flex h-7 w-7 items-center justify-center rounded border ${
              speakReplies
                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                : 'border-zinc-200 bg-white text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900'
            }`}
          >
            {speakReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          {messages.length > 0 && room && (
            <button
              type="button"
              onClick={() => resetStudioCopilotRoom(room.id)}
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

      {combinedError && (
        <div className="flex items-center gap-1.5 rounded border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] font-semibold text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{combinedError}</span>
        </div>
      )}

      {/* Scrollable Live Conversation Feed (persists across tab switches!) */}
      <div className="flex-1 space-y-2.5 overflow-y-auto pr-0.5">
        {messages.length === 0 ? (
          <div className="space-y-2.5">
            <div className="rounded-md border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-900 dark:text-white">
                <Sparkles className="h-3.5 w-3.5 text-zinc-700 dark:text-zinc-300" />
                Talk Directly to Your 3D Model
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                Powered by <strong>Fast Flash-Lite</strong> (~1–2s). Tasks keep running in the
                background even if you switch tabs or add cabinets while AI works.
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
                  onClick={() => handleSend(cmd)}
                  className="block w-full rounded-md border border-zinc-200 bg-white px-2.5 py-2 text-left text-[11px] font-medium text-zinc-700 transition hover:border-zinc-900 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-500"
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
              className={`rounded-lg px-3 py-2.5 text-[11px] leading-relaxed ${
                m.role === 'user'
                  ? 'ml-5 bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                  : 'mr-2 border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200'
              }`}
            >
              <div className="whitespace-pre-wrap">{m.text}</div>
              {m.role === 'assistant' && m.latencyMs !== undefined && (
                <div className="mt-1 font-mono text-[9px] text-zinc-400">
                  {m.modelUsed ?? 'gemini'} · {(m.latencyMs / 1000).toFixed(1)}s
                </div>
              )}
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
          <div className="space-y-0.5 rounded-md border border-zinc-300 bg-zinc-100 px-3 py-2 text-[11px] font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 animate-spin text-zinc-700 dark:text-zinc-300" />
              <span>
                Updating 3D model{runningTasks.length > 1 ? ` (${runningTasks.length} tasks)` : ''}...
              </span>
            </div>
            <div className="text-[10px] font-normal text-zinc-500">
              Runs in background — safe to switch tabs or add cabinets.
            </div>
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
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md border transition ${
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
            if (e.key === 'Enter' && inputText.trim()) handleSend();
          }}
          placeholder={isListening ? 'Listening... speak now' : 'Tell Gemini what to change...'}
          className="h-10 min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2.5 text-xs focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
        />
        <button
          type="button"
          disabled={!inputText.trim()}
          onClick={() => handleSend()}
          aria-label="Send command to 3D model"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-white disabled:opacity-40 dark:bg-white dark:text-zinc-950"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
