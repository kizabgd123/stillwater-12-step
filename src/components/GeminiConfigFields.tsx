'use client';

import { useRef, useState } from 'react';
import { Check, KeyRound, RefreshCw, Sparkles, Trash2, Upload, Volume2 } from 'lucide-react';
import { authFetch } from '@/lib/firebase';
import {
  DEFAULT_CHAT_MODEL,
  DEFAULT_TTS_MODEL,
  DEFAULT_TTS_VOICE,
  GEMINI_VOICES,
  parseApiKeyInput,
  SUGGESTED_CHAT_MODELS,
  SUGGESTED_TTS_MODELS,
} from '@/lib/gemini-utils';
import type { AiModelOption } from '@/lib/types';

export interface GeminiDraftConfig {
  apiKeyInput: string;
  chatModel: string;
  ttsModel: string;
  ttsVoice: string;
  autoPlayAudio: boolean;
  availableChatModels: AiModelOption[];
  availableTtsModels: AiModelOption[];
  modelsFetchedAt: string | null;
}

function mergeModels(discovered: AiModelOption[], suggested: AiModelOption[], currentId: string): AiModelOption[] {
  const map = new Map<string, AiModelOption>();
  for (const m of discovered) map.set(m.id, m);
  for (const m of suggested) {
    if (!map.has(m.id)) map.set(m.id, m);
  }
  if (currentId && !map.has(currentId)) {
    map.set(currentId, {
      id: currentId,
      displayName: currentId,
      description: 'Custom model ID',
    });
  }
  return Array.from(map.values());
}

export function GeminiConfigFields({
  draft,
  onChange,
  hasSavedKey,
  savedKeyMasked,
  onDiscover,
  onSave,
  onRemoveKey,
  showSaveButton = true,
  compact = false,
  saveLabel = 'Save Gemini setup',
}: {
  draft: GeminiDraftConfig;
  onChange: (next: GeminiDraftConfig) => void;
  hasSavedKey: boolean;
  savedKeyMasked: string | null;
  onDiscover: (apiKey?: string) => Promise<{
    chatModels: AiModelOption[];
    ttsModels: AiModelOption[];
    modelsFetchedAt: string;
  }>;
  onSave?: () => Promise<void>;
  onRemoveKey?: () => Promise<void>;
  showSaveButton?: boolean;
  compact?: boolean;
  saveLabel?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [fileName, setFileName] = useState('');

  const chatOptions = mergeModels(
    draft.availableChatModels,
    SUGGESTED_CHAT_MODELS,
    draft.chatModel || DEFAULT_CHAT_MODEL
  );
  const ttsOptions = mergeModels(
    draft.availableTtsModels,
    SUGGESTED_TTS_MODELS,
    draft.ttsModel || DEFAULT_TTS_MODEL
  );

  const handleUploadKeyFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const content = await file.text();
      const extracted = parseApiKeyInput(content);
      if (!extracted) {
        setErrorMsg(
          'Could not find a Gemini API key in that file. Upload a .txt, .env (GEMINI_API_KEY=...), or .json file.'
        );
        return;
      }
      setFileName(file.name);
      onChange({ ...draft, apiKeyInput: extracted });
      setStatusMsg(`Loaded key from ${file.name}. Click "Load models" to discover available Gemini models.`);
    } catch {
      setErrorMsg('Could not read that key file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDiscover = async () => {
    setErrorMsg('');
    setStatusMsg('');
    const candidate = draft.apiKeyInput.trim();
    if (!candidate && !hasSavedKey) {
      setErrorMsg('Paste or upload a Gemini API key first.');
      return;
    }
    setDiscovering(true);
    try {
      const res = await onDiscover(candidate || undefined);
      const nextChat =
        res.chatModels.some((m) => m.id === draft.chatModel) || res.chatModels.length === 0
          ? draft.chatModel || DEFAULT_CHAT_MODEL
          : res.chatModels[0].id;
      const nextTts =
        res.ttsModels.some((m) => m.id === draft.ttsModel) || res.ttsModels.length === 0
          ? draft.ttsModel || DEFAULT_TTS_MODEL
          : res.ttsModels[0].id;
      onChange({
        ...draft,
        chatModel: nextChat,
        ttsModel: nextTts,
        availableChatModels: res.chatModels,
        availableTtsModels: res.ttsModels,
        modelsFetchedAt: res.modelsFetchedAt,
      });
      setStatusMsg(
        `Discovered ${res.chatModels.length} conversation model${res.chatModels.length === 1 ? '' : 's'} and ${res.ttsModels.length} text-to-audio model${res.ttsModels.length === 1 ? '' : 's'}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load models from Gemini.');
    } finally {
      setDiscovering(false);
    }
  };

  const handleSave = async () => {
    if (!onSave) return;
    setErrorMsg('');
    setStatusMsg('');
    setSaving(true);
    try {
      await onSave();
      setFileName('');
      setStatusMsg('Gemini API key and model selections saved to your private account.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save Gemini setup.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestVoice = async () => {
    if (!hasSavedKey && !draft.apiKeyInput.trim()) {
      setErrorMsg('Save a Gemini API key first to preview text-to-audio.');
      return;
    }
    setTestingVoice(true);
    setErrorMsg('');
    try {
      const res = await authFetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Hello. Take one slow breath. We can walk this step together.',
          voice: draft.ttsVoice || DEFAULT_TTS_VOICE,
          model: draft.ttsModel || DEFAULT_TTS_MODEL,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(typeof data?.error === 'string' ? data.error : 'Voice preview failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
      setStatusMsg(`Playing voice preview (${draft.ttsVoice || DEFAULT_TTS_VOICE}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to play voice preview.');
    } finally {
      setTestingVoice(false);
    }
  };

  return (
    <div className="stack-md">
      <div className="field">
        <div className="row-between">
          <label htmlFor={compact ? 'gemini-key-onboard' : 'gemini-key-settings'} className="field-label">
            Gemini API key
          </label>
          {hasSavedKey && savedKeyMasked && (
            <span className="pill pill-sage">
              <KeyRound size={12} aria-hidden="true" />
              Saved: {savedKeyMasked}
            </span>
          )}
        </div>

        <input
          id={compact ? 'gemini-key-onboard' : 'gemini-key-settings'}
          type="password"
          className="input"
          value={draft.apiKeyInput}
          onChange={(e) => onChange({ ...draft, apiKeyInput: e.target.value })}
          placeholder={
            hasSavedKey
              ? `Saved locally (${savedKeyMasked ?? '••••'}) — paste new key to replace`
              : 'AIza... (paste Gemini API key or upload key file)'
          }
          autoComplete="off"
        />

        <div className="row-gap">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} aria-hidden="true" />
            <span>{fileName ? `Replace key file (${fileName})` : 'Upload API key file'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.env,.json,text/plain,application/json"
            className="sr-only"
            aria-label="Upload Gemini API key file"
            onChange={(e) => {
              void handleUploadKeyFile(e);
            }}
          />

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              void handleDiscover();
            }}
            disabled={discovering}
          >
            <RefreshCw size={14} className={discovering ? 'spin' : undefined} aria-hidden="true" />
            <span>{discovering ? 'Loading models…' : 'Load models'}</span>
          </button>

          {hasSavedKey && onRemoveKey && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                void onRemoveKey();
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Remove key</span>
            </button>
          )}
        </div>

        <span className="field-hint">
          Supports raw <code>.txt</code>, <code>.env</code> (<code>GEMINI_API_KEY=...</code>), or <code>.json</code> files. Stored in your private account and masked in the UI.
        </span>
      </div>

      <div className={`model-grid${compact ? ' compact' : ''}`}>
        <div className="field">
          <label htmlFor={compact ? 'gemini-chat-model-onboard' : 'gemini-chat-model-settings'} className="field-label">
            Conversation model
          </label>
          <select
            id={compact ? 'gemini-chat-model-onboard' : 'gemini-chat-model-settings'}
            className="input"
            value={draft.chatModel || DEFAULT_CHAT_MODEL}
            onChange={(e) => onChange({ ...draft, chatModel: e.target.value })}
          >
            {chatOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName} ({m.id})
              </option>
            ))}
          </select>
          <input
            type="text"
            className="input input-sm"
            value={draft.chatModel}
            onChange={(e) => onChange({ ...draft, chatModel: e.target.value })}
            placeholder={`Custom model ID (e.g. ${DEFAULT_CHAT_MODEL})`}
            aria-label="Custom conversation model ID"
          />
        </div>

        <div className="field">
          <label htmlFor={compact ? 'gemini-tts-model-onboard' : 'gemini-tts-model-settings'} className="field-label">
            Text-to-audio model (TTS)
          </label>
          <select
            id={compact ? 'gemini-tts-model-onboard' : 'gemini-tts-model-settings'}
            className="input"
            value={draft.ttsModel || DEFAULT_TTS_MODEL}
            onChange={(e) => onChange({ ...draft, ttsModel: e.target.value })}
          >
            {ttsOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName} ({m.id})
              </option>
            ))}
          </select>
          <input
            type="text"
            className="input input-sm"
            value={draft.ttsModel}
            onChange={(e) => onChange({ ...draft, ttsModel: e.target.value })}
            placeholder={`Custom TTS model ID (e.g. ${DEFAULT_TTS_MODEL})`}
            aria-label="Custom text-to-audio model ID"
          />
        </div>
      </div>

      <div className={`model-grid${compact ? ' compact' : ''}`}>
        <div className="field">
          <label htmlFor={compact ? 'gemini-voice-onboard' : 'gemini-voice-settings'} className="field-label">
            Spoken voice
          </label>
          <select
            id={compact ? 'gemini-voice-onboard' : 'gemini-voice-settings'}
            className="input"
            value={draft.ttsVoice || DEFAULT_TTS_VOICE}
            onChange={(e) => onChange({ ...draft, ttsVoice: e.target.value })}
          >
            {GEMINI_VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id} — {v.tone}
              </option>
            ))}
          </select>
        </div>

        <div className="field" style={{ justifyContent: 'flex-end' }}>
          <label className="checkbox-row" style={{ padding: '10px 14px' }}>
            <input
              type="checkbox"
              checked={draft.autoPlayAudio}
              onChange={(e) => onChange({ ...draft, autoPlayAudio: e.target.checked })}
            />
            <span style={{ fontSize: '0.92rem' }}>Auto-play spoken replies</span>
          </label>
        </div>
      </div>

      {errorMsg && <p className="callout callout-danger">{errorMsg}</p>}
      {statusMsg && (
        <p className="callout callout-sage row-inline-icon">
          <Check size={16} aria-hidden="true" />
          <span>{statusMsg}</span>
        </p>
      )}

      <div className="row-gap">
        {showSaveButton && onSave && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={saving}
            onClick={() => {
              void handleSave();
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>{saving ? 'Saving…' : saveLabel}</span>
          </button>
        )}
        {!compact && hasSavedKey && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={testingVoice}
            onClick={() => {
              void handleTestVoice();
            }}
          >
            <Volume2 size={14} aria-hidden="true" />
            <span>{testingVoice ? 'Synthesizing…' : 'Preview voice'}</span>
          </button>
        )}
        {draft.modelsFetchedAt && (
          <span className="field-hint">
            Models refreshed {new Date(draft.modelsFetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        )}
      </div>
    </div>
  );
}
