'use client';

import { useState } from 'react';
import { ArrowLeft, ArrowRight, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { useRecovery } from './RecoveryProvider';
import { GeminiConfigFields, type GeminiDraftConfig } from './GeminiConfigFields';
import type { Framing } from '@/lib/types';

export function OnboardingFlow() {
  const { state, submitOnboarding, discoverAiModels, isBusy } = useRecovery();
  const [stage, setStage] = useState<1 | 2>(1);
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [sobrietyStartDate, setSobrietyStartDate] = useState('');
  const [framing, setFraming] = useState<Framing>('traditional');
  const [enableLock, setEnableLock] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [aiDraft, setAiDraft] = useState<GeminiDraftConfig>({
    apiKeyInput: '',
    chatModel: state.aiConfig.chatModel,
    ttsModel: state.aiConfig.ttsModel,
    ttsVoice: state.aiConfig.ttsVoice,
    autoPlayAudio: state.aiConfig.autoPlayAudio,
    availableChatModels: state.aiConfig.availableChatModels,
    availableTtsModels: state.aiConfig.availableTtsModels,
    modelsFetchedAt: state.aiConfig.modelsFetchedAt,
  });
  const [error, setError] = useState('');

  const step1 = state.steps[0];

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (enableLock) {
      if (passphrase.length < 6) {
        setError('Please choose a passphrase of at least 6 characters.');
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setError('Your passphrases do not match yet.');
        return;
      }
    }
    try {
      const trimmedKey = aiDraft.apiKeyInput.trim();
      await submitOnboarding({
        displayName: displayName.trim(),
        sobrietyStartDate: sobrietyStartDate || null,
        framing,
        theme: state.profile.theme,
        passphrase: enableLock ? passphrase : undefined,
        ai: {
          ...(trimmedKey ? { apiKey: trimmedKey } : {}),
          chatModel: aiDraft.chatModel,
          ttsModel: aiDraft.ttsModel,
          ttsVoice: aiDraft.ttsVoice,
          autoPlayAudio: aiDraft.autoPlayAudio,
          availableChatModels: aiDraft.availableChatModels,
          availableTtsModels: aiDraft.availableTtsModels,
          modelsFetchedAt: aiDraft.modelsFetchedAt,
        },
      });
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete setup.');
    }
  };

  return (
    <div className="onboarding-wrap fade-rise">
      <div className="onboarding-progress" aria-label={`Setup step ${stage} of 2`}>
        <div className="onboarding-bar active" />
        <div className={`onboarding-bar${stage === 2 ? ' active' : ''}`} />
      </div>

      {stage === 1 ? (
        <section className="sheet stack-lg">
          <div className="stack-sm">
            <span className="eyebrow">Welcome to Stillwater</span>
            <h1 className="onboarding-title">A quiet place to walk the twelve steps, one honest page at a time.</h1>
            <p style={{ color: 'var(--ink-secondary)', fontSize: '1.05rem', marginTop: 6 }}>
              No streaks that shame you. No feeds, accounts, or analytics. Just clear step summaries,
              gentle reflection prompts, and one practical action at a time—kept locally on your device.
            </p>
          </div>

          <div className="callout callout-amber stack-sm">
            <strong style={{ fontSize: '0.96rem' }}>Non-clinical disclaimer</strong>
            <p style={{ color: 'var(--ink-secondary)' }}>
              Stillwater is a self-help reflection tool modeled on the 12-Step recovery book. It is not
              medical advice, diagnosis, psychotherapy, or crisis care, and does not replace a doctor,
              licensed therapist, sponsor, or peer fellowship. If you are in immediate distress, please
              reach local emergency services or call/text <strong>988</strong> (US).
            </p>
          </div>

          <div className="callout callout-sage stack-sm">
            <div className="row-inline-icon" style={{ color: 'var(--accent)', fontWeight: 700, fontSize: '0.94rem' }}>
              <Sparkles size={17} aria-hidden="true" />
              <span>Optional Gemini AI &amp; voice companion</span>
            </div>
            <p style={{ color: 'var(--ink-secondary)', fontSize: '0.9rem' }}>
              On the next step you can upload or paste a Gemini API key, select your conversation
              model, and select a separate text-to-audio model &amp; voice so Stillwater can talk
              with you based on your past reflections—all saved on your local disk.
            </p>
            <div className="placeholder-strip" aria-label="API and model setup placeholders">
              <span>API key: <code>AIza...</code></span>
              <span>Chat: <code>{aiDraft.chatModel}</code></span>
              <span>Audio: <code>{aiDraft.ttsModel}</code></span>
            </div>
          </div>

          <div className="row-inline-icon" style={{ color: 'var(--accent)', fontSize: '0.92rem' }}>
            <ShieldCheck size={18} aria-hidden="true" />
            <span>Private by design: saved in local SQLite with optional AES-256 passphrase encryption.</span>
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={disclaimerAccepted}
              onChange={(e) => setDisclaimerAccepted(e.target.checked)}
            />
            <span>
              I understand that Stillwater is a self-help reflection tool and not medical or
              professional therapy.
            </span>
          </label>

          <div className="row-between">
            <span className="field-hint">Step 1 of 2</span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!disclaimerAccepted}
              onClick={() => setStage(2)}
            >
              <span>Continue</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </section>
      ) : (
        <form onSubmit={handleFinish} className="sheet stack-lg">
          <div className="stack-sm">
            <span className="eyebrow">Gentle Setup (all optional)</span>
            <h1 className="onboarding-title">Shape this space so it feels like yours.</h1>
          </div>

          <div className="stack-md">
            <label className="field">
              <span className="field-label">What may we call you? (optional)</span>
              <input
                type="text"
                className="input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="First name or alias"
                maxLength={80}
              />
            </label>

            <label className="field">
              <span className="field-label">Recovery start date (optional)</span>
              <input
                type="date"
                className="input"
                value={sobrietyStartDate}
                onChange={(e) => setSobrietyStartDate(e.target.value)}
              />
              <span className="field-hint">Used only to show a quiet day count on your Progress page.</span>
            </label>

            <div className="field">
              <span className="field-label">Step wording preference</span>
              <div className="segmented" role="radiogroup" aria-label="Step wording framing">
                <button
                  type="button"
                  role="radio"
                  aria-checked={framing === 'traditional'}
                  className={`segmented-btn${framing === 'traditional' ? ' active' : ''}`}
                  onClick={() => setFraming('traditional')}
                >
                  Traditional 12-Step
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={framing === 'secular'}
                  className={`segmented-btn${framing === 'secular' ? ' active' : ''}`}
                  onClick={() => setFraming('secular')}
                >
                  Inclusive / Secular
                </button>
              </div>
              {step1 && (
                <p
                  className="callout"
                  style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', marginTop: 4 }}
                >
                  “{framing === 'traditional' ? step1.titleTraditional : step1.titleSecular}”
                </p>
              )}
              <span className="field-hint">You can switch this anytime—even inside a single step.</span>
            </div>

            <div className="card stack-md" style={{ background: 'var(--paper-bg)', padding: 20 }}>
              <div className="stack-sm" style={{ gap: 2 }}>
                <span className="eyebrow">Gemini AI &amp; Text-to-Audio (optional)</span>
                <p className="field-hint">
                  Paste or upload your Gemini API key to load available models. Pick one model for
                  text conversation and a separate model &amp; voice for spoken audio replies. You
                  can also change these later under Privacy &amp; AI.
                </p>
              </div>
              <GeminiConfigFields
                draft={aiDraft}
                onChange={setAiDraft}
                hasSavedKey={state.aiConfig.hasApiKey}
                savedKeyMasked={state.aiConfig.apiKeyMasked}
                onDiscover={discoverAiModels}
                showSaveButton={false}
                compact
              />
            </div>

            <div className="stack-sm">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={enableLock}
                  onChange={(e) => setEnableLock(e.target.checked)}
                />
                <span className="stack-sm" style={{ gap: 2 }}>
                  <strong className="row-gap" style={{ gap: 6 }}>
                    <Lock size={15} aria-hidden="true" />
                    Encrypt reflections with a passphrase (optional)
                  </strong>
                  <span className="field-hint">
                    Encrypts journal answers &amp; check-ins in your browser (AES-256-GCM) before saving.
                    If forgotten, encrypted entries cannot be recovered.
                  </span>
                </span>
              </label>

              {enableLock && (
                <div className="callout stack-md">
                  <label className="field">
                    <span className="field-label">Choose a passphrase</span>
                    <input
                      type="password"
                      className="input"
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="At least 6 characters"
                      autoComplete="new-password"
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Confirm passphrase</span>
                    <input
                      type="password"
                      className="input"
                      value={confirmPassphrase}
                      onChange={(e) => setConfirmPassphrase(e.target.value)}
                      placeholder="Re-enter passphrase"
                      autoComplete="new-password"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          {error && <p className="callout callout-danger">{error}</p>}

          <div className="row-between">
            <button type="button" className="btn btn-ghost" onClick={() => setStage(1)}>
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back</span>
            </button>
            <button type="submit" className="btn btn-primary" disabled={isBusy}>
              <span>{isBusy ? 'Setting up…' : 'Begin my roadmap'}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
