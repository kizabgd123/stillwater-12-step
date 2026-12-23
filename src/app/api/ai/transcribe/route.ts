import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { getAiConfigSecretForUser, getOrCreateUser } from '@/db/repository.ts';
import { GeminiApiError, transcribeGeminiAudio } from '@/lib/gemini.ts';
import { aiTranscribeSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = aiTranscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Recorded audio payload is invalid.' },
        { status: 400 }
      );
    }

    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const aiConfig = await getAiConfigSecretForUser(user.id);
    if (!aiConfig.apiKey) {
      return NextResponse.json(
        { error: 'Add your Gemini API key first to transcribe voice notes.' },
        { status: 400 }
      );
    }

    const text = await transcribeGeminiAudio({
      apiKey: aiConfig.apiKey,
      model: aiConfig.chatModel,
      audioBase64: parsed.data.audioBase64,
      mimeType: parsed.data.mimeType,
    });

    return NextResponse.json({ text });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    console.error('POST /api/ai/transcribe failed:', err);
    return NextResponse.json({ error: 'Unable to transcribe audio right now.' }, { status: 502 });
  }
}
