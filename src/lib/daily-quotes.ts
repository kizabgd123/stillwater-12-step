import type { QuoteCategory } from './types';

export interface DailyQuote {
  id: string;
  category: QuoteCategory;
  theme: string;
  text: string;
  author: string;
  source: string;
  prompt: string;
}

export const DAILY_QUOTES: DailyQuote[] = [
  {
    id: 'stoic-01',
    category: 'stoic',
    theme: 'Control',
    text: 'You have power over your mind — not outside events. Realize this, and you will find strength.',
    author: 'Marcus Aurelius',
    source: 'Meditations, Book IV',
    prompt: 'What is weighing on you this morning that sits outside your control, and what one steady choice is fully yours today?',
  },
  {
    id: 'rec-01',
    category: 'recovery',
    theme: 'One Day',
    text: 'Just for today I will try to live through this day only, and not tackle my whole life problem at once.',
    author: 'Recovery Tradition',
    source: 'Just for Today',
    prompt: 'If you shrink the horizon to just the next few hours, what becomes simple and doable right now?',
  },
  {
    id: 'stoic-02',
    category: 'stoic',
    theme: 'Stillness',
    text: 'We suffer more often in imagination than in reality.',
    author: 'Seneca',
    source: 'Letters to Lucilius, XIII',
    prompt: 'Is there a worry you are rehearsing right now that hasn’t happened? What is actually true in this quiet moment?',
  },
  {
    id: 'rec-02',
    category: 'recovery',
    theme: 'Acceptance',
    text: 'Acceptance is the answer to all my problems today. When I am disturbed, it is because I find some person, place, thing, or situation unacceptable to me.',
    author: 'Dr. Paul O.',
    source: 'Acceptance Was the Answer',
    prompt: 'What small reality in your life is asking to be met with acceptance rather than resistance today?',
  },
  {
    id: 'stoic-03',
    category: 'stoic',
    theme: 'Presence',
    text: 'It is not the man who has too little, but the man who craves more, that is poor.',
    author: 'Seneca',
    source: 'Letters to Lucilius, II',
    prompt: 'Where do you already have enough this morning — in safety, rest, breath, or connection?',
  },
  {
    id: 'rec-03',
    category: 'recovery',
    theme: 'Serenity',
    text: 'Grant me the serenity to accept the things I cannot change, courage to change the things I can, and wisdom to know the difference.',
    author: 'Reinhold Niebuhr',
    source: 'The Serenity Prayer',
    prompt: 'Name one thing to release, one thing to act on, and one quiet pause you can take before reacting today.',
  },
  {
    id: 'stoic-04',
    category: 'stoic',
    theme: 'Patience',
    text: 'No great thing is created suddenly, any more than a bunch of grapes or a fig. If you tell me that you desire a fig, I answer that there must be time.',
    author: 'Epictetus',
    source: 'Discourses, Book I',
    prompt: 'What part of your healing needs patience and gentle tending instead of urgency?',
  },
  {
    id: 'rec-04',
    category: 'recovery',
    theme: 'Progress',
    text: 'We claim spiritual progress rather than spiritual perfection.',
    author: '12-Step Recovery Literature',
    source: 'How It Works',
    prompt: 'What counts as honest progress today — even if it looks modest or imperfect?',
  },
  {
    id: 'stoic-05',
    category: 'stoic',
    theme: 'Renewal',
    text: 'When you arise in the morning, think of what a precious privilege it is to be alive — to breathe, to think, to enjoy, to love.',
    author: 'Marcus Aurelius',
    source: 'Meditations, Book II',
    prompt: 'Before the day speeds up, what ordinary gift of being alive do you want to notice today?',
  },
  {
    id: 'rec-05',
    category: 'recovery',
    theme: 'Honesty',
    text: 'Half measures availed us nothing. We stood at the turning point.',
    author: '12-Step Recovery Literature',
    source: 'How It Works',
    prompt: 'Where are you being invited to be more whole-heartedly honest with yourself today?',
  },
  {
    id: 'stoic-06',
    category: 'stoic',
    theme: 'Character',
    text: 'How long are you going to wait before you demand the best for yourself? You are no longer a boy, but a full-grown person.',
    author: 'Epictetus',
    source: 'Enchiridion, 51',
    prompt: 'What is one small standard of self-respect you can honor without harshness today?',
  },
  {
    id: 'rec-06',
    category: 'recovery',
    theme: 'Humility',
    text: 'True humility is not thinking less of yourself; it is thinking of yourself less.',
    author: 'Recovery Wisdom',
    source: 'Daily Practice',
    prompt: 'How can stepping outside your own looped thoughts — perhaps by checking on someone else — bring relief today?',
  },
  {
    id: 'stoic-07',
    category: 'stoic',
    theme: 'Resilience',
    text: 'The impediment to action advances action. What stands in the way becomes the way.',
    author: 'Marcus Aurelius',
    source: 'Meditations, Book V',
    prompt: 'What obstacle or discomfort in front of you right now might actually be training your steadiness?',
  },
  {
    id: 'rec-07',
    category: 'recovery',
    theme: 'Connection',
    text: 'The opposite of addiction is not sobriety; it is connection.',
    author: 'Johann Hari',
    source: 'Recovery Reflections',
    prompt: 'Who is one safe person, group, or place where you can let yourself be seen honestly today?',
  },
  {
    id: 'stoic-08',
    category: 'stoic',
    theme: 'Clarity',
    text: 'First say to yourself what you would be; and then do what you have to do.',
    author: 'Epictetus',
    source: 'Discourses, Book III',
    prompt: 'What kind of person do you want to be by tonight, and what single action matches that intention?',
  },
  {
    id: 'rec-08',
    category: 'recovery',
    theme: 'Gratitude',
    text: 'Gratitude unlocks the fullness of life. It turns what we have into enough, and more.',
    author: 'Melody Beattie',
    source: 'Recovery Reflections',
    prompt: 'Write down three quiet, specific things you are grateful for this morning — no matter how small.',
  },
  {
    id: 'stoic-09',
    category: 'stoic',
    theme: 'Self-Care',
    text: 'Begin at once to live, and count each separate day as a separate life.',
    author: 'Seneca',
    source: 'Letters to Lucilius, CI',
    prompt: 'If today were a whole life unto itself, what would make you glad to have lived it well?',
  },
  {
    id: 'rec-09',
    category: 'recovery',
    theme: 'Pause',
    text: 'Pause when agitated or doubtful, and ask for the right thought or action.',
    author: '12-Step Recovery Literature',
    source: 'Step Eleven Practice',
    prompt: 'Where in your day do you tend to rush or react? How will you build a brief pause into that moment?',
  },
  {
    id: 'stoic-10',
    category: 'stoic',
    theme: 'Integrity',
    text: 'Waste no more time arguing about what a good person should be. Be one.',
    author: 'Marcus Aurelius',
    source: 'Meditations, Book X',
    prompt: 'Skip the debate with yourself today: what is the simple, decent next right thing?',
  },
  {
    id: 'rec-10',
    category: 'recovery',
    theme: 'Courage',
    text: 'Nothing changes if nothing changes. Recovery begins the moment we become willing to try a different way.',
    author: 'Recovery Tradition',
    source: 'Fellowship Saying',
    prompt: 'What familiar pattern are you willing to interrupt today by trying one small new response?',
  },
  {
    id: 'stoic-11',
    category: 'stoic',
    theme: 'Balance',
    text: 'It is not events themselves that disturb people, but their judgments about those events.',
    author: 'Epictetus',
    source: 'Enchiridion, 5',
    prompt: 'What story are you telling yourself about a tough situation, and is there a kinder, truer framing?',
  },
  {
    id: 'rec-11',
    category: 'recovery',
    theme: 'Service',
    text: 'Practical experience shows that nothing will so much insure immunity from relapse as intensive work with others.',
    author: '12-Step Recovery Literature',
    source: 'Working With Others',
    prompt: 'What small act of kindness, listening, or service can you offer without expecting anything back?',
  },
  {
    id: 'stoic-12',
    category: 'stoic',
    theme: 'Rest',
    text: 'The mind must be given relaxation; it will rise improved and sharper after a good break.',
    author: 'Seneca',
    source: 'On Tranquility of Mind',
    prompt: 'Where are you pushing past depletion? What honest rest does your body or mind need today?',
  },
  {
    id: 'rec-12',
    category: 'recovery',
    theme: 'Forgiveness',
    text: 'We will not regret the past nor wish to shut the door on it.',
    author: '12-Step Recovery Literature',
    source: 'The Promises',
    prompt: 'What past mistake can you hold with a little more compassion today as a lesson rather than a sentence?',
  },
  {
    id: 'stoic-13',
    category: 'stoic',
    theme: 'Focus',
    text: 'Do not act as if you had ten thousand years to throw away. While you live, while it is in your power, be good.',
    author: 'Marcus Aurelius',
    source: 'Meditations, Book IV',
    prompt: 'What have you been putting off that matters to your peace of mind, and how can you start gently today?',
  },
  {
    id: 'rec-13',
    category: 'recovery',
    theme: 'Compassion',
    text: 'Easy does it — but do it.',
    author: 'Recovery Tradition',
    source: 'Fellowship Saying',
    prompt: 'Where can you lower the volume on self-criticism while still taking one steady step forward?',
  },
  {
    id: 'stoic-14',
    category: 'stoic',
    theme: 'Discipline',
    text: 'Freedom is secured not by the fulfilling of desires, but by the removal of desire.',
    author: 'Epictetus',
    source: 'Discourses, Book IV',
    prompt: 'What impulse or craving promises comfort but actually leaves you smaller? What quieter freedom do you prefer?',
  },
  {
    id: 'rec-14',
    category: 'recovery',
    theme: 'Surrender',
    text: 'We admitted we were powerless over what was pulling us under — and in letting go, we found room to breathe.',
    author: 'Recovery Reflection',
    source: 'Step One Reflection',
    prompt: 'What fight can you lay down this morning so your energy can go toward healing instead?',
  },
  {
    id: 'stoic-15',
    category: 'stoic',
    theme: 'Perspective',
    text: 'Sometimes even to live is an act of courage.',
    author: 'Seneca',
    source: 'Letters to Lucilius, LXXVIII',
    prompt: 'If today feels heavy, acknowledge the quiet courage it takes simply to show up and stay steady.',
  },
  {
    id: 'rec-15',
    category: 'recovery',
    theme: 'Hope',
    text: 'Fear knocked at the door. Faith answered. There was no one there.',
    author: 'Recovery Tradition',
    source: 'Fellowship Saying',
    prompt: 'When you meet today’s fear with honesty instead of hiding, what actually remains?',
  },
];

export function getQuoteById(id: string): DailyQuote | undefined {
  return DAILY_QUOTES.find((q) => q.id === id);
}

export function filterQuotes(category: 'all' | QuoteCategory): DailyQuote[] {
  if (category === 'all') return DAILY_QUOTES;
  return DAILY_QUOTES.filter((q) => q.category === category);
}

/**
 * Deterministically maps an ISO date (YYYY-MM-DD) to a curated quote
 * so every morning presents a consistent daily reading.
 */
export function getQuoteOfTheDay(
  isoDate: string,
  category: 'all' | QuoteCategory = 'all'
): DailyQuote {
  const pool = filterQuotes(category);
  const parts = isoDate.split('-').map(Number);
  const utcDay =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86_400_000)
      : Math.floor(Date.now() / 86_400_000);
  const index = ((utcDay % pool.length) + pool.length) % pool.length;
  return pool[index];
}

export function getNextQuote(
  currentId: string,
  category: 'all' | QuoteCategory = 'all'
): DailyQuote {
  const pool = filterQuotes(category);
  const idx = pool.findIndex((q) => q.id === currentId);
  if (idx === -1) return pool[0];
  return pool[(idx + 1) % pool.length];
}
