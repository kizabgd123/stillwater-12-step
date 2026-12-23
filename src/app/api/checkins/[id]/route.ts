import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { deleteCheckinForUser, getOrCreateUser } from '@/db/repository.ts';

export const runtime = 'nodejs';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    if (!id || id.length > 128) {
      return NextResponse.json({ error: 'Invalid check-in ID.' }, { status: 400 });
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const deleted = await deleteCheckinForUser(user.id, id);
    if (!deleted) {
      return NextResponse.json({ error: 'Check-in not found.' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/checkins/[id] failed:', err);
    return NextResponse.json({ error: 'Could not delete check-in.' }, { status: 500 });
  }
}
