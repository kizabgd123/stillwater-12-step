'use client';

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { useRecovery } from './RecoveryProvider';

export function UnlockCard({
  heading = 'Your reflections are locked',
  description = 'Enter your passphrase to decrypt your private journal entries in this browser tab. Your passphrase never leaves your device.',
  onUnlocked,
}: {
  heading?: string;
  description?: string;
  onUnlocked?: () => void;
}) {
  const { unlockVault } = useRecovery();
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const ok = await unlockVault(passphrase);
      if (!ok) {
        setError('That passphrase did not unlock your vault. Please try again.');
        return;
      }
      setPassphrase('');
      onUnlocked?.();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sheet stack-md fade-rise" style={{ maxWidth: 520, margin: '24px auto' }}>
      <div className="row-gap">
        <span className="pill pill-amber">
          <Lock size={13} aria-hidden="true" />
          Encrypted Vault
        </span>
      </div>
      <h2 className="font-serif" style={{ fontSize: '1.75rem' }}>
        {heading}
      </h2>
      <p style={{ color: 'var(--ink-secondary)' }}>{description}</p>
      <form onSubmit={handleSubmit} className="stack-md">
        <label className="field">
          <span className="field-label">Vault passphrase</span>
          <input
            type="password"
            className="input"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Enter your passphrase"
            autoComplete="current-password"
            required
          />
        </label>
        {error && <p className="callout callout-danger">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Unlocking…' : 'Unlock reflections'}
        </button>
      </form>
    </div>
  );
}
