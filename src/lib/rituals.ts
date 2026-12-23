export type RitualKey =
  | 'morning_stillness'
  | 'daily_reflection'
  | 'daily_checkin'
  | 'recovery_reading'
  | 'connection'
  | 'evening_gratitude';

export interface RitualDefinition {
  key: RitualKey;
  title: string;
  description: string;
  timeOfDay: 'morning' | 'daytime' | 'evening';
  href?: string;
  autoSynced?: boolean;
}

export const DAILY_RITUAL_DEFINITIONS: RitualDefinition[] = [
  {
    key: 'morning_stillness',
    title: 'Morning stillness',
    description: 'Take two quiet minutes to breathe before checking the news or feeds.',
    timeOfDay: 'morning',
  },
  {
    key: 'daily_reflection',
    title: 'Daily reflection',
    description: 'Read today’s Stoic or recovery quote and write a few honest lines.',
    timeOfDay: 'morning',
    href: '/reflections',
    autoSynced: true,
  },
  {
    key: 'recovery_reading',
    title: 'Grounded reading',
    description: 'Spend 5–10 minutes reading a step prompt, literature, or philosophy.',
    timeOfDay: 'daytime',
  },
  {
    key: 'daily_checkin',
    title: 'Daily check-in',
    description: 'Log your mood, urge intensity, and one thing you’re grateful for.',
    timeOfDay: 'daytime',
    href: '/check-in',
    autoSynced: true,
  },
  {
    key: 'connection',
    title: 'Honest connection',
    description: 'Send a brief check-in to a friend, sponsor, mentor, or group.',
    timeOfDay: 'daytime',
  },
  {
    key: 'evening_gratitude',
    title: 'Evening pause',
    description: 'Close the day kindly: acknowledge one effort and let the rest go.',
    timeOfDay: 'evening',
  },
];

export const VALID_RITUAL_KEYS = new Set<string>(
  DAILY_RITUAL_DEFINITIONS.map((r) => r.key)
);

export function computeStreaks(activeDatesIso: Iterable<string>, todayIso: string): {
  currentStreak: number;
  longestStreak: number;
  totalActiveDays: number;
} {
  const uniqueSorted = Array.from(new Set(activeDatesIso))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();

  if (uniqueSorted.length === 0) {
    return { currentStreak: 0, longestStreak: 0, totalActiveDays: 0 };
  }

  const toDayNum = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  };

  let longestStreak = 1;
  let running = 1;
  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const diff = toDayNum(uniqueSorted[i]) - toDayNum(uniqueSorted[i - 1]);
    if (diff === 1) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else if (diff > 1) {
      running = 1;
    }
  }

  const daySet = new Set(uniqueSorted.map(toDayNum));
  const todayNum = toDayNum(todayIso);
  let anchor = todayNum;
  if (!daySet.has(todayNum) && daySet.has(todayNum - 1)) {
    anchor = todayNum - 1;
  }

  let currentStreak = 0;
  while (daySet.has(anchor)) {
    currentStreak += 1;
    anchor -= 1;
  }

  return {
    currentStreak,
    longestStreak,
    totalActiveDays: uniqueSorted.length,
  };
}

export function getRecentIsoDates(todayIso: string, count: number): string[] {
  const [y, m, d] = todayIso.split('-').map(Number);
  const baseUtc = Date.UTC(y, m - 1, d);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const dt = new Date(baseUtc - i * 86_400_000);
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    out.push(`${yy}-${mm}-${dd}`);
  }
  return out;
}
