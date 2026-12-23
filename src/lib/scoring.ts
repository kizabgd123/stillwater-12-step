import { addDaysIso, diffDaysIso, getLocalTodayIso } from './progression';
import type {
  CategoryScoreBreakdown,
  RhythmSignal,
  ScoreCategory,
  ScoreEvent,
  ScoreSummary,
  WeeklyScoreBucket,
} from './types';

export const SCORE_MAX: Record<ScoreCategory, number> = {
  checkin: 25,
  meeting: 25,
  outreach: 20,
  step_work: 20,
  service: 10,
};

export const SCORE_LABELS: Record<ScoreCategory, string> = {
  checkin: 'Daily check-ins',
  meeting: 'Group meetings',
  outreach: 'Human outreach',
  step_work: 'Step work & action',
  service: 'Service & support',
};

export const DEFAULT_POINTS = {
  checkin: 4,
  meeting: 8,
  outreach: 5,
  stepWorkSave: 5,
  practicalAction: 10,
  stepApproved: 10,
  service: 5,
} as const;

const ORDERED_CATEGORIES: ScoreCategory[] = [
  'checkin',
  'meeting',
  'outreach',
  'step_work',
  'service',
];

function computeWindowBreakdown(
  events: ScoreEvent[],
  windowStart: string,
  windowEnd: string
): { total: number; categories: CategoryScoreBreakdown[] } {
  const sums: Record<ScoreCategory, number> = {
    checkin: 0,
    meeting: 0,
    outreach: 0,
    step_work: 0,
    service: 0,
  };

  for (const ev of events) {
    if (ev.eventDate >= windowStart && ev.eventDate <= windowEnd) {
      sums[ev.category] = (sums[ev.category] ?? 0) + ev.points;
    }
  }

  let total = 0;
  const categories: CategoryScoreBreakdown[] = ORDERED_CATEGORIES.map((category) => {
    const maxPoints = SCORE_MAX[category];
    const points = Math.max(0, Math.min(maxPoints, sums[category]));
    total += points;
    return {
      category,
      label: SCORE_LABELS[category],
      points,
      maxPoints,
    };
  });

  return {
    total: Math.min(100, total),
    categories,
  };
}

function computeCheckinStreak(signals: RhythmSignal[], todayIso: string): number {
  const checkedDates = new Set(
    signals.filter((s) => s.hadCheckin).map((s) => s.signalDate)
  );
  if (checkedDates.size === 0) return 0;

  // Allow streak to stay alive if user checked in yesterday and hasn't checked in yet today.
  let cursor = checkedDates.has(todayIso) ? todayIso : addDaysIso(todayIso, -1);
  let streak = 0;
  while (checkedDates.has(cursor)) {
    streak += 1;
    cursor = addDaysIso(cursor, -1);
  }
  return streak;
}

export function computeScoreSummary(params: {
  events: ScoreEvent[];
  signals: RhythmSignal[];
  todayIso?: string;
}): ScoreSummary {
  const todayIso = params.todayIso ?? getLocalTodayIso();
  const weekEnd = todayIso;
  const weekStart = addDaysIso(todayIso, -6);

  const current = computeWindowBreakdown(params.events, weekStart, weekEnd);

  const weeklyTrend: WeeklyScoreBucket[] = [];
  for (let w = 3; w >= 0; w -= 1) {
    const bucketEnd = addDaysIso(todayIso, -(w * 7));
    const bucketStart = addDaysIso(bucketEnd, -6);
    const calc = computeWindowBreakdown(params.events, bucketStart, bucketEnd);
    weeklyTrend.push({
      weekStart: bucketStart,
      total: calc.total,
      categories: calc.categories,
    });
  }

  const recentSignals = params.signals.filter(
    (s) => s.signalDate >= weekStart && s.signalDate <= weekEnd
  );

  let moodSum = 0;
  let moodCount = 0;
  let urgeSum = 0;
  let urgeCount = 0;
  let meetings7d = 0;
  let outreach7d = 0;
  let service7d = 0;

  for (const sig of recentSignals) {
    if (sig.mood !== null) {
      moodSum += sig.mood;
      moodCount += 1;
    }
    if (sig.urgeLevel !== null) {
      urgeSum += sig.urgeLevel;
      urgeCount += 1;
    }
    meetings7d += sig.meetingCount;
    outreach7d += sig.outreachCount;
    service7d += sig.serviceCount;
  }

  const lastCheckinDate = params.signals
    .filter((s) => s.hadCheckin)
    .map((s) => s.signalDate)
    .sort()
    .at(-1);
  const lastMeetingDate = params.signals
    .filter((s) => s.meetingCount > 0)
    .map((s) => s.signalDate)
    .sort()
    .at(-1);
  const lastOutreachDate = params.signals
    .filter((s) => s.outreachCount > 0)
    .map((s) => s.signalDate)
    .sort()
    .at(-1);

  return {
    weekStart,
    weekEnd,
    totalScore: current.total,
    maxScore: 100,
    categories: current.categories,
    weeklyTrend,
    checkinStreak: computeCheckinStreak(params.signals, todayIso),
    avgMood7d: moodCount > 0 ? Number((moodSum / moodCount).toFixed(1)) : null,
    avgUrge7d: urgeCount > 0 ? Number((urgeSum / urgeCount).toFixed(1)) : null,
    meetings7d,
    outreach7d,
    service7d,
    daysSinceCheckin: lastCheckinDate ? Math.max(0, diffDaysIso(lastCheckinDate, todayIso)) : null,
    daysSinceMeeting: lastMeetingDate ? Math.max(0, diffDaysIso(lastMeetingDate, todayIso)) : null,
    daysSinceOutreach: lastOutreachDate ? Math.max(0, diffDaysIso(lastOutreachDate, todayIso)) : null,
    recentEvents: [...params.events]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 20),
  };
}
