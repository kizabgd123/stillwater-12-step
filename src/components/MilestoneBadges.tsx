'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Award, Check, Lock, Sparkles, X } from 'lucide-react';
import { openEnvelope } from '@/lib/crypto';
import {
  evaluateMilestones,
  formatMilestoneDate,
  markMilestoneCelebrated,
  type MilestoneStatus,
} from '@/lib/milestones';
import { getLocalTodayIso } from '@/lib/progression';
import type { DailyReflectionData } from '@/lib/types';
import { useRecovery } from './RecoveryProvider';

export function MilestoneMedallion({
  days,
  accent,
  unlocked,
  size = 76,
}: {
  days: 7 | 30 | 90 | 365;
  accent: 'sage' | 'amber';
  unlocked: boolean;
  size?: number;
}) {
  const accentVar = accent === 'amber' ? 'var(--amber)' : 'var(--accent)';
  const softVar = accent === 'amber' ? 'var(--amber-soft)' : 'var(--accent-soft)';
  const label = days === 365 ? '1 YEAR' : 'DAYS';

  // Decorative evenly spaced dots around the medallion bezel
  const dotCount = days === 365 ? 12 : days === 90 ? 10 : days === 30 ? 8 : 6;
  const dots = Array.from({ length: dotCount }, (_, i) => {
    const angle = (i / dotCount) * Math.PI * 2 - Math.PI / 2;
    return {
      cx: 50 + Math.cos(angle) * 41,
      cy: 50 + Math.sin(angle) * 41,
    };
  });

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={`medallion-svg${unlocked ? ' unlocked' : ' locked'}`}
      aria-hidden="true"
    >
      {/* Outer ring */}
      <circle
        cx="50"
        cy="50"
        r="46"
        fill={unlocked ? softVar : 'var(--surface-muted)'}
        stroke={unlocked ? accentVar : 'var(--border-strong)'}
        strokeWidth={unlocked ? 2.5 : 1.5}
        strokeDasharray={unlocked ? undefined : '4 4'}
      />
      {/* Inner coin face */}
      <circle
        cx="50"
        cy="50"
        r="35"
        fill={unlocked ? 'var(--surface)' : 'var(--paper-bg)'}
        stroke={unlocked ? accentVar : 'var(--border)'}
        strokeWidth="1.2"
      />
      {/* Laurel / coin bezel dots */}
      {unlocked &&
        dots.map((d, idx) => (
          <circle
            key={idx}
            cx={d.cx}
            cy={d.cy}
            r={days === 365 ? 1.8 : 1.4}
            fill={accentVar}
            opacity="0.72"
          />
        ))}
      {/* Main numeral */}
      <text
        x="50"
        y={days === 365 ? '51' : '50'}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="var(--font-serif)"
        fontSize={days === 365 ? '22' : days >= 30 ? '26' : '30'}
        fontWeight="600"
        fill={unlocked ? accentVar : 'var(--ink-subtle)'}
      >
        {days}
      </text>
      {/* Sub-label */}
      <text
        x="50"
        y="69"
        textAnchor="middle"
        fontFamily="var(--font-sans)"
        fontSize="7.5"
        fontWeight="700"
        letterSpacing="1.2"
        fill={unlocked ? 'var(--ink-secondary)' : 'var(--ink-subtle)'}
      >
        {label}
      </text>
    </svg>
  );
}

export function MilestoneCelebrationModal({
  item,
  onClose,
}: {
  item: MilestoneStatus;
  onClose: () => void;
}) {
  const {
    state,
    userEmail,
    vaultKey,
    isVaultLocked,
    createDailyReflectionEntry,
  } = useRecovery();
  const { milestone, unlocked, daysRemaining, reachedDateIso } = item;

  const existingEntry = useMemo(
    () => state.reflections.find((r) => r.quoteId === milestone.quoteId) ?? null,
    [milestone.quoteId, state.reflections]
  );

  const [decryptedText, setDecryptedText] = useState<string | null>(null);
  const [response, setResponse] = useState('');
  const [intention, setIntention] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [error, setError] = useState('');

  const existingText =
    existingEntry && !existingEntry.envelope.encrypted
      ? existingEntry.envelope.data.response
      : decryptedText;

  useEffect(() => {
    if (unlocked) {
      markMilestoneCelebrated(userEmail, milestone.id);
    }
  }, [milestone.id, unlocked, userEmail]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!existingEntry || !existingEntry.envelope.encrypted || !vaultKey) {
      return;
    }
    let cancelled = false;
    openEnvelope<DailyReflectionData>(existingEntry.envelope, vaultKey)
      .then((plain) => {
        if (!cancelled && plain) setDecryptedText(plain.response);
      })
      .catch(() => {
        if (!cancelled) setDecryptedText(null);
      });
    return () => {
      cancelled = true;
    };
  }, [existingEntry, vaultKey]);

  const handleSaveKeepsake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!response.trim() && !intention.trim()) {
      setError('Write a few words for your keepsake reflection before saving.');
      return;
    }
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      await createDailyReflectionEntry(getLocalTodayIso(), milestone.quoteId, {
        quoteText: milestone.quote,
        quoteAuthor: milestone.quoteAuthor,
        quoteCategory: milestone.category,
        prompt: milestone.journalPrompt,
        response: response.trim(),
        morningIntention: intention.trim(),
      });
      setResponse('');
      setIntention('');
      setSavedNotice('Keepsake reflection saved to your journal.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save keepsake reflection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="milestone-modal-title"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className={`sheet modal-sheet milestone-modal ${milestone.accent} stack-lg`}>
        <button
          type="button"
          className="icon-btn modal-close"
          onClick={onClose}
          aria-label="Close milestone dialog"
        >
          <X size={16} aria-hidden="true" />
        </button>

        <div className="milestone-modal-hero">
          <div className={`medallion-halo ${unlocked ? milestone.accent : 'locked'}`}>
            <MilestoneMedallion
              days={milestone.days}
              accent={milestone.accent}
              unlocked={unlocked}
              size={104}
            />
          </div>

          <div className="stack-sm" style={{ gap: 6, alignItems: 'center', textAlign: 'center' }}>
            <span className={`pill ${unlocked ? (milestone.accent === 'amber' ? 'pill-amber' : 'pill-sage') : ''}`}>
              {unlocked ? (
                <>
                  <Sparkles size={13} aria-hidden="true" />
                  <span>{milestone.tokenLabel} Unlocked</span>
                </>
              ) : (
                <>
                  <Lock size={12} aria-hidden="true" />
                  <span>
                    {daysRemaining} {daysRemaining === 1 ? 'day' : 'days'} to unlock
                  </span>
                </>
              )}
            </span>

            <h2 id="milestone-modal-title" className="font-serif" style={{ fontSize: '2rem', lineHeight: 1.15 }}>
              {milestone.title}
            </h2>

            <p className="field-hint">
              {unlocked && reachedDateIso
                ? `Reached on ${formatMilestoneDate(reachedDateIso)}`
                : milestone.subtitle}
            </p>
          </div>
        </div>

        {unlocked ? (
          <>
            <div className={`reflection-quote-frame ${milestone.category}`}>
              <blockquote className="reflection-quote-text" style={{ fontSize: '1.22rem' }}>
                “{milestone.quote}”
              </blockquote>
              <span className="reflection-attribution">
                <strong>{milestone.quoteAuthor}</strong> — {milestone.quoteSource}
              </span>
            </div>

            <div className="stack-sm">
              <h3 className="font-serif" style={{ fontSize: '1.38rem' }}>
                {milestone.reflectionTitle}
              </h3>
              {milestone.reflectionParagraphs.map((paragraph, idx) => (
                <p key={idx} style={{ color: 'var(--ink-secondary)', lineHeight: 1.68 }}>
                  {paragraph}
                </p>
              ))}
            </div>

            <div className="reflection-divider" />

            {existingEntry ? (
              <div className="callout callout-sage stack-sm">
                <div className="row-between">
                  <span className="row-gap" style={{ gap: 6, fontWeight: 700, color: 'var(--accent)' }}>
                    <Check size={15} aria-hidden="true" />
                    <span>Keepsake reflection saved</span>
                  </span>
                  <span className="field-hint">{existingEntry.reflectionDate}</span>
                </div>
                {isVaultLocked ? (
                  <p className="field-hint">
                    Unlock your encrypted vault in Privacy settings to read your saved keepsake note.
                  </p>
                ) : (
                  existingText && (
                    <p style={{ color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>{existingText}</p>
                  )
                )}
                <Link
                  href="/reflections"
                  className="row-gap"
                  onClick={onClose}
                  style={{ gap: 5, color: 'var(--accent)', fontWeight: 700, fontSize: '0.9rem' }}
                >
                  <span>View in Daily Reflections journal</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            ) : isVaultLocked ? (
              <div className="callout row-between">
                <span className="row-gap" style={{ gap: 8 }}>
                  <Lock size={15} aria-hidden="true" />
                  <span>Unlock your vault to save a private keepsake reflection.</span>
                </span>
                <Link href="/settings" className="btn btn-secondary btn-sm" onClick={onClose}>
                  Open Privacy
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSaveKeepsake} className="stack-md">
                <div className="field">
                  <label htmlFor={`milestone-note-${milestone.days}`} className="reflection-prompt">
                    {milestone.journalPrompt}
                  </label>
                  <textarea
                    id={`milestone-note-${milestone.days}`}
                    className="textarea"
                    style={{ minHeight: 118 }}
                    value={response}
                    onChange={(e) => setResponse(e.target.value)}
                    placeholder="Capture a keepsake thought for your future self…"
                    maxLength={12000}
                  />
                </div>

                <label className="field">
                  <span className="field-label">Intention for the days ahead (optional)</span>
                  <input
                    type="text"
                    className="input"
                    value={intention}
                    onChange={(e) => setIntention(e.target.value)}
                    placeholder="Keep showing up, stay curious, reach out early…"
                    maxLength={2000}
                  />
                </label>

                {error && <p className="callout callout-danger">{error}</p>}
                {savedNotice && (
                  <p className="callout callout-sage row-gap">
                    <Check size={15} aria-hidden="true" />
                    <span>{savedNotice}</span>
                  </p>
                )}

                <div className="row-between">
                  <span className="field-hint">Saved privately to your Reflections journal.</span>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                    {saving ? 'Saving…' : 'Save keepsake reflection'}
                  </button>
                </div>
              </form>
            )}
          </>
        ) : (
          <div className="stack-md" style={{ textAlign: 'center', alignItems: 'center' }}>
            <div className="callout" style={{ maxWidth: '46ch' }}>
              <p style={{ color: 'var(--ink-secondary)' }}>
                This celebratory reading unlocks when you reach <strong>{milestone.days} days</strong>{' '}
                of recovery. Take it gently — one honest day at a time brings it closer.
              </p>
            </div>
            {item.daysRemaining === milestone.days && !state.profile.sobrietyStartDate && (
              <Link href="/settings" className="btn btn-secondary btn-sm" onClick={onClose}>
                <span>Set recovery start date</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function MilestoneBadges() {
  const { state } = useRecovery();
  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const summary = useMemo(
    () => evaluateMilestones(state.profile.sobrietyStartDate, todayIso),
    [state.profile.sobrietyStartDate, todayIso]
  );
  const [selected, setSelected] = useState<MilestoneStatus | null>(null);

  const savedQuoteIds = useMemo(
    () => new Set(state.reflections.map((r) => r.quoteId)),
    [state.reflections]
  );

  return (
    <section className="card stack-md" aria-label="Recovery milestone badges">
      <div className="row-between">
        <div className="stack-sm" style={{ gap: 2 }}>
          <span className="eyebrow row-gap" style={{ gap: 5 }}>
            <Award size={14} aria-hidden="true" />
            <span>Recovery Milestones</span>
          </span>
          <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
            Celebration chips &amp; keepsake readings
          </h2>
          <span className="field-hint">
            {summary.currentDays === null
              ? 'Add your recovery start date in Settings to track and unlock celebratory milestone reflections.'
              : summary.nextMilestone
                ? `${summary.currentDays} ${summary.currentDays === 1 ? 'day' : 'days'} so far · ${summary.nextMilestone.daysRemaining} ${summary.nextMilestone.daysRemaining === 1 ? 'day' : 'days'} until ${summary.nextMilestone.milestone.title}.`
                : `${summary.currentDays} days of recovery · all four milestone medallions unlocked.`}
          </span>
        </div>

        <span className={`pill${summary.unlockedCount > 0 ? ' pill-sage' : ''}`}>
          {summary.unlockedCount}/4 unlocked
        </span>
      </div>

      {summary.currentDays === null && (
        <div className="callout callout-sage row-between">
          <span>Set your recovery start date to light up your 7, 30, 90, and 365-day medallions.</span>
          <Link href="/settings" className="btn btn-secondary btn-sm">
            <span>Set start date</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      )}

      <div className="milestone-grid">
        {summary.items.map((item) => {
          const { milestone, unlocked, daysRemaining, percent, reachedDateIso } = item;
          const hasKeepsake = savedQuoteIds.has(milestone.quoteId);
          return (
            <button
              key={milestone.id}
              type="button"
              className={`milestone-badge-card ${unlocked ? `unlocked ${milestone.accent}` : 'locked'}`}
              onClick={() => setSelected(item)}
              data-testid={`milestone-badge-${milestone.days}`}
            >
              <MilestoneMedallion
                days={milestone.days}
                accent={milestone.accent}
                unlocked={unlocked}
                size={78}
              />

              <div className="milestone-card-copy">
                <span className="milestone-card-title">{milestone.title}</span>
                <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                  {unlocked
                    ? reachedDateIso
                      ? `Reached ${formatMilestoneDate(reachedDateIso)}`
                      : milestone.tokenLabel
                    : `${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} away`}
                </span>
              </div>

              {unlocked ? (
                <span className={`pill ${milestone.accent === 'amber' ? 'pill-amber' : 'pill-sage'}`}>
                  {hasKeepsake ? (
                    <>
                      <Check size={11} aria-hidden="true" />
                      <span>Keepsake saved</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={11} aria-hidden="true" />
                      <span>Read reflection</span>
                    </>
                  )}
                </span>
              ) : (
                <div className="milestone-mini-progress" aria-label={`${percent}% toward ${milestone.title}`}>
                  <div className="progress-fill" style={{ width: `${percent}%` }} />
                </div>
              )}
            </button>
          );
        })}
      </div>

      {selected && (
        <MilestoneCelebrationModal
          item={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}
