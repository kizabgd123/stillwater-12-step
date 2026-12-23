'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  HeartHandshake,
  Link2,
  RefreshCw,
  Send,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { getLocalTodayIso } from '@/lib/progression';
import type {
  ContactRole,
  GroupKind,
  MeetingLog,
  MessagingChannel,
  OutboundMessage,
  OutreachKind,
  OutreachLog,
  ScoreSummary,
  SupportContact,
  SupportGroup,
} from '@/lib/types';

export function CircleView() {
  const [groups, setGroups] = useState<SupportGroup[]>([]);
  const [contacts, setContacts] = useState<SupportContact[]>([]);
  const [meetings, setMeetings] = useState<MeetingLog[]>([]);
  const [outreach, setOutreach] = useState<OutreachLog[]>([]);
  const [outbound, setOutbound] = useState<OutboundMessage[]>([]);
  const [score, setScore] = useState<ScoreSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [polling, setPolling] = useState(false);

  // New group form
  const [groupName, setGroupName] = useState('');
  const [groupKind, setGroupKind] = useState<GroupKind>('twelve_step');
  const [groupSchedule, setGroupSchedule] = useState('');

  // New contact form
  const [contactName, setContactName] = useState('');
  const [contactRole, setContactRole] = useState<ContactRole>('therapist');
  const [contactChannel, setContactChannel] = useState<MessagingChannel>('telegram');
  const [contactEmail, setContactEmail] = useState('');
  const [contactTgId, setContactTgId] = useState('');

  // Quick log meeting
  const [meetingDate, setMeetingDate] = useState(() => getLocalTodayIso());
  const [meetingGroupId, setMeetingGroupId] = useState('');
  const [meetingType, setMeetingType] = useState('12-Step meeting');
  const [meetingNote, setMeetingNote] = useState('');

  // Quick log outreach/service
  const [logDate, setLogDate] = useState(() => getLocalTodayIso());
  const [logKind, setLogKind] = useState<OutreachKind>('call');
  const [logContactId, setLogContactId] = useState('');
  const [logNote, setLogNote] = useState('');

  // Link deep link preview
  const [lastLinkInfo, setLastLinkInfo] = useState<{
    name: string;
    code: string;
    deepLink: string | null;
  } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [gRes, cRes, mRes, oRes, obRes] = await Promise.all([
        fetch('/api/circle/groups', { cache: 'no-store' }),
        fetch('/api/circle/contacts', { cache: 'no-store' }),
        fetch('/api/meetings', { cache: 'no-store' }),
        fetch('/api/outreach', { cache: 'no-store' }),
        fetch('/api/messaging/outbound', { cache: 'no-store' }),
      ]);
      const [gJson, cJson, mJson, oJson, obJson] = await Promise.all([
        gRes.json(),
        cRes.json(),
        mRes.json(),
        oRes.json(),
        obRes.json(),
      ]);
      setGroups(gJson.groups ?? []);
      setContacts(cJson.contacts ?? []);
      setMeetings(mJson.meetings ?? []);
      setScore(mJson.score ?? null);
      setOutreach(oJson.outreach ?? []);
      setOutbound(obJson.messages ?? []);
    } catch {
      setError('Could not load Support Circle data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/circle/groups', { cache: 'no-store' }),
      fetch('/api/circle/contacts', { cache: 'no-store' }),
      fetch('/api/meetings', { cache: 'no-store' }),
      fetch('/api/outreach', { cache: 'no-store' }),
      fetch('/api/messaging/outbound', { cache: 'no-store' }),
    ])
      .then(async ([gRes, cRes, mRes, oRes, obRes]) => {
        const [gJson, cJson, mJson, oJson, obJson] = await Promise.all([
          gRes.json(),
          cRes.json(),
          mRes.json(),
          oRes.json(),
          obRes.json(),
        ]);
        if (cancelled) return;
        setGroups(gJson.groups ?? []);
        setContacts(cJson.contacts ?? []);
        setMeetings(mJson.meetings ?? []);
        setScore(mJson.score ?? null);
        setOutreach(oJson.outreach ?? []);
        setOutbound(obJson.messages ?? []);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load Support Circle data.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAddGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const res = await fetch('/api/circle/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: groupName.trim(),
        kind: groupKind,
        scheduleNote: groupSchedule.trim(),
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || 'Could not add group.');
      return;
    }
    setGroupName('');
    setGroupSchedule('');
    setNotice('Group added to your Circle.');
    await loadAll();
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const res = await fetch('/api/circle/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: contactName.trim(),
        role: contactRole,
        channel: contactChannel,
        email: contactChannel === 'email' ? contactEmail.trim() || null : null,
        telegramChatId: contactChannel === 'telegram' ? contactTgId.trim() || null : null,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || 'Could not add support contact.');
      return;
    }
    setContactName('');
    setContactEmail('');
    setContactTgId('');
    setNotice(
      contactRole === 'therapist' || contactRole === 'sponsor'
        ? 'Contact saved. Dual-gate step verification is active for your Circle.'
        : 'Support contact saved.'
    );
    await loadAll();
  };

  const handleGenerateLinkCode = async (contactId: string, name: string) => {
    setError('');
    const res = await fetch(`/api/circle/contacts/${contactId}/link-code`, { method: 'POST' });
    if (!res.ok) {
      setError('Could not generate Telegram link code.');
      return;
    }
    const data = (await res.json()) as {
      contact: SupportContact;
      deepLink: string | null;
    };
    setLastLinkInfo({
      name,
      code: data.contact.linkCode ?? '',
      deepLink: data.deepLink,
    });
    await loadAll();
  };

  const handlePollTelegram = async () => {
    setPolling(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/messaging/poll', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Telegram polling failed.');
        return;
      }
      const tg = data.telegram;
      setNotice(
        `Synced Telegram: ${tg.fetched} update(s), ${tg.linkedContacts.length} linked, ${tg.approvedReviews.length} approved, ${tg.returnedReviews.length} returned.`
      );
      await loadAll();
    } finally {
      setPolling(false);
    }
  };

  const handleLogMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await fetch('/api/meetings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        meetingDate,
        groupId: meetingGroupId || null,
        meetingType: meetingType.trim() || '12-Step meeting',
        note: meetingNote.trim(),
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || 'Could not log meeting.');
      return;
    }
    setMeetingNote('');
    setNotice('Meeting logged (+8 Rhythm points).');
    await loadAll();
  };

  const handleLogOutreach = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await fetch('/api/outreach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logDate,
        kind: logKind,
        contactId: logContactId || null,
        note: logNote.trim(),
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || 'Could not log outreach.');
      return;
    }
    setLogNote('');
    setNotice(logKind === 'service' ? 'Service logged (+5 Rhythm points).' : 'Outreach logged (+5 Rhythm points).');
    await loadAll();
  };

  const handleOutboundAction = async (id: string, action: 'cancel' | 'send-now') => {
    setError('');
    const res = await fetch(`/api/messaging/outbound/${id}/${action}`, { method: 'POST' });
    if (!res.ok) {
      setError('Could not update outbound message.');
      return;
    }
    setNotice(action === 'cancel' ? 'Pending alert cancelled.' : 'Message dispatched.');
    await loadAll();
  };

  return (
    <div className="main-narrow stack-lg fade-rise">
      <div className="row-between">
        <div className="stack-sm">
          <span className="eyebrow">12-Step Rhythm &amp; Accountability</span>
          <h1 className="hero-heading">Support Circle &amp; Groups</h1>
          <p style={{ color: 'var(--ink-secondary)' }}>
            Track your therapist, sponsor, fellowship groups, meetings, and outbound Telegram/Email
            audit log in one quiet place.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            void handlePollTelegram();
          }}
          disabled={polling}
        >
          <RefreshCw size={14} className={polling ? 'spin' : ''} aria-hidden="true" />
          <span>{polling ? 'Syncing…' : 'Sync Telegram'}</span>
        </button>
      </div>

      {score && (
        <div className="stats-grid" style={{ marginBottom: 0 }}>
          <div className="stat-card">
            <span className="stat-value">{score.totalScore}/100</span>
            <span className="stat-label">Weekly Rhythm Score</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{score.meetings7d}</span>
            <span className="stat-label">Meetings (last 7d)</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{score.outreach7d}</span>
            <span className="stat-label">Outreach contacts (7d)</span>
          </div>
        </div>
      )}

      {error && <p className="callout callout-danger">{error}</p>}
      {notice && (
        <p className="callout callout-sage row-gap">
          <Check size={16} aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}

      {lastLinkInfo && (
        <div className="callout callout-sage stack-sm">
          <strong>Telegram link code for {lastLinkInfo.name}</strong>
          <span>
            Have them send <code>/start {lastLinkInfo.code}</code> to your bot
            {lastLinkInfo.deepLink ? (
              <>
                {' '}or open{' '}
                <a href={lastLinkInfo.deepLink} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>
                  {lastLinkInfo.deepLink}
                </a>
              </>
            ) : null}
            , then click <strong>Sync Telegram</strong>.
          </span>
        </div>
      )}

      <div className="model-grid">
        <section className="card stack-md">
          <h2 className="font-serif row-gap" style={{ fontSize: '1.35rem' }}>
            <Users size={18} color="var(--accent)" aria-hidden="true" />
            <span>Log meeting (+8 pts)</span>
          </h2>
          <form onSubmit={handleLogMeeting} className="stack-sm">
            <input type="date" className="input" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} required />
            <input
              type="text"
              className="input"
              value={meetingType}
              onChange={(e) => setMeetingType(e.target.value)}
              placeholder="12-Step meeting, therapy group…"
              required
            />
            {groups.length > 0 && (
              <select className="input" value={meetingGroupId} onChange={(e) => setMeetingGroupId(e.target.value)}>
                <option value="">Any / unassigned group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              className="input"
              value={meetingNote}
              onChange={(e) => setMeetingNote(e.target.value)}
              placeholder="One brief takeaway (optional)"
            />
            <button type="submit" className="btn btn-primary btn-sm" style={{ width: 'fit-content' }}>
              Log meeting
            </button>
          </form>
        </section>

        <section className="card stack-md">
          <h2 className="font-serif row-gap" style={{ fontSize: '1.35rem' }}>
            <HeartHandshake size={18} color="var(--accent)" aria-hidden="true" />
            <span>Log outreach / service (+5 pts)</span>
          </h2>
          <form onSubmit={handleLogOutreach} className="stack-sm">
            <input type="date" className="input" value={logDate} onChange={(e) => setLogDate(e.target.value)} required />
            <select className="input" value={logKind} onChange={(e) => setLogKind(e.target.value as OutreachKind)}>
              <option value="call">Phone call (sponsor / peer)</option>
              <option value="message">Support check-in message</option>
              <option value="session">Therapist session</option>
              <option value="service">Service / helping someone else</option>
            </select>
            {contacts.length > 0 && (
              <select className="input" value={logContactId} onChange={(e) => setLogContactId(e.target.value)}>
                <option value="">General / group member</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.role})
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              className="input"
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              placeholder="Brief note (optional)"
            />
            <button type="submit" className="btn btn-primary btn-sm" style={{ width: 'fit-content' }}>
              Log entry
            </button>
          </form>
        </section>
      </div>

      <section className="card stack-md" aria-label="Support contacts">
        <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
          Therapist, sponsor &amp; trusted people
        </h2>
        <form onSubmit={handleAddContact} className="stack-sm">
          <div className="model-grid">
            <input
              type="text"
              className="input"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Name or alias"
              required
            />
            <select className="input" value={contactRole} onChange={(e) => setContactRole(e.target.value as ContactRole)}>
              <option value="therapist">Therapist</option>
              <option value="sponsor">Sponsor</option>
              <option value="peer">Group peer / buddy</option>
              <option value="sos">SOS contact</option>
            </select>
          </div>
          <div className="model-grid">
            <select className="input" value={contactChannel} onChange={(e) => setContactChannel(e.target.value as MessagingChannel)}>
              <option value="telegram">Telegram Bot</option>
              <option value="email">Email (SMTP)</option>
            </select>
            {contactChannel === 'telegram' ? (
              <input
                type="text"
                className="input"
                value={contactTgId}
                onChange={(e) => setContactTgId(e.target.value)}
                placeholder="Telegram chat ID (optional — or use link code)"
              />
            ) : (
              <input
                type="email"
                className="input"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="therapist@example.com"
                required
              />
            )}
          </div>
          <button type="submit" className="btn btn-secondary btn-sm" style={{ width: 'fit-content' }}>
            Add contact
          </button>
        </form>

        {!loading && contacts.length === 0 ? (
          <p className="field-hint">No contacts added yet. Add your therapist or sponsor to enable verified step approvals.</p>
        ) : (
          <div className="stack-sm">
            {contacts.map((c) => (
              <div key={c.id} className="row-between" style={{ padding: '12px 0', borderTop: '1px solid var(--border)' }}>
                <div className="stack-sm" style={{ gap: 2 }}>
                  <div className="row-gap">
                    <strong>{c.name}</strong>
                    <span className="pill pill-sage">{c.role}</span>
                    <span className="pill">{c.channel}</span>
                    {c.channel === 'telegram' && (
                      <span className={`pill ${c.telegramChatId ? 'pill-sage' : 'pill-amber'}`}>
                        {c.telegramChatId ? 'Linked' : 'Unlinked'}
                      </span>
                    )}
                  </div>
                  <span className="field-hint">
                    Shares:{' '}
                    {[
                      c.sharePolicy.statusOnly && 'status',
                      c.sharePolicy.weeklySummary && 'weekly digest',
                      c.sharePolicy.stepReviews && 'step reviews',
                      c.sharePolicy.riskAlerts && 'risk alerts',
                    ]
                      .filter(Boolean)
                      .join(', ') || 'none'}
                  </span>
                </div>
                <div className="row-gap">
                  {c.channel === 'telegram' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        void handleGenerateLinkCode(c.id, c.name);
                      }}
                    >
                      <Link2 size={14} aria-hidden="true" />
                      <span>Link code</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${c.name}`}
                    onClick={() => {
                      void fetch(`/api/circle/contacts/${c.id}`, { method: 'DELETE' }).then(loadAll);
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card stack-md" aria-label="Groups">
        <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
          Groups &amp; meetings schedule
        </h2>
        <form onSubmit={handleAddGroup} className="stack-sm">
          <div className="model-grid">
            <input
              type="text"
              className="input"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group name (e.g. Wednesday 12-Step Home Group)"
              required
            />
            <select className="input" value={groupKind} onChange={(e) => setGroupKind(e.target.value as GroupKind)}>
              <option value="twelve_step">12-Step fellowship</option>
              <option value="therapy">Therapy group</option>
              <option value="online">Online group</option>
              <option value="fellowship">Peer circle</option>
            </select>
          </div>
          <input
            type="text"
            className="input"
            value={groupSchedule}
            onChange={(e) => setGroupSchedule(e.target.value)}
            placeholder="Schedule (e.g. Mon / Wed / Fri at 19:00)"
          />
          <button type="submit" className="btn btn-secondary btn-sm" style={{ width: 'fit-content' }}>
            Add group
          </button>
        </form>
        {groups.map((g) => (
          <div key={g.id} className="row-between" style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
            <div>
              <strong>{g.name}</strong> <span className="field-hint">· {g.kind}</span>
              {g.scheduleNote && <p className="field-hint">{g.scheduleNote}</p>}
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Delete group ${g.name}`}
              onClick={() => {
                void fetch(`/api/circle/groups/${g.id}`, { method: 'DELETE' }).then(loadAll);
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
      </section>

      <section className="card stack-md" aria-label="Recent meetings and outreach">
        <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
          Recent meetings &amp; outreach
        </h2>
        {meetings.length === 0 && outreach.length === 0 ? (
          <p className="field-hint">No meetings or outreach logged yet.</p>
        ) : (
          <div className="stack-sm">
            {meetings.slice(0, 8).map((m) => (
              <div key={m.id} className="row-between" style={{ padding: '8px 0', borderTop: '1px solid var(--border)' }}>
                <div>
                  <strong>{m.meetingDate}</strong> · {m.meetingType}
                  {m.note && <span className="field-hint"> — {m.note}</span>}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Delete meeting"
                  onClick={() => {
                    void fetch(`/api/meetings/${m.id}`, { method: 'DELETE' }).then(loadAll);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
            {outreach.slice(0, 8).map((o) => (
              <div key={o.id} className="row-between" style={{ padding: '8px 0', borderTop: '1px solid var(--border)' }}>
                <div>
                  <strong>{o.logDate}</strong> · <span className="pill">{o.kind}</span>
                  {o.note && <span className="field-hint"> — {o.note}</span>}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Delete outreach"
                  onClick={() => {
                    void fetch(`/api/outreach/${o.id}`, { method: 'DELETE' }).then(loadAll);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card stack-md" aria-label="Outbound message audit log">
        <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
          Outbound message log (full transparency)
        </h2>
        {outbound.length === 0 ? (
          <p className="field-hint">No messages queued or sent yet.</p>
        ) : (
          <div className="stack-sm">
            {outbound.map((msg) => (
              <div key={msg.id} className="stack-sm" style={{ padding: '12px 0', borderTop: '1px solid var(--border)' }}>
                <div className="row-between">
                  <div className="row-gap">
                    <strong>{msg.recipientLabel}</strong>
                    <span className="pill">{msg.messageType}</span>
                    <span className={`pill ${msg.status === 'sent' ? 'pill-sage' : msg.status === 'pending_grace' ? 'pill-amber' : msg.status === 'failed' ? 'pill-amber' : ''}`}>
                      {msg.status}
                    </span>
                  </div>
                  {msg.status === 'pending_grace' && (
                    <div className="row-gap">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          void handleOutboundAction(msg.id, 'cancel');
                        }}
                      >
                        <XCircle size={14} aria-hidden="true" />
                        <span>I’m OK — cancel</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          void handleOutboundAction(msg.id, 'send-now');
                        }}
                      >
                        <Send size={14} aria-hidden="true" />
                        <span>Send now</span>
                      </button>
                    </div>
                  )}
                </div>
                <p className="field-hint" style={{ whiteSpace: 'pre-wrap' }}>{msg.bodyPreview}</p>
                {msg.error && <p className="field-hint" style={{ color: 'var(--danger)' }}>{msg.error}</p>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
