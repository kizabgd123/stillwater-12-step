import { NextResponse } from 'next/server';
import { clearAiApiKey, getAiConfigPublic, updateAiConfig } from '@/lib/db';
import { aiConfigPatchSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    return NextResponse.json({ aiConfig: getAiConfigPublic() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('GET /api/ai/config failed:', err);
    return NextResponse.json({ error: 'Unable to load AI settings.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const parsed = aiConfigPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid AI configuration.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const aiConfig = updateAiConfig(parsed.data);
    return NextResponse.json({ aiConfig });
  } catch (err) {
    console.error('PUT /api/ai/config failed:', err);
    return NextResponse.json({ error: 'Could not save AI settings.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const aiConfig = clearAiApiKey();
    return NextResponse.json({ aiConfig });
  } catch (err) {
    console.error('DELETE /api/ai/config failed:', err);
    return NextResponse.json({ error: 'Could not remove Gemini API key.' }, { status: 500 });
  }
}
