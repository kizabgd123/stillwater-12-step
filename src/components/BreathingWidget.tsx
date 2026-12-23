'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  BREATHING_MODES,
  getBreathingSnapshot,
  getCycleSeconds,
  type BreathingModeId,
} from '@/lib/breathing';
import { getLocalTodayIso } from '@/lib/progression';
import { useRecovery } from './RecoveryProvider';

const ROUND_OPTIONS = [2, 4, 6] as const;

function playSoftChime(freq: number) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.85);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.9);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Web Audio unavailable or blocked; silently continue
  }
}

export function BreathingWidget({
  initialMode = '4-7-8',
  compact = false,
}: {
  initialMode?: BreathingModeId;
  compact?: boolean;
}) {
  const { state, toggleDailyRitual } = useRecovery();
  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const [mode, setMode] = useState<BreathingModeId>(initialMode);
  const [targetCycles, setTargetCycles] = useState<number>(4);
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [chimeEnabled, setChimeEnabled] = useState(false);
  const [loggedStillness, setLoggedStillness] = useState(false);

  const startedAtRef = useRef<number | null>(null);
  const baseElapsedRef = useRef<number>(0);
  const lastPhaseRef = useRef<string>('');

  const modeConfig = BREATHING_MODES[mode];
  const snapshot = getBreathingSnapshot(mode, elapsedMs, targetCycles);
  const cycleSeconds = getCycleSeconds(mode);
  const totalSeconds = cycleSeconds * targetCycles;

  const stillnessAlreadyDone = useMemo(
    () =>
      loggedStillness ||
      state.rituals.some(
        (r) =>
          r.ritualDate === todayIso &&
          r.ritualKey === 'morning_stillness' &&
          r.completed
      ),
    [loggedStillness, state.rituals, todayIso]
  );

  // Drive smooth elapsed time while running
  useEffect(() => {
    if (!running) return;
    startedAtRef.current = performance.now();
    const interval = window.setInterval(() => {
      if (startedAtRef.current === null) return;
      const next = baseElapsedRef.current + (performance.now() - startedAtRef.current);
      const nextSnap = getBreathingSnapshot(mode, next, targetCycles);
      setElapsedMs(next);

      const phaseSig = `${nextSnap.cycleNumber}-${nextSnap.phaseIndex}-${nextSnap.finished}`;
      if (chimeEnabled && phaseSig !== lastPhaseRef.current) {
        lastPhaseRef.current = phaseSig;
        if (nextSnap.finished) {
          playSoftChime(523.25); // C5 gentle completion bell
        } else if (nextSnap.phase.kind === 'inhale') {
          playSoftChime(392.0); // G4
        } else if (nextSnap.phase.kind === 'exhale') {
          playSoftChime(329.63); // E4
        } else {
          playSoftChime(440.0); // A4
        }
      }

      if (nextSnap.finished) {
        setRunning(false);
        startedAtRef.current = null;
        baseElapsedRef.current = totalSeconds * 1000;
      }
    }, 80);

    return () => {
      window.clearInterval(interval);
    };
  }, [chimeEnabled, mode, running, targetCycles, totalSeconds]);

  const handleReset = useCallback(() => {
    setRunning(false);
    startedAtRef.current = null;
    baseElapsedRef.current = 0;
    lastPhaseRef.current = '';
    setElapsedMs(0);
  }, []);

  const handleToggleRun = () => {
    if (snapshot.finished) {
      baseElapsedRef.current = 0;
      lastPhaseRef.current = '';
      setElapsedMs(0);
      setRunning(true);
      if (chimeEnabled) playSoftChime(392.0);
      return;
    }

    if (running) {
      if (startedAtRef.current !== null) {
        baseElapsedRef.current += performance.now() - startedAtRef.current;
        startedAtRef.current = null;
      }
      setRunning(false);
    } else {
      if (elapsedMs === 0 && chimeEnabled) {
        lastPhaseRef.current = '1-0-false';
        playSoftChime(392.0);
      }
      setRunning(true);
    }
  };

  const handleModeChange = (nextMode: BreathingModeId) => {
    setMode(nextMode);
    handleReset();
  };

  const handleCyclesChange = (cycles: number) => {
    setTargetCycles(cycles);
    handleReset();
  };

  const handleMarkStillness = async () => {
    try {
      await toggleDailyRitual(todayIso, 'morning_stillness', true);
      setLoggedStillness(true);
    } catch {
      // ignore non-critical ritual log error inside grounding widget
    }
  };

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    elapsedMs === 0
      ? circumference
      : snapshot.finished
        ? 0
        : circumference * (1 - snapshot.phaseProgress);

  const orbScale =
    elapsedMs === 0
      ? 0.62
      : snapshot.finished
        ? 0.72
        : snapshot.phase.targetScale;

  const orbTransitionMs = running ? snapshot.phase.seconds * 1000 : 450;
  const isWarmPhase = snapshot.phase.kind === 'hold' || snapshot.phase.kind === 'rest';
  const strokeColor =
    elapsedMs > 0 && isWarmPhase && !snapshot.finished ? 'var(--amber)' : 'var(--accent)';

  const liveAnnouncement = running
    ? `${snapshot.phase.label}, ${snapshot.phase.seconds} seconds`
    : snapshot.finished
      ? 'Breathing exercise complete.'
      : '';

  return (
    <div className={`breathing-widget stack-md${compact ? ' compact' : ''}`}>
      <div className="row-between">
        <div className="segmented" role="radiogroup" aria-label="Breathing rhythm">
          {(['4-7-8', 'box'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mode === id}
              className={`segmented-btn${mode === id ? ' active' : ''}`}
              onClick={() => handleModeChange(id)}
            >
              {BREATHING_MODES[id].shortLabel}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={() => setChimeEnabled((prev) => !prev)}
          aria-pressed={chimeEnabled}
          aria-label={chimeEnabled ? 'Mute gentle phase chimes' : 'Enable gentle phase chimes'}
          title={chimeEnabled ? 'Gentle chimes on' : 'Gentle chimes off'}
        >
          {chimeEnabled ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
        </button>
      </div>

      <div className="stack-sm" style={{ gap: 2, textAlign: 'center' }}>
        <h3 className="font-serif" style={{ fontSize: '1.35rem' }}>
          {modeConfig.title}
        </h3>
        <p className="field-hint">{modeConfig.subtitle}</p>
      </div>

      <div className="breathing-stage">
        <svg
          width="204"
          height="204"
          viewBox="0 0 204 204"
          className="breathing-ring-svg"
          aria-hidden="true"
        >
          <circle
            cx="102"
            cy="102"
            r={radius}
            fill="none"
            stroke="var(--border)"
            strokeWidth="5"
          />
          <circle
            cx="102"
            cy="102"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            transform="rotate(-90 102 102)"
            className="breathing-progress-circle"
          />
        </svg>

        <div
          className={`breathing-orb${isWarmPhase && running ? ' warm' : ''}`}
          style={{
            transform: `scale(${orbScale})`,
            transitionDuration: `${orbTransitionMs}ms`,
          }}
          aria-hidden="true"
        />

        <div className="breathing-readout">
          {snapshot.finished ? (
            <>
              <span className="breathing-phase-label" style={{ color: 'var(--accent)' }}>
                Grounded
              </span>
              <Check size={34} color="var(--accent)" aria-hidden="true" />
              <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                {targetCycles} cycles complete
              </span>
            </>
          ) : elapsedMs === 0 && !running ? (
            <>
              <Wind size={26} color="var(--accent)" aria-hidden="true" />
              <span className="breathing-phase-label">Ready</span>
              <span className="field-hint" style={{ fontSize: '0.8rem' }}>
                ~{Math.round(totalSeconds / 60 * 10) / 10} min
              </span>
            </>
          ) : (
            <>
              <span className="breathing-phase-label">{snapshot.phase.label}</span>
              <span className="breathing-count">{snapshot.secondsLeft}</span>
              <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                Cycle {snapshot.cycleNumber} of {targetCycles}
              </span>
            </>
          )}
        </div>
      </div>

      <p className="breathing-cue" aria-live="polite">
        {snapshot.finished
          ? 'Notice one steady thing around you. Let the urge pass like weather.'
          : elapsedMs === 0 && !running
            ? 'Unclench your jaw, rest your hands, and press Start when ready.'
            : snapshot.phase.cue}
        <span className="sr-only">{liveAnnouncement}</span>
      </p>

      <div className="phase-strip" aria-label="Breathing cadence">
        {modeConfig.phases.map((p, idx) => {
          const active = (running || elapsedMs > 0) && !snapshot.finished && snapshot.phaseIndex === idx;
          return (
            <span
              key={`${mode}-${idx}`}
              className={`phase-chip${active ? (p.kind === 'hold' || p.kind === 'rest' ? ' active-amber' : ' active-sage') : ''}`}
            >
              {p.label} {p.seconds}s
            </span>
          );
        })}
      </div>

      <div className="row-between" style={{ paddingTop: 6 }}>
        <div className="row-gap" style={{ gap: 6 }}>
          <span className="field-hint" style={{ fontSize: '0.82rem' }}>Rounds:</span>
          {ROUND_OPTIONS.map((count) => (
            <button
              key={count}
              type="button"
              className={`round-chip${targetCycles === count ? ' active' : ''}`}
              onClick={() => handleCyclesChange(count)}
              aria-pressed={targetCycles === count}
            >
              {count}
            </button>
          ))}
        </div>

        <div className="row-gap" style={{ gap: 8 }}>
          {(elapsedMs > 0 || running) && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleReset}>
              <RotateCcw size={14} aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={handleToggleRun}>
            {running ? (
              <>
                <Pause size={14} aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : snapshot.finished ? (
              <>
                <RotateCcw size={14} aria-hidden="true" />
                <span>Go again</span>
              </>
            ) : (
              <>
                <Play size={14} aria-hidden="true" />
                <span>{elapsedMs > 0 ? 'Resume' : 'Start'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {snapshot.finished && !stillnessAlreadyDone && (
        <div className="callout callout-sage row-between">
          <span style={{ fontSize: '0.88rem' }}>
            Count this quiet pause toward today’s Morning stillness ritual?
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              void handleMarkStillness();
            }}
          >
            <Check size={14} aria-hidden="true" />
            <span>Log stillness</span>
          </button>
        </div>
      )}
      {snapshot.finished && loggedStillness && (
        <p className="callout callout-sage row-gap" style={{ fontSize: '0.88rem' }}>
          <Check size={14} aria-hidden="true" />
          <span>Logged to today’s Morning stillness ritual.</span>
        </p>
      )}
    </div>
  );
}

export function BreathingModal({
  onClose,
  initialMode = '4-7-8',
}: {
  onClose: () => void;
  initialMode?: BreathingModeId;
}) {
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="breathing-modal-title"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="sheet modal-sheet breathing-modal stack-md">
        <button
          type="button"
          className="icon-btn modal-close"
          onClick={onClose}
          aria-label="Close breathing exercise"
        >
          <X size={16} aria-hidden="true" />
        </button>

        <div className="stack-sm" style={{ gap: 2, paddingRight: 36 }}>
          <span className="eyebrow row-gap" style={{ gap: 5 }}>
            <Wind size={13} aria-hidden="true" />
            <span>Take a Steady Breath</span>
          </span>
          <h2 id="breathing-modal-title" className="sr-only">
            Guided 4-7-8 and Box Breathing Exercise
          </h2>
        </div>

        <BreathingWidget initialMode={initialMode} />
      </div>
    </div>
  );
}
