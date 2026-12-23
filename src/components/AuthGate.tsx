'use client';

import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '@/lib/firebase';

export function AuthGate({
  mode,
  errorMessage,
  onRetry,
}: {
  mode: 'loading' | 'signed_out' | 'error';
  errorMessage?: string;
  onRetry?: () => void;
}) {
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState('');

  const handleSignIn = async () => {
    setSigningIn(true);
    setSignInError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        setSignInError('Sign-in was cancelled. Try again whenever you are ready.');
      } else {
        setSignInError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  if (mode === 'loading') {
    return (
      <div className="auth-gate-screen" role="status" aria-live="polite">
        <div className="auth-loading-mark">
          <span className="brand-dot" aria-hidden="true" />
          <span className="font-serif" style={{ fontSize: '1.5rem' }}>
            Stillwater
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-gate-screen fade-rise">
      <div className="sheet auth-gate-card stack-lg">
        <div className="stack-sm">
          <div className="brand-mark">
            <span className="brand-dot" aria-hidden="true" />
            <span>Stillwater</span>
          </div>
          <h1 className="hero-heading" style={{ marginTop: 8 }}>
            {mode === 'error'
              ? 'We couldn’t open your journal'
              : 'A quiet, private space for steady recovery.'}
          </h1>
          <p style={{ color: 'var(--ink-secondary)' }}>
            {mode === 'error'
              ? errorMessage || 'Something interrupted loading your account. Please try again.'
              : 'Walk through the 12 steps at your own pace, keep morning reflections and daily check-ins, and track quiet rituals inside your own private account.'}
          </p>
        </div>

        <div className="callout callout-sage row-inline-icon">
          <ShieldCheck size={18} color="var(--accent)" aria-hidden="true" />
          <span>
            Each account is strictly private. You can also add optional passphrase-based AES-256
            encryption so only you can read your journal text.
          </span>
        </div>

        {signInError && <p className="callout callout-danger">{signInError}</p>}

        {mode === 'error' && onRetry ? (
          <div className="row-gap">
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              Try again
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-full"
            disabled={signingIn}
            onClick={() => {
              void handleSignIn();
            }}
          >
            {signingIn ? 'Opening Google sign-in…' : 'Continue with Google'}
          </button>
        )}

        <p className="field-hint" style={{ textAlign: 'center' }}>
          Self-help companion inspired by the 12-Step model — not medical advice or therapy. In
          crisis, call or text <strong>988</strong> or SAMHSA <strong>1-800-662-4357</strong>.
        </p>
      </div>
    </div>
  );
}
