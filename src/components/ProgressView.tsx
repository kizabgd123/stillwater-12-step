'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Check,
  Lock,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  ARC_META,
  countArcCompleted,
  countCompletedSteps,
  daysSinceStart,
  getFirstIncompleteStep,
  getStepWorkflowStatus,
  TOTAL_STEPS,
} from '@/lib/progression';
import type {
  AiAnalysisRecord,
  ScoreSummary,
  StepArc,
  StepReview,
  WeeklyDigestPayload,
} from '@/lib/types';
import { useRecovery } from './RecoveryProvider';

const ARCS: StepArc[] = ['foundation', 'renewal', 'practice'];

export function ProgressView() {
  const { state } = useRecovery();
  const { profile, steps, progress, checkins } = state;
  const completedCount = countCompletedSteps(progress);
  const days = daysSinceStart(profile.sobrietyStartDate);
  const firstIncomplete = getFirstIncompleteStep(progress);
  const allComplete = completedCount === TOTAL_STEPS;

  const [score, setScore] = useState<ScoreSummary | null>(null);
  const [reviews, setReviews] = useState<StepReview[]>([]);
  const [analyses, setAnalyses] = useState<AiAnalysisRecord[]>([]);
  const [busyAnalysis, setBusyAnalysis] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadCoordinatorData = useCallback(async () => {
    try {
      const [sRes, rRes, aRes] = await Promise.all([
        fetch('/api/scores', { cache: 'no-store' }),
        fetch('/api/reviews', { cache: 'no-store' }),
        fetch('/api/ai/analyses', { cache: 'no-store' }),
      ]);
      const [sJson, rJson, aJson] = await Promise.all([
        sRes.json(),
        rRes.json(),
        aRes.json(),
      ]);
      setScore(sJson.score ?? null);
      setReviews(rJson.reviews ?? []);
      setAnalyses(aJson.analyses ?? []);
    } catch {
      // keep existing overview visible
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/scores', { cache: 'no-store' }),
      fetch('/api/reviews', { cache: 'no-store' }),
      fetch('/api/ai/analyses', { cache: 'no-store' }),
    ])
      .then(async ([sRes, rRes, aRes]) => {
        const [sJson, rJson, aJson] = await Promise.all([
          sRes.json(),
          rRes.json(),
          aRes.json(),
        ]);
        if (cancelled) return;
        setScore(sJson.score ?? null);
        setReviews(rJson.reviews ?? []);
        setAnalyses(aJson.analyses ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const runAnalysis = async (
    analysisType: 'pulse' | 'weekly' | 'risk',
    sendToContacts = false
  ) => {
    setBusyAnalysis(`${analysisType}-${sendToContacts ? 'send' : 'run'}`);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analysisType, sendToContacts }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not run AI Coordinator analysis.');
        return;
      }
      if (data.score) setScore(data.score);
      if (sendToContacts && analysisType === 'weekly') {
        setNotice(`Weekly digest generated and dispatched to ${(data.outbound ?? []).length} opted-in contact(s).`);
      } else if (sendToContacts && analysisType === 'risk') {
        const queued = (data.queuedAlerts ?? []).length;
        setNotice(
          queued > 0
            ? `High risk signal detected — queued ${queued} discrete alert(s) with grace countdown (review on Circle).`
            : `Risk check complete (level: ${data.analysis?.payload?.level ?? 'low'}).`
        );
      } else {
        setNotice(`AI ${analysisType} analysis saved.`);
      }
      await loadCoordinatorData();
    } finally {
      setBusyAnalysis('');
    }
  };

  const latestWeekly = analyses.find((a) => a.analysisType === 'weekly') as
    | AiAnalysisRecord<WeeklyDigestPayload>
    | undefined;

  return (
    <div className="main-narrow stack-lg fade-rise">
      <div className="stack-sm">
        <span className="eyebrow">Journey Overview &amp; Rhythm Score</span>
        <h1 className="hero-heading">Progress &amp; Milestones</h1>
        <p style={{ color: 'var(--ink-secondary)' }}>
          Recovery is measured in honest rhythm and steady connection, not perfection.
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
            stay grounded with meetings, check-ins, and service.
          </p>
        </div>
      )}

      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-value">
            {completedCount}/{TOTAL_STEPS}
          </span>
          <span className="stat-label">Steps completed</span>
        </div>

        <div className="stat-card">
          <span className="stat-value">{score ? `${score.totalScore}/100` : '—'}</span>
          <span className="stat-label">12-Step Rhythm Score (7d)</span>
        </div>

        <div className="stat-card">
          <span className="stat-value">{score?.checkinStreak ?? 0}d</span>
          <span className="stat-label">Check-in streak</span>
        </div>

        {days !== null ? (
          <div className="stat-card">
            <span className="stat-value">{days}</span>
            <span className="stat-label">Days since start date</span>
          </div>
        ) : (
          <div className="stat-card">
            <span className="stat-value">{checkins.length}</span>
            <span className="stat-label">Daily check-ins logged</span>
          </div>
        )}
      </div>

      {score && (
        <section className="card stack-md" aria-label="12-Step Rhythm Breakdown">
          <div className="row-between">
            <div>
              <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
                Weekly Rhythm Breakdown
              </h2>
              <span className="field-hint">
                {score.weekStart} to {score.weekEnd} · Avg mood: {score.avgMood7d ?? '—'}/5 · Avg urge: {score.avgUrge7d ?? '—'}/5 · Meetings: {score.meetings7d} · Outreach: {score.outreach7d}
              </span>
            </div>
            <Link href="/circle" className="btn btn-secondary btn-sm">
              <span>Log meeting / outreach</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          <div className="stack-md">
            {score.categories.map((cat) => {
              const pct = Math.round((cat.points / cat.maxPoints) * 100);
              return (
                <div key={cat.category} className="stack-sm" style={{ gap: 6 }}>
                  <div className="row-between">
                    <strong>{cat.label}</strong>
                    <span className="field-hint">
                      {cat.points}/{cat.maxPoints} pts
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }} className="stack-sm">
            <span className="eyebrow">4-Week Trend</span>
            <div className="row-gap" style={{ gap: 16 }}>
              {score.weeklyTrend.map((b) => (
                <div key={b.weekStart} className="stat-card" style={{ padding: '12px 14px', flex: '1 1 110px' }}>
                  <strong style={{ fontSize: '1.25rem' }}>{b.total}</strong>
                  <span className="field-hint">{b.weekStart}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="card stack-md" aria-label="AI Coordinator insights">
        <div className="stack-sm" style={{ gap: 2 }}>
          <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
            AI Coordinator &amp; Therapist Digests
          </h2>
          <p className="field-hint">
            Uses your non-journal rhythm signals to surface trends, session topics, and discrete
            check-in alerts without exposing encrypted reflections.
          </p>
        </div>

        <div className="row-gap">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busyAnalysis.length > 0}
            onClick={() => {
              void runAnalysis('pulse', false);
            }}
          >
            <Activity size={14} aria-hidden="true" />
            <span>{busyAnalysis === 'pulse-run' ? 'Analyzing…' : 'Run Rhythm Pulse'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busyAnalysis.length > 0}
            onClick={() => {
              void runAnalysis('weekly', false);
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>{busyAnalysis === 'weekly-run' ? 'Drafting…' : 'Draft Weekly Digest'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busyAnalysis.length > 0}
            onClick={() => {
              void runAnalysis('weekly', true);
            }}
          >
            <Send size={14} aria-hidden="true" />
            <span>{busyAnalysis === 'weekly-send' ? 'Sending…' : 'Send Digest to Circle'}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busyAnalysis.length > 0}
            onClick={() => {
              void runAnalysis('risk', true);
            }}
          >
            <ShieldAlert size={14} aria-hidden="true" />
            <span>{busyAnalysis === 'risk-send' ? 'Checking…' : 'Risk Check'}</span>
          </button>
        </div>

        {error && <p className="callout callout-danger">{error}</p>}
        {notice && <p className="callout callout-sage">{notice}</p>}

        {latestWeekly && (
          <div className="callout stack-sm">
            <strong>{latestWeekly.payload.headline}</strong>
            <p>{latestWeekly.payload.summaryText}</p>
            {latestWeekly.payload.sessionTopics?.length > 0 && (
              <p className="field-hint">
                <strong>Session topics:</strong> {latestWeekly.payload.sessionTopics.join(' · ')}
              </p>
            )}
          </div>
        )}

        {analyses.length > 0 && (
          <div className="stack-sm">
            {analyses.slice(0, 5).map((item) => (
              <div key={item.id} style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
                <div className="row-between">
                  <span className="pill pill-sage">{item.analysisType}</span>
                  <span className="field-hint">
                    {new Date(item.createdAt).toLocaleString()} · {item.modelUsed}
                  </span>
                </div>
                <p style={{ marginTop: 6, color: 'var(--ink-secondary)' }}>{item.summaryText}</p>
              </div>
            ))}
          </div>
        )}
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
          const wf = getStepWorkflowStatus(step.stepNumber, progress, reviews);
          const isDone = wf === 'approved' || wf === 'self_override';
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
                  background: isDone
                    ? 'var(--accent)'
                    : wf === 'locked'
                      ? 'var(--paper-bg)'
                      : 'var(--accent-soft)',
                  color: isDone
                    ? 'var(--accent-ink)'
                    : wf === 'locked'
                      ? 'var(--ink-subtle)'
                      : 'var(--accent)',
                  borderColor: wf === 'locked' ? 'var(--border-strong)' : 'var(--accent)',
                  borderStyle: wf === 'locked' ? 'dashed' : 'solid',
                }}
              >
                {isDone ? <Check size={15} /> : wf === 'locked' ? <Lock size={13} /> : step.stepNumber}
              </span>
              <div className="stack-sm" style={{ gap: 2 }}>
                <strong>
                  Step {step.stepNumber} · {step.principle}
                </strong>
                <span className="field-hint">{step.milestoneLabel}</span>
              </div>
              <span className="field-hint">
                {wf === 'approved' && item?.completedAt
                  ? `Verified · ${new Date(item.completedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                  : wf === 'self_override'
                    ? 'Self-override'
                    : wf === 'pending_therapist'
                      ? 'Pending review'
                      : wf === 'needs_work'
                        ? 'Needs revision'
                        : wf === 'active'
                          ? 'Active'
                          : 'Locked'}
              </span>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
