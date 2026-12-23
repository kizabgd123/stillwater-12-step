import { z } from 'zod';
import { getAiConfigSecret, getAppState } from './db';
import { getScoreSummary, listRhythmSignals, saveAiAnalysis } from './db-circle';
import { GeminiApiError } from './gemini';
import { normalizeModelId } from './gemini-utils';
import type {
  AiAnalysisRecord,
  AiContextSnapshot,
  PulseAnalysisPayload,
  RiskAnalysisPayload,
  StepReadinessPayload,
  StepReflectionData,
  WeeklyDigestPayload,
} from './types';

function getGeminiBaseUrl(): string {
  const base = process.env.GEMINI_API_BASE_URL?.trim();
  if (base) return base.replace(/\/+$/, '');
  return 'https://generativelanguage.googleapis.com';
}

const pulseSchema = z.object({
  moodTrend: z.enum(['improving', 'stable', 'declining', 'insufficient_data']),
  urgeTrend: z.enum(['falling', 'stable', 'rising', 'insufficient_data']),
  isolationWarning: z.boolean(),
  summary: z.string().min(1).max(1200),
  gentleNextAction: z.string().min(1).max(400),
});

const stepReadinessSchema = z.object({
  verdict: z.enum(['ready', 'needs_work']),
  depthScore: z.number().int().min(1).max(10),
  followUpQuestions: z.array(z.string().max(400)).max(3),
  therapistSummary: z.string().min(1).max(1200),
  feedbackForUser: z.string().min(1).max(800),
});

const weeklySchema = z.object({
  headline: z.string().min(1).max(200),
  strengths: z.array(z.string().max(300)).max(5),
  watchPoints: z.array(z.string().max(300)).max(5),
  sessionTopics: z.array(z.string().max(300)).max(5),
  summaryText: z.string().min(1).max(2000),
});

const riskSchema = z.object({
  level: z.enum(['low', 'moderate', 'high']),
  reasons: z.array(z.string().max(300)).max(6),
  recommendedAction: z.string().min(1).max(500),
  discreteAlertText: z.string().min(1).max(500),
});

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new GeminiApiError('Gemini returned non-JSON analysis output.');
  }
}

async function callGeminiJson<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T>;
}): Promise<{ data: T; modelUsed: string }> {
  const aiConfig = getAiConfigSecret();
  if (!aiConfig.apiKey) {
    throw new GeminiApiError('Add your Gemini API key first in Privacy & AI Settings.', 400);
  }
  const baseUrl = getGeminiBaseUrl();
  const modelId = normalizeModelId(aiConfig.chatModel);

  const res = await fetch(
    `${baseUrl}/v1beta/models/${encodeURIComponent(modelId)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': aiConfig.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1024,
          responseMimeType: 'application/json',
        },
      }),
      cache: 'no-store',
    }
  );

  if (!res.ok) {
    const text = await res.text();
    let message = `Gemini API request failed (HTTP ${res.status}).`;
    try {
      const json = JSON.parse(text) as { error?: { message?: string } };
      if (json?.error?.message) message = json.error.message;
    } catch {
      // ignore parse error
    }
    throw new GeminiApiError(message, res.status);
  }

  const body = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText =
    body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
  if (!rawText) {
    throw new GeminiApiError('Gemini returned an empty analysis response.');
  }

  const parsed = params.schema.safeParse(extractJsonObject(rawText));
  if (!parsed.success) {
    throw new GeminiApiError('Gemini analysis response did not match the expected schema.');
  }
  return { data: parsed.data, modelUsed: modelId };
}

export function detectDeterministicRiskSignals(params: {
  urgeThreshold: number;
  urgeConsecutiveDays: number;
  silenceAlertDays: number;
  todayIso?: string;
}): {
  triggered: boolean;
  level: 'low' | 'moderate' | 'high';
  reasons: string[];
  discreteAlertText: string;
} {
  const score = getScoreSummary(params.todayIso);
  const signals = listRhythmSignals(14); // sorted DESC by signal_date
  const reasons: string[] = [];
  let level: 'low' | 'moderate' | 'high' = 'low';

  // Consecutive high-urge check across most recent logged days with urge values
  const withUrge = signals.filter((s) => s.urgeLevel !== null);
  let consecutiveHigh = 0;
  for (const sig of withUrge) {
    if ((sig.urgeLevel ?? 0) >= params.urgeThreshold) {
      consecutiveHigh += 1;
    } else {
      break;
    }
  }
  if (consecutiveHigh >= params.urgeConsecutiveDays) {
    reasons.push(
      `High urge intensity (>= ${params.urgeThreshold}/5) recorded for ${consecutiveHigh} consecutive check-in day(s).`
    );
    level = 'high';
  } else if (withUrge[0] && (withUrge[0].urgeLevel ?? 0) >= params.urgeThreshold) {
    reasons.push(`Elevated urge (${withUrge[0].urgeLevel}/5) on latest check-in.`);
    level = 'moderate';
  }

  // Silence check
  if (score.daysSinceCheckin !== null && score.daysSinceCheckin >= params.silenceAlertDays) {
    reasons.push(`No daily check-in recorded for ${score.daysSinceCheckin} day(s).`);
    level = 'high';
  }

  // Isolation check
  if (score.daysSinceMeeting !== null && score.daysSinceMeeting >= 7) {
    reasons.push(`No group meeting logged for ${score.daysSinceMeeting} day(s).`);
    if (level === 'low') level = 'moderate';
  }
  if (score.daysSinceOutreach !== null && score.daysSinceOutreach >= 5) {
    reasons.push(`No human outreach contact logged for ${score.daysSinceOutreach} day(s).`);
    if (level === 'low') level = 'moderate';
  }

  const state = getAppState();
  const alias = state.profile.displayName || 'Your Stillwater contact';
  const discreteAlertText =
    reasons.length > 0
      ? `Stillwater check-in notice for ${alias}: ${reasons.join(' ')} No private journal text is included — consider reaching out calmly to check in.`
      : `No active risk triggers detected for ${alias}.`;

  return {
    triggered: level === 'high',
    level,
    reasons,
    discreteAlertText,
  };
}

const CRISIS_PATTERN =
  /\b(suicid\w*|kill myself|end my life|self[- ]harm|overdose|relaps(?:e|ed|ing)?|samoubistv\w*|ubiću se|ubicu se|recidiv\w*|ne mogu više da izdržim|ne mogu vise da izdrzim)\b/i;

export function detectCrisisPhrase(text: string): boolean {
  return CRISIS_PATTERN.test(text);
}

function buildMetricsSnapshot(context?: AiContextSnapshot) {
  const state = getAppState();
  const score = getScoreSummary();
  const signals = listRhythmSignals(14);
  return {
    alias: state.profile.displayName || 'Member',
    framing: state.profile.framing,
    stepsCompleted: state.progress.filter((p) => p.completed).length,
    weeklyRhythmScore: score.totalScore,
    categories: score.categories.map((c) => `${c.label}: ${c.points}/${c.maxPoints}`),
    checkinStreak: score.checkinStreak,
    avgMood7d: score.avgMood7d,
    avgUrge7d: score.avgUrge7d,
    meetings7d: score.meetings7d,
    outreach7d: score.outreach7d,
    service7d: score.service7d,
    daysSinceCheckin: score.daysSinceCheckin,
    daysSinceMeeting: score.daysSinceMeeting,
    daysSinceOutreach: score.daysSinceOutreach,
    recentSignals: signals.slice(0, 10),
    vaultLocked: Boolean(context?.vaultLocked),
  };
}

export async function runPulseAnalysis(
  context?: AiContextSnapshot
): Promise<AiAnalysisRecord<PulseAnalysisPayload>> {
  const metrics = buildMetricsSnapshot(context);
  const { data, modelUsed } = await callGeminiJson({
    systemPrompt:
      'You are Stillwater, a calm non-clinical 12-Step recovery coordinator. Analyze ONLY the supplied structured rhythm metrics (no medical diagnosis). Return strict JSON with keys: moodTrend ("improving"|"stable"|"declining"|"insufficient_data"), urgeTrend ("falling"|"stable"|"rising"|"insufficient_data"), isolationWarning (boolean), summary (string, 2-3 calm grounded sentences), gentleNextAction (string, 1 small practical action).',
    userPrompt: `Analyze this 12-Step recovery rhythm snapshot:\n${JSON.stringify(metrics, null, 2)}`,
    schema: pulseSchema,
  });

  return saveAiAnalysis<PulseAnalysisPayload>({
    analysisType: 'pulse',
    payload: data,
    summaryText: data.summary,
    modelUsed,
  });
}

export async function runWeeklyDigestAnalysis(
  context?: AiContextSnapshot
): Promise<AiAnalysisRecord<WeeklyDigestPayload>> {
  const metrics = buildMetricsSnapshot(context);
  const { data, modelUsed } = await callGeminiJson({
    systemPrompt:
      'You are Stillwater, preparing a concise non-clinical weekly recovery digest for a real therapist or sponsor. NEVER invent private journal details. Ground everything in the structured metrics provided. Return strict JSON with keys: headline (string), strengths (string[], max 5), watchPoints (string[], max 5), sessionTopics (string[], 2-3 concrete discussion topics for the therapist session), summaryText (string, concise therapist-ready paragraph).',
    userPrompt: `Prepare a weekly recovery digest from these metrics:\n${JSON.stringify(metrics, null, 2)}`,
    schema: weeklySchema,
  });

  return saveAiAnalysis<WeeklyDigestPayload>({
    analysisType: 'weekly',
    payload: data,
    summaryText: data.summaryText,
    modelUsed,
  });
}

export async function runStepReadinessAnalysis(params: {
  stepNumber: number;
  reflection?: StepReflectionData;
}): Promise<AiAnalysisRecord<StepReadinessPayload>> {
  const state = getAppState();
  const step = state.steps.find((s) => s.stepNumber === params.stepNumber);
  const progress = state.progress.find((p) => p.stepNumber === params.stepNumber);
  const score = getScoreSummary();
  if (!step || !progress) {
    throw new Error(`Step ${params.stepNumber} not found.`);
  }

  const effectiveReflection =
    params.reflection ??
    (progress.reflectionEnvelope && !progress.reflectionEnvelope.encrypted
      ? progress.reflectionEnvelope.data
      : null);

  if (!effectiveReflection) {
    const payload: StepReadinessPayload = {
      verdict: 'needs_work',
      depthScore: 1,
      followUpQuestions: ['Unlock your vault or fill out the reflection prompts before submitting.'],
      therapistSummary: `Step ${step.stepNumber} reflection text was unavailable (vault locked or empty).`,
      feedbackForUser: 'Please complete the step reflection prompts before submitting for review.',
    };
    return saveAiAnalysis({
      analysisType: 'step_readiness',
      stepNumber: step.stepNumber,
      payload,
      summaryText: payload.therapistSummary,
      modelUsed: 'deterministic-gate',
    });
  }

  const unanswered = step.questions.filter(
    (q) => (effectiveReflection.answers[q.id] ?? '').trim().length < 5
  );
  if (unanswered.length > 0 || !progress.actionCompleted) {
    const missingBits: string[] = [];
    if (unanswered.length > 0) {
      missingBits.push(`Complete reflection prompt(s): ${unanswered.map((_, i) => i + 1).join(', ')}.`);
    }
    if (!progress.actionCompleted) {
      missingBits.push('Check off the practical action for this step.');
    }
    const payload: StepReadinessPayload = {
      verdict: 'needs_work',
      depthScore: Math.max(1, 5 - unanswered.length - (progress.actionCompleted ? 0 : 2)),
      followUpQuestions: missingBits,
      therapistSummary: `Step ${step.stepNumber} (${step.principle}) is not ready yet: ${missingBits.join(' ')}`,
      feedbackForUser: missingBits.join(' '),
    };
    return saveAiAnalysis({
      analysisType: 'step_readiness',
      stepNumber: step.stepNumber,
      payload,
      summaryText: payload.therapistSummary,
      modelUsed: 'deterministic-gate',
    });
  }

  const qaList = step.questions.map((q) => ({
    prompt: state.profile.framing === 'traditional' ? q.traditional : q.secular,
    answer: (effectiveReflection.answers[q.id] ?? '').trim(),
  }));

  const { data, modelUsed } = await callGeminiJson({
    systemPrompt:
      'You are Stillwater, a calm 12-Step recovery guide reviewing whether a member has genuinely engaged with a step before passing it to their real therapist/sponsor for approval. Be compassionate, honest, and concise. Return strict JSON with keys: verdict ("ready"|"needs_work"), depthScore (integer 1-10), followUpQuestions (string[], 0-2 brief questions if needs_work or optional deeper reflection), therapistSummary (string, 2-3 sentences summarizing themes & readiness WITHOUT quoting private secrets verbatim), feedbackForUser (string, 1-2 encouraging sentences).',
    userPrompt: JSON.stringify(
      {
        stepNumber: step.stepNumber,
        principle: step.principle,
        actionCompleted: progress.actionCompleted,
        actionNote: effectiveReflection.actionNote.slice(0, 600),
        weeklyRhythmScore: score.totalScore,
        meetings7d: score.meetings7d,
        outreach7d: score.outreach7d,
        answers: qaList,
      },
      null,
      2
    ),
    schema: stepReadinessSchema,
  });

  return saveAiAnalysis<StepReadinessPayload>({
    analysisType: 'step_readiness',
    stepNumber: step.stepNumber,
    payload: data,
    summaryText: data.therapistSummary,
    modelUsed,
  });
}

export async function runRiskAnalysis(params: {
  urgeThreshold: number;
  urgeConsecutiveDays: number;
  silenceAlertDays: number;
  context?: AiContextSnapshot;
}): Promise<AiAnalysisRecord<RiskAnalysisPayload>> {
  const det = detectDeterministicRiskSignals({
    urgeThreshold: params.urgeThreshold,
    urgeConsecutiveDays: params.urgeConsecutiveDays,
    silenceAlertDays: params.silenceAlertDays,
  });
  const metrics = buildMetricsSnapshot(params.context);

  const { data, modelUsed } = await callGeminiJson({
    systemPrompt:
      'You are Stillwater assessing non-clinical recovery rhythm risk signals (urge spikes, silence, isolation). NEVER include raw private journal text in discreteAlertText. Return strict JSON with keys: level ("low"|"moderate"|"high"), reasons (string[]), recommendedAction (string), discreteAlertText (string, brief supportive outreach notice safe to send to a trusted therapist/sponsor with zero journal content).',
    userPrompt: JSON.stringify({ deterministicCheck: det, metrics }, null, 2),
    schema: riskSchema,
  });

  // Never downgrade a deterministic high trigger below high.
  const merged: RiskAnalysisPayload = det.triggered
    ? {
        ...data,
        level: 'high',
        reasons: Array.from(new Set([...det.reasons, ...data.reasons])).slice(0, 6),
        discreteAlertText: det.discreteAlertText,
      }
    : data;

  return saveAiAnalysis<RiskAnalysisPayload>({
    analysisType: 'risk',
    payload: merged,
    summaryText: merged.recommendedAction,
    modelUsed,
  });
}
