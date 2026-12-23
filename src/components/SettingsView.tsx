'use client';

import { useRef, useState } from 'react';
import { Download, Lock, LogOut, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { authFetch } from '@/lib/firebase';
import type { BackupPayload, Framing } from '@/lib/types';
import { useRecovery } from './RecoveryProvider';
import { GeminiConfigFields, type GeminiDraftConfig } from './GeminiConfigFields';
import { UnlockCard } from './UnlockCard';

export function SettingsView() {
  const {
    state,
    userEmail,
    isVaultLocked,
    isBusy,
    signOutUser,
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
  const [exporting, setExporting] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      setVaultMessage('Passphrase lock removed. Reflections remain stored privately without extra encryption.');
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Unable to disable encryption.');
    }
  };

  const handleExportBackup = async () => {
    setBackupError('');
    setBackupMessage('');
    setExporting(true);
    try {
      const res = await authFetch('/api/export', { cache: 'no-store' });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          typeof errData?.error === 'string' ? errData.error : 'Could not export backup.'
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stillwater-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupMessage('Backup downloaded successfully.');
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Could not export backup.');
    } finally {
      setExporting(false);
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
        <h1 className="hero-heading">Settings &amp; Privacy Vault</h1>
        <p style={{ color: 'var(--ink-secondary)' }}>
          Everything in Stillwater is private to your account with zero analytics or third-party
          tracking.
        </p>
      </div>

      <section className="card row-between" aria-label="Signed-in account">
        <div className="stack-sm" style={{ gap: 2 }}>
          <h2 className="font-serif" style={{ fontSize: '1.35rem' }}>
            Private account
          </h2>
          <span className="field-hint">
            {userEmail ? `Signed in as ${userEmail}` : 'Signed in'}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            void signOutUser();
          }}
        >
          <LogOut size={14} aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </section>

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
            Your Gemini API key is stored privately in your account and masked in the interface.
            Unlocked step reflections and recent check-ins are sent to Gemini when you chat in
            Companion.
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
          Backup &amp; account data
        </h2>
        <div className="row-gap">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={exporting}
            onClick={() => {
              void handleExportBackup();
            }}
          >
            <Download size={15} aria-hidden="true" />
            <span>{exporting ? 'Exporting…' : 'Export JSON backup'}</span>
          </button>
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
              <span>Erase all account data</span>
            </button>
          ) : (
            <div className="callout callout-danger stack-sm">
              <strong>Erase every reflection, check-in, ritual, and step completion?</strong>
              <span style={{ fontSize: '0.9rem' }}>
                This permanently clears all data in your private Stillwater account and returns to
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
