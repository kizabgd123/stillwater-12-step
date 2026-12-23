import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  clearAiMessagesForUser,
  getOrCreateUser,
  listAiMessagesForUser,
} from '@/db/repository.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const messages = await listAiMessagesForUser(user.id, 100);
    return NextResponse.json({ messages }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('GET /api/ai/messages failed:', err);
    return NextResponse.json({ error: 'Unable to load conversation history.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    await clearAiMessagesForUser(user.id);
    return NextResponse.json({ cleared: true });
  } catch (err) {
    console.error('DELETE /api/ai/messages failed:', err);
    return NextResponse.json({ error: 'Unable to clear conversation history.' }, { status: 500 });
  }
}
