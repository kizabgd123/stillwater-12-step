import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { getAiConfigSecretForUser, getOrCreateUser } from '@/db/repository.ts';
import { GeminiApiError, synthesizeGeminiSpeech } from '@/lib/gemini.ts';
import { aiTtsSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = aiTtsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please provide text to speak.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const aiConfig = await getAiConfigSecretForUser(user.id);
    if (!aiConfig.apiKey) {
      return NextResponse.json(
        { error: 'Add your Gemini API key first to enable text-to-audio.' },
        { status: 400 }
      );
    }

    const { audioBytes, contentType } = await synthesizeGeminiSpeech({
      apiKey: aiConfig.apiKey,
      model: parsed.data.model ?? aiConfig.ttsModel,
      voice: parsed.data.voice ?? aiConfig.ttsVoice,
      text: parsed.data.text,
    });

    return new NextResponse(Buffer.from(audioBytes), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(audioBytes.byteLength),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    console.error('POST /api/ai/tts failed:', err);
    return NextResponse.json({ error: 'Unable to generate audio right now.' }, { status: 502 });
  }
}
