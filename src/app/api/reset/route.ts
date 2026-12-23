import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { getOrCreateUser, resetAllUserDataForUser } from '@/db/repository.ts';

export const runtime = 'nodejs';

export async function DELETE(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const state = await resetAllUserDataForUser(user.id, user.email);
    return NextResponse.json(state);
  } catch (err) {
    console.error('DELETE /api/reset failed:', err);
    return NextResponse.json({ error: 'Could not reset user data.' }, { status: 500 });
  }
}
