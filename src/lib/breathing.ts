export type BreathingModeId = '4-7-8' | 'box';

export type BreathingPhaseKind = 'inhale' | 'hold' | 'exhale' | 'rest';

export interface BreathingPhase {
  kind: BreathingPhaseKind;
  label: string;
  cue: string;
  seconds: number;
  targetScale: number;
}

export interface BreathingModeConfig {
  id: BreathingModeId;
  shortLabel: string;
  title: string;
  subtitle: string;
  phases: BreathingPhase[];
}

export const BREATHING_MODES: Record<BreathingModeId, BreathingModeConfig> = {
  '4-7-8': {
    id: '4-7-8',
    shortLabel: '4-7-8',
    title: '4-7-8 Calming Breath',
    subtitle: 'Slows your exhale to quiet spikes of urge or anxious tension.',
    phases: [
      {
        kind: 'inhale',
        label: 'Inhale',
        cue: 'Breathe in quietly through your nose',
        seconds: 4,
        targetScale: 1.0,
      },
      {
        kind: 'hold',
        label: 'Hold',
        cue: 'Let your shoulders drop and stay soft',
        seconds: 7,
        targetScale: 1.0,
      },
      {
        kind: 'exhale',
        label: 'Exhale',
        cue: 'Release slowly through your mouth',
        seconds: 8,
        targetScale: 0.56,
      },
    ],
  },
  box: {
    id: 'box',
    shortLabel: 'Box 4-4-4-4',
    title: 'Box Breathing',
    subtitle: 'Four equal counts to steady your thoughts and regain footing.',
    phases: [
      {
        kind: 'inhale',
        label: 'Inhale',
        cue: 'Fill your lungs slowly and evenly',
        seconds: 4,
        targetScale: 1.0,
      },
      {
        kind: 'hold',
        label: 'Hold',
        cue: 'Pause gently at the top of the breath',
        seconds: 4,
        targetScale: 1.0,
      },
      {
        kind: 'exhale',
        label: 'Exhale',
        cue: 'Let the breath flow all the way out',
        seconds: 4,
        targetScale: 0.56,
      },
      {
        kind: 'rest',
        label: 'Rest',
        cue: 'Rest quietly before the next breath',
        seconds: 4,
        targetScale: 0.56,
      },
    ],
  },
};

export function getCycleSeconds(mode: BreathingModeId): number {
  return BREATHING_MODES[mode].phases.reduce((sum, p) => sum + p.seconds, 0);
}

export interface BreathingSnapshot {
  cycleNumber: number;
  phaseIndex: number;
  phase: BreathingPhase;
  phaseElapsedMs: number;
  phaseDurationMs: number;
  phaseProgress: number; // 0..1
  secondsLeft: number;
  finished: boolean;
}

export function getBreathingSnapshot(
  mode: BreathingModeId,
  elapsedMs: number,
  targetCycles: number
): BreathingSnapshot {
  const config = BREATHING_MODES[mode];
  const cycleMs = getCycleSeconds(mode) * 1000;
  const totalMs = cycleMs * Math.max(1, targetCycles);

  if (elapsedMs >= totalMs) {
    const lastPhase = config.phases[config.phases.length - 1];
    return {
      cycleNumber: targetCycles,
      phaseIndex: config.phases.length - 1,
      phase: lastPhase,
      phaseElapsedMs: lastPhase.seconds * 1000,
      phaseDurationMs: lastPhase.seconds * 1000,
      phaseProgress: 1,
      secondsLeft: 0,
      finished: true,
    };
  }

  const safeElapsed = Math.max(0, elapsedMs);
  const cycleNumber = Math.floor(safeElapsed / cycleMs) + 1;
  let withinCycle = safeElapsed % cycleMs;

  for (let i = 0; i < config.phases.length; i += 1) {
    const phase = config.phases[i];
    const durationMs = phase.seconds * 1000;
    if (withinCycle < durationMs || i === config.phases.length - 1) {
      const remainingMs = Math.max(0, durationMs - withinCycle);
      return {
        cycleNumber,
        phaseIndex: i,
        phase,
        phaseElapsedMs: withinCycle,
        phaseDurationMs: durationMs,
        phaseProgress: Math.min(1, withinCycle / durationMs),
        secondsLeft: Math.max(1, Math.ceil(remainingMs / 1000)),
        finished: false,
      };
    }
    withinCycle -= durationMs;
  }

  const fallback = config.phases[0];
  return {
    cycleNumber: 1,
    phaseIndex: 0,
    phase: fallback,
    phaseElapsedMs: 0,
    phaseDurationMs: fallback.seconds * 1000,
    phaseProgress: 0,
    secondsLeft: fallback.seconds,
    finished: false,
  };
}
