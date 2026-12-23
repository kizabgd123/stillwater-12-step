import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { getAppStateForUser, getOrCreateUser } from '@/db/repository.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const state = await getAppStateForUser(user.id, user.email);
    return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('GET /api/state failed:', err);
    return NextResponse.json({ error: 'Could not load app state.' }, { status: 500 });
  }
}
