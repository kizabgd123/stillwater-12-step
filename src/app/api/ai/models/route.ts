import { NextResponse } from 'next/server';
import { getAiConfigSecret, updateAiConfig } from '@/lib/db';
import { GeminiApiError, listGeminiModels } from '@/lib/gemini';
import { aiModelsDiscoverSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = aiModelsDiscoverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid API key input.' }, { status: 400 });
    }

    const existing = getAiConfigSecret();
    const suppliedKey = parsed.data.apiKey?.trim();
    const apiKey = suppliedKey || existing.apiKey;

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Please paste or upload a Gemini API key first.' },
        { status: 400 }
      );
    }

    const { chatModels, ttsModels } = await listGeminiModels(apiKey);
    const fetchedAt = new Date().toISOString();

    let savedConfig = null;
    if (!suppliedKey || suppliedKey === existing.apiKey) {
      const nextChatModel =
        chatModels.some((m) => m.id === existing.chatModel) || chatModels.length === 0
          ? existing.chatModel
          : chatModels[0].id;
      const nextTtsModel =
        ttsModels.some((m) => m.id === existing.ttsModel) || ttsModels.length === 0
          ? existing.ttsModel
          : ttsModels[0].id;
      savedConfig = updateAiConfig({
        chatModel: nextChatModel,
        ttsModel: nextTtsModel,
        availableChatModels: chatModels,
        availableTtsModels: ttsModels,
        modelsFetchedAt: fetchedAt,
      });
    }

    return NextResponse.json({
      chatModels,
      ttsModels,
      modelsFetchedAt: fetchedAt,
      aiConfig: savedConfig,
    });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status >= 400 && err.status < 600 ? err.status : 502 });
    }
    console.error('POST /api/ai/models failed:', err);
    return NextResponse.json({ error: 'Could not discover Gemini models.' }, { status: 502 });
  }
}
