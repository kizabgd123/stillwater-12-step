'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  HeartHandshake,
  Loader2,
  MessageCircleHeart,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { openEnvelope } from '@/lib/crypto';
import { getFirstIncompleteStep, getStepAccessStatus, TOTAL_STEPS } from '@/lib/progression';
import type { Framing, RecoveryStep, StepProgress, StepReflectionData } from '@/lib/types';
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
  const { saveStepUpdate, checkStepReadiness, patchProfile } = useRecovery();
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
  const [toggling, setToggling] = useState(false);
  const [checkingReadiness, setCheckingReadiness] = useState(false);
  const [readinessError, setReadinessError] = useState('');

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestReflectionRef = useRef<StepReflectionData>(reflection);

  useEffect(() => {
    latestReflectionRef.current = reflection;
  }, [reflection]);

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
    try {
      if (!isVaultLocked) {
        await flushSave();
      }
      await saveStepUpdate(step.stepNumber, { completed: !progress.completed });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update step completion.');
    } finally {
      setToggling(false);
    }
  };

  const hasReflectionText =
    Object.values(reflection.answers).some((v) => v.trim().length > 0) ||
    reflection.actionNote.trim().length > 0 ||
    reflection.notes.trim().length > 0;

  const handleCheckReadiness = async () => {
    if (isReadOnlyPreview || isVaultLocked || !hasReflectionText) return;
    setCheckingReadiness(true);
    setReadinessError('');
    try {
      await flushSave();
      await checkStepReadiness(step.stepNumber, reflection, actionCompleted);
    } catch (err) {
      setReadinessError(
        err instanceof Error ? err.message : 'Unable to check reflection readiness right now.'
      );
    } finally {
      setCheckingReadiness(false);
    }
  };

  const title = framing === 'traditional' ? step.titleTraditional : step.titleSecular;
  const summary = framing === 'traditional' ? step.summaryTraditional : step.summarySecular;
  const actionText = framing === 'traditional' ? step.actionTraditional : step.actionSecular;
  const nextStepNumber = step.stepNumber < TOTAL_STEPS ? step.stepNumber + 1 : null;

  return (
    <div className="main-narrow fade-rise">
      <div className="step-topbar">
        <Link href="/" className="btn btn-ghost btn-sm" style={{ paddingLeft: 4 }}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to roadmap</span>
        </Link>

        <div className="row-gap">
          <Link
            href={`/companion?step=${step.stepNumber}`}
            className="btn btn-secondary btn-sm"
          >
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
              <span className="eyebrow">Step {step.stepNumber} · {step.principle}</span>
              {progress.completed && (
                <span className="pill pill-sage">
                  <Check size={13} aria-hidden="true" />
                  {step.milestoneLabel}
                </span>
              )}
              {isReadOnlyPreview && (
                <span className="pill pill-amber">
                  <Eye size={13} aria-hidden="true" />
                  Read-only preview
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
          <p style={{ color: 'var(--ink-secondary)', fontSize: '1.02rem' }}>{summary}</p>
        </header>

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
                <span className="field-label" style={{ fontSize: '0.9rem', fontWeight: 400, color: 'var(--ink-secondary)' }}>
                  How did it go? (optional note)
                </span>
                <textarea
                  className="textarea"
                  style={{ minHeight: 82 }}
                  disabled={isReadOnlyPreview}
                  value={reflection.actionNote}
                  placeholder={isReadOnlyPreview ? 'Unlocks after prior step.' : 'Capture a brief sentence about what happened…'}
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
                placeholder={isReadOnlyPreview ? 'Unlocks after prior step.' : 'Anything else you want to hold gently here…'}
                onChange={(e) => scheduleSave({ ...reflection, notes: e.target.value })}
                onBlur={() => {
                  void flushSave();
                }}
              />
            </section>
          </>
        )}

        {error && (
          <p className="callout callout-danger" style={{ marginTop: 20 }}>
            {error}
          </p>
        )}

        {!isReadOnlyPreview && !isVaultLocked && (
          <section className="readiness-panel stack-sm" aria-label="Reflection readiness check">
            <div className="row-between">
              <div className="stack-sm" style={{ gap: 2 }}>
                <span className="eyebrow">Gentle Readiness Check</span>
                <p className="field-hint">
                  Optional check to see whether your reflection feels grounded before advancing.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={checkingReadiness || !hasReflectionText}
                onClick={() => {
                  void handleCheckReadiness();
                }}
              >
                {checkingReadiness ? (
                  <>
                    <Loader2 size={14} className="spin" aria-hidden="true" />
                    <span>Checking…</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} aria-hidden="true" />
                    <span>Check readiness</span>
                  </>
                )}
              </button>
            </div>

            {progress.readinessLabel && (
              <div className="row-gap" style={{ marginTop: 4 }}>
                <span
                  className={`pill ${
                    progress.readinessScore !== null && progress.readinessScore >= 0.75
                      ? 'pill-sage'
                      : progress.readinessScore !== null && progress.readinessScore >= 0.45
                        ? 'pill-amber'
                        : ''
                  }`}
                >
                  {progress.readinessLabel}
                </span>
                {progress.actionGrounded === true && (
                  <span className="pill pill-sage">
                    <Check size={12} aria-hidden="true" />
                    Action grounded
                  </span>
                )}
                {progress.readinessCheckedAt && (
                  <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                    Checked{' '}
                    {new Date(progress.readinessCheckedAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                )}
              </div>
            )}

            {progress.safetyElevated && (
              <div className="callout callout-amber stack-sm" role="alert" style={{ marginTop: 6 }}>
                <div className="row-inline-icon">
                  <HeartHandshake size={18} color="var(--amber)" aria-hidden="true" />
                  <strong>You don’t have to carry this alone</strong>
                </div>
                <p style={{ fontSize: '0.92rem', color: 'var(--ink)' }}>
                  Parts of this reflection sound especially heavy right now. Please consider
                  reaching out to a trusted friend, sponsor, counselor, or someone close to you.
                  For free, confidential 24/7 support, call or text <strong>988</strong> (US Suicide
                  &amp; Crisis Lifeline) or call SAMHSA at <strong>1-800-662-4357</strong>.
                </p>
              </div>
            )}

            {readinessError && (
              <p className="callout callout-danger" style={{ fontSize: '0.88rem' }}>
                {readinessError}
              </p>
            )}
          </section>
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
                    : 'Ready to mark this step complete?'}
                </strong>
                <span className="field-hint">
                  You can always come back and refine your reflections later.
                </span>
              </div>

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
            </div>
          )}
        </section>
      </article>
    </div>
  );
}
