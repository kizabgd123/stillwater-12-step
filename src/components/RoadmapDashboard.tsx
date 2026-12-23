'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarHeart, Check, Eye, MessageCircleHeart, Sparkles, Sunrise, Wind } from 'lucide-react';
import { useRecovery } from './RecoveryProvider';
import { BreathingModal } from './BreathingWidget';
import { DailyRitualsCard } from './DailyRitualsCard';
import { MilestoneCelebrationBanner } from './MilestoneCelebrationBanner';
import { getQuoteOfTheDay } from '@/lib/daily-quotes';
import {
  ARC_META,
  countCompletedSteps,
  getFirstIncompleteStep,
  getLocalTodayIso,
  getStepAccessStatus,
  TOTAL_STEPS,
} from '@/lib/progression';
import type { StepArc } from '@/lib/types';

const ARCS: StepArc[] = ['foundation', 'renewal', 'practice'];

export function RoadmapDashboard() {
  const { state } = useRecovery();
  const [breathingOpen, setBreathingOpen] = useState(false);
  const { profile, steps, progress } = state;
  const completedCount = countCompletedSteps(progress);
  const currentStepNum = getFirstIncompleteStep(progress);
  const currentStep = currentStepNum ? steps.find((s) => s.stepNumber === currentStepNum) : null;
  const framing = profile.framing;
  const todayIso = getLocalTodayIso();
  const dailyQuote = getQuoteOfTheDay(todayIso, 'all');
  const reflectedToday = state.reflections.some((r) => r.reflectionDate === todayIso);

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - completedCount / TOTAL_STEPS);

  const greeting = profile.displayName
    ? `Welcome back, ${profile.displayName}.`
    : 'One steady step at a time.';

  return (
    <div className="fade-rise">
      <section className="roadmap-hero">
        <div className="hero-intro">
          <div className="stack-sm">
            <span className="eyebrow">12-Step Roadmap</span>
            <h1 className="hero-heading">{greeting}</h1>
            <p style={{ color: 'var(--ink-secondary)', maxWidth: '46ch' }}>
              Move through the steps sequentially at your own pace. Upcoming steps remain open for
              quiet preview, and every reflection stays private to your account.
            </p>
          </div>

          <div className="row-gap" style={{ gap: 22 }}>
            <div className="ring-row">
              <div className="ring-wrap" aria-hidden="true">
                <svg width="80" height="80" viewBox="0 0 80 80">
                  <circle
                    cx="40"
                    cy="40"
                    r={radius}
                    fill="none"
                    stroke="var(--border)"
                    strokeWidth="6"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r={radius}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    transform="rotate(-90 40 40)"
                    style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                  />
                </svg>
                <span className="ring-center">
                  {completedCount}/{TOTAL_STEPS}
                </span>
              </div>
              <div className="stack-sm" style={{ gap: 2 }}>
                <strong style={{ fontSize: '0.98rem' }}>
                  {completedCount === TOTAL_STEPS
                    ? 'All 12 steps completed'
                    : `${completedCount} of ${TOTAL_STEPS} completed`}
                </strong>
                <div className="row-gap" style={{ gap: 14 }}>
                  <Link
                    href="/check-in"
                    className="row-gap"
                    style={{ gap: 6, color: 'var(--accent)', fontSize: '0.9rem', fontWeight: 700 }}
                  >
                    <CalendarHeart size={15} aria-hidden="true" />
                    <span>Daily check-in</span>
                  </Link>
                  <Link
                    href="/companion"
                    className="row-gap"
                    style={{ gap: 6, color: 'var(--accent)', fontSize: '0.9rem', fontWeight: 700 }}
                  >
                    <MessageCircleHeart size={15} aria-hidden="true" />
                    <span>{state.aiConfig.hasApiKey ? 'AI Companion' : 'Set up AI Companion'}</span>
                  </Link>
                  <button
                    type="button"
                    className="link-btn row-gap"
                    onClick={() => setBreathingOpen(true)}
                    style={{ gap: 6, color: 'var(--accent)', fontSize: '0.9rem', fontWeight: 700 }}
                  >
                    <Wind size={15} aria-hidden="true" />
                    <span>Pause &amp; breathe</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="current-step-card">
          {currentStep ? (
            <>
              <div className="stack-sm">
                <span className="pill pill-sage" style={{ width: 'fit-content' }}>
                  Current focus · Step {currentStep.stepNumber} · {currentStep.principle}
                </span>
                <h2 className="font-serif" style={{ fontSize: '1.45rem', lineHeight: 1.32 }}>
                  {framing === 'traditional'
                    ? currentStep.titleTraditional
                    : currentStep.titleSecular}
                </h2>
                <p style={{ color: 'var(--ink-secondary)', fontSize: '0.95rem' }}>
                  {framing === 'traditional'
                    ? currentStep.summaryTraditional
                    : currentStep.summarySecular}
                </p>
              </div>
              <Link
                href={`/steps/${currentStep.stepNumber}`}
                className="btn btn-primary"
                style={{ width: 'fit-content' }}
              >
                <span>
                  {completedCount === 0
                    ? `Begin Step ${currentStep.stepNumber}`
                    : `Continue Step ${currentStep.stepNumber}`}
                </span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </>
          ) : (
            <>
              <div className="stack-sm">
                <span className="pill pill-sage" style={{ width: 'fit-content' }}>
                  <Sparkles size={14} aria-hidden="true" />
                  Milestone Complete
                </span>
                <h2 className="font-serif" style={{ fontSize: '1.55rem', lineHeight: 1.28 }}>
                  You have walked through all twelve steps.
                </h2>
                <p style={{ color: 'var(--ink-secondary)', fontSize: '0.95rem' }}>
                  Revisit any reflection whenever life gets loud, or stay grounded with daily check-ins.
                </p>
              </div>
              <div className="row-gap">
                <Link href="/progress" className="btn btn-primary">
                  <span>View progress overview</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <Link href="/check-in" className="btn btn-secondary">
                  <span>Daily check-in</span>
                </Link>
              </div>
            </>
          )}
        </div>
      </section>

      <MilestoneCelebrationBanner />

      <section
        className={`morning-banner ${dailyQuote.category}`}
        aria-label="Morning reflection quote"
      >
        <div className="morning-banner-copy">
          <div className="row-gap" style={{ gap: 8 }}>
            <span className="eyebrow row-gap" style={{ gap: 5 }}>
              <Sunrise size={14} aria-hidden="true" />
              <span>Morning Reflection</span>
            </span>
            <span
              className={`pill ${dailyQuote.category === 'stoic' ? 'pill-amber' : 'pill-sage'}`}
            >
              {dailyQuote.category === 'stoic' ? 'Stoic' : 'Recovery'} · {dailyQuote.theme}
            </span>
            {reflectedToday && (
              <span className="pill pill-sage">
                <Check size={12} aria-hidden="true" />
                Reflected today
              </span>
            )}
          </div>
          <p className="morning-banner-quote">“{dailyQuote.text}”</p>
          <span className="field-hint">
            — {dailyQuote.author}, {dailyQuote.source}
          </span>
        </div>

        <Link href="/reflections" className="btn btn-secondary btn-sm">
          <span>{reflectedToday ? 'Open journal' : 'Reflect this morning'}</span>
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </section>

      <DailyRitualsCard />

      {ARCS.map((arcKey) => {
        const meta = ARC_META[arcKey];
        const arcSteps = steps.filter((s) => s.arc === arcKey);
        return (
          <section key={arcKey} className="arc-section" aria-label={meta.label}>
            <div className="arc-header">
              <div>
                <h2 className="arc-title">{meta.label}</h2>
                <p className="arc-subtitle">{meta.subtitle}</p>
              </div>
              <span className="field-hint">
                Steps {meta.steps[0]}–{meta.steps[1]}
              </span>
            </div>

            <div className="spine-list">
              {arcSteps.map((step) => {
                const status = getStepAccessStatus(step.stepNumber, progress);
                const title =
                  framing === 'traditional' ? step.titleTraditional : step.titleSecular;
                return (
                  <Link
                    key={step.stepNumber}
                    href={`/steps/${step.stepNumber}`}
                    className={`spine-item ${status}`}
                    data-testid={`roadmap-step-${step.stepNumber}`}
                  >
                    <div className="spine-node" aria-hidden="true">
                      {status === 'completed' ? (
                        <Check size={18} strokeWidth={2.5} />
                      ) : (
                        step.stepNumber
                      )}
                    </div>

                    <div className="spine-body">
                      <div className="spine-meta">
                        <span className="eyebrow" style={{ color: status === 'preview' ? 'var(--ink-subtle)' : 'var(--accent)' }}>
                          Step {step.stepNumber} · {step.principle}
                        </span>
                        {status === 'completed' && (
                          <span className="pill pill-sage">{step.milestoneLabel}</span>
                        )}
                      </div>
                      <span className="spine-title">{title}</span>
                    </div>

                    <span className="spine-status">
                      {status === 'completed' && (
                        <>
                          <Check size={15} aria-hidden="true" />
                          <span>Completed</span>
                        </>
                      )}
                      {status === 'current' && (
                        <>
                          <span>Open step</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </>
                      )}
                      {status === 'preview' && (
                        <>
                          <Eye size={14} aria-hidden="true" />
                          <span>Preview · After Step {step.stepNumber - 1}</span>
                        </>
                      )}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}

      {breathingOpen && (
        <BreathingModal onClose={() => setBreathingOpen(false)} />
      )}
    </div>
  );
}
