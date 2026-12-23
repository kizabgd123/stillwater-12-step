'use client';

import { useEffect, useState } from 'react';
import { Check, Trash2, Wind } from 'lucide-react';
import { openEnvelope } from '@/lib/crypto';
import { getLocalTodayIso, MOOD_LABELS } from '@/lib/progression';
import type { CheckinData } from '@/lib/types';
import { BreathingModal } from './BreathingWidget';
import { useRecovery } from './RecoveryProvider';
import { UnlockCard } from './UnlockCard';

export function CheckinView() {
  const {
    state,
    vaultKey,
    isVaultLocked,
    createDailyCheckin,
    deleteDailyCheckin,
  } = useRecovery();

  const [checkinDate, setCheckinDate] = useState(() => getLocalTodayIso());
  const [mood, setMood] = useState(4);
  const [urgeLevel, setUrgeLevel] = useState(1);
  const [gratitude, setGratitude] = useState('');
  const [focus, setFocus] = useState('');
  const [intention, setIntention] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState('');
  const [decryptedMap, setDecryptedMap] = useState<Record<string, CheckinData>>({});
  const [breathingOpen, setBreathingOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadCheckins() {
      const next: Record<string, CheckinData> = {};
      for (const item of state.checkins) {
        if (!item.envelope.encrypted) {
          next[item.id] = item.envelope.data;
        } else if (vaultKey) {
          try {
            const plain = await openEnvelope<CheckinData>(item.envelope, vaultKey);
            if (plain) next[item.id] = plain;
          } catch {
            // leave undecrypted entry hidden
          }
        }
      }
      if (!cancelled) {
        setDecryptedMap(next);
      }
    }
    void loadCheckins();
    return () => {
      cancelled = true;
    };
  }, [state.checkins, vaultKey]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedNotice(false);
    try {
      await createDailyCheckin(checkinDate, {
        mood,
        urgeLevel,
        gratitude: gratitude.trim(),
        focus: focus.trim(),
        intention: intention.trim(),
      });
      setGratitude('');
      setFocus('');
      setIntention('');
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save check-in.');
    } finally {
      setSaving(false);
    }
  };

  if (isVaultLocked) {
    return (
      <div className="main-narrow fade-rise">
        <div className="stack-sm" style={{ marginBottom: 18 }}>
          <span className="eyebrow">Daily Practice</span>
          <h1 className="hero-heading">Daily Check-in</h1>
        </div>
        <UnlockCard
          heading="Unlock to view or log check-ins"
          description="Your mood notes, craving scores, and gratitude entries are encrypted inside your local vault."
        />
      </div>
    );
  }

  return (
    <div className="main-narrow stack-lg fade-rise">
      <div className="stack-sm">
        <span className="eyebrow">Daily Practice</span>
        <h1 className="hero-heading">Daily Check-in</h1>
        <p style={{ color: 'var(--ink-secondary)' }}>
          Take one calm minute to notice where you are today. Short, honest entries keep your footing
          light.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="sheet stack-lg">
        <label className="field" style={{ maxWidth: 220 }}>
          <span className="field-label">Date</span>
          <input
            type="date"
            className="input"
            value={checkinDate}
            onChange={(e) => setCheckinDate(e.target.value)}
            required
          />
        </label>

        <div className="field">
          <span className="field-label">How does today feel?</span>
          <div className="scale-row" role="radiogroup" aria-label="Mood rating">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mood === value}
                className={`scale-btn${mood === value ? ' active' : ''}`}
                onClick={() => setMood(value)}
              >
                <strong>{value}</strong>
                <span>{MOOD_LABELS[value]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">Craving or urge intensity (0 = quiet, 5 = strong)</span>
          <div className="row-gap" role="radiogroup" aria-label="Urge intensity">
            {[0, 1, 2, 3, 4, 5].map((level) => (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={urgeLevel === level}
                className={`urge-btn${urgeLevel === level ? ' active' : ''}`}
                onClick={() => setUrgeLevel(level)}
              >
                {level}
              </button>
            ))}
          </div>
          {urgeLevel >= 3 && (
            <div className="callout callout-sage row-between" style={{ marginTop: 6 }}>
              <span style={{ fontSize: '0.9rem' }}>
                Strong urges peak and pass. Take a slow minute to settle your breath first.
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setBreathingOpen(true)}
              >
                <Wind size={14} aria-hidden="true" />
                <span>Try 4-7-8 breathing</span>
              </button>
            </div>
          )}
        </div>

        <label className="field">
          <span className="field-label">One small thing I’m grateful for</span>
          <input
            type="text"
            className="input"
            value={gratitude}
            onChange={(e) => setGratitude(e.target.value)}
            placeholder="Coffee in silence, a kind text, good sleep…"
            maxLength={4000}
          />
        </label>

        <label className="field">
          <span className="field-label">Today’s steady focus</span>
          <input
            type="text"
            className="input"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Rest, honesty, staying away from one trigger…"
            maxLength={4000}
          />
        </label>

        <label className="field">
          <span className="field-label">Support intention (optional)</span>
          <textarea
            className="textarea"
            style={{ minHeight: 84 }}
            value={intention}
            onChange={(e) => setIntention(e.target.value)}
            placeholder="A meeting to attend, someone to call, or a pause to take…"
            maxLength={4000}
          />
        </label>

        {error && <p className="callout callout-danger">{error}</p>}
        {savedNotice && (
          <p className="callout callout-sage row-gap">
            <Check size={16} aria-hidden="true" />
            <span>
              Check-in saved{state.vault.enabled ? ' and encrypted locally' : ' locally'}.
            </span>
          </p>
        )}

        <div className="row-between">
          <span className="field-hint">
            {state.vault.enabled ? 'Stored encrypted (AES-256-GCM)' : 'Stored privately on this device'}
          </span>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save check-in'}
          </button>
        </div>
      </form>

      <section className="stack-md" aria-label="Recent check-ins">
        <h2 className="font-serif" style={{ fontSize: '1.6rem' }}>
          Recent check-ins
        </h2>
        {state.checkins.length === 0 ? (
          <div className="callout">No check-ins yet. Your first one takes less than a minute.</div>
        ) : (
          <div className="stack-sm">
            {state.checkins.map((entry) => {
              const data = decryptedMap[entry.id];
              return (
                <article key={entry.id} className="card stack-sm">
                  <div className="row-between">
                    <div className="row-gap">
                      <strong>{entry.checkinDate}</strong>
                      {data && (
                        <>
                          <span className="pill pill-sage">
                            Mood: {MOOD_LABELS[data.mood] ?? data.mood}
                          </span>
                          <span className="pill pill-amber">Urge: {data.urgeLevel}/5</span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete check-in from ${entry.checkinDate}`}
                      onClick={() => {
                        void deleteDailyCheckin(entry.id);
                      }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                  {data?.gratitude && (
                    <p style={{ color: 'var(--ink-secondary)' }}>
                      <strong>Grateful for:</strong> {data.gratitude}
                    </p>
                  )}
                  {data?.focus && (
                    <p style={{ color: 'var(--ink-secondary)' }}>
                      <strong>Focus:</strong> {data.focus}
                    </p>
                  )}
                  {data?.intention && (
                    <p style={{ color: 'var(--ink-secondary)' }}>
                      <strong>Intention:</strong> {data.intention}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {breathingOpen && (
        <BreathingModal onClose={() => setBreathingOpen(false)} />
      )}
    </div>
  );
}
