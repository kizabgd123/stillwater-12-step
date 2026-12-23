'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Loader2,
  Lock,
  Mic,
  Send,
  Settings2,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { authFetch } from '@/lib/firebase';
import { countCompletedSteps } from '@/lib/progression';
import type { AiMessage } from '@/lib/types';
import { useRecovery } from './RecoveryProvider';
import { GeminiConfigFields, type GeminiDraftConfig } from './GeminiConfigFields';

const STARTER_PROMPTS = [
  'Help me reflect honestly on where I am in my current step.',
  'Notice any patterns across my completed steps and recent check-ins.',
  'I am feeling restless right now—help me pause and stay grounded.',
];

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function CompanionView({ stepContext }: { stepContext?: number | null }) {
  const {
    state,
    isVaultLocked,
    saveAiConfig,
    discoverAiModels,
    buildAiContextSnapshot,
  } = useRecovery();
  const { aiConfig } = state;

  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [contextSummary, setContextSummary] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  // Audio playback state
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlCacheRef = useRef<Map<string, string>>(new Map());

  // Microphone recording state
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Inline setup draft (used when no API key is configured yet)
  const [setupDraft, setSetupDraft] = useState<GeminiDraftConfig>({
    apiKeyInput: '',
    chatModel: aiConfig.chatModel,
    ttsModel: aiConfig.ttsModel,
    ttsVoice: aiConfig.ttsVoice,
    autoPlayAudio: aiConfig.autoPlayAudio,
    availableChatModels: aiConfig.availableChatModels,
    availableTtsModels: aiConfig.availableTtsModels,
    modelsFetchedAt: aiConfig.modelsFetchedAt,
  });

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    authFetch('/api/ai/messages', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { messages: [] }))
      .then((data: { messages?: AiMessage[] }) => {
        if (!cancelled && Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load conversation history.');
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const cache = audioUrlCacheRef.current;
    return () => {
      audioRef.current?.pause();
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
    };
  }, []);

  const stopPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingMessageId(null);
  }, []);

  const playMessageAudio = useCallback(
    async (message: AiMessage) => {
      if (playingMessageId === message.id) {
        stopPlayback();
        return;
      }
      stopPlayback();
      setError('');

      let url = audioUrlCacheRef.current.get(message.id);
      if (!url) {
        setLoadingAudioId(message.id);
        try {
          const res = await authFetch('/api/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: message.content,
              voice: aiConfig.ttsVoice,
              model: aiConfig.ttsModel,
            }),
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(
              typeof errData?.error === 'string'
                ? errData.error
                : 'Could not synthesize spoken audio.'
            );
          }
          const blob = await res.blob();
          url = URL.createObjectURL(blob);
          audioUrlCacheRef.current.set(message.id, url);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to generate audio.');
          setLoadingAudioId(null);
          return;
        } finally {
          setLoadingAudioId(null);
        }
      }

      const audio = new Audio(url);
      audioRef.current = audio;
      setPlayingMessageId(message.id);
      audio.onended = () => {
        setPlayingMessageId(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPlayingMessageId(null);
        audioRef.current = null;
        setError('Browser could not play the synthesized audio.');
      };
      try {
        await audio.play();
      } catch {
        setPlayingMessageId(null);
        setError('Audio is ready — click Listen again to play it in your browser.');
      }
    },
    [aiConfig.ttsModel, aiConfig.ttsVoice, playingMessageId, stopPlayback]
  );

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? inputText).trim();
    if (!content || sending) return;
    setError('');
    setSending(true);
    try {
      const context = await buildAiContextSnapshot();
      const res = await authFetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: content,
          stepContext: stepContext ?? null,
          context,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof data?.error === 'string' ? data.error : 'Unable to get a reply from Gemini.'
        );
      }
      const userMsg = data.userMessage as AiMessage;
      const assistantMsg = data.assistantMessage as AiMessage;
      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      if (typeof data.contextSummary === 'string') {
        setContextSummary(data.contextSummary);
      }
      setInputText('');
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      if (aiConfig.autoPlayAudio) {
        void playMessageAudio(assistantMsg);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const toggleRecording = async () => {
    setError('');
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser. You can type below instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 100) return;
        setTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await authFetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(typeof data?.error === 'string' ? data.error : 'Transcription failed.');
          }
          if (typeof data.text === 'string' && data.text.trim()) {
            setInputText((prev) => (prev ? `${prev} ${data.text.trim()}` : data.text.trim()));
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not transcribe recording.');
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Microphone permission was denied or unavailable.');
    }
  };

  const handleClearChat = async () => {
    stopPlayback();
    const res = await authFetch('/api/ai/messages', { method: 'DELETE' });
    if (res.ok) {
      for (const url of audioUrlCacheRef.current.values()) URL.revokeObjectURL(url);
      audioUrlCacheRef.current.clear();
      setMessages([]);
      setConfirmClear(false);
    }
  };

  const completedCount = countCompletedSteps(state.progress);

  return (
    <div className="main-narrow stack-lg fade-rise">
      <div className="stack-sm">
        <div className="row-between">
          <span className="eyebrow">
            {stepContext ? `AI Companion · Step ${stepContext}` : 'Gemini AI Companion'}
          </span>
          <Link href="/settings" className="btn btn-ghost btn-sm">
            <Settings2 size={14} aria-hidden="true" />
            <span>Models &amp; API key</span>
          </Link>
        </div>
        <h1 className="hero-heading">Quiet Conversation</h1>
        <p style={{ color: 'var(--ink-secondary)' }}>
          Reflect aloud or in writing. Stillwater draws on your step progress, unlocked
          reflections, and recent check-ins—and can speak replies with a separate Gemini
          text-to-audio model.
        </p>
      </div>

      {!aiConfig.hasApiKey ? (
        <section className="sheet stack-md">
          <div className="stack-sm" style={{ gap: 2 }}>
            <h2 className="font-serif" style={{ fontSize: '1.55rem' }}>
              Connect your Gemini API key &amp; models
            </h2>
            <p className="field-hint">
              Paste or upload your Gemini API key to load available conversation and text-to-audio
              models. Everything stays saved in your private Stillwater account.
            </p>
          </div>
          <GeminiConfigFields
            draft={setupDraft}
            onChange={setSetupDraft}
            hasSavedKey={aiConfig.hasApiKey}
            savedKeyMasked={aiConfig.apiKeyMasked}
            onDiscover={discoverAiModels}
            onSave={async () => {
              const key = setupDraft.apiKeyInput.trim();
              if (!key) {
                throw new Error('Please paste or upload a Gemini API key before saving.');
              }
              await saveAiConfig({
                apiKey: key,
                chatModel: setupDraft.chatModel,
                ttsModel: setupDraft.ttsModel,
                ttsVoice: setupDraft.ttsVoice,
                autoPlayAudio: setupDraft.autoPlayAudio,
                availableChatModels: setupDraft.availableChatModels,
                availableTtsModels: setupDraft.availableTtsModels,
                modelsFetchedAt: setupDraft.modelsFetchedAt,
              });
            }}
            saveLabel="Save & open companion"
          />
        </section>
      ) : (
        <>
          <div className="callout stack-sm" style={{ padding: '12px 16px' }}>
            <div className="row-between">
              <div className="row-gap" style={{ gap: 8 }}>
                <span className="pill pill-sage">Chat: {aiConfig.chatModel}</span>
                <span className="pill">Audio: {aiConfig.ttsModel} · {aiConfig.ttsVoice}</span>
              </div>
              <label className="row-gap" style={{ gap: 6, fontSize: '0.84rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={aiConfig.autoPlayAudio}
                  onChange={(e) => {
                    void saveAiConfig({ autoPlayAudio: e.target.checked });
                  }}
                />
                <span>Auto-play audio</span>
              </label>
            </div>
            <div className="row-between" style={{ fontSize: '0.82rem', color: 'var(--ink-subtle)' }}>
              <span className="row-gap" style={{ gap: 6 }}>
                {isVaultLocked && <Lock size={13} aria-hidden="true" />}
                {contextSummary
                  ? `Last reply grounded in: ${contextSummary}`
                  : isVaultLocked
                    ? `Vault locked — sharing step completions (${completedCount}/12) only until unlocked`
                    : `Ready with context: ${completedCount}/12 steps · unlocked reflections · ${state.checkins.length} check-in${state.checkins.length === 1 ? '' : 's'}`}
              </span>
              {messages.length > 0 && !confirmClear && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 8px', fontSize: '0.8rem' }}
                  onClick={() => setConfirmClear(true)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>Clear chat</span>
                </button>
              )}
              {confirmClear && (
                <span className="row-gap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ padding: '2px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      void handleClearChat();
                    }}
                  >
                    Confirm clear
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ padding: '2px 10px', fontSize: '0.8rem' }}
                    onClick={() => setConfirmClear(false)}
                  >
                    Cancel
                  </button>
                </span>
              )}
            </div>
          </div>

          <section className="sheet chat-shell" aria-label="Conversation">
            <div className="chat-thread">
              {loadingHistory ? (
                <p className="field-hint">Loading conversation…</p>
              ) : messages.length === 0 ? (
                <div className="stack-md" style={{ padding: '16px 0' }}>
                  <p style={{ color: 'var(--ink-secondary)', fontFamily: 'var(--font-serif)', fontSize: '1.15rem' }}>
                    “Take your time. Share whatever is sitting with you today, and we can reflect
                    on it using what you have worked through so far.”
                  </p>
                  <div className="stack-sm">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="starter-chip"
                        onClick={() => {
                          void sendMessage(prompt);
                        }}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <article
                    key={msg.id}
                    className={`chat-bubble ${msg.role}`}
                    data-testid={`chat-message-${msg.role}`}
                  >
                    <div className="chat-meta">
                      <span>{msg.role === 'model' ? 'Stillwater' : 'You'}</span>
                      {msg.stepContext ? <span>· Step {msg.stepContext}</span> : null}
                    </div>
                    <p className="chat-text">{msg.content}</p>
                    {msg.role === 'model' && (
                      <div className="chat-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '4px 10px', fontSize: '0.82rem' }}
                          disabled={loadingAudioId === msg.id}
                          onClick={() => {
                            void playMessageAudio(msg);
                          }}
                        >
                          {loadingAudioId === msg.id ? (
                            <>
                              <Loader2 size={14} className="spin" aria-hidden="true" />
                              <span>Synthesizing…</span>
                            </>
                          ) : playingMessageId === msg.id ? (
                            <>
                              <Square size={13} aria-hidden="true" />
                              <span>Stop audio</span>
                            </>
                          ) : (
                            <>
                              <Volume2 size={14} aria-hidden="true" />
                              <span>Listen</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </article>
                ))
              )}
              {sending && (
                <article className="chat-bubble model" aria-live="polite">
                  <span className="row-gap field-hint">
                    <Loader2 size={14} className="spin" aria-hidden="true" />
                    Thinking calmly…
                  </span>
                </article>
              )}
              <div ref={bottomRef} />
            </div>

            {error && <p className="callout callout-danger">{error}</p>}

            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
            >
              <textarea
                className="textarea"
                style={{ minHeight: 68 }}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={
                  transcribing
                    ? 'Transcribing your voice note…'
                    : 'Write a thought, or tap the microphone to speak…'
                }
                aria-label="Message Stillwater companion"
                disabled={sending || transcribing}
              />
              <div className="row-between">
                <button
                  type="button"
                  className={`btn btn-sm ${recording ? 'btn-danger' : 'btn-secondary'}`}
                  onClick={() => {
                    void toggleRecording();
                  }}
                  disabled={sending || transcribing}
                >
                  {recording ? (
                    <>
                      <span className="recording-dot" aria-hidden="true" />
                      <span>Stop &amp; transcribe</span>
                    </>
                  ) : transcribing ? (
                    <>
                      <Loader2 size={14} className="spin" aria-hidden="true" />
                      <span>Transcribing…</span>
                    </>
                  ) : (
                    <>
                      <Mic size={14} aria-hidden="true" />
                      <span>Speak</span>
                    </>
                  )}
                </button>

                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={!inputText.trim() || sending || transcribing}
                >
                  <Send size={14} aria-hidden="true" />
                  <span>{sending ? 'Sending…' : 'Send'}</span>
                </button>
              </div>
            </form>
          </section>

          <p className="field-hint" style={{ textAlign: 'center' }}>
            Self-help AI companion, not therapy or medical advice. In crisis, call/text{' '}
            <strong>988</strong> or SAMHSA <strong>1-800-662-4357</strong>.
          </p>
        </>
      )}
    </div>
  );
}
