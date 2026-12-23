'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  HeartHandshake,
  PhoneCall,
  ShieldCheck,
  Video,
  XCircle,
} from 'lucide-react';
import { isValidGoogleMeetUrl } from '@/lib/sos';
import type { SosVerificationStatus, SupportCallMethod } from '@/lib/types';

interface VerificationView {
  requesterName: string;
  contactName: string;
  relationship: string;
  callMethod: SupportCallMethod;
  verificationStatus: SosVerificationStatus;
  verifiedAt: string | null;
  verifiedBy: string | null;
  meetUrl: string;
}

function formatMethodLabel(method: SupportCallMethod): string {
  if (method === 'google_meet') return 'Google Meet call';
  if (method === 'google_voice') return 'Google Voice call';
  return 'Phone call';
}

function formatVerifiedDate(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function VerifySosClient({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [verification, setVerification] = useState<VerificationView | null>(null);

  const [verifierName, setVerifierName] = useState('');
  const [meetUrl, setMeetUrl] = useState('');
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch(`/api/support/verify/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(
            typeof data?.error === 'string'
              ? data.error
              : 'This verification link is invalid or has been replaced.'
          );
          setLoading(false);
          return;
        }
        const v = data.verification as VerificationView;
        setVerification(v);
        setVerifierName(v.contactName || '');
        setMeetUrl(v.meetUrl || '');
        setLoading(false);
      } catch {
        if (!active) return;
        setError('Unable to reach the server. Please try again in a moment.');
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  const handleDecision = async (action: 'accept' | 'decline') => {
    setSubmitError('');
    const trimmedMeet = meetUrl.trim();
    if (action === 'accept' && trimmedMeet.length > 0 && !isValidGoogleMeetUrl(trimmedMeet)) {
      setSubmitError('Enter a valid https://meet.google.com/... link, or leave it blank.');
      return;
    }

    setSubmitBusy(true);
    try {
      const res = await fetch(`/api/support/verify/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          verifierName: verifierName.trim(),
          meetUrl: action === 'accept' ? trimmedMeet : '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(
          typeof data?.error === 'string' ? data.error : 'Could not save your response.'
        );
        return;
      }
      setVerification(data.verification as VerificationView);
    } catch {
      setSubmitError('Network error. Please try again.');
    } finally {
      setSubmitBusy(false);
    }
  };

  return (
    <main className="sos-verify-page">
      <div className="sos-verify-shell stack-lg">
        <header className="row-gap" style={{ gap: 10 }}>
          <span className="brand-dot" aria-hidden="true" />
          <span className="font-serif" style={{ fontSize: '1.35rem', fontWeight: 500 }}>
            Stillwater
          </span>
        </header>

        <section className="card stack-md sos-verify-card">
          {loading ? (
            <div className="stack-sm">
              <span className="eyebrow">SOS Support Verification</span>
              <h1 className="font-serif" style={{ fontSize: '1.7rem' }}>
                Loading request…
              </h1>
              <p className="field-hint">Checking this private verification link.</p>
            </div>
          ) : error || !verification ? (
            <div className="stack-sm">
              <span className="eyebrow" style={{ color: 'var(--danger)' }}>
                Link Unavailable
              </span>
              <h1 className="font-serif" style={{ fontSize: '1.65rem' }}>
                We couldn&apos;t open this verification link
              </h1>
              <p className="field-hint" style={{ color: 'var(--ink-secondary)' }}>
                {error || 'This link may have expired or been replaced with a newer one.'}
              </p>
            </div>
          ) : verification.verificationStatus === 'verified' ? (
            <div className="stack-md">
              <div className="row-gap" style={{ gap: 10 }}>
                <CheckCircle2 size={28} color="var(--accent)" aria-hidden="true" />
                <div className="stack-sm" style={{ gap: 2 }}>
                  <span className="eyebrow" style={{ color: 'var(--accent)' }}>
                    Verified
                  </span>
                  <h1 className="font-serif" style={{ fontSize: '1.65rem', lineHeight: 1.15 }}>
                    You&apos;re confirmed as a trusted contact
                  </h1>
                </div>
              </div>

              <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                <strong>{verification.requesterName}</strong> can now see a green{' '}
                <strong>Verified</strong> badge beside <strong>{verification.contactName}</strong>{' '}
                and reach you via <strong>{formatMethodLabel(verification.callMethod)}</strong>.
              </p>

              {verification.meetUrl && (
                <div className="callout callout-sage stack-sm" style={{ gap: 4 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--accent)' }}>
                    Saved Google Meet room
                  </span>
                  <a
                    href={verification.meetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '0.88rem', wordBreak: 'break-all', color: 'var(--ink)' }}
                  >
                    {verification.meetUrl}
                  </a>
                </div>
              )}

              {verification.verifiedAt && (
                <p className="field-hint" style={{ fontSize: '0.82rem' }}>
                  Confirmed by {verification.verifiedBy || verification.contactName} ·{' '}
                  {formatVerifiedDate(verification.verifiedAt)}
                </p>
              )}
            </div>
          ) : verification.verificationStatus === 'declined' ? (
            <div className="stack-md">
              <div className="row-gap" style={{ gap: 10 }}>
                <XCircle size={26} color="var(--ink-subtle)" aria-hidden="true" />
                <div className="stack-sm" style={{ gap: 2 }}>
                  <span className="eyebrow">Declined</span>
                  <h1 className="font-serif" style={{ fontSize: '1.6rem', lineHeight: 1.15 }}>
                    You declined this SOS contact request
                  </h1>
                </div>
              </div>
              <p className="field-hint" style={{ color: 'var(--ink-secondary)' }}>
                No worries at all. <strong>{verification.requesterName}</strong> will see that this
                request was declined and no calls will be directed to you from here.
              </p>
              {verification.verifiedAt && (
                <p className="field-hint" style={{ fontSize: '0.82rem' }}>
                  Updated {formatVerifiedDate(verification.verifiedAt)}
                </p>
              )}
            </div>
          ) : (
            <div className="stack-md">
              <div className="row-gap" style={{ gap: 10, alignItems: 'flex-start' }}>
                <HeartHandshake size={26} color="var(--accent)" aria-hidden="true" />
                <div className="stack-sm" style={{ gap: 2 }}>
                  <span className="eyebrow">SOS Support Request</span>
                  <h1 className="font-serif" style={{ fontSize: '1.7rem', lineHeight: 1.15 }}>
                    {verification.requesterName} added you as a trusted support contact
                  </h1>
                </div>
              </div>

              <div className="callout stack-sm" style={{ gap: 6 }}>
                <div className="row-gap" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <span className="pill pill-amber">
                    {verification.relationship || 'Trusted contact'}
                  </span>
                  <span className="pill">
                    {verification.callMethod === 'google_meet' ? (
                      <Video size={13} aria-hidden="true" />
                    ) : (
                      <PhoneCall size={13} aria-hidden="true" />
                    )}
                    <span>{formatMethodLabel(verification.callMethod)}</span>
                  </span>
                </div>
                <p className="field-hint" style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  Listed as <strong>{verification.contactName}</strong>. Confirming only marks you
                  as verified inside their SOS toolkit—no account or sign-in is required.
                </p>
              </div>

              <div className="stack-sm">
                <label className="field">
                  <span className="field-label">Your name (optional)</span>
                  <input
                    type="text"
                    className="input"
                    value={verifierName}
                    onChange={(e) => setVerifierName(e.target.value)}
                    placeholder={verification.contactName}
                    maxLength={80}
                  />
                </label>

                {verification.callMethod === 'google_meet' && (
                  <label className="field">
                    <span className="field-label">Your personal Google Meet link (optional)</span>
                    <input
                      type="url"
                      className="input"
                      value={meetUrl}
                      onChange={(e) => setMeetUrl(e.target.value)}
                      placeholder="https://meet.google.com/abc-defg-hij"
                      maxLength={240}
                    />
                    <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                      If left blank, Stillwater opens a new instant Google Meet room when they tap
                      call.
                    </span>
                  </label>
                )}
              </div>

              {submitError && (
                <p className="callout callout-danger" style={{ fontSize: '0.86rem' }}>
                  {submitError}
                </p>
              )}

              <div className="sos-verify-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={submitBusy}
                  onClick={() => {
                    void handleDecision('accept');
                  }}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>{submitBusy ? 'Saving…' : 'Accept & verify'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitBusy}
                  onClick={() => {
                    void handleDecision('decline');
                  }}
                >
                  Decline
                </button>
              </div>

              <p className="field-hint row-inline-icon" style={{ fontSize: '0.78rem' }}>
                <ShieldCheck size={14} aria-hidden="true" />
                <span>You never have access to any private journal entries or step reflections.</span>
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
