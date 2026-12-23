import type {
  StepArc,
  StepAccessStatus,
  StepProgress,
  StepReview,
  StepWorkflowStatus,
} from './types';

export const TOTAL_STEPS = 12;

export const ARC_META: Record<
  StepArc,
  { label: string; subtitle: string; steps: [number, number] }
> = {
  foundation: {
    label: 'Foundation',
    subtitle: 'Honesty, hope, and choosing a new path',
    steps: [1, 3],
  },
  renewal: {
    label: 'Inventory & Renewal',
    subtitle: 'Looking clearly, letting go, making amends',
    steps: [4, 9],
  },
  practice: {
    label: 'Daily Practice',
    subtitle: 'Steady reflection, connection, and service',
    steps: [10, 12],
  },
};

export const MOOD_LABELS: Record<number, string> = {
  1: 'Heavy',
  2: 'Restless',
  3: 'Tender',
  4: 'Steady',
  5: 'Grounded',
};

export function getCompletedMap(progress: StepProgress[]): Map<number, boolean> {
  const map = new Map<number, boolean>();
  for (const item of progress) {
    map.set(item.stepNumber, item.completed);
  }
  return map;
}

/**
 * Returns the lowest step number (1..12) whose step is not yet completed.
 * When all 12 steps are complete, returns null.
 */
export function getFirstIncompleteStep(progress: StepProgress[]): number | null {
  const map = getCompletedMap(progress);
  for (let step = 1; step <= TOTAL_STEPS; step += 1) {
    if (!map.get(step)) {
      return step;
    }
  }
  return null;
}

export function getStepAccessStatus(
  stepNumber: number,
  progress: StepProgress[]
): StepAccessStatus {
  const map = getCompletedMap(progress);
  if (map.get(stepNumber)) {
    return 'completed';
  }
  const firstIncomplete = getFirstIncompleteStep(progress);
  if (firstIncomplete === stepNumber) {
    return 'current';
  }
  return 'preview';
}

export function getLatestReviewForStep(
  stepNumber: number,
  reviews: StepReview[]
): StepReview | null {
  let latest: StepReview | null = null;
  for (const review of reviews) {
    if (review.stepNumber !== stepNumber) continue;
    if (!latest || review.submittedAt >= latest.submittedAt) {
      latest = review;
    }
  }
  return latest;
}

export function getStepWorkflowStatus(
  stepNumber: number,
  progress: StepProgress[],
  reviews: StepReview[]
): StepWorkflowStatus {
  const map = getCompletedMap(progress);
  const latest = getLatestReviewForStep(stepNumber, reviews);

  if (map.get(stepNumber)) {
    if (latest?.status === 'self_override') return 'self_override';
    return 'approved';
  }

  if (!isStepUnlocked(stepNumber, progress)) {
    return 'locked';
  }

  if (latest) {
    if (latest.status === 'pending_therapist') return 'pending_therapist';
    if (latest.status === 'ai_review') return 'ai_review';
    if (latest.status === 'needs_work') return 'needs_work';
  }

  return 'active';
}

export function isStepUnlocked(stepNumber: number, progress: StepProgress[]): boolean {
  if (stepNumber === 1) return true;
  const map = getCompletedMap(progress);
  if (map.get(stepNumber)) return true;
  return Boolean(map.get(stepNumber - 1));
}

export function countCompletedSteps(progress: StepProgress[]): number {
  let count = 0;
  for (const item of progress) {
    if (item.completed) count += 1;
  }
  return count;
}

export function countArcCompleted(arc: StepArc, progress: StepProgress[]): {
  completed: number;
  total: number;
} {
  const [start, end] = ARC_META[arc].steps;
  const map = getCompletedMap(progress);
  let completed = 0;
  for (let s = start; s <= end; s += 1) {
    if (map.get(s)) completed += 1;
  }
  return { completed, total: end - start + 1 };
}

export function daysSinceStart(startDate: string | null, todayIso?: string): number | null {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const [y, m, d] = startDate.split('-').map(Number);
  const startUtc = Date.UTC(y, m - 1, d);
  const now = todayIso ? new Date(`${todayIso}T00:00:00Z`) : new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diff = Math.floor((todayUtc - startUtc) / 86_400_000);
  return diff >= 0 ? diff : 0;
}

export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const diff = Math.floor((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
  return diff;
}
