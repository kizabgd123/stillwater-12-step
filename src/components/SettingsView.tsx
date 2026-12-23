'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Lock, RefreshCw, Send, ShieldCheck, Trash2, Upload } from 'lucide-react';
import type { BackupPayload, Framing, MessagingConfigPublic } from '@/lib/types';
import { useRecovery } from './RecoveryProvider';
import { GeminiConfigFields, type GeminiDraftConfig } from './GeminiConfigFields';
import { UnlockCard } from './UnlockCard';

export function SettingsView() {
  const {
    state,
    isVaultLocked,
    isBusy,
    patchProfile,
    saveAiConfig,
    removeAiApiKey,
    discoverAiModels,
    enableEncryption,
    changePassphrase,
    disableEncryption,
    lockVault,
    importBackupFile,
    eraseAllData,
  } = useRecovery();

  const [displayName, setDisplayName] = useState(state.profile.displayName);
  const [sobrietyStartDate, setSobrietyStartDate] = useState(
    state.profile.sobrietyStartDate ?? ''
  );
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
  const [profileMessage, setProfileMessage] = useState('');
  const [vaultPass, setVaultPass] = useState('');
  const [vaultConfirm, setVaultConfirm] = useState('');
  const [vaultMessage, setVaultMessage] = useState('');
  const [vaultError, setVaultError] = useState('');
  const [backupMessage, setBackupMessage] = useState('');
  const [backupError, setBackupError] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Messaging & level locking state
  const [msgCfg, setMsgCfg] = useState<MessagingConfigPublic | null>(null);
  const [tgTokenInput, setTgTokenInput] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassInput, setSmtpPassInput] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('');
  const [verificationEnabled, setVerificationEnabled] = useState(false);
  const [minScoreForSubmit, setMinScoreForSubmit] = useState(0);
  const [graceMinutes, setGraceMinutes] = useState(120);
  const [riskAlertsEnabled, setRiskAlertsEnabled] = useState(true);
  const [msgNotice, setMsgNotice] = useState('');
  const [msgError, setMsgError] = useState('');
  const [msgBusy, setMsgBusy] = useState(false);

  useEffect(() => {
    fetch('/api/messaging/config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { messagingConfig?: MessagingConfigPublic } | null) => {
        if (!data?.messagingConfig) return;
        const c = data.messagingConfig;
        setMsgCfg(c);
        setSmtpHost(c.smtpHost);
        setSmtpPort(c.smtpPort);
        setSmtpSecure(c.smtpSecure);
        setSmtpUser(c.smtpUser);
        setSmtpFrom(c.smtpFrom);
        setVerificationEnabled(c.verificationEnabled);
        setMinScoreForSubmit(c.minScoreForSubmit);
        setGraceMinutes(c.graceMinutes);
        setRiskAlertsEnabled(c.riskAlertsEnabled);
      })
      .catch(() => undefined);
  }, []);

  const handleSaveMessaging = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsgBusy(true);
    setMsgError('');
    setMsgNotice('');
    try {
      const res = await fetch('/api/messaging/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(tgTokenInput.trim() ? { telegramBotToken: tgTokenInput.trim(), telegramEnabled: true } : {}),
          smtpHost: smtpHost.trim(),
          smtpPort,
          smtpSecure,
          smtpUser: smtpUser.trim(),
          ...(smtpPassInput.trim() ? { smtpPass: smtpPassInput.trim(), emailEnabled: true } : {}),
          smtpFrom: smtpFrom.trim(),
          verificationEnabled,
          minScoreForSubmit,
          graceMinutes,
          riskAlertsEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsgError(data.error || 'Could not save messaging settings.');
        return;
      }
      setMsgCfg(data.messagingConfig);
      setTgTokenInput('');
      setSmtpPassInput('');
      setMsgNotice(
        data.messagingConfig.telegramBotUsername
          ? `Saved! Connected Telegram bot: @${data.messagingConfig.telegramBotUsername}`
          : 'Messaging & locking rules saved locally.'
      );
    } finally {
      setMsgBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage('');
    await patchProfile({
      displayName: displayName.trim(),
      sobrietyStartDate: sobrietyStartDate || null,
    });
    setProfileMessage('Preferences saved locally.');
  };

  const handleFraming = (framing: Framing) => {
    void patchProfile({ framing });
  };

  const handleEnableOrChangeVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError('');
    setVaultMessage('');
    if (vaultPass.length < 6) {
      setVaultError('Passphrase must be at least 6 characters.');
      return;
    }
    if (vaultPass !== vaultConfirm) {
      setVaultError('Passphrases do not match.');
      return;
    }
    try {
      if (state.vault.enabled) {
        await changePassphrase(vaultPass);
        setVaultMessage('Passphrase updated and all reflections re-encrypted.');
      } else {
        await enableEncryption(vaultPass);
        setVaultMessage('Encryption enabled. Reflections are now encrypted with AES-256-GCM.');
      }
      setVaultPass('');
      setVaultConfirm('');
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Unable to update encryption.');
    }
  };

  const handleDisableVault = async () => {
    setVaultError('');
    setVaultMessage('');
    try {
      await disableEncryption();
      setVaultMessage('Passphrase lock removed. Reflections remain stored locally without encryption.');
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Unable to disable encryption.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupError('');
    setBackupMessage('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      await importBackupFile(parsed);
      setBackupMessage('Backup restored successfully.');
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Could not import backup file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleErase = async () => {
    await eraseAllData();
    setConfirmErase(false);
  };

  return (
    <div className="main-narrow stack-lg fade-rise">
      <div className="stack-sm">
        <span className="eyebrow">Privacy &amp; Preferences</span>
        <h1 className="hero-heading">Settings &amp; Local Vault</h1>
        <p style={{ color: 'var(--ink-secondary)' }}>
          Everything in Stillwater stays on this device with zero analytics or third-party tracking.
        </p>
      </div>

      <section className="card stack-md">
        <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
          Personal preferences
        </h2>
        <form onSubmit={handleSaveProfile} className="stack-md">
          <label className="field">
            <span className="field-label">Preferred name or alias</span>
            <input
              type="text"
              className="input"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Optional"
              maxLength={80}
            />
          </label>
          <label className="field" style={{ maxWidth: 240 }}>
            <span className="field-label">Recovery start date</span>
            <input
              type="date"
              className="input"
              value={sobrietyStartDate}
              onChange={(e) => setSobrietyStartDate(e.target.value)}
            />
          </label>
          <div className="row-between">
            <span className="save-status saved">{profileMessage}</span>
            <button type="submit" className="btn btn-secondary btn-sm">
              Save details
            </button>
          </div>
        </form>

        <div className="row-between" style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div className="stack-sm" style={{ gap: 2 }}>
            <strong>Step wording framing</strong>
            <span className="field-hint">Switch between traditional and inclusive phrasing.</span>
          </div>
          <div className="segmented" role="radiogroup" aria-label="Default wording framing">
            <button
              type="button"
              role="radio"
              aria-checked={state.profile.framing === 'traditional'}
              className={`segmented-btn${state.profile.framing === 'traditional' ? ' active' : ''}`}
              onClick={() => handleFraming('traditional')}
            >
              Traditional
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={state.profile.framing === 'secular'}
              className={`segmented-btn${state.profile.framing === 'secular' ? ' active' : ''}`}
              onClick={() => handleFraming('secular')}
            >
              Inclusive
            </button>
          </div>
        </div>

        <div className="row-between" style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div className="stack-sm" style={{ gap: 2 }}>
            <strong>Appearance</strong>
            <span className="field-hint">Calm daylight paper or quiet dusk mode.</span>
          </div>
          <div className="segmented" role="radiogroup" aria-label="Appearance theme">
            <button
              type="button"
              role="radio"
              aria-checked={state.profile.theme === 'light'}
              className={`segmented-btn${state.profile.theme === 'light' ? ' active' : ''}`}
              onClick={() => {
                void patchProfile({ theme: 'light' });
              }}
            >
              Morning Paper
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={state.profile.theme === 'dark'}
              className={`segmented-btn${state.profile.theme === 'dark' ? ' active' : ''}`}
              onClick={() => {
                void patchProfile({ theme: 'dark' });
              }}
            >
              Calm Dusk
            </button>
          </div>
        </div>
      </section>

      <section className="card stack-md" aria-label="Gemini AI and text-to-audio setup">
        <div className="stack-sm" style={{ gap: 2 }}>
          <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
            Gemini AI &amp; Text-to-Audio
          </h2>
          <p className="field-hint">
            Your Gemini API key is stored directly in the local SQLite database on this disk and
            masked in the interface. Unlocked step reflections and recent check-ins are sent to
            Gemini automatically when you chat in Companion.
          </p>
        </div>

        <GeminiConfigFields
          draft={aiDraft}
          onChange={setAiDraft}
          hasSavedKey={state.aiConfig.hasApiKey}
          savedKeyMasked={state.aiConfig.apiKeyMasked}
          onDiscover={discoverAiModels}
          onSave={async () => {
            const trimmedKey = aiDraft.apiKeyInput.trim();
            const saved = await saveAiConfig({
              ...(trimmedKey ? { apiKey: trimmedKey } : {}),
              chatModel: aiDraft.chatModel,
              ttsModel: aiDraft.ttsModel,
              ttsVoice: aiDraft.ttsVoice,
              autoPlayAudio: aiDraft.autoPlayAudio,
              availableChatModels: aiDraft.availableChatModels,
              availableTtsModels: aiDraft.availableTtsModels,
              modelsFetchedAt: aiDraft.modelsFetchedAt,
            });
            setAiDraft({
              apiKeyInput: '',
              chatModel: saved.chatModel,
              ttsModel: saved.ttsModel,
              ttsVoice: saved.ttsVoice,
              autoPlayAudio: saved.autoPlayAudio,
              availableChatModels: saved.availableChatModels,
              availableTtsModels: saved.availableTtsModels,
              modelsFetchedAt: saved.modelsFetchedAt,
            });
          }}
          onRemoveKey={async () => {
            const saved = await removeAiApiKey();
            setAiDraft((prev) => ({
              ...prev,
              apiKeyInput: '',
              availableChatModels: saved.availableChatModels,
              availableTtsModels: saved.availableTtsModels,
              modelsFetchedAt: saved.modelsFetchedAt,
            }));
          }}
        />
      </section>

      <section className="card stack-md" aria-label="Telegram, Email and level locking settings">
        <div className="stack-sm" style={{ gap: 2 }}>
          <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
            Therapist Messaging &amp; Level Locking
          </h2>
          <p className="field-hint">
            Configure your Telegram bot (long-polling, zero Meta review) and optional SMTP Email
            for weekly digests. Tokens and passwords are stored locally in SQLite and always masked.
          </p>
        </div>

        <form onSubmit={handleSaveMessaging} className="stack-md">
          <div className="field">
            <span className="field-label">
              Telegram Bot Token {msgCfg?.hasTelegramToken ? `(Saved: ${msgCfg.telegramTokenMasked}${msgCfg.telegramBotUsername ? ` · @${msgCfg.telegramBotUsername}` : ''})` : ''}
            </span>
            <input
              type="password"
              className="input"
              value={tgTokenInput}
              onChange={(e) => setTgTokenInput(e.target.value)}
              placeholder={msgCfg?.hasTelegramToken ? 'Leave blank to keep saved token' : 'Paste token from @BotFather'}
              autoComplete="off"
            />
          </div>

          <div className="model-grid">
            <label className="field">
              <span className="field-label">SMTP Host (optional)</span>
              <input type="text" className="input" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.gmail.com" />
            </label>
            <label className="field">
              <span className="field-label">SMTP Port</span>
              <input type="number" className="input" value={smtpPort} onChange={(e) => setSmtpPort(Number(e.target.value) || 587)} />
            </label>
          </div>

          <div className="model-grid">
            <label className="field">
              <span className="field-label">SMTP User</span>
              <input type="text" className="input" value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} placeholder="you@example.com" />
            </label>
            <label className="field">
              <span className="field-label">SMTP Password {msgCfg?.hasSmtpPass ? `(Saved: ${msgCfg.smtpPassMasked})` : ''}</span>
              <input
                type="password"
                className="input"
                value={smtpPassInput}
                onChange={(e) => setSmtpPassInput(e.target.value)}
                placeholder="App password"
                autoComplete="off"
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">From email</span>
            <input type="email" className="input" value={smtpFrom} onChange={(e) => setSmtpFrom(e.target.value)} placeholder="you@example.com" />
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={verificationEnabled}
              onChange={(e) => setVerificationEnabled(e.target.checked)}
            />
            <span>Require AI readiness + therapist/sponsor verification to unlock next step</span>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={riskAlertsEnabled}
              onChange={(e) => setRiskAlertsEnabled(e.target.checked)}
            />
            <span>Allow discrete risk/silence alerts after grace countdown (never includes journal text)</span>
          </label>

          <div className="model-grid">
            <label className="field">
              <span className="field-label">Min weekly Rhythm Score to submit (0–100)</span>
              <input
                type="number"
                min={0}
                max={100}
                className="input"
                value={minScoreForSubmit}
                onChange={(e) => setMinScoreForSubmit(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              />
            </label>
            <label className="field">
              <span className="field-label">Risk alert grace countdown (minutes)</span>
              <input
                type="number"
                min={0}
                max={1440}
                className="input"
                value={graceMinutes}
                onChange={(e) => setGraceMinutes(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))}
              />
            </label>
          </div>

          {msgError && <p className="callout callout-danger">{msgError}</p>}
          {msgNotice && <p className="callout callout-sage">{msgNotice}</p>}

          <div className="row-gap">
            <button type="submit" className="btn btn-primary btn-sm" disabled={msgBusy}>
              <Send size={14} aria-hidden="true" />
              <span>{msgBusy ? 'Saving…' : 'Save & verify messaging'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={msgBusy || !msgCfg?.hasTelegramToken}
              onClick={() => {
                setMsgError('');
                setMsgNotice('');
                void fetch('/api/messaging/poll', { method: 'POST' })
                  .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
                  .then(({ ok, d }) => {
                    if (!ok) setMsgError(d.error || 'Polling failed.');
                    else setMsgNotice(`Polled Telegram: ${d.telegram.fetched} update(s) processed.`);
                  });
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Sync Telegram updates</span>
            </button>
          </div>
        </form>
      </section>

      <section className="card stack-md" aria-label="Encryption vault">
        <div className="row-between">
          <div className="stack-sm" style={{ gap: 2 }}>
            <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
              Passphrase encryption (optional)
            </h2>
            <span className="field-hint">
              Client-side AES-256-GCM via Web Crypto. Your passphrase never leaves your browser.
            </span>
          </div>
          <span className={`pill${state.vault.enabled ? (isVaultLocked ? ' pill-amber' : ' pill-sage') : ''}`}>
            {state.vault.enabled ? (isVaultLocked ? 'Locked' : 'Encrypted') : 'Not enabled'}
          </span>
        </div>

        {isVaultLocked ? (
          <UnlockCard
            heading="Unlock vault to manage encryption"
            description="Enter your current passphrase to view reflections, change your passphrase, or disable encryption."
          />
        ) : (
          <form onSubmit={handleEnableOrChangeVault} className="stack-md">
            <label className="field">
              <span className="field-label">
                {state.vault.enabled ? 'New passphrase' : 'Create passphrase'}
              </span>
              <input
                type="password"
                className="input"
                value={vaultPass}
                onChange={(e) => setVaultPass(e.target.value)}
                placeholder="At least 6 characters"
                autoComplete="new-password"
              />
            </label>
            <label className="field">
              <span className="field-label">Confirm passphrase</span>
              <input
                type="password"
                className="input"
                value={vaultConfirm}
                onChange={(e) => setVaultConfirm(e.target.value)}
                placeholder="Re-enter passphrase"
                autoComplete="new-password"
              />
            </label>

            {vaultError && <p className="callout callout-danger">{vaultError}</p>}
            {vaultMessage && <p className="callout callout-sage">{vaultMessage}</p>}

            <div className="row-gap">
              <button type="submit" className="btn btn-primary btn-sm" disabled={isBusy}>
                <Lock size={14} aria-hidden="true" />
                <span>{state.vault.enabled ? 'Update passphrase' : 'Enable encryption'}</span>
              </button>
              {state.vault.enabled && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={lockVault}
                    disabled={isBusy}
                  >
                    Lock now
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      void handleDisableVault();
                    }}
                    disabled={isBusy}
                  >
                    Disable encryption
                  </button>
                </>
              )}
            </div>
          </form>
        )}
      </section>

      <section className="card stack-md" aria-label="Backup and reset">
        <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
          Backup &amp; local data
        </h2>
        <div className="row-gap">
          <a href="/api/export" className="btn btn-secondary btn-sm" download>
            <Download size={15} aria-hidden="true" />
            <span>Export JSON backup</span>
          </a>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={isBusy}
          >
            <Upload size={15} aria-hidden="true" />
            <span>Restore backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              void handleImportFile(e);
            }}
          />
        </div>
        {backupError && <p className="callout callout-danger">{backupError}</p>}
        {backupMessage && <p className="callout callout-sage">{backupMessage}</p>}

        <div style={{ paddingTop: 16, borderTop: '1px solid var(--border)' }} className="stack-sm">
          {!confirmErase ? (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              style={{ width: 'fit-content' }}
              onClick={() => setConfirmErase(true)}
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>Erase all local data</span>
            </button>
          ) : (
            <div className="callout callout-danger stack-sm">
              <strong>Erase every reflection, check-in, and step completion?</strong>
              <span style={{ fontSize: '0.9rem' }}>
                This permanently clears your local SQLite database on this machine and returns to
                onboarding.
              </span>
              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={isBusy}
                  onClick={() => {
                    void handleErase();
                  }}
                >
                  Confirm erase
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmErase(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="callout stack-sm" aria-label="Non-clinical disclaimer and support">
        <div className="row-gap" style={{ color: 'var(--accent)' }}>
          <ShieldCheck size={17} aria-hidden="true" />
          <strong>Support &amp; non-clinical notice</strong>
        </div>
        <p>
          Stillwater is a private self-help companion inspired by the 12-Step recovery methodology.
          It is not medical treatment, diagnosis, or therapy. If you need immediate human support:
          call or text <strong>988</strong> (US Suicide &amp; Crisis Lifeline), or contact SAMHSA
          at <strong>1-800-662-4357</strong> (free, confidential, 24/7).
        </p>
      </section>
    </div>
  );
}
