'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  HeartHandshake,
  Mail,
  MapPin,
  MessageSquare,
  PhoneCall,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  Video,
  Wind,
  X,
  XCircle,
} from 'lucide-react';
import {
  authFetch,
  clearCachedGmailAccessToken,
  ensureGmailAccessToken,
} from '@/lib/firebase';
import {
  buildPrimaryCallAction,
  buildSmsHref,
  buildVerificationMailtoHref,
  buildVerificationSmsHref,
  CRISIS_LINES,
  HALT_CHECK_ITEMS,
  isValidGoogleMeetUrl,
  STARTER_COPING_CARDS,
} from '@/lib/sos';
import type { SupportCallMethod, SupportContact } from '@/lib/types';
import { useRecovery } from './RecoveryProvider';

const CALL_METHODS: Array<{ id: SupportCallMethod; label: string }> = [
  { id: 'google_meet', label: 'Google Meet' },
  { id: 'google_voice', label: 'Google Voice' },
  { id: 'phone', label: 'Phone' },
];

const emptySubscribe = () => () => {};

function useAppOrigin(): string {
  return useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => ''
  );
}

function formatMethodShort(method: SupportCallMethod): string {
  if (method === 'google_meet') return 'Google Meet';
  if (method === 'google_voice') return 'Google Voice';
  return 'Phone';
}

export function SosDrawer({
  onClose,
  onOpenBreathing,
}: {
  onClose: () => void;
  onOpenBreathing: () => void;
}) {
  const {
    state,
    refreshState,
    addSupportContact,
    updateSupportContact,
    resetContactVerification,
    deleteSupportContact,
    addCopingStrategy,
    deleteCopingStrategy,
  } = useRecovery();

  const origin = useAppOrigin();
  const contacts = state.supportContacts;
  const copingCards = state.copingStrategies;
  const primaryContact = contacts.find((c) => c.isPrimary) ?? contacts[0] ?? null;

  const [haltSelected, setHaltSelected] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyErrorId, setCopyErrorId] = useState<string | null>(null);
  const [resetBusyId, setResetBusyId] = useState<string | null>(null);

  // Direct Gmail sending state (with explicit confirmation before sending)
  const [pendingSend, setPendingSend] = useState<{
    contact: SupportContact;
    mode: 'sos_alert' | 'verification';
  } | null>(null);
  const [sendNote, setSendNote] = useState('');
  const [sendBusy, setSendBusy] = useState(false);
  const [sendNotice, setSendNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Add contact form (auto-open when no contacts exist yet)
  const [showAddContact, setShowAddContact] = useState<boolean | null>(null);
  const isAddFormOpen = showAddContact ?? contacts.length === 0;
  const [contactName, setContactName] = useState('');
  const [contactRel, setContactRel] = useState('');
  const [contactMethod, setContactMethod] = useState<SupportCallMethod>('google_meet');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactMeetUrl, setContactMeetUrl] = useState('');
  const [contactNote, setContactNote] = useState('');
  const [contactPrimary, setContactPrimary] = useState(contacts.length === 0);
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState('');

  // Add coping card form
  const [showAddCoping, setShowAddCoping] = useState(false);
  const [copingTitle, setCopingTitle] = useState('');
  const [copingDetail, setCopingDetail] = useState('');
  const [copingBusy, setCopingBusy] = useState(false);
  const [copingError, setCopingError] = useState('');

  useEffect(() => {
    void refreshState().catch(() => {
      // Keep current cached state if transient refresh fails
    });
  }, [refreshState]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const toggleHalt = (key: string) => {
    setHaltSelected((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const getVerifyUrl = (token: string) => {
    const base = origin || (typeof window !== 'undefined' ? window.location.origin : '');
    return `${base}/verify-sos/${token}`;
  };

  const handleCopyVerifyLink = async (id: string, token: string) => {
    setCopyErrorId(null);
    const url = getVerifyUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2200);
    } catch {
      setCopyErrorId(id);
    }
  };

  const handleResetVerification = async (id: string) => {
    setResetBusyId(id);
    try {
      await resetContactVerification(id);
    } finally {
      setResetBusyId((prev) => (prev === id ? null : prev));
    }
  };

  const openDirectSendConfirm = (
    contact: SupportContact,
    mode: 'sos_alert' | 'verification'
  ) => {
    setSendNotice(null);
    setSendNote('');
    setPendingSend({ contact, mode });
  };

  const executeDirectSend = async () => {
    if (!pendingSend) return;
    const { contact, mode } = pendingSend;
    setSendBusy(true);
    setSendNotice(null);

    const postWithToken = async (gmailToken: string) =>
      authFetch('/api/support/send-email', {
        method: 'POST',
        headers: {
          'X-Gmail-Access-Token': gmailToken,
        },
        body: JSON.stringify({
          contactId: contact.id,
          mode,
          note: mode === 'sos_alert' ? sendNote.trim() : undefined,
          origin: origin || (typeof window !== 'undefined' ? window.location.origin : ''),
        }),
      });

    try {
      let gmailToken = await ensureGmailAccessToken(false);
      let res = await postWithToken(gmailToken);
      let data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        to?: string;
      };

      if (res.status === 401 && data.code === 'GMAIL_AUTH_REQUIRED') {
        clearCachedGmailAccessToken();
        gmailToken = await ensureGmailAccessToken(true);
        res = await postWithToken(gmailToken);
        data = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          to?: string;
        };
      }

      if (!res.ok) {
        setSendNotice({
          kind: 'error',
          text: data.error || 'Could not send email via Gmail. Please try again.',
        });
        return;
      }

      setPendingSend(null);
      setSendNote('');
      setSendNotice({
        kind: 'success',
        text:
          mode === 'sos_alert'
            ? `SOS alert sent directly to ${contact.name} (${data.to || contact.email}).`
            : `Verification link sent directly to ${contact.name} (${data.to || contact.email}).`,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gmail permission was cancelled or blocked. Please allow pop-ups and try again.';
      setSendNotice({ kind: 'error', text: msg });
    } finally {
      setSendBusy(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError('');
    const trimmedName = contactName.trim();
    const trimmedEmail = contactEmail.trim();
    const trimmedPhone = contactPhone.trim();
    const trimmedMeet = contactMeetUrl.trim();

    if (!trimmedName) {
      setContactError('Enter a name for your support contact.');
      return;
    }
    if ((contactMethod === 'phone' || contactMethod === 'google_voice') && trimmedPhone.length < 3) {
      setContactError('Enter a phone number for phone or Google Voice calls.');
      return;
    }
    if (trimmedMeet.length > 0 && !isValidGoogleMeetUrl(trimmedMeet)) {
      setContactError('Enter a valid https://meet.google.com/... link, or leave it blank.');
      return;
    }

    setContactBusy(true);
    try {
      const saved = await addSupportContact({
        name: trimmedName,
        relationship: contactRel.trim(),
        phone: trimmedPhone,
        email: trimmedEmail,
        callMethod: contactMethod,
        meetUrl: contactMethod === 'google_meet' ? trimmedMeet : '',
        note: contactNote.trim(),
        isPrimary: contactPrimary || contacts.length === 0,
      });
      setContactName('');
      setContactRel('');
      setContactMethod('google_meet');
      setContactEmail('');
      setContactPhone('');
      setContactMeetUrl('');
      setContactNote('');
      setContactPrimary(false);
      setShowAddContact(false);
      if (saved.email) {
        setSendNotice({
          kind: 'success',
          text: `${saved.name} saved! Tap "Send verify email" to notify them directly via Gmail.`,
        });
      }
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'Could not save contact.');
    } finally {
      setContactBusy(false);
    }
  };

  const handleAddCoping = async (e: React.FormEvent) => {
    e.preventDefault();
    setCopingError('');
    if (!copingTitle.trim()) {
      setCopingError('Enter a short action title.');
      return;
    }
    setCopingBusy(true);
    try {
      await addCopingStrategy({
        title: copingTitle.trim(),
        detail: copingDetail.trim(),
      });
      setCopingTitle('');
      setCopingDetail('');
      setShowAddCoping(false);
    } catch (err) {
      setCopingError(err instanceof Error ? err.message : 'Could not save coping card.');
    } finally {
      setCopingBusy(false);
    }
  };

  const primaryAction = primaryContact ? buildPrimaryCallAction(primaryContact) : null;
  const primarySms = primaryContact ? buildSmsHref(primaryContact.phone) : null;
  const requesterName = state.profile.displayName || '';

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-drawer-title"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <aside className="sos-drawer stack-lg">
        <header className="sos-drawer-header">
          <div className="stack-sm" style={{ gap: 2 }}>
            <span className="eyebrow" style={{ color: 'var(--danger)' }}>
              SOS Coping Toolkit
            </span>
            <h2 id="sos-drawer-title" className="font-serif" style={{ fontSize: '1.6rem', lineHeight: 1.15 }}>
              Support is one tap away
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close SOS support panel"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        {/* Primary Red One-Tap Call Action */}
        <section className="sos-call-hero stack-sm" aria-label="Call support immediately">
          {primaryContact && primaryAction ? (
            <>
              <div className="stack-sm" style={{ gap: 2 }}>
                <div className="row-gap" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--danger)' }}>
                    Your primary support contact
                  </span>
                  {primaryContact.verificationStatus === 'verified' ? (
                    <span className="pill pill-sage" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                      <CheckCircle2 size={11} aria-hidden="true" />
                      <span>Verified</span>
                    </span>
                  ) : primaryContact.verificationStatus === 'declined' ? (
                    <span className="pill" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                      <XCircle size={11} aria-hidden="true" />
                      <span>Declined</span>
                    </span>
                  ) : (
                    <span className="pill pill-amber" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                      <Clock size={11} aria-hidden="true" />
                      <span>Awaiting verification</span>
                    </span>
                  )}
                </div>
                <strong style={{ fontSize: '1.08rem' }}>
                  {primaryContact.name}
                  {primaryContact.relationship ? ` · ${primaryContact.relationship}` : ''}
                </strong>
                {primaryContact.note && (
                  <span className="field-hint" style={{ fontSize: '0.82rem' }}>
                    {primaryContact.note}
                  </span>
                )}
              </div>

              <div className="sos-primary-actions">
                {primaryContact.email ? (
                  <button
                    type="button"
                    className="btn sos-call-btn"
                    onClick={() => openDirectSendConfirm(primaryContact, 'sos_alert')}
                  >
                    <Send size={17} aria-hidden="true" />
                    <span>Send SOS Alert</span>
                  </button>
                ) : (
                  <a
                    href={primaryAction.href}
                    target={primaryAction.external ? '_blank' : undefined}
                    rel={primaryAction.external ? 'noopener noreferrer' : undefined}
                    className="btn sos-call-btn"
                  >
                    {primaryContact.callMethod === 'google_meet' ? (
                      <Video size={18} aria-hidden="true" />
                    ) : (
                      <PhoneCall size={18} aria-hidden="true" />
                    )}
                    <span>{primaryAction.label}</span>
                  </a>
                )}

                {primaryContact.email && (
                  <a
                    href={primaryAction.href}
                    target={primaryAction.external ? '_blank' : undefined}
                    rel={primaryAction.external ? 'noopener noreferrer' : undefined}
                    className="btn btn-secondary btn-sm"
                  >
                    {primaryContact.callMethod === 'google_meet' ? (
                      <Video size={15} aria-hidden="true" />
                    ) : (
                      <PhoneCall size={15} aria-hidden="true" />
                    )}
                    <span>{formatMethodShort(primaryContact.callMethod)}</span>
                  </a>
                )}

                {primarySms && (
                  <a href={primarySms} className="btn btn-secondary btn-sm">
                    <MessageSquare size={15} aria-hidden="true" />
                    <span>Text</span>
                  </a>
                )}
              </div>

              {primaryContact.verificationStatus !== 'verified' &&
                primaryContact.verificationToken && (() => {
                  const verifyUrl = getVerifyUrl(primaryContact.verificationToken);
                  const heroSmsVerify = primaryContact.phone
                    ? buildVerificationSmsHref(primaryContact.phone, verifyUrl, requesterName)
                    : null;
                  return (
                    <div className="sos-verify-row">
                      {primaryContact.email && (
                        <button
                          type="button"
                          className="sos-copy-btn primary-gmail"
                          onClick={() => openDirectSendConfirm(primaryContact, 'verification')}
                        >
                          <Send size={12} aria-hidden="true" />
                          <span>Send verify email</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="sos-copy-btn"
                        onClick={() => {
                          void handleCopyVerifyLink(
                            primaryContact.id,
                            primaryContact.verificationToken
                          );
                        }}
                      >
                        {copiedId === primaryContact.id ? (
                          <Check size={12} aria-hidden="true" />
                        ) : (
                          <Copy size={12} aria-hidden="true" />
                        )}
                        <span>
                          {copiedId === primaryContact.id
                            ? 'Copied!'
                            : copyErrorId === primaryContact.id
                              ? 'Copy failed'
                              : 'Copy link'}
                        </span>
                      </button>
                      {heroSmsVerify && (
                        <a href={heroSmsVerify} className="sos-copy-btn">
                          <MessageSquare size={12} aria-hidden="true" />
                          <span>Text invite</span>
                        </a>
                      )}
                    </div>
                  );
                })()}
            </>
          ) : (
            <div className="stack-sm">
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--danger)' }}>
                Instant Google call &amp; direct SOS alert
              </span>
              <div className="sos-primary-actions">
                <a
                  href="https://meet.google.com/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn sos-call-btn"
                >
                  <Video size={18} aria-hidden="true" />
                  <span>Start Google Meet</span>
                </a>
                <a
                  href="https://voice.google.com/u/0/calls"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  <PhoneCall size={15} aria-hidden="true" />
                  <span>Google Voice</span>
                </a>
              </div>
              <span className="field-hint" style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                Add a trusted contact&apos;s Google email below to send direct one-click SOS alerts
                and verification links right through Gmail.
              </span>
            </div>
          )}

          {pendingSend && (
            <div className="sos-confirm-box stack-sm" role="alertdialog" aria-label="Confirm sending Gmail message">
              <div className="stack-sm" style={{ gap: 2 }}>
                <strong style={{ fontSize: '0.88rem' }}>
                  {pendingSend.mode === 'sos_alert'
                    ? `Send direct SOS alert to ${pendingSend.contact.name}?`
                    : `Send verification link to ${pendingSend.contact.name}?`}
                </strong>
                <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                  Via your Gmail to <strong>{pendingSend.contact.email}</strong>
                  {pendingSend.mode === 'sos_alert'
                    ? ' · includes Google Meet call link'
                    : ' · lets them verify with one click'}
                </span>
              </div>
              {pendingSend.mode === 'sos_alert' && (
                <input
                  type="text"
                  className="input input-sm"
                  placeholder="Optional short message (e.g. Can you talk for 5 minutes?)"
                  value={sendNote}
                  onChange={(e) => setSendNote(e.target.value)}
                  maxLength={300}
                />
              )}
              <div className="row-gap" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={pendingSend.mode === 'sos_alert' ? 'btn sos-call-btn-sm' : 'btn btn-primary btn-sm'}
                  disabled={sendBusy}
                  onClick={() => {
                    void executeDirectSend();
                  }}
                >
                  <Send size={13} aria-hidden="true" />
                  <span>{sendBusy ? 'Sending…' : 'Confirm & send'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={sendBusy}
                  onClick={() => setPendingSend(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {sendNotice && (
            <p
              className={`callout ${sendNotice.kind === 'error' ? 'callout-danger' : 'callout-sage'}`}
              style={{ fontSize: '0.82rem', padding: '9px 12px' }}
              role="status"
            >
              {sendNotice.text}
            </p>
          )}
        </section>

        {/* Personal Support Circle */}
        <section className="stack-sm" aria-label="Trusted support circle">
          <div className="row-between">
            <div className="row-gap" style={{ gap: 6 }}>
              <HeartHandshake size={16} color="var(--accent)" aria-hidden="true" />
              <h3 className="font-serif" style={{ fontSize: '1.28rem' }}>
                Support circle
              </h3>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setContactPrimary(contacts.length === 0);
                setShowAddContact(!isAddFormOpen);
              }}
            >
              <Plus size={14} aria-hidden="true" />
              <span>{isAddFormOpen ? 'Cancel' : 'Add person'}</span>
            </button>
          </div>

          <p className="field-hint" style={{ fontSize: '0.82rem' }}>
            Support contacts can verify their link and be reached via Google Meet, Google Voice, or
            phone—no vault passphrase needed.
          </p>

          {isAddFormOpen && (
            <form onSubmit={handleAddContact} className="sos-subform stack-sm">
              <div className="stack-sm" style={{ gap: 6 }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                  Preferred call method
                </span>
                <div className="sos-method-group" role="radiogroup" aria-label="Preferred call method">
                  {CALL_METHODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={contactMethod === m.id}
                      className={`sos-method-pill${contactMethod === m.id ? ' active' : ''}`}
                      onClick={() => setContactMethod(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sos-form-grid">
                <input
                  type="text"
                  className="input input-sm"
                  placeholder="Name (e.g. Alex)"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  maxLength={80}
                  required
                />
                <input
                  type="text"
                  className="input input-sm"
                  placeholder="Role (Sponsor, Friend…)"
                  value={contactRel}
                  onChange={(e) => setContactRel(e.target.value)}
                  maxLength={60}
                />
              </div>

              <input
                type="email"
                className="input input-sm"
                placeholder="Google email (for verification invite)"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                maxLength={160}
              />

              <input
                type="tel"
                className="input input-sm"
                placeholder={
                  contactMethod === 'google_meet'
                    ? 'Phone number (optional)'
                    : 'Phone number'
                }
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                maxLength={32}
                required={contactMethod !== 'google_meet'}
              />

              {contactMethod === 'google_meet' && (
                <input
                  type="url"
                  className="input input-sm"
                  placeholder="Personal Google Meet link (optional)"
                  value={contactMeetUrl}
                  onChange={(e) => setContactMeetUrl(e.target.value)}
                  maxLength={240}
                />
              )}

              <input
                type="text"
                className="input input-sm"
                placeholder="Optional note (e.g. Always answers after 6pm)"
                value={contactNote}
                onChange={(e) => setContactNote(e.target.value)}
                maxLength={160}
              />

              <label className="row-gap" style={{ gap: 8, fontSize: '0.84rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={contactPrimary}
                  onChange={(e) => setContactPrimary(e.target.checked)}
                />
                <span>Make primary one-tap call button</span>
              </label>

              {contactError && (
                <p className="callout callout-danger" style={{ fontSize: '0.84rem' }}>
                  {contactError}
                </p>
              )}

              <button type="submit" className="btn btn-primary btn-sm" disabled={contactBusy}>
                {contactBusy ? 'Saving…' : 'Save & create verification link'}
              </button>
            </form>
          )}

          {contacts.length === 0 ? (
            <div className="callout" style={{ fontSize: '0.88rem' }}>
              No personal contacts saved yet. Add a sponsor, friend, or family member and send them
              a verification link for instant Google Meet, Google Voice, or phone calling.
            </div>
          ) : (
            <div className="stack-sm" style={{ gap: 8 }}>
              {contacts.map((contact) => {
                const action = buildPrimaryCallAction(contact);
                const smsHref = buildSmsHref(contact.phone);
                const verifyUrl = contact.verificationToken
                  ? getVerifyUrl(contact.verificationToken)
                  : '';
                const mailtoHref =
                  verifyUrl && contact.email
                    ? buildVerificationMailtoHref(
                        contact.email,
                        contact.name,
                        verifyUrl,
                        requesterName
                      )
                    : null;
                const smsVerifyHref =
                  verifyUrl && contact.phone
                    ? buildVerificationSmsHref(contact.phone, verifyUrl, requesterName)
                    : null;
                const contactDetails = [
                  formatMethodShort(contact.callMethod),
                  contact.email || '',
                  contact.phone || '',
                  contact.note || '',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <article key={contact.id} className="sos-contact-card stack-sm" style={{ gap: 8 }}>
                    <div className="row-between" style={{ width: '100%', gap: 8, alignItems: 'flex-start' }}>
                      <div className="stack-sm" style={{ gap: 3, minWidth: 0, flex: 1 }}>
                        <div className="row-gap" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.95rem' }}>{contact.name}</strong>
                          {contact.relationship && (
                            <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                              {contact.relationship}
                            </span>
                          )}
                          {contact.isPrimary && (
                            <span className="pill pill-sage" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                              Primary
                            </span>
                          )}
                          {contact.verificationStatus === 'verified' ? (
                            <span className="pill pill-sage" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                              <CheckCircle2 size={11} aria-hidden="true" />
                              <span>Verified</span>
                            </span>
                          ) : contact.verificationStatus === 'declined' ? (
                            <span className="pill" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                              <XCircle size={11} aria-hidden="true" />
                              <span>Declined</span>
                            </span>
                          ) : (
                            <span className="pill pill-amber" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                              <Clock size={11} aria-hidden="true" />
                              <span>Pending verification</span>
                            </span>
                          )}
                        </div>
                        <span className="field-hint" style={{ fontSize: '0.8rem', wordBreak: 'break-word' }}>
                          {contactDetails}
                        </span>
                      </div>

                      <div className="row-gap" style={{ gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
                        {action && (
                          <a
                            href={action.href}
                            target={action.external ? '_blank' : undefined}
                            rel={action.external ? 'noopener noreferrer' : undefined}
                            className="btn sos-call-btn-sm"
                            aria-label={action.label}
                          >
                            {contact.callMethod === 'google_meet' ? (
                              <Video size={13} aria-hidden="true" />
                            ) : (
                              <PhoneCall size={13} aria-hidden="true" />
                            )}
                            <span>{formatMethodShort(contact.callMethod)}</span>
                          </a>
                        )}
                        {smsHref && (
                          <a
                            href={smsHref}
                            className="icon-btn"
                            style={{ width: 30, height: 30 }}
                            aria-label={`Text ${contact.name}`}
                            title={`Text ${contact.name}`}
                          >
                            <MessageSquare size={13} aria-hidden="true" />
                          </a>
                        )}
                        {!contact.isPrimary && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 30, height: 30 }}
                            aria-label={`Set ${contact.name} as primary`}
                            title="Set as primary"
                            onClick={() => {
                              void updateSupportContact(contact.id, { isPrimary: true });
                            }}
                          >
                            <Star size={13} aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30 }}
                          aria-label={`Remove ${contact.name}`}
                          title="Remove contact"
                          onClick={() => {
                            void deleteSupportContact(contact.id);
                          }}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {contact.verificationStatus !== 'verified' && verifyUrl && (
                      <div className="sos-verify-row">
                        {contact.email && (
                          <button
                            type="button"
                            className="sos-copy-btn primary-gmail"
                            onClick={() => openDirectSendConfirm(contact, 'verification')}
                          >
                            <Send size={12} aria-hidden="true" />
                            <span>Send verify email</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="sos-copy-btn"
                          onClick={() => {
                            void handleCopyVerifyLink(contact.id, contact.verificationToken);
                          }}
                        >
                          {copiedId === contact.id ? (
                            <Check size={12} aria-hidden="true" />
                          ) : (
                            <Copy size={12} aria-hidden="true" />
                          )}
                          <span>
                            {copiedId === contact.id
                              ? 'Copied!'
                              : copyErrorId === contact.id
                                ? 'Copy failed'
                                : 'Copy link'}
                          </span>
                        </button>

                        {mailtoHref && (
                          <a href={mailtoHref} className="sos-copy-btn" title="Open in mail app">
                            <Mail size={12} aria-hidden="true" />
                            <span>Mail app</span>
                          </a>
                        )}

                        {smsVerifyHref && (
                          <a href={smsVerifyHref} className="sos-copy-btn">
                            <MessageSquare size={12} aria-hidden="true" />
                            <span>Text invite</span>
                          </a>
                        )}

                        <button
                          type="button"
                          className="sos-copy-btn"
                          disabled={resetBusyId === contact.id}
                          onClick={() => {
                            void handleResetVerification(contact.id);
                          }}
                          title="Generate a fresh verification link"
                        >
                          <RefreshCw size={12} aria-hidden="true" />
                          <span>{resetBusyId === contact.id ? 'Updating…' : 'New link'}</span>
                        </button>
                      </div>
                    )}

                    {contact.verificationStatus === 'verified' && (
                      <div className="sos-verify-row verified">
                        <span className="field-hint" style={{ fontSize: '0.76rem' }}>
                          Confirmed by {contact.verifiedBy || contact.name}
                          {contact.meetUrl ? ' · Google Meet room saved' : ''}
                        </span>
                        <div className="row-gap" style={{ gap: 6 }}>
                          {contact.email && (
                            <button
                              type="button"
                              className="sos-copy-btn primary-gmail"
                              onClick={() => openDirectSendConfirm(contact, 'sos_alert')}
                            >
                              <Send size={11} aria-hidden="true" />
                              <span>SOS alert</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="sos-copy-btn"
                            disabled={resetBusyId === contact.id}
                            onClick={() => {
                              void handleResetVerification(contact.id);
                            }}
                            title="Reset and request re-verification"
                          >
                            <RefreshCw size={11} aria-hidden="true" />
                            <span>Re-verify</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick Grounding Switch */}
        <section className="callout callout-sage row-between" aria-label="Breathing pause">
          <div className="stack-sm" style={{ gap: 2 }}>
            <strong style={{ fontSize: '0.94rem' }}>Need 60 seconds to steady your breath?</strong>
            <span className="field-hint" style={{ fontSize: '0.82rem' }}>
              Guided 4-7-8 or Box Breathing lowers tension fast.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              onClose();
              onOpenBreathing();
            }}
          >
            <Wind size={14} aria-hidden="true" />
            <span>Breathe</span>
          </button>
        </section>

        {/* Quick HALT Check */}
        <section className="stack-sm" aria-label="HALT quick check">
          <div className="stack-sm" style={{ gap: 2 }}>
            <h3 className="font-serif" style={{ fontSize: '1.28rem' }}>
              Quick HALT check
            </h3>
            <span className="field-hint" style={{ fontSize: '0.82rem' }}>
              Before reacting, tap anything that applies right now.
            </span>
          </div>
          <div className="halt-grid">
            {HALT_CHECK_ITEMS.map((item) => {
              const active = haltSelected.includes(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={active}
                  className={`halt-chip${active ? ' active' : ''}`}
                  onClick={() => toggleHalt(item.key)}
                >
                  <strong>{item.letter}</strong>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          {haltSelected.length > 0 && (
            <div className="callout stack-sm" style={{ gap: 6, fontSize: '0.86rem' }}>
              {HALT_CHECK_ITEMS.filter((h) => haltSelected.includes(h.key)).map((h) => (
                <p key={h.key} style={{ color: 'var(--ink)' }}>
                  <strong>{h.label}:</strong> {h.suggestion}
                </p>
              ))}
            </div>
          )}
        </section>

        {/* Coping Toolkit Cards */}
        <section className="stack-sm" aria-label="Personal coping cards">
          <div className="row-between">
            <h3 className="font-serif" style={{ fontSize: '1.28rem' }}>
              Coping playbook
            </h3>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowAddCoping((prev) => !prev)}
            >
              <Plus size={14} aria-hidden="true" />
              <span>{showAddCoping ? 'Cancel' : 'Add card'}</span>
            </button>
          </div>

          {showAddCoping && (
            <form onSubmit={handleAddCoping} className="sos-subform stack-sm">
              <input
                type="text"
                className="input input-sm"
                placeholder="Short action (e.g. Walk around the block)"
                value={copingTitle}
                onChange={(e) => setCopingTitle(e.target.value)}
                maxLength={120}
                required
              />
              <textarea
                className="textarea"
                style={{ minHeight: 68 }}
                placeholder="Optional note or reminder for yourself…"
                value={copingDetail}
                onChange={(e) => setCopingDetail(e.target.value)}
                maxLength={300}
              />
              {copingError && (
                <p className="callout callout-danger" style={{ fontSize: '0.84rem' }}>
                  {copingError}
                </p>
              )}
              <button type="submit" className="btn btn-primary btn-sm" disabled={copingBusy}>
                {copingBusy ? 'Saving…' : 'Save coping card'}
              </button>
            </form>
          )}

          <div className="stack-sm" style={{ gap: 8 }}>
            {copingCards.map((card) => (
              <article key={card.id} className="sos-coping-card">
                <div className="stack-sm" style={{ gap: 2 }}>
                  <strong style={{ fontSize: '0.94rem' }}>{card.title}</strong>
                  {card.detail && (
                    <p className="field-hint" style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                      {card.detail}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28, flexShrink: 0 }}
                  aria-label={`Delete coping card ${card.title}`}
                  onClick={() => {
                    void deleteCopingStrategy(card.id);
                  }}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </article>
            ))}

            {copingCards.length === 0 &&
              STARTER_COPING_CARDS.map((card) => (
                <article key={card.id} className="sos-coping-card starter">
                  <div className="stack-sm" style={{ gap: 2 }}>
                    <strong style={{ fontSize: '0.92rem' }}>{card.title}</strong>
                    <p className="field-hint" style={{ fontSize: '0.82rem' }}>
                      {card.detail}
                    </p>
                  </div>
                </article>
              ))}
          </div>
        </section>

        {/* Non-emergency nearby support places link */}
        <Link
          href="/support-map"
          onClick={onClose}
          className="btn btn-secondary btn-sm"
          style={{ width: '100%', justifyContent: 'center' }}
        >
          <MapPin size={14} aria-hidden="true" />
          <span>Find meetings &amp; calm places</span>
        </Link>

        {/* Secondary 24/7 Crisis Helplines (US & Canada) */}
        <section className="sos-helplines-box stack-sm" aria-label="24/7 crisis helplines">
          <div className="row-gap" style={{ gap: 6 }}>
            <ShieldAlert size={14} color="var(--danger)" aria-hidden="true" />
            <strong style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
              24/7 Crisis Helplines (US &amp; Canada)
            </strong>
          </div>
          <div className="sos-crisis-list" style={{ borderTop: 'none', paddingTop: 0 }}>
            {CRISIS_LINES.map((line) => (
              <div key={line.id} className="sos-crisis-row">
                <div className="stack-sm" style={{ gap: 1 }}>
                  <strong style={{ fontSize: '0.84rem' }}>{line.label}</strong>
                  <span className="field-hint" style={{ fontSize: '0.74rem' }}>
                    {line.description}
                  </span>
                </div>
                <div className="row-gap" style={{ gap: 6, flexShrink: 0 }}>
                  <a href={`tel:${line.dialNumber}`} className="sos-copy-btn">
                    <PhoneCall size={12} aria-hidden="true" />
                    <span>{line.numberDisplay}</span>
                  </a>
                  {line.smsNumber && (
                    <a href={`sms:${line.smsNumber}`} className="sos-copy-btn">
                      Text
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
          <p className="field-hint" style={{ fontSize: '0.74rem' }}>
            In immediate physical danger, please call your local emergency number.
          </p>
        </section>
      </aside>
    </div>
  );
}
