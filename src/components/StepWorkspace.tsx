'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  Lock,
  MessageCircleHeart,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import { openEnvelope } from '@/lib/crypto';
import {
  getFirstIncompleteStep,
  getLatestReviewForStep,
  getStepAccessStatus,
  TOTAL_STEPS,
} from '@/lib/progression';
import type {
  Framing,
  RecoveryStep,
  StepProgress,
  StepReflectionData,
  StepReview,
} from '@/lib/types';
import { useRecovery } from './RecoveryProvider';
import { UnlockCard } from './UnlockCard';

const EMPTY_REFLECTION: StepReflectionData = {
  answers: {},
  actionNote: '',
  notes: '',
};

export function StepWorkspace({ stepNumber }: { stepNumber: number }) {
  const { state, vaultKey, isVaultLocked } = useRecovery();
  const step = state.steps.find((s) => s.stepNumber === stepNumber);
  const progress = state.progress.find((p) => p.stepNumber === stepNumber);

  if (!step || !progress) {
    return (
      <div className="main-narrow sheet stack-md">
        <h1 className="font-serif">Step not found</h1>
        <Link href="/" className="btn btn-secondary" style={{ width: 'fit-content' }}>
          Back to roadmap
        </Link>
      </div>
    );
  }

  return (
    <StepWorkspaceInner
      key={`${stepNumber}-${vaultKey ? 'unlocked' : 'none'}-${state.vault.enabled ? 'enc' : 'plain'}`}
      step={step}
      progress={progress}
      allProgress={state.progress}
      defaultFraming={state.profile.framing}
      isVaultLocked={isVaultLocked}
      vaultEnabled={state.vault.enabled}
      vaultKey={vaultKey}
    />
  );
}

function StepWorkspaceInner({
  step,
  progress,
  allProgress,
  defaultFraming,
  isVaultLocked,
  vaultEnabled,
  vaultKey,
}: {
  step: RecoveryStep;
  progress: StepProgress;
  allProgress: StepProgress[];
  defaultFraming: Framing;
  isVaultLocked: boolean;
  vaultEnabled: boolean;
  vaultKey: CryptoKey | null;
}) {
  const { saveStepUpdate, patchProfile, refreshState } = useRecovery();
  const [framing, setFraming] = useState<Framing>(defaultFraming);
  const status = getStepAccessStatus(step.stepNumber, allProgress);
  const isReadOnlyPreview = status === 'preview';
  const firstIncomplete = getFirstIncompleteStep(allProgress) ?? 1;

  const initialPlain =
    progress.reflectionEnvelope && !progress.reflectionEnvelope.encrypted
      ? progress.reflectionEnvelope.data
      : EMPTY_REFLECTION;

  const [reflection, setReflection] = useState<StepReflectionData>(initialPlain);
  const [actionCompleted, setActionCompleted] = useState<boolean>(progress.actionCompleted);
  const [decrypting, setDecrypting] = useState<boolean>(
    Boolean(progress.reflectionEnvelope?.encrypted && vaultKey)
  );
  const [saveLabel, setSaveLabel] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [toggling, setToggling] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [verificationEnabled, setVerificationEnabled] = useState(false);
  const [latestReview, setLatestReview] = useState<StepReview | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestReflectionRef = useRef<StepReflectionData>(reflection);

  useEffect(() => {
    latestReflectionRef.current = reflection;
  }, [reflection]);

  const loadReviewState = useCallback(async () => {
    try {
      const [mRes, rRes] = await Promise.all([
        fetch('/api/messaging/config', { cache: 'no-store' }),
        fetch('/api/reviews', { cache: 'no-store' }),
      ]);
      const [mJson, rJson] = await Promise.all([mRes.json(), rRes.json()]);
      if (mJson?.messagingConfig) {
        setVerificationEnabled(Boolean(mJson.messagingConfig.verificationEnabled));
      }
      if (Array.isArray(rJson?.reviews)) {
        setLatestReview(getLatestReviewForStep(step.stepNumber, rJson.reviews as StepReview[]));
      }
    } catch {
      // ignore non-fatal load errors
    }
  }, [step.stepNumber]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/messaging/config', { cache: 'no-store' }),
      fetch('/api/reviews', { cache: 'no-store' }),
    ])
      .then(async ([mRes, rRes]) => {
        const [mJson, rJson] = await Promise.all([mRes.json(), rRes.json()]);
        if (cancelled) return;
        if (mJson?.messagingConfig) {
          setVerificationEnabled(Boolean(mJson.messagingConfig.verificationEnabled));
        }
        if (Array.isArray(rJson?.reviews)) {
          setLatestReview(getLatestReviewForStep(step.stepNumber, rJson.reviews as StepReview[]));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [step.stepNumber]);

  useEffect(() => {
    const env = progress.reflectionEnvelope;
    if (!env || !env.encrypted || !vaultKey) return;
    let cancelled = false;
    openEnvelope<StepReflectionData>(env, vaultKey)
      .then((data) => {
        if (!cancelled && data) {
          setReflection(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Unable to decrypt this step reflection with the current vault key.');
        }
      })
      .finally(() => {
        if (!cancelled) setDecrypting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [progress.reflectionEnvelope, vaultKey]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const persistReflection = useCallback(
    async (data: StepReflectionData) => {
      if (isReadOnlyPreview || isVaultLocked) return;
      setSaveLabel('Saving…');
      setError('');
      try {
        await saveStepUpdate(step.stepNumber, { reflection: data });
        setSaveLabel(vaultEnabled ? 'Encrypted & saved locally' : 'Saved locally');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save reflection.');
        setSaveLabel('');
      }
    },
    [isReadOnlyPreview, isVaultLocked, saveStepUpdate, step.stepNumber, vaultEnabled]
  );

  const scheduleSave = useCallback(
    (next: StepReflectionData) => {
      setReflection(next);
      latestReflectionRef.current = next;
      setSaveLabel('Unsaved changes…');
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        void persistReflection(next);
      }, 450);
    },
    [persistReflection]
  );

  const flushSave = async () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (!isReadOnlyPreview && !isVaultLocked) {
      await persistReflection(latestReflectionRef.current);
    }
  };

  const handleFramingChange = (next: Framing) => {
    setFraming(next);
    void patchProfile({ framing: next });
  };

  const handleToggleAction = async () => {
    if (isReadOnlyPreview) return;
    const next = !actionCompleted;
    setActionCompleted(next);
    setError('');
    try {
      await saveStepUpdate(step.stepNumber, { actionCompleted: next });
    } catch (err) {
      setActionCompleted(!next);
      setError(err instanceof Error ? err.message : 'Could not update practical action.');
    }
  };

  const handleToggleComplete = async () => {
    if (isReadOnlyPreview) return;
    setToggling(true);
    setError('');
    setNotice('');
    try {
      if (!isVaultLocked) {
        await flushSave();
      }
      await saveStepUpdate(step.stepNumber, { completed: !progress.completed });
      await loadReviewState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update step completion.');
    } finally {
      setToggling(false);
    }
  };

  const handleSubmitForReview = async (selfOverride = false) => {
    if (isReadOnlyPreview) return;
    setSubmittingReview(true);
    setError('');
    setNotice('');
    try {
      if (!isVaultLocked) {
        await flushSave();
      }
      const res = await fetch(`/api/steps/${step.stepNumber}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          selfOverride
            ? { selfOverride: true }
            : { reflection: latestReflectionRef.current }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not submit step for verification.');
        return;
      }
      if (selfOverride) {
        await refreshState();
        setNotice(`Step ${step.stepNumber} marked complete via audited self-override.`);
      } else if (data.review?.status === 'pending_therapist') {
        setNotice(
          `AI check passed (${data.review.aiDepthScore ?? '?'}/10). Sent to ${(data.outbound ?? []).length} linked reviewer(s) for approval.`
        );
      } else if (data.review?.status === 'needs_work') {
        setNotice(data.review.aiSummary || 'AI suggested revisiting a couple of prompts first.');
      }
      await loadReviewState();
    } finally {
      setSubmittingReview(false);
    }
  };

  const title = framing === 'traditional' ? step.titleTraditional : step.titleSecular;
  const summary = framing === 'traditional' ? step.summaryTraditional : step.summarySecular;
  const actionText = framing === 'traditional' ? step.actionTraditional : step.actionSecular;
  const nextStepNumber = step.stepNumber < TOTAL_STEPS ? step.stepNumber + 1 : null;
  const isSealedLocked = isReadOnlyPreview && verificationEnabled;

  return (
    <div className="main-narrow fade-rise">
      <div className="step-topbar">
        <Link href="/" className="btn btn-ghost btn-sm" style={{ paddingLeft: 4 }}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to roadmap</span>
        </Link>

        <div className="row-gap">
          <Link href={`/companion?step=${step.stepNumber}`} className="btn btn-secondary btn-sm">
            <MessageCircleHeart size={14} aria-hidden="true" />
            <span>Talk about Step {step.stepNumber}</span>
          </Link>
          <span className="field-hint">
            Step {step.stepNumber} of {TOTAL_STEPS}
          </span>
          {step.stepNumber > 1 && (
            <Link
              href={`/steps/${step.stepNumber - 1}`}
              className="icon-btn"
              aria-label={`Previous step (${step.stepNumber - 1})`}
            >
              <ArrowLeft size={15} aria-hidden="true" />
            </Link>
          )}
          {step.stepNumber < TOTAL_STEPS && (
            <Link
              href={`/steps/${step.stepNumber + 1}`}
              className="icon-btn"
              aria-label={`Next step (${step.stepNumber + 1})`}
            >
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      <article className="sheet">
        <header className="step-header">
          <div className="row-between">
            <div className="row-gap">
              <span className="eyebrow">
                Step {step.stepNumber} · {step.principle}
              </span>
              {progress.completed && (
                <span className="pill pill-sage">
                  <Check size={13} aria-hidden="true" />
                  {latestReview?.status === 'self_override'
                    ? 'Self-override'
                    : step.milestoneLabel}
                </span>
              )}
              {!progress.completed && latestReview?.status === 'pending_therapist' && (
                <span className="pill pill-amber">Pending therapist approval</span>
              )}
              {!progress.completed && latestReview?.status === 'needs_work' && (
                <span className="pill pill-amber">Needs revision</span>
              )}
              {isReadOnlyPreview && (
                <span className="pill pill-amber">
                  {verificationEnabled ? <Lock size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                  {verificationEnabled ? 'Locked level' : 'Read-only preview'}
                </span>
              )}
            </div>

            <div className="segmented" role="radiogroup" aria-label="Step framing">
              <button
                type="button"
                role="radio"
                aria-checked={framing === 'traditional'}
                className={`segmented-btn${framing === 'traditional' ? ' active' : ''}`}
                onClick={() => handleFramingChange('traditional')}
              >
                Traditional
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={framing === 'secular'}
                className={`segmented-btn${framing === 'secular' ? ' active' : ''}`}
                onClick={() => handleFramingChange('secular')}
              >
                Inclusive
              </button>
            </div>
          </div>

          <h1 className="step-number-display">Step {step.stepNumber}</h1>
          <p className="step-book-quote">“{title}”</p>
          {!isSealedLocked && (
            <p style={{ color: 'var(--ink-secondary)', fontSize: '1.02rem' }}>{summary}</p>
          )}
        </header>

        {isSealedLocked ? (
          <div className="callout callout-amber stack-md" style={{ marginBottom: 24 }}>
            <div className="row-gap">
              <Lock size={18} aria-hidden="true" />
              <strong>This level is locked until Step {step.stepNumber - 1} is verified.</strong>
            </div>
            <p>
              Reflection prompts and practical actions unlock only after your prior step passes AI
              readiness and therapist/sponsor approval.
            </p>
            <Link href={`/steps/${firstIncomplete}`} className="btn btn-primary btn-sm" style={{ width: 'fit-content' }}>
              <span>Return to Step {firstIncomplete}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            {isReadOnlyPreview && (
              <div className="callout callout-amber row-between" style={{ marginBottom: 28 }}>
                <span>
                  <strong>Preview mode.</strong> This step unlocks for editing after you complete Step{' '}
                  {step.stepNumber - 1}. You are welcome to read ahead peacefully.
                </span>
                <Link href={`/steps/${firstIncomplete}`} className="btn btn-primary btn-sm">
                  <span>Go to Step {firstIncomplete}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            )}

            {latestReview && !progress.completed && (
              <div
                className={`callout ${latestReview.status === 'pending_therapist' ? 'callout-sage' : 'callout-amber'} stack-sm`}
                style={{ marginBottom: 24 }}
              >
                <strong>
                  {latestReview.status === 'pending_therapist'
                    ? 'Submitted for therapist/sponsor review'
                    : 'Revision requested'}
                </strong>
                {latestReview.reviewerNote && (
                  <p>
                    <strong>Reviewer note:</strong> {latestReview.reviewerNote}
                  </p>
                )}
                {latestReview.aiSummary && <p>{latestReview.aiSummary}</p>}
                {latestReview.aiFollowUpQuestions.length > 0 && (
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    {latestReview.aiFollowUpQuestions.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {!isReadOnlyPreview && isVaultLocked ? (
              <UnlockCard
                heading="Unlock to view or write your Step reflections"
                description="Your step readings remain visible above. Enter your passphrase to decrypt your private answers locally."
              />
            ) : decrypting ? (
              <div className="callout" style={{ marginBottom: 24 }}>
                Decrypting your saved reflection locally…
              </div>
            ) : (
              <>
                <section aria-label="Reflection prompts">
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <h2 className="font-serif" style={{ fontSize: '1.5rem' }}>
                      Reflection questions
                    </h2>
                    {saveLabel && (
                      <span
                        className={`save-status${saveLabel.includes('Saved') || saveLabel.includes('saved') ? ' saved' : ''}`}
                      >
                        {saveLabel.includes('saved') && <Check size={14} aria-hidden="true" />}
                        <span>{saveLabel}</span>
                      </span>
                    )}
                  </div>

                  {step.questions.map((q, idx) => (
                    <div key={q.id} className="question-block">
                      <label htmlFor={q.id} className="stack-sm" style={{ gap: 6 }}>
                        <span className="question-num">Prompt {idx + 1}</span>
                        <span style={{ fontSize: '1.03rem', fontWeight: 700, color: 'var(--ink)' }}>
                          {framing === 'traditional' ? q.traditional : q.secular}
                        </span>
                      </label>
                      <textarea
                        id={q.id}
                        className="textarea"
                        disabled={isReadOnlyPreview}
                        value={reflection.answers[q.id] ?? ''}
                        placeholder={isReadOnlyPreview ? 'Unlocks after prior step is complete.' : q.placeholder}
                        onChange={(e) => {
                          const val = e.target.value;
                          scheduleSave({
                            ...reflection,
                            answers: { ...reflection.answers, [q.id]: val },
                          });
                        }}
                        onBlur={() => {
                          void flushSave();
                        }}
                      />
                    </div>
                  ))}
                </section>

                <section
                  className="card stack-md"
                  style={{ marginTop: 22, background: 'var(--paper-bg)' }}
                  aria-label="Practical action"
                >
                  <div className="stack-sm" style={{ gap: 4 }}>
                    <span className="eyebrow">Practical action</span>
                    <p style={{ fontSize: '1.02rem', color: 'var(--ink)' }}>{actionText}</p>
                  </div>

                  <label className="checkbox-row" style={{ background: 'var(--surface)' }}>
                    <input
                      type="checkbox"
                      disabled={isReadOnlyPreview}
                      checked={actionCompleted}
                      onChange={() => {
                        void handleToggleAction();
                      }}
                    />
                    <span>I completed this practical action</span>
                  </label>

                  <label className="field">
                    <span
                      className="field-label"
                      style={{ fontSize: '0.9rem', fontWeight: 400, color: 'var(--ink-secondary)' }}
                    >
                      How did it go? (optional note)
                    </span>
                    <textarea
                      className="textarea"
                      style={{ minHeight: 82 }}
                      disabled={isReadOnlyPreview}
                      value={reflection.actionNote}
                      placeholder={
                        isReadOnlyPreview
                          ? 'Unlocks after prior step.'
                          : 'Capture a brief sentence about what happened…'
                      }
                      onChange={(e) => scheduleSave({ ...reflection, actionNote: e.target.value })}
                      onBlur={() => {
                        void flushSave();
                      }}
                    />
                  </label>
                </section>

                <section className="field" style={{ marginTop: 24 }}>
                  <label htmlFor={`notes-${step.stepNumber}`} className="field-label">
                    Open journal space (optional)
                  </label>
                  <textarea
                    id={`notes-${step.stepNumber}`}
                    className="textarea"
                    style={{ minHeight: 96 }}
                    disabled={isReadOnlyPreview}
                    value={reflection.notes}
                    placeholder={
                      isReadOnlyPreview
                        ? 'Unlocks after prior step.'
                        : 'Anything else you want to hold gently here…'
                    }
                    onChange={(e) => scheduleSave({ ...reflection, notes: e.target.value })}
                    onBlur={() => {
                      void flushSave();
                    }}
                  />
                </section>
              </>
            )}
          </>
        )}

        {error && (
          <p className="callout callout-danger" style={{ marginTop: 20 }}>
            {error}
          </p>
        )}
        {notice && (
          <p className="callout callout-sage" style={{ marginTop: 20 }}>
            {notice}
          </p>
        )}

        <section
          className={`complete-panel${progress.completed ? ' done' : ''}`}
          aria-label="Step completion"
        >
          {progress.completed ? (
            <>
              <div className="row-gap">
                {step.stepNumber === TOTAL_STEPS ? (
                  <Sparkles size={22} color="var(--accent)" aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={22} color="var(--accent)" aria-hidden="true" />
                )}
                <div className="stack-sm" style={{ gap: 2 }}>
                  <strong style={{ fontSize: '1.05rem' }}>
                    Step {step.stepNumber} complete — {step.milestoneLabel}
                  </strong>
                  <span className="field-hint">
                    {progress.completedAt
                      ? `Completed ${new Date(progress.completedAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`
                      : 'Saved locally'}
                  </span>
                </div>
              </div>

              <div className="row-between">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={toggling || isReadOnlyPreview}
                  onClick={() => {
                    void handleToggleComplete();
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Mark incomplete</span>
                </button>

                {nextStepNumber ? (
                  <Link href={`/steps/${nextStepNumber}`} className="btn btn-primary">
                    <span>Continue to Step {nextStepNumber}</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                ) : (
                  <Link href="/progress" className="btn btn-primary">
                    <span>View progress overview</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                )}
              </div>
            </>
          ) : (
            <div className="row-between">
              <div className="stack-sm" style={{ gap: 2, maxWidth: '40ch' }}>
                <strong style={{ fontSize: '1rem' }}>
                  {isReadOnlyPreview
                    ? `Complete Step ${step.stepNumber - 1} to unlock Step ${step.stepNumber}`
                    : verificationEnabled
                      ? 'Submit this step for AI check & therapist approval'
                      : 'Ready to mark this step complete?'}
                </strong>
                <span className="field-hint">
                  {verificationEnabled
                    ? 'Next level unlocks once your reviewer approves on Telegram.'
                    : 'You can always come back and refine your reflections later.'}
                </span>
              </div>

              <div className="row-gap">
                {verificationEnabled && !isReadOnlyPreview ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={submittingReview}
                      onClick={() => {
                        void handleSubmitForReview(false);
                      }}
                    >
                      <Send size={15} aria-hidden="true" />
                      <span>
                        {submittingReview ? 'Checking…' : 'Check & Submit for review'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={submittingReview}
                      onClick={() => {
                        void handleSubmitForReview(true);
                      }}
                    >
                      Self-override
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isReadOnlyPreview || toggling}
                    onClick={() => {
                      void handleToggleComplete();
                    }}
                  >
                    <Check size={17} aria-hidden="true" />
                    <span>{toggling ? 'Saving…' : `Mark Step ${step.stepNumber} complete`}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </article>
    </div>
  );
}
