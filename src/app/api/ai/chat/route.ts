import { NextResponse } from 'next/server';
import {
  appendAiMessage,
  getAiConfigSecret,
  getAppState,
  listAiMessages,
} from '@/lib/db';
import { detectCrisisPhrase } from '@/lib/ai-coordinator';
import {
  buildRecoveryContextPrompt,
  GeminiApiError,
  generateGeminiReply,
} from '@/lib/gemini';
import { queueDiscreteRiskAlert } from '@/lib/messaging/dispatcher';
import { aiChatSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = aiChatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please enter a message before sending.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const aiConfig = getAiConfigSecret();
    if (!aiConfig.apiKey) {
      return NextResponse.json(
        { error: 'Add your Gemini API key first in Privacy & AI Settings (or Onboarding).' },
        { status: 400 }
      );
    }

    const state = getAppState();
    const history = listAiMessages(24);
    const { systemPrompt, summaryLabel } = buildRecoveryContextPrompt({
      profile: state.profile,
      steps: state.steps,
      progress: state.progress,
      checkins: state.checkins,
      clientContext: parsed.data.context,
      focusStepNumber: parsed.data.stepContext ?? null,
    });

    const replyText = await generateGeminiReply({
      apiKey: aiConfig.apiKey,
      model: aiConfig.chatModel,
      systemPrompt,
      history,
      userMessage: parsed.data.message,
    });

    const userMessage = appendAiMessage({
      role: 'user',
      content: parsed.data.message,
      stepContext: parsed.data.stepContext ?? null,
    });
    const assistantMessage = appendAiMessage({
      role: 'model',
      content: replyText,
      stepContext: parsed.data.stepContext ?? null,
    });

    let queuedAlerts = 0;
    if (detectCrisisPhrase(parsed.data.message)) {
      const alias = state.profile.displayName || 'Your Stillwater contact';
      const queued = queueDiscreteRiskAlert({
        discreteAlertText: `Stillwater check-in notice for ${alias}: a difficult moment was flagged during a reflection chat. No message content is included — please consider reaching out calmly.`,
      });
      queuedAlerts = queued.length;
    }

    return NextResponse.json({
      userMessage,
      assistantMessage,
      contextSummary: summaryLabel,
      modelUsed: aiConfig.chatModel,
      queuedAlerts,
    });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    console.error('POST /api/ai/chat failed:', err);
    return NextResponse.json({ error: 'Unable to reach Gemini right now.' }, { status: 502 });
  }
}
