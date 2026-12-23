import { daysSinceStart, getFirstIncompleteStep, MOOD_LABELS } from './progression';
import {
  isRawPcmMimeType,
  normalizeModelId,
  parseSampleRate,
  pcmToWav,
} from './gemini-utils';
import type {
  AiContextSnapshot,
  AiMessage,
  AiModelOption,
  DailyCheckin,
  Profile,
  RecoveryStep,
  StepProgress,
} from './types';

const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';

function getGeminiBaseUrl(): string {
  const base = process.env.GEMINI_API_BASE_URL?.trim();
  if (base) {
    try {
      const parsed = new URL(base);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return base.replace(/\/+$/, '');
      }
    } catch {
      // Ignore malformed env values (e.g. non-URL overrides) and fall back to default endpoint
    }
  }
  return DEFAULT_GEMINI_BASE_URL;
}

export class GeminiApiError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
  }
}

function extractErrorMessage(bodyText: string, status: number): string {
  try {
    const json = JSON.parse(bodyText) as { error?: { message?: string } };
    if (json?.error?.message) return json.error.message;
  } catch {
    // ignore JSON parse failure
  }
  if (status === 401 || status === 403) {
    return 'Gemini rejected the API key. Check that the key is valid and enabled for the Gemini API.';
  }
  if (status === 404) {
    return 'Selected Gemini model was not found for this API key. Try refreshing the model list.';
  }
  return `Gemini API request failed (HTTP ${status}).`;
}

interface RawGeminiModel {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
}

export async function listGeminiModels(apiKey: string): Promise<{
  chatModels: AiModelOption[];
  ttsModels: AiModelOption[];
}> {
  const baseUrl = getGeminiBaseUrl();
  const collected: RawGeminiModel[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 5; page += 1) {
    const url = new URL(`${baseUrl}/v1beta/models`);
    url.searchParams.set('pageSize', '100');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      cache: 'no-store',
    });

    if (!res.ok) {
      const text = await res.text();
      throw new GeminiApiError(extractErrorMessage(text, res.status), res.status);
    }

    const data = (await res.json()) as {
      models?: RawGeminiModel[];
      nextPageToken?: string;
    };
    if (Array.isArray(data.models)) {
      collected.push(...data.models);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  const chatModels: AiModelOption[] = [];
  const ttsModels: AiModelOption[] = [];

  for (const model of collected) {
    if (!model.name) continue;
    const methods = model.supportedGenerationMethods ?? [];
    if (!methods.includes('generateContent')) continue;

    const id = normalizeModelId(model.name);
    const lowerId = id.toLowerCase();
    const lowerDisplay = (model.displayName ?? '').toLowerCase();

    if (
      lowerId.includes('embedding') ||
      lowerId.includes('imagen') ||
      lowerId.includes('veo') ||
      lowerId.includes('aqa') ||
      lowerId.includes('robotics') ||
      lowerId.includes('computer-use')
    ) {
      continue;
    }

    const option: AiModelOption = {
      id,
      displayName: model.displayName ?? id,
      description: model.description ?? '',
    };

    if (lowerId.includes('tts') || lowerDisplay.includes('tts') || lowerDisplay.includes('text-to-speech')) {
      ttsModels.push(option);
    } else if (lowerId.includes('gemini')) {
      chatModels.push(option);
    }
  }

  chatModels.sort((a, b) => b.id.localeCompare(a.id));
  ttsModels.sort((a, b) => b.id.localeCompare(a.id));

  return { chatModels, ttsModels };
}

export function buildRecoveryContextPrompt(params: {
  profile: Profile;
  steps: RecoveryStep[];
  progress: StepProgress[];
  checkins: DailyCheckin[];
  clientContext?: AiContextSnapshot;
  focusStepNumber?: number | null;
}): { systemPrompt: string; summaryLabel: string } {
  const { profile, steps, progress, checkins, clientContext, focusStepNumber } = params;
  const framing = profile.framing;
  const completedSteps = progress.filter((p) => p.completed);
  const currentStepNum = focusStepNumber ?? getFirstIncompleteStep(progress);
  const days = daysSinceStart(profile.sobrietyStartDate);

  const lines: string[] = [
    'You are Stillwater, a calm, empathetic, non-clinical 12-Step addiction recovery reflection companion.',
    'Important boundaries:',
    '- You are a supportive self-help guide inspired by the 12-Step recovery book, NOT a doctor, therapist, or emergency service.',
    '- Never diagnose, prescribe medication, or tell the user to stop medical treatment.',
    '- If the user expresses immediate danger, relapse crisis, or self-harm thoughts, respond with warmth and clearly share 988 (US Suicide & Crisis Lifeline) and SAMHSA 1-800-662-4357, and encourage reaching a sponsor, trusted person, or local emergency care.',
    '- Keep replies warm, grounded, concise (typically 2–4 short sentences or one brief reflective question) so they read naturally on screen and sound soothing when spoken aloud via text-to-speech.',
    '- Use plain conversational prose without heavy markdown symbols, asterisks, or bullet walls, so text-to-audio sounds natural.',
    '- Honor the user’s preferred wording framing: ' +
      (framing === 'traditional'
        ? 'Traditional 12-Step book language (gentle, open to higher power as understood).'
        : 'Inclusive / secular language (community, values, evidence-based steadiness, no theistic assumptions).'),
    '',
    '=== USER RECOVERY JOURNEY SO FAR ===',
  ];

  if (profile.displayName) lines.push(`Name/alias: ${profile.displayName}`);
  if (days !== null) {
    lines.push(`Recovery start date: ${profile.sobrietyStartDate} (${days} days on path)`);
  }
  lines.push(`Steps completed: ${completedSteps.length} of 12`);
  if (currentStepNum) {
    const step = steps.find((s) => s.stepNumber === currentStepNum);
    if (step) {
      lines.push(
        `Current focus: Step ${step.stepNumber} (${step.principle}) — "${
          framing === 'traditional' ? step.titleTraditional : step.titleSecular
        }"`
      );
    }
  } else {
    lines.push('Current focus: All 12 steps completed — sustaining daily practice and service.');
  }

  // Merge step reflections: prefer clientContext (decrypted client-side when vault unlocked),
  // otherwise fall back to plaintext envelopes directly from SQLite.
  const reflectionByStep = new Map<
    number,
    { answers: Record<string, string>; actionNote: string; notes: string }
  >();
  if (clientContext?.stepReflections?.length) {
    for (const r of clientContext.stepReflections) {
      reflectionByStep.set(r.stepNumber, {
        answers: r.answers,
        actionNote: r.actionNote,
        notes: r.notes,
      });
    }
  } else if (!clientContext?.vaultLocked) {
    for (const p of progress) {
      if (p.reflectionEnvelope && !p.reflectionEnvelope.encrypted) {
        reflectionByStep.set(p.stepNumber, p.reflectionEnvelope.data);
      }
    }
  }

  const questionTextMap = new Map<string, string>();
  for (const step of steps) {
    for (const q of step.questions) {
      questionTextMap.set(q.id, framing === 'traditional' ? q.traditional : q.secular);
    }
  }

  lines.push('');
  lines.push('Step progress & reflections:');
  let sharedReflectionCount = 0;
  for (const step of steps) {
    const p = progress.find((item) => item.stepNumber === step.stepNumber);
    const statusParts: string[] = [];
    if (p?.completed) {
      statusParts.push(`completed${p.completedAt ? ` (${p.completedAt.slice(0, 10)})` : ''}`);
    } else if (step.stepNumber === currentStepNum) {
      statusParts.push('in progress');
    } else {
      statusParts.push('not started');
    }
    if (p?.actionCompleted) statusParts.push('practical action completed');
    const refl = reflectionByStep.get(step.stepNumber);
    const hasWrittenText =
      refl &&
      (Object.values(refl.answers).some((v) => v.trim().length > 0) ||
        refl.actionNote.trim().length > 0 ||
        refl.notes.trim().length > 0);
    if (!hasWrittenText && !p?.completed && step.stepNumber !== currentStepNum) {
      continue;
    }

    lines.push(`- Step ${step.stepNumber} (${step.principle}): ${statusParts.join(', ')}`);
    if (refl && hasWrittenText) {
      sharedReflectionCount += 1;
      for (const [qId, answer] of Object.entries(refl.answers)) {
        if (!answer.trim()) continue;
        const promptLabel = questionTextMap.get(qId) ?? qId;
        lines.push(`  • Prompt "${promptLabel}": ${answer.trim().slice(0, 800)}`);
      }
      if (refl.actionNote.trim()) {
        lines.push(`  • Action note: ${refl.actionNote.trim().slice(0, 600)}`);
      }
      if (refl.notes.trim()) {
        lines.push(`  • Journal note: ${refl.notes.trim().slice(0, 800)}`);
      }
    }
  }

  const resolvedCheckins: Array<{
    checkinDate: string;
    mood: number;
    urgeLevel: number;
    gratitude: string;
    focus: string;
    intention: string;
  }> = [];

  if (clientContext?.checkins?.length) {
    resolvedCheckins.push(...clientContext.checkins.slice(0, 14));
  } else if (!clientContext?.vaultLocked) {
    for (const c of checkins.slice(0, 14)) {
      if (!c.envelope.encrypted) {
        resolvedCheckins.push({
          checkinDate: c.checkinDate,
          ...c.envelope.data,
        });
      }
    }
  }

  if (resolvedCheckins.length > 0) {
    lines.push('');
    lines.push('Recent daily check-ins:');
    for (const c of resolvedCheckins) {
      const bits = [
        `${c.checkinDate}: mood ${MOOD_LABELS[c.mood] ?? c.mood} (${c.mood}/5)`,
        `urge ${c.urgeLevel}/5`,
      ];
      if (c.gratitude.trim()) bits.push(`gratitude="${c.gratitude.trim().slice(0, 240)}"`);
      if (c.focus.trim()) bits.push(`focus="${c.focus.trim().slice(0, 240)}"`);
      if (c.intention.trim()) bits.push(`intention="${c.intention.trim().slice(0, 240)}"`);
      lines.push(`- ${bits.join(', ')}`);
    }
  } else if (clientContext?.vaultLocked) {
    lines.push('');
    lines.push(
      'Note: The user’s encrypted journal reflections and check-ins are currently locked. Reference only step completion status until they unlock.'
    );
  }

  const summaryParts = [`${completedSteps.length}/12 steps`];
  if (sharedReflectionCount > 0) {
    summaryParts.push(`${sharedReflectionCount} reflection${sharedReflectionCount === 1 ? '' : 's'}`);
  }
  if (resolvedCheckins.length > 0) {
    summaryParts.push(`${resolvedCheckins.length} check-in${resolvedCheckins.length === 1 ? '' : 's'}`);
  }
  if (clientContext?.vaultLocked) {
    summaryParts.push('vault locked (completions only)');
  }

  return {
    systemPrompt: lines.join('\n'),
    summaryLabel: summaryParts.join(' · '),
  };
}

export async function generateGeminiReply(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  history: AiMessage[];
  userMessage: string;
}): Promise<string> {
  const baseUrl = getGeminiBaseUrl();
  const modelId = normalizeModelId(params.model);

  const recentHistory = params.history.slice(-20);
  const contents = [
    ...recentHistory.map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    {
      role: 'user',
      parts: [{ text: params.userMessage }],
    },
  ];

  const res = await fetch(`${baseUrl}/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': params.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemPrompt }],
      },
      contents,
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 512,
      },
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text();
    throw new GeminiApiError(extractErrorMessage(text, res.status), res.status);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const replyText =
    data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('')
      .trim() ?? '';

  if (!replyText) {
    throw new GeminiApiError('Gemini returned an empty reply. Please try rephrasing or switching models.');
  }
  return replyText;
}

export async function synthesizeGeminiSpeech(params: {
  apiKey: string;
  model: string;
  voice: string;
  text: string;
}): Promise<{ audioBytes: Uint8Array; contentType: string }> {
  const baseUrl = getGeminiBaseUrl();
  const modelId = normalizeModelId(params.model);

  const res = await fetch(`${baseUrl}/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': params.apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Read the following calmly, warmly, and gently as a supportive recovery companion:\n\n${params.text}`,
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: params.voice,
            },
          },
        },
      },
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text();
    throw new GeminiApiError(extractErrorMessage(text, res.status), res.status);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string };
        }>;
      };
    }>;
  };

  const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!inline?.data) {
    throw new GeminiApiError(
      'Selected text-to-audio model did not return audio bytes. Verify it is a Gemini TTS model.'
    );
  }

  const rawBytes = new Uint8Array(Buffer.from(inline.data, 'base64'));
  const mimeType = inline.mimeType ?? 'audio/L16;rate=24000';

  if (isRawPcmMimeType(mimeType)) {
    const rate = parseSampleRate(mimeType, 24000);
    return {
      audioBytes: pcmToWav(rawBytes, rate, 1, 16),
      contentType: 'audio/wav',
    };
  }

  return {
    audioBytes: rawBytes,
    contentType: mimeType.split(';')[0] || 'audio/wav',
  };
}

export async function transcribeGeminiAudio(params: {
  apiKey: string;
  model: string;
  audioBase64: string;
  mimeType: string;
}): Promise<string> {
  const baseUrl = getGeminiBaseUrl();
  const modelId = normalizeModelId(params.model);

  const res = await fetch(`${baseUrl}/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': params.apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: 'Transcribe the spoken words verbatim in plain text. Do not add commentary or quotation marks. If there is no clear speech, return an empty response.',
            },
            {
              inlineData: {
                mimeType: params.mimeType.split(';')[0] || 'audio/webm',
                data: params.audioBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 256,
      },
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text();
    throw new GeminiApiError(extractErrorMessage(text, res.status), res.status);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  return (
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim() ?? ''
  );
}
