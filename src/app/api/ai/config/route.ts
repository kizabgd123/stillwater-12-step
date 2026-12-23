import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  clearAiApiKeyForUser,
  getAiConfigPublicForUser,
  getOrCreateUser,
  updateAiConfigForUser,
} from '@/db/repository.ts';
import { aiConfigPatchSchema } from '@/lib/validation.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const aiConfig = await getAiConfigPublicForUser(user.id);
    return NextResponse.json({ aiConfig }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('GET /api/ai/config failed:', err);
    return NextResponse.json({ error: 'Unable to load AI settings.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = aiConfigPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid AI configuration.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const aiConfig = await updateAiConfigForUser(user.id, parsed.data);
    return NextResponse.json({ aiConfig });
  } catch (err) {
    console.error('PUT /api/ai/config failed:', err);
    return NextResponse.json({ error: 'Could not save AI settings.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const aiConfig = await clearAiApiKeyForUser(user.id);
    return NextResponse.json({ aiConfig });
  } catch (err) {
    console.error('DELETE /api/ai/config failed:', err);
    return NextResponse.json({ error: 'Could not remove Gemini API key.' }, { status: 500 });
  }
}
