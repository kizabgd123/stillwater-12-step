import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  appendAiMessageForUser,
  getAiConfigSecretForUser,
  getAppStateForUser,
  getOrCreateUser,
  listAiMessagesForUser,
} from '@/db/repository.ts';
import {
  buildRecoveryContextPrompt,
  GeminiApiError,
  generateGeminiReply,
} from '@/lib/gemini.ts';
import { aiChatSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = aiChatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please enter a message before sending.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const aiConfig = await getAiConfigSecretForUser(user.id);
    if (!aiConfig.apiKey) {
      return NextResponse.json(
        { error: 'Add your Gemini API key first in Privacy & AI Settings (or Onboarding).' },
        { status: 400 }
      );
    }

    const state = await getAppStateForUser(user.id, user.email);
    const history = await listAiMessagesForUser(user.id, 24);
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

    const userMessage = await appendAiMessageForUser(user.id, {
      role: 'user',
      content: parsed.data.message,
      stepContext: parsed.data.stepContext ?? null,
    });
    const assistantMessage = await appendAiMessageForUser(user.id, {
      role: 'model',
      content: replyText,
      stepContext: parsed.data.stepContext ?? null,
    });

    return NextResponse.json({
      userMessage,
      assistantMessage,
      contextSummary: summaryLabel,
      modelUsed: aiConfig.chatModel,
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
