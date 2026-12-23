'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Flame } from 'lucide-react';
import { getLocalTodayIso } from '@/lib/progression';
import {
  computeStreaks,
  DAILY_RITUAL_DEFINITIONS,
  type RitualKey,
} from '@/lib/rituals';
import { useRecovery } from './RecoveryProvider';

const TIME_LABELS: Record<'morning' | 'daytime' | 'evening', string> = {
  morning: 'Morning',
  daytime: 'Daytime',
  evening: 'Evening',
};

export function DailyRitualsCard() {
  const { state, toggleDailyRitual } = useRecovery();
  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState('');

  const completedTodaySet = useMemo(() => {
    const set = new Set<string>();
    for (const r of state.rituals) {
      if (r.ritualDate === todayIso && r.completed) set.add(r.ritualKey);
    }
    if (state.reflections.some((r) => r.reflectionDate === todayIso)) {
      set.add('daily_reflection');
    }
    if (state.checkins.some((c) => c.checkinDate === todayIso)) {
      set.add('daily_checkin');
    }
    return set;
  }, [state.checkins, state.reflections, state.rituals, todayIso]);

  const activeDates = useMemo(() => {
    const dates = new Set<string>();
    for (const r of state.rituals) {
      if (r.completed) dates.add(r.ritualDate);
    }
    for (const ref of state.reflections) dates.add(ref.reflectionDate);
    for (const ch of state.checkins) dates.add(ch.checkinDate);
    return dates;
  }, [state.checkins, state.reflections, state.rituals]);

  const streaks = useMemo(() => computeStreaks(activeDates, todayIso), [activeDates, todayIso]);
  const completedCount = DAILY_RITUAL_DEFINITIONS.filter((d) => completedTodaySet.has(d.key)).length;
  const totalCount = DAILY_RITUAL_DEFINITIONS.length;
  const pct = Math.round((completedCount / totalCount) * 100);

  const handleToggle = async (key: RitualKey) => {
    const nextCompleted = !completedTodaySet.has(key);
    setBusyKey(key);
    setError('');
    try {
      await toggleDailyRitual(todayIso, key, nextCompleted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update daily ritual.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="card rituals-card stack-md" aria-label="Daily rituals checklist">
      <div className="row-between">
        <div className="stack-sm" style={{ gap: 2 }}>
          <span className="eyebrow">Daily Rituals</span>
          <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
            Steady anchors for today
          </h2>
        </div>

        <div className="row-gap">
          <span className="pill pill-amber" title="Consecutive days with at least one ritual, reflection, or check-in">
            <Flame size={13} aria-hidden="true" />
            <span>
              {streaks.currentStreak} {streaks.currentStreak === 1 ? 'day' : 'days'} streak
            </span>
          </span>
          <span className={`pill${completedCount === totalCount ? ' pill-sage' : ''}`}>
            {completedCount === totalCount && <Check size={12} aria-hidden="true" />}
            <span>
              {completedCount}/{totalCount} today
            </span>
          </span>
        </div>
      </div>

      <div className="progress-track" aria-label={`Daily rituals: ${pct}% complete`}>
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      {error && <p className="callout callout-danger">{error}</p>}

      <div className="rituals-grid">
        {DAILY_RITUAL_DEFINITIONS.map((ritual) => {
          const done = completedTodaySet.has(ritual.key);
          const isBusy = busyKey === ritual.key;
          return (
            <div key={ritual.key} className={`ritual-item${done ? ' done' : ''}`}>
              <button
                type="button"
                className={`ritual-check${done ? ' checked' : ''}`}
                aria-pressed={done}
                aria-label={`${done ? 'Unmark' : 'Mark'} ${ritual.title} complete`}
                disabled={isBusy}
                onClick={() => {
                  void handleToggle(ritual.key);
                }}
              >
                {done && <Check size={14} strokeWidth={2.6} aria-hidden="true" />}
              </button>

              <div className="ritual-copy">
                <div className="row-gap" style={{ gap: 6 }}>
                  <span className="ritual-title">{ritual.title}</span>
                  <span className="ritual-time">{TIME_LABELS[ritual.timeOfDay]}</span>
                </div>
                <span className="field-hint" style={{ fontSize: '0.82rem', lineHeight: 1.4 }}>
                  {ritual.description}
                </span>
              </div>

              {ritual.href && (
                <Link
                  href={ritual.href}
                  className="ritual-link"
                  aria-label={`Open ${ritual.title}`}
                  title={`Open ${ritual.title}`}
                >
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
