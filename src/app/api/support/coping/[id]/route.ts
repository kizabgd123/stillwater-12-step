import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { deleteCopingStrategyForUser, getOrCreateUser } from '@/db/repository.ts';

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
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const deleted = await deleteCopingStrategyForUser(user.id, id);
    if (!deleted) {
      return NextResponse.json({ error: 'Coping card not found.' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/support/coping/[id] failed:', err);
    return NextResponse.json({ error: 'Could not delete coping card.' }, { status: 500 });
  }
}
