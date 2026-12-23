'use client';

import Link from 'next/link';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import {
  ARC_META,
  countArcCompleted,
  countCompletedSteps,
  daysSinceStart,
  getFirstIncompleteStep,
  getStepAccessStatus,
  TOTAL_STEPS,
} from '@/lib/progression';
import type { StepArc } from '@/lib/types';
import { useRecovery } from './RecoveryProvider';

const ARCS: StepArc[] = ['foundation', 'renewal', 'practice'];

export function ProgressView() {
  const { state } = useRecovery();
  const { profile, steps, progress, checkins } = state;
  const completedCount = countCompletedSteps(progress);
  const days = daysSinceStart(profile.sobrietyStartDate);
  const firstIncomplete = getFirstIncompleteStep(progress);
  const allComplete = completedCount === TOTAL_STEPS;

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
          <span className="stat-value">
            {completedCount}/{TOTAL_STEPS}
          </span>
          <span className="stat-label">Steps completed</span>
        </div>

        <div className="stat-card">
          <span className="stat-value">{checkins.length}</span>
          <span className="stat-label">Daily check-ins logged</span>
        </div>

        {days !== null ? (
          <div className="stat-card">
            <span className="stat-value">{days}</span>
            <span className="stat-label">Days since start date</span>
          </div>
        ) : (
          <div className="stat-card">
            <span className="stat-value">
              {progress.filter((p) => p.actionCompleted).length}
            </span>
            <span className="stat-label">Practical actions done</span>
          </div>
        )}
      </div>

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
