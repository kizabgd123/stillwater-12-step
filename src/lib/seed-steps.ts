import type { RecoveryStep } from './types';

export const SEED_STEPS: RecoveryStep[] = [
  {
    stepNumber: 1,
    arc: 'foundation',
    principle: 'Honesty',
    titleTraditional:
      'We admitted we were powerless over our addiction—that our lives had become unmanageable.',
    titleSecular:
      'We acknowledged that trying to control our addiction on our own stopped working, and that our lives had grown unmanageable.',
    summaryTraditional:
      'Step One is where struggle softens into honesty. It is not about shame or defeat; it is about naming the truth plainly so you no longer have to fight alone.',
    summarySecular:
      'Step One replaces exhaustion and bargaining with clear-eyed honesty. Recognizing what no longer works clears space for real support and steadier choices.',
    questions: [
      {
        id: 's1q1',
        traditional: 'Where do you most clearly see powerlessness over this habit or substance in your daily life?',
        secular: 'Where have willpower and solo rules stopped working around this habit or substance?',
        placeholder: 'Write plainly about moments that felt out of your hands…',
      },
      {
        id: 's1q2',
        traditional: 'In what practical ways—mood, trust, work, health, or sleep—has life felt unmanageable?',
        secular: 'Which parts of daily life—sleep, relationships, energy, or finances—have felt hardest to manage?',
        placeholder: 'Notice specific patterns without judging yourself…',
      },
      {
        id: 's1q3',
        traditional: 'What relief comes from dropping the need to prove you can manage it alone?',
        secular: 'What shifts when you give yourself permission to stop white-knuckling this alone?',
        placeholder: 'Even a small sense of relief counts…',
      },
    ],
    actionTraditional:
      'Read your answers aloud to yourself—or share one honest sentence from them with a trusted person or sponsor.',
    actionSecular:
      'Share one honest sentence about where you are right now with a trusted friend, peer group, or counselor.',
    milestoneLabel: 'Grounded in honesty',
  },
  {
    stepNumber: 2,
    arc: 'foundation',
    principle: 'Hope',
    titleTraditional:
      'Came to believe that a Power greater than ourselves could restore us to sanity.',
    titleSecular:
      'Came to believe that support, community, and proven practices beyond our own habits can restore balance and clarity.',
    summaryTraditional:
      'Step Two opens a door to hope. You do not need certainty—only a small willingness to believe that life can become steadier than your own thinking has made it.',
    summarySecular:
      'Step Two invites realistic hope. Recovery rarely comes from repeating the same isolated thoughts; it grows when you lean on something steadier than impulse.',
    questions: [
      {
        id: 's2q1',
        traditional: 'What does a “Power greater than yourself” feel like right now—even if it is simply fellowship, nature, or stillness?',
        secular: 'What sources of steadiness outside your own willpower do you trust—community, mentors, routine, or evidence-based care?',
        placeholder: 'It is okay if your definition is simple or still unfolding…',
      },
      {
        id: 's2q2',
        traditional: 'When have you noticed thoughts pulling you back toward old patterns despite knowing the cost?',
        secular: 'What recurring thoughts or rationalizations tend to pull you back into old loops?',
        placeholder: 'Spot the familiar story without fighting it…',
      },
      {
        id: 's2q3',
        traditional: 'What would “restored to sanity” look like on an ordinary Tuesday?',
        secular: 'What would calmer, clearer decision-making look like on an ordinary weekday?',
        placeholder: 'Picture small, believable signs of steadiness…',
      },
    ],
    actionTraditional:
      'Attend one recovery meeting, read one hopeful recovery story, or spend ten quiet minutes sitting with a sense of possibility.',
    actionSecular:
      'Connect with one peer group, read one recovery story, or list two grounded resources you can call when things feel loud.',
    milestoneLabel: 'Open to hope',
  },
  {
    stepNumber: 3,
    arc: 'foundation',
    principle: 'Trust',
    titleTraditional:
      'Made a decision to turn our will and our lives over to the care of God as we understood Him.',
    titleSecular:
      'Made a decision to commit our choices and daily direction to recovery principles, honesty, and healthy support.',
    summaryTraditional:
      'Step Three is a quiet turning point: moving from running the show alone to placing your next right action in care larger than fear or impulse.',
    summarySecular:
      'Step Three is a practical commitment. Instead of steering solely by mood or craving, you choose a recovery framework and let daily actions follow it.',
    questions: [
      {
        id: 's3q1',
        traditional: 'What fears come up when you imagine letting go of tight control?',
        secular: 'What feels uncomfortable about trusting a structured recovery plan instead of improvising alone?',
        placeholder: 'Name the fears gently—they are understandable…',
      },
      {
        id: 's3q2',
        traditional: 'What does “as you understood Him” allow you to keep simple and authentic today?',
        secular: 'Which three personal values do you want guiding your decisions over the next 30 days?',
        placeholder: 'For example: honesty, patience, showing up…',
      },
      {
        id: 's3q3',
        traditional: 'What is one area of your week where you are willing to stop forcing outcomes?',
        secular: 'What is one stressor this week where you can focus strictly on your effort instead of controlling the outcome?',
        placeholder: 'Choose something specific and manageable…',
      },
    ],
    actionTraditional:
      'Write a brief two-sentence commitment (or Serenity-style reflection) for today and place it somewhere you will see it tomorrow morning.',
    actionSecular:
      'Write a two-sentence recovery commitment for the next 24 hours and set one small supportive anchor for tomorrow morning.',
    milestoneLabel: 'Foundation complete',
  },
  {
    stepNumber: 4,
    arc: 'renewal',
    principle: 'Courage',
    titleTraditional: 'Made a searching and fearless moral inventory of ourselves.',
    titleSecular:
      'Conducted an honest, compassionate inventory of our patterns, resentments, fears, and strengths.',
    summaryTraditional:
      'Step Four brings old patterns into daylight so they stop driving from the shadows. Aim for thorough honesty—never self-attack—and include your strengths alongside your struggles.',
    summarySecular:
      'Step Four is a clear personal audit. Putting resentments, fears, and habits on paper separates facts from shame and helps you spot repeating triggers.',
    questions: [
      {
        id: 's4q1',
        traditional: 'List up to three lingering resentments. For each: who or what, what happened, and what part was yours?',
        secular: 'Note up to three lingering frustrations or resentments, what triggered them, and what was within your control.',
        placeholder: 'Keep sentences short and factual…',
      },
      {
        id: 's4q2',
        traditional: 'Which recurring fears keep you tense, defensive, or tempted to escape?',
        secular: 'Which fears most often drive avoidance, defensiveness, or cravings?',
        placeholder: 'Notice themes like rejection, loss, or not being enough…',
      },
      {
        id: 's4q3',
        traditional: 'Where have your past choices caused harm—to others or to yourself?',
        secular: 'Which actions or habits caused harm to others or compromised your own well-being?',
        placeholder: 'Aim for plain accountability, not harshness…',
      },
      {
        id: 's4q4',
        traditional: 'Just as honestly: what genuine strengths, kindnesses, and capacities are already in you?',
        secular: 'What genuine strengths, values, or caring habits are already present in your life?',
        placeholder: 'Include the steady, good parts too…',
      },
    ],
    actionTraditional:
      'Pause after writing and choose one gentle, grounding activity (a walk, tea, or rest) to honor your courage.',
    actionSecular:
      'Close your notebook, take a short walk or rest, and remind yourself that inventory is for clarity—not punishment.',
    milestoneLabel: 'Self-inventory written',
  },
  {
    stepNumber: 5,
    arc: 'renewal',
    principle: 'Integrity',
    titleTraditional:
      'Admitted to God, to ourselves, and to another human being the exact nature of our wrongs.',
    titleSecular:
      'Shared our honest inventory aloud with ourselves and a trustworthy person so nothing stays hidden in shame.',
    summaryTraditional:
      'Secrets lose their sharp edge when spoken aloud to someone safe. Step Five is less about perfection and more about belonging fully in the light.',
    summarySecular:
      'Keeping patterns locked inside fuels rumination. Saying the truth out loud to a safe, non-judgmental person lowers shame and builds accountability.',
    questions: [
      {
        id: 's5q1',
        traditional: 'Who feels genuinely safe, confidential, and steady enough to hear parts of your inventory?',
        secular: 'Who—a sponsor, mentor, therapist, or trusted peer—can listen calmly and respect confidentiality?',
        placeholder: 'Think of someone trustworthy and grounded…',
      },
      {
        id: 's5q2',
        traditional: 'What part of your inventory feels hardest to say out loud, and why?',
        secular: 'Which pattern feels hardest to share aloud, and what story makes you want to hold it back?',
        placeholder: 'You can start small and go at a steady pace…',
      },
      {
        id: 's5q3',
        traditional: 'What shifted in your chest or mind when you stopped hiding?',
        secular: 'After sharing (or preparing to share), what changed in how heavy the story felt?',
        placeholder: 'Note even subtle shifts…',
      },
    ],
    actionTraditional:
      'Schedule or complete a calm conversation with your sponsor, mentor, or trusted confidant to share your inventory.',
    actionSecular:
      'Schedule or complete a confidential conversation with a trusted listener to share the core themes from Step Four.',
    milestoneLabel: 'Truth spoken aloud',
  },
  {
    stepNumber: 6,
    arc: 'renewal',
    principle: 'Willingness',
    titleTraditional:
      'Were entirely ready to have God remove all these defects of character.',
    titleSecular:
      'Became willing to let go of old coping reflexes and defensive habits that no longer serve our life.',
    summaryTraditional:
      'Every old habit once tried to protect you. Step Six is the quiet readiness to outgrow survival patterns that now keep you small.',
    summarySecular:
      'Defensive habits often started as short-term coping. Step Six is noticing where they hurt more than they help—and becoming ready to practice new responses.',
    questions: [
      {
        id: 's6q1',
        traditional: 'Which one or two character defects feel most familiar—control, avoidance, impatience, people-pleasing, or withdrawal?',
        secular: 'Which one or two coping habits show up most often when you feel stressed or vulnerable?',
        placeholder: 'Pick one or two so it stays clear…',
      },
      {
        id: 's6q2',
        traditional: 'What short-term comfort or payoff did those habits once promise you?',
        secular: 'What short-term relief or protection did each habit try to give you?',
        placeholder: 'Understanding the motive softens judgment…',
      },
      {
        id: 's6q3',
        traditional: 'If you released that pattern gradually, what new way of living could take its place?',
        secular: 'What healthier response would you like to practice in place of that reflex?',
        placeholder: 'Keep it concrete and realistic…',
      },
    ],
    actionTraditional:
      'Notice one moment today when an old reflex flares up; simply pause, name it kindly, and do nothing impulsive for five minutes.',
    actionSecular:
      'Catch one old reflex today, name it plainly without self-criticism, and pause five minutes before acting.',
    milestoneLabel: 'Willing to change',
  },
  {
    stepNumber: 7,
    arc: 'renewal',
    principle: 'Humility',
    titleTraditional: 'Humbly asked Him to remove our shortcomings.',
    titleSecular:
      'Practiced humility by asking for help and consistently reinforcing healthier habits over old impulses.',
    summaryTraditional:
      'Humility is neither thinking less of yourself nor pretending you can fix everything alone. It is simply asking for help and taking the next steady action.',
    summarySecular:
      'Real change rarely comes from brute self-correction. Humility means seeing yourself accurately, welcoming support, and showing up to practice daily.',
    questions: [
      {
        id: 's7q1',
        traditional: 'How does asking for help feel different from insisting on fixing everything yourself?',
        secular: 'What makes asking for help feel difficult—and what happens when you ask anyway?',
        placeholder: 'Reflect on pride, fear of burdening others, or relief…',
      },
      {
        id: 's7q2',
        traditional: 'Which shortcoming are you ready to invite guidance on first?',
        secular: 'Which habit are you ready to replace first with a small, repeatable alternative?',
        placeholder: 'Start with the one that touches daily peace…',
      },
      {
        id: 's7q3',
        traditional: 'Write a simple humility statement you would actually feel honest saying.',
        secular: 'Write a short, honest reminder for moments when you feel stuck trying to do it alone.',
        placeholder: 'One calm sentence is enough…',
      },
    ],
    actionTraditional:
      'Ask one person for a specific piece of support today—a check-in text, a meeting ride, or quiet listening.',
    actionSecular:
      'Reach out for one small, specific bit of support today instead of carrying everything silently.',
    milestoneLabel: 'Practicing humility',
  },
  {
    stepNumber: 8,
    arc: 'renewal',
    principle: 'Compassion',
    titleTraditional:
      'Made a list of all persons we had harmed, and became willing to make amends to them all.',
    titleSecular:
      'Made a thoughtful list of people harmed—including ourselves—and considered how to repair trust responsibly.',
    summaryTraditional:
      'Step Eight prepares the ground without rushing into action. Willingness comes first; you are simply seeing relationships clearly so repair can be respectful and safe.',
    summarySecular:
      'Before reaching out, Step Eight slows you down to clarify where harm occurred, what accountability looks like, and where safety or boundaries matter.',
    questions: [
      {
        id: 's8q1',
        traditional: 'Who belongs on your amends list? Include your own name if self-harm through neglect or harshness belongs there.',
        secular: 'Who—including yourself—was impacted by your addiction or related choices?',
        placeholder: 'List names and a brief phrase of context…',
      },
      {
        id: 's8q2',
        traditional: 'Which amends feel straightforward, and which still carry hesitation or anger?',
        secular: 'Which situations feel ready for repair, and which need more time, perspective, or guidance?',
        placeholder: 'Sort gently into ready now vs. later…',
      },
      {
        id: 's8q3',
        traditional: 'What does becoming willing mean even if the other person never responds warmly?',
        secular: 'What does taking ownership look like when you release any demand for forgiveness?',
        placeholder: 'Ownership is about your side of the street…',
      },
    ],
    actionTraditional:
      'Review your list with a sponsor or trusted guide before reaching out to anyone, especially where emotions run high.',
    actionSecular:
      'Review your list with a trusted mentor or counselor to verify timing, tone, and safety boundaries before acting.',
    milestoneLabel: 'Ready for repair',
  },
  {
    stepNumber: 9,
    arc: 'renewal',
    principle: 'Accountability',
    titleTraditional:
      'Made direct amends to such people wherever possible, except when to do so would injure them or others.',
    titleSecular:
      'Made direct, respectful amends where safe and appropriate—without causing further harm to others or ourselves.',
    summaryTraditional:
      'Real amends go beyond saying “sorry.” They mean acknowledging impact plainly, respecting boundaries, and letting consistent changed behavior speak over time.',
    summarySecular:
      'Repair is measured by clarity, respect, and changed conduct. Always honor the safety rule: never make an amends that would reopen wounds or burden someone unfairly.',
    questions: [
      {
        id: 's9q1',
        traditional: 'For your first direct amends, what clear and concise acknowledgment owns your part without excuses?',
        secular: 'Draft a brief, excuse-free statement that names your part and invites no pressure in return.',
        placeholder: 'Focus only on your actions and repair…',
      },
      {
        id: 's9q2',
        traditional: 'Are there any amends where direct contact could harm someone—and a living amends is wiser instead?',
        secular: 'Where would direct contact cause harm or violate a boundary, making quiet changed behavior the wiser path?',
        placeholder: 'Discernment protects everyone involved…',
      },
      {
        id: 's9q3',
        traditional: 'What ongoing “living amends” (steady reliability, honesty, patience) matters most right now?',
        secular: 'Which consistent daily habit best demonstrates repair to yourself and the people around you?',
        placeholder: 'Actions spoken over months carry quiet weight…',
      },
    ],
    actionTraditional:
      'Carry out one safe, well-prepared amends—or commit to one concrete living amends for the coming week.',
    actionSecular:
      'Complete one thoughtful, safe repair conversation—or commit to one consistent living amends this week.',
    milestoneLabel: 'Renewal complete',
  },
  {
    stepNumber: 10,
    arc: 'practice',
    principle: 'Steadiness',
    titleTraditional:
      'Continued to take personal inventory and when we were wrong promptly admitted it.',
    titleSecular:
      'Kept up a gentle daily check-in and promptly owned mistakes before they built into resentment or shame.',
    summaryTraditional:
      'Step Ten keeps the house tidy each day so small friction never piles up into a crisis. Short reflections and quick honesty keep peace light.',
    summarySecular:
      'Daily maintenance prevents slow drift. Noticing missteps early—and repairing them while they are small—protects calm and momentum.',
    questions: [
      {
        id: 's10q1',
        traditional: 'What short evening question helps you review your day honestly without harshness?',
        secular: 'What two-minute evening reflection helps you spot drift early without spiraling?',
        placeholder: 'For example: Where was I kind? Where did I rush or hide?',
      },
      {
        id: 's10q2',
        traditional: 'When you notice yourself being impatient or dishonest, what helps you pause and reset quickly?',
        secular: 'What small signal tells you you are slipping into stress—and what helps you reset fast?',
        placeholder: 'Physical tension, defensiveness, isolating…',
      },
      {
        id: 's10q3',
        traditional: 'Is there one small slip from the past week you can promptly acknowledge today?',
        secular: 'Is there one recent friction point you can clear up directly instead of letting it linger?',
        placeholder: 'Clearing small things keeps days light…',
      },
    ],
    actionTraditional:
      'Use Stillwater’s Daily Check-in once today to practice a calm, five-minute evening review.',
    actionSecular:
      'Complete one brief Daily Check-in today—naming one win, one friction point, and one reset for tomorrow.',
    milestoneLabel: 'Daily reflection habit',
  },
  {
    stepNumber: 11,
    arc: 'practice',
    principle: 'Presence',
    titleTraditional:
      'Sought through prayer and meditation to improve our conscious contact with God as we understood Him, praying only for knowledge of His will for us and the power to carry that out.',
    titleSecular:
      'Used quiet reflection, mindfulness, or journaling to stay grounded, clear-headed, and aligned with our deepest values.',
    summaryTraditional:
      'Step Eleven slows the noise inside your mind. Quiet contact—whether prayer, breath, or stillness—helps you hear wisdom before reacting to fear.',
    summarySecular:
      'Stillness is practical recovery hygiene. Five quiet minutes of breathing, walking without a screen, or journaling builds space between urge and choice.',
    questions: [
      {
        id: 's11q1',
        traditional: 'Which quiet practice—prayer, meditation, breathwork, or walking outdoors—actually feels natural to you?',
        secular: 'Which grounding practice—slow breathing, silent walking, stretching, or journaling—actually fits your day?',
        placeholder: 'Choose something simple you will actually return to…',
      },
      {
        id: 's11q2',
        traditional: 'When you grow still for five minutes, what usually quiets down first and what asks for attention?',
        secular: 'When you pause without distractions for a few minutes, what do you notice in body and mind?',
        placeholder: 'No need to clear your mind completely…',
      },
      {
        id: 's11q3',
        traditional: 'What gentle anchor phrase helps you ask for clarity and steadiness when a day gets loud?',
        secular: 'What simple grounding phrase reminds you to slow down and choose the next steady step?',
        placeholder: 'Short enough to remember under stress…',
      },
    ],
    actionTraditional:
      'Spend five uninterrupted minutes in quiet stillness, prayer, or slow breathing—phone face down.',
    actionSecular:
      'Spend five uninterrupted minutes in quiet breathwork, stillness, or screen-free walking today.',
    milestoneLabel: 'Quiet presence practiced',
  },
  {
    stepNumber: 12,
    arc: 'practice',
    principle: 'Service',
    titleTraditional:
      'Having had a spiritual awakening as the result of these steps, we tried to carry this message to others, and to practice these principles in all our affairs.',
    titleSecular:
      'Having experienced meaningful personal renewal through these steps, we shared encouragement with others and practiced these principles across daily life.',
    summaryTraditional:
      'Step Twelve completes the circle—and begins a lifelong rhythm. What steadied you grows stronger when you pass kindness along and carry these principles into ordinary rooms.',
    summarySecular:
      'Recovery deepens when shared. Carrying what helped you—through steady presence, listening, or simple service—turns personal progress into lasting resilience.',
    questions: [
      {
        id: 's12q1',
        traditional: 'Looking back to Step One, what quiet changes or awakening do you recognize in yourself now?',
        secular: 'Looking back to Step One, what real shifts in perspective, honesty, or calm do you notice today?',
        placeholder: 'Notice even subtle growth—it matters…',
      },
      {
        id: 's12q2',
        traditional: 'What is one simple, realistic way you can offer presence or encouragement to someone else in recovery?',
        secular: 'How could you offer grounded support or encouragement to someone walking a similar path?',
        placeholder: 'Listening, sharing a story, welcoming a newcomer…',
      },
      {
        id: 's12q3',
        traditional: 'Which principle—honesty, hope, humility, compassion, or steadiness—do you want to carry into home or work this month?',
        secular: 'Which single principle will you prioritize across work, family, and self-care this month?',
        placeholder: 'Choose one principle to live visibly…',
      },
    ],
    actionTraditional:
      'Reach out to check on another person, share one piece of what helped you, or perform one quiet act of service today.',
    actionSecular:
      'Send an encouraging note, welcome someone new in a group, or do one quiet helpful act without seeking credit.',
    milestoneLabel: 'All 12 steps completed',
  },
];
