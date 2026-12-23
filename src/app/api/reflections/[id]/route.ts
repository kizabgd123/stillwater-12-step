import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  deleteReflectionForUser,
  getOrCreateUser,
  updateReflectionForUser,
} from '@/db/repository.ts';
import { dailyReflectionUpdateSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function PATCH(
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
      return NextResponse.json({ error: 'Invalid reflection ID.' }, { status: 400 });
    }
    const body = await request.json();
    const parsed = dailyReflectionUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid reflection update.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const reflection = await updateReflectionForUser(user.id, id, parsed.data);
    if (!reflection) {
      return NextResponse.json({ error: 'Reflection not found.' }, { status: 404 });
    }
    return NextResponse.json({ reflection });
  } catch (err) {
    console.error('PATCH /api/reflections/[id] failed:', err);
    return NextResponse.json({ error: 'Could not update reflection.' }, { status: 500 });
  }
}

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
      return NextResponse.json({ error: 'Invalid reflection ID.' }, { status: 400 });
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const deleted = await deleteReflectionForUser(user.id, id);
    if (!deleted) {
      return NextResponse.json({ error: 'Reflection not found.' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/reflections/[id] failed:', err);
    return NextResponse.json({ error: 'Could not delete reflection.' }, { status: 500 });
  }
}
