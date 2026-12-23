import type { DailyQuote } from './daily-quotes';
import { daysSinceStart, getLocalTodayIso } from './progression';
import type { QuoteCategory } from './types';

export interface RecoveryMilestone {
  id: 'days_7' | 'days_30' | 'days_90' | 'days_365';
  days: 7 | 30 | 90 | 365;
  quoteId: 'milestone-7' | 'milestone-30' | 'milestone-90' | 'milestone-365';
  tokenLabel: string;
  title: string;
  subtitle: string;
  accent: 'sage' | 'amber';
  category: QuoteCategory;
  quote: string;
  quoteAuthor: string;
  quoteSource: string;
  reflectionTitle: string;
  reflectionParagraphs: string[];
  journalPrompt: string;
  celebrationNote: string;
}

export const RECOVERY_MILESTONES: RecoveryMilestone[] = [
  {
    id: 'days_7',
    days: 7,
    quoteId: 'milestone-7',
    tokenLabel: '7-Day Token',
    title: 'One Steady Week',
    subtitle: 'Seven quiet mornings kept in honesty',
    accent: 'sage',
    category: 'recovery',
    quote:
      'Small, steady choices made in the dark become the ground you stand on in the light.',
    quoteAuthor: 'Stillwater Milestone Reading',
    quoteSource: 'Day 7 Reflection',
    reflectionTitle: 'You stayed for a full turn of the week',
    reflectionParagraphs: [
      'Seven days is often the steepest hill on the whole path. You met urges, restless evenings, and ordinary Tuesday afternoons without abandoning yourself—one hour, one pause, and one breath at a time.',
      'Nothing about this week had to be dramatic or spotless to count. Every single morning you chose to show up again added quiet proof that you can live through a hard feeling and come out the other side intact.',
    ],
    journalPrompt:
      'What moment during these first seven days surprised you most, and what small anchor helped you stay steady?',
    celebrationNote: 'First week milestone reached — take a slow breath and honor what you carried.',
  },
  {
    id: 'days_30',
    days: 30,
    quoteId: 'milestone-30',
    tokenLabel: '30-Day Chip',
    title: 'One Full Month',
    subtitle: 'Roots taking hold beneath the surface',
    accent: 'sage',
    category: 'recovery',
    quote:
      'No tree becomes rooted and sturdy unless many a wind assails it.',
    quoteAuthor: 'Seneca',
    quoteSource: 'On Providence',
    reflectionTitle: 'Thirty days of returning to yourself',
    reflectionParagraphs: [
      'A full month means you have walked through four weekends, shifting moods, ordinary stressors, and moments of quiet relief—and kept choosing a clearer life through all of them.',
      'By now, the fog often begins to thin in small corners. Notice what feels lighter: maybe mornings hurt a little less, maybe trust in your own word is slowly returning, or maybe you simply know how to reach out before a moment gets too loud.',
    ],
    journalPrompt:
      'Looking back over this full month, what gentle shift do you notice in your mind, your mornings, or your relationships?',
    celebrationNote: 'Thirty days of recovery — a whole month of honesty turned into habit.',
  },
  {
    id: 'days_90',
    days: 90,
    quoteId: 'milestone-90',
    tokenLabel: '90-Day Medallion',
    title: 'Ninety Days',
    subtitle: 'A season of steady practice',
    accent: 'amber',
    category: 'stoic',
    quote:
      'How much better it is to heal than to rush; clarity grows in the soil of patience.',
    quoteAuthor: 'Stillwater Milestone Reading',
    quoteSource: 'Day 90 Reflection',
    reflectionTitle: 'A full season walked with open eyes',
    reflectionParagraphs: [
      'Ninety days is an entire season of life. You have lived through celebrations, frustrations, fatigue, and unexpected turns without going back to the old escape.',
      'This milestone marks more than time away from what hurt you—it marks time invested in who you are becoming. The tools you practiced when things felt tender are quietly becoming your natural reflexes now.',
    ],
    journalPrompt:
      'Over these ninety days, which practice or truth has become your most reliable steadying force—and who would you like to thank for walking beside you?',
    celebrationNote: 'Ninety days — an entire season of quiet courage and grounded practice.',
  },
  {
    id: 'days_365',
    days: 365,
    quoteId: 'milestone-365',
    tokenLabel: '1-Year Medallion',
    title: 'One Full Year',
    subtitle: 'Every season met clearly and honestly',
    accent: 'amber',
    category: 'recovery',
    quote:
      'We are not the same person who began the walk, and yet we never forget the kindness that carried us here.',
    quoteAuthor: 'Stillwater Milestone Reading',
    quoteSource: '1-Year Reflection',
    reflectionTitle: 'A complete turn of the sun',
    reflectionParagraphs: [
      'You met every birthday, holiday, season change, anniversary, ordinary Monday, and difficult night of a whole year with clear eyes and an honest heart.',
      'A year of recovery is built out of three hundred and sixty-five humble decisions to stay present. Today, pause to honor the person who took Day 1—and carry that same gentleness forward into the next day, because one day at a time is still how this beautiful life is lived.',
    ],
    journalPrompt:
      'If you could sit quietly with yourself on Day 1 for two minutes, what would you want to tell them about this past year?',
    celebrationNote: 'One full year of recovery — a luminous milestone earned one day at a time.',
  },
];

export interface MilestoneStatus {
  milestone: RecoveryMilestone;
  unlocked: boolean;
  daysCompleted: number;
  daysRemaining: number;
  percent: number;
  reachedDateIso: string | null;
}

export function addDaysToIso(isoDate: string, daysToAdd: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysToAdd));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatMilestoneDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function evaluateMilestones(
  sobrietyStartDate: string | null,
  todayIso: string = getLocalTodayIso()
): {
  currentDays: number | null;
  items: MilestoneStatus[];
  unlockedCount: number;
  highestUnlocked: MilestoneStatus | null;
  nextMilestone: MilestoneStatus | null;
} {
  const currentDays = daysSinceStart(sobrietyStartDate, todayIso);
  const safeDays = currentDays ?? 0;

  const items: MilestoneStatus[] = RECOVERY_MILESTONES.map((milestone) => {
    const unlocked = currentDays !== null && currentDays >= milestone.days;
    const daysRemaining = currentDays === null ? milestone.days : Math.max(0, milestone.days - currentDays);
    const percent =
      currentDays === null
        ? 0
        : Math.min(100, Math.round((Math.min(safeDays, milestone.days) / milestone.days) * 100));
    const reachedDateIso =
      sobrietyStartDate && unlocked ? addDaysToIso(sobrietyStartDate, milestone.days) : null;

    return {
      milestone,
      unlocked,
      daysCompleted: safeDays,
      daysRemaining,
      percent,
      reachedDateIso,
    };
  });

  const unlockedItems = items.filter((item) => item.unlocked);
  const highestUnlocked = unlockedItems.length > 0 ? unlockedItems[unlockedItems.length - 1] : null;
  const nextMilestone = items.find((item) => !item.unlocked) ?? null;

  return {
    currentDays,
    items,
    unlockedCount: unlockedItems.length,
    highestUnlocked,
    nextMilestone,
  };
}

export function getMilestoneByQuoteId(quoteId: string): RecoveryMilestone | undefined {
  return RECOVERY_MILESTONES.find((m) => m.quoteId === quoteId);
}

export function getMilestoneAsQuote(quoteId: string): DailyQuote | undefined {
  const m = getMilestoneByQuoteId(quoteId);
  if (!m) return undefined;
  return {
    id: m.quoteId,
    category: m.category,
    theme: `${m.days}-Day Milestone`,
    text: m.quote,
    author: m.quoteAuthor,
    source: m.quoteSource,
    prompt: m.journalPrompt,
  };
}

const STORAGE_PREFIX = 'stillwater_celebrated_milestones_';

export function readCelebratedMilestoneIds(userKey: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userKey || 'default'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markMilestoneCelebrated(userKey: string, milestoneId: string): string[] {
  if (typeof window === 'undefined') return [milestoneId];
  const current = readCelebratedMilestoneIds(userKey);
  if (current.includes(milestoneId)) return current;
  const next = [...current, milestoneId];
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${userKey || 'default'}`, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}
