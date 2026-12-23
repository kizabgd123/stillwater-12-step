'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Flame, Lock, Sparkles } from 'lucide-react';
import { openEnvelope } from '@/lib/crypto';
import {
  ARC_META,
  countArcCompleted,
  countCompletedSteps,
  daysSinceStart,
  getFirstIncompleteStep,
  getLocalTodayIso,
  getStepAccessStatus,
  TOTAL_STEPS,
} from '@/lib/progression';
import {
  computeStreaks,
  DAILY_RITUAL_DEFINITIONS,
  getRecentIsoDates,
} from '@/lib/rituals';
import type { CheckinData, StepArc } from '@/lib/types';
import { MilestoneBadges } from './MilestoneBadges';
import { useRecovery } from './RecoveryProvider';

const ARCS: StepArc[] = ['foundation', 'renewal', 'practice'];

interface TrendPoint {
  date: string;
  label: string;
  mood: number | null;
  urge: number | null;
}

function buildPolyline(points: Array<{ x: number; y: number } | null>): string {
  return points
    .filter((p): p is { x: number; y: number } => p !== null)
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
}

function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function ProgressView() {
  const { state, vaultKey, isVaultLocked } = useRecovery();
  const { profile, steps, progress, checkins, reflections, rituals } = state;
  const completedCount = countCompletedSteps(progress);
  const days = daysSinceStart(profile.sobrietyStartDate);
  const firstIncomplete = getFirstIncompleteStep(progress);
  const allComplete = completedCount === TOTAL_STEPS;
  const todayIso = useMemo(() => getLocalTodayIso(), []);

  const [decryptedCheckins, setDecryptedCheckins] = useState<Record<string, CheckinData>>({});

  useEffect(() => {
    let cancelled = false;
    async function decryptAll() {
      const next: Record<string, CheckinData> = {};
      for (const item of checkins) {
        if (!item.envelope.encrypted) {
          next[item.id] = item.envelope.data;
        } else if (vaultKey) {
          try {
            const plain = await openEnvelope<CheckinData>(item.envelope, vaultKey);
            if (plain) next[item.id] = plain;
          } catch {
            // skip unreadable entries
          }
        }
      }
      if (!cancelled) setDecryptedCheckins(next);
    }
    void decryptAll();
    return () => {
      cancelled = true;
    };
  }, [checkins, vaultKey]);

  const activityByDate = useMemo(() => {
    const map = new Map<string, number>();
    const bump = (date: string) => map.set(date, (map.get(date) ?? 0) + 1);
    const seenRituals = new Set<string>();
    for (const r of rituals) {
      if (r.completed) {
        const key = `${r.ritualDate}:${r.ritualKey}`;
        if (!seenRituals.has(key)) {
          seenRituals.add(key);
          bump(r.ritualDate);
        }
      }
    }
    for (const ref of reflections) {
      const key = `${ref.reflectionDate}:daily_reflection`;
      if (!seenRituals.has(key)) {
        seenRituals.add(key);
        bump(ref.reflectionDate);
      }
    }
    for (const ch of checkins) {
      const key = `${ch.checkinDate}:daily_checkin`;
      if (!seenRituals.has(key)) {
        seenRituals.add(key);
        bump(ch.checkinDate);
      }
    }
    return map;
  }, [checkins, reflections, rituals]);

  const streaks = useMemo(
    () => computeStreaks(activityByDate.keys(), todayIso),
    [activityByDate, todayIso]
  );

  const recent14 = useMemo(() => getRecentIsoDates(todayIso, 14), [todayIso]);
  const recent28 = useMemo(() => getRecentIsoDates(todayIso, 28), [todayIso]);

  const trendPoints = useMemo<TrendPoint[]>(() => {
    const byDate = new Map<string, CheckinData[]>();
    for (const item of checkins) {
      const plain = decryptedCheckins[item.id];
      if (!plain) continue;
      const list = byDate.get(item.checkinDate) ?? [];
      list.push(plain);
      byDate.set(item.checkinDate, list);
    }
    return recent14.map((date) => {
      const list = byDate.get(date);
      if (!list || list.length === 0) {
        return { date, label: formatShortDate(date), mood: null, urge: null };
      }
      const avgMood = list.reduce((sum, x) => sum + x.mood, 0) / list.length;
      const avgUrge = list.reduce((sum, x) => sum + x.urgeLevel, 0) / list.length;
      return {
        date,
        label: formatShortDate(date),
        mood: Number(avgMood.toFixed(1)),
        urge: Number(avgUrge.toFixed(1)),
      };
    });
  }, [checkins, decryptedCheckins, recent14]);

  const hasTrendData = trendPoints.some((p) => p.mood !== null || p.urge !== null);

  const ritualStats = useMemo(() => {
    const windowSet = new Set(recent14);
    const completionByKey = new Map<string, Set<string>>();
    for (const def of DAILY_RITUAL_DEFINITIONS) {
      completionByKey.set(def.key, new Set());
    }
    for (const r of rituals) {
      if (r.completed && windowSet.has(r.ritualDate)) {
        completionByKey.get(r.ritualKey)?.add(r.ritualDate);
      }
    }
    for (const ref of reflections) {
      if (windowSet.has(ref.reflectionDate)) {
        completionByKey.get('daily_reflection')?.add(ref.reflectionDate);
      }
    }
    for (const ch of checkins) {
      if (windowSet.has(ch.checkinDate)) {
        completionByKey.get('daily_checkin')?.add(ch.checkinDate);
      }
    }
    return DAILY_RITUAL_DEFINITIONS.map((def) => {
      const count = completionByKey.get(def.key)?.size ?? 0;
      return {
        ...def,
        count,
        pct: Math.round((count / 14) * 100),
      };
    });
  }, [checkins, recent14, reflections, rituals]);

  // SVG coordinate constants for 14-day chart
  const chartW = 640;
  const chartH = 190;
  const padL = 32;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const xForIndex = (i: number) => padL + (i / Math.max(1, recent14.length - 1)) * innerW;
  const yForValue = (val: number) => padT + (1 - val / 5) * innerH;

  const moodCoords = trendPoints.map((p, i) =>
    p.mood !== null ? { x: xForIndex(i), y: yForValue(p.mood) } : null
  );
  const urgeCoords = trendPoints.map((p, i) =>
    p.urge !== null ? { x: xForIndex(i), y: yForValue(p.urge) } : null
  );

  return (
    <div className="main-narrow stack-lg fade-rise">
      <div className="stack-sm">
        <span className="eyebrow">Journey Overview</span>
        <h1 className="hero-heading">Progress &amp; Milestones</h1>
        <p style={{ color: 'var(--ink-secondary)' }}>
          Recovery is measured in honest moments, not perfection. Every small step counts.
        </p>
      </div>

      {allComplete && (
        <div className="callout callout-sage stack-sm">
          <div className="row-gap">
            <Sparkles size={20} color="var(--accent)" aria-hidden="true" />
            <strong style={{ fontSize: '1.08rem' }}>All 12 steps completed</strong>
          </div>
          <p style={{ color: 'var(--ink-secondary)' }}>
            You completed the full 12-Step arc. Keep carrying these principles into everyday life,
            revisit any step whenever helpful, and stay supported through daily check-ins.
          </p>
        </div>
      )}

      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-value row-gap" style={{ gap: 8 }}>
            <span>{streaks.currentStreak}</span>
            {streaks.currentStreak > 0 && <Flame size={22} color="var(--amber)" aria-hidden="true" />}
          </span>
          <span className="stat-label">Current daily streak</span>
        </div>

        <div className="stat-card">
          <span className="stat-value">{streaks.longestStreak}</span>
          <span className="stat-label">Longest streak</span>
        </div>

        <div className="stat-card">
          <span className="stat-value">{streaks.totalActiveDays}</span>
          <span className="stat-label">Active recovery days</span>
        </div>

        <div className="stat-card">
          <span className="stat-value">
            {completedCount}/{TOTAL_STEPS}
          </span>
          <span className="stat-label">Steps completed</span>
        </div>

        <div className="stat-card">
          <span className="stat-value">{reflections.length}</span>
          <span className="stat-label">Morning reflections</span>
        </div>

        <div className="stat-card">
          <span className="stat-value">{days !== null ? days : checkins.length}</span>
          <span className="stat-label">
            {days !== null ? 'Days since start date' : 'Daily check-ins logged'}
          </span>
        </div>
      </div>

      <MilestoneBadges />

      <section className="card stack-md" aria-label="14-day mood and urge trend">
        <div className="row-between">
          <div className="stack-sm" style={{ gap: 2 }}>
            <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
              Mood &amp; urge trend (14 days)
            </h2>
            <span className="field-hint">
              Mood scale 1–5 alongside craving intensity 0–5 from your daily check-ins.
            </span>
          </div>
          <div className="row-gap" style={{ fontSize: '0.84rem' }}>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: 'var(--accent)' }} />
              Mood
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: 'var(--amber)' }} />
              Urge
            </span>
          </div>
        </div>

        {isVaultLocked ? (
          <div className="callout row-between">
            <span className="row-gap" style={{ gap: 8 }}>
              <Lock size={15} aria-hidden="true" />
              <span>Unlock your vault to display your encrypted mood and urge chart.</span>
            </span>
            <Link href="/settings" className="btn btn-secondary btn-sm">
              Unlock vault
            </Link>
          </div>
        ) : !hasTrendData ? (
          <div className="callout row-between">
            <span>Log a daily check-in to start seeing your 14-day mood and urge trend here.</span>
            <Link href="/check-in" className="btn btn-secondary btn-sm">
              <span>Daily check-in</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="chart-wrap">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              role="img"
              aria-label="14-day line chart of mood and urge ratings"
              className="trend-svg"
            >
              {[0, 1, 2, 3, 4, 5].map((tick) => {
                const y = yForValue(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      x2={chartW - padR}
                      y1={y}
                      y2={y}
                      stroke="var(--border)"
                      strokeDasharray={tick === 0 ? undefined : '3 4'}
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="11"
                      fill="var(--ink-subtle)"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              <polyline
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={buildPolyline(moodCoords)}
              />
              <polyline
                fill="none"
                stroke="var(--amber)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={buildPolyline(urgeCoords)}
              />

              {trendPoints.map((p, i) => {
                const x = xForIndex(i);
                const showTick = i === 0 || i === 4 || i === 9 || i === recent14.length - 1;
                return (
                  <g key={p.date}>
                    {p.mood !== null && (
                      <circle
                        cx={x}
                        cy={yForValue(p.mood)}
                        r="4"
                        fill="var(--accent)"
                        stroke="var(--surface)"
                        strokeWidth="1.5"
                      >
                        <title>{`${p.label} — Mood: ${p.mood}/5`}</title>
                      </circle>
                    )}
                    {p.urge !== null && (
                      <circle
                        cx={x}
                        cy={yForValue(p.urge)}
                        r="4"
                        fill="var(--amber)"
                        stroke="var(--surface)"
                        strokeWidth="1.5"
                      >
                        <title>{`${p.label} — Urge: ${p.urge}/5`}</title>
                      </circle>
                    )}
                    {showTick && (
                      <text
                        x={x}
                        y={chartH - 8}
                        textAnchor={i === 0 ? 'start' : i === recent14.length - 1 ? 'end' : 'middle'}
                        fontSize="11"
                        fill="var(--ink-subtle)"
                      >
                        {p.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </section>

      <section className="card stack-md" aria-label="28-day consistency heatmap">
        <div className="row-between">
          <div className="stack-sm" style={{ gap: 2 }}>
            <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
              Consistency (last 28 days)
            </h2>
            <span className="field-hint">
              Darker squares reflect more daily rituals, reflections, or check-ins completed that day.
            </span>
          </div>
          <div className="row-gap" style={{ gap: 6, fontSize: '0.78rem', color: 'var(--ink-subtle)' }}>
            <span>Less</span>
            <span className="heat-swatch level-0" aria-hidden="true" />
            <span className="heat-swatch level-1" aria-hidden="true" />
            <span className="heat-swatch level-2" aria-hidden="true" />
            <span className="heat-swatch level-3" aria-hidden="true" />
            <span>More</span>
          </div>
        </div>

        <div className="heatmap-grid" role="img" aria-label="28-day recovery activity heatmap">
          {recent28.map((date) => {
            const count = activityByDate.get(date) ?? 0;
            const level = count === 0 ? 0 : count <= 1 ? 1 : count <= 3 ? 2 : 3;
            return (
              <div
                key={date}
                className={`heat-cell level-${level}${date === todayIso ? ' today' : ''}`}
                title={`${formatShortDate(date)}: ${count} ${count === 1 ? 'ritual' : 'rituals'}`}
              >
                <span className="heat-date">{date.slice(8)}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card stack-md" aria-label="Daily ritual breakdown">
        <div className="stack-sm" style={{ gap: 2 }}>
          <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
            Daily rituals (last 14 days)
          </h2>
          <span className="field-hint">Steady practice builds quiet resilience over time.</span>
        </div>

        <div className="stack-md">
          {ritualStats.map((stat) => (
            <div key={stat.key} className="stack-sm" style={{ gap: 6 }}>
              <div className="row-between">
                <strong>{stat.title}</strong>
                <span className="field-hint">{stat.count}/14 days</span>
              </div>
              <div className="progress-track" aria-label={`${stat.title}: ${stat.count} of 14 days`}>
                <div className="progress-fill" style={{ width: `${stat.pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card stack-md" aria-label="Arc milestones">
        <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
          Recovery arcs
        </h2>
        <div className="stack-md">
          {ARCS.map((arcKey) => {
            const meta = ARC_META[arcKey];
            const counts = countArcCompleted(arcKey, progress);
            const pct = Math.round((counts.completed / counts.total) * 100);
            return (
              <div key={arcKey} className="stack-sm" style={{ gap: 6 }}>
                <div className="row-between">
                  <div>
                    <strong>{meta.label}</strong>{' '}
                    <span className="field-hint">
                      (Steps {meta.steps[0]}–{meta.steps[1]})
                    </span>
                  </div>
                  <span className="field-hint">
                    {counts.completed}/{counts.total} complete
                  </span>
                </div>
                <div className="progress-track" aria-label={`${meta.label}: ${pct}% complete`}>
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card stack-sm" aria-label="Milestone ledger">
        <div className="row-between" style={{ marginBottom: 8 }}>
          <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
            All 12 milestones
          </h2>
          {firstIncomplete && (
            <Link href={`/steps/${firstIncomplete}`} className="btn btn-secondary btn-sm">
              <span>Continue Step {firstIncomplete}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          )}
        </div>

        {steps.map((step) => {
          const item = progress.find((p) => p.stepNumber === step.stepNumber);
          const status = getStepAccessStatus(step.stepNumber, progress);
          return (
            <Link
              key={step.stepNumber}
              href={`/steps/${step.stepNumber}`}
              className="ledger-row"
            >
              <span
                className="spine-node"
                style={{
                  width: 34,
                  height: 34,
                  fontSize: '0.92rem',
                  background: status === 'completed' ? 'var(--accent)' : status === 'current' ? 'var(--accent-soft)' : 'var(--paper-bg)',
                  color: status === 'completed' ? 'var(--accent-ink)' : status === 'current' ? 'var(--accent)' : 'var(--ink-subtle)',
                  borderColor: status === 'preview' ? 'var(--border-strong)' : 'var(--accent)',
                  borderStyle: status === 'preview' ? 'dashed' : 'solid',
                }}
              >
                {status === 'completed' ? <Check size={15} /> : step.stepNumber}
              </span>
              <div className="stack-sm" style={{ gap: 2 }}>
                <strong>
                  Step {step.stepNumber} · {step.principle}
                </strong>
                <span className="field-hint">{step.milestoneLabel}</span>
              </div>
              <span className="field-hint">
                {item?.completed && item.completedAt
                  ? new Date(item.completedAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })
                  : status === 'current'
                    ? 'Current'
                    : 'Preview'}
              </span>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
