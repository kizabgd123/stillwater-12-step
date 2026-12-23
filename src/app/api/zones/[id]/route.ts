import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  deleteSafetyZoneForUser,
  getOrCreateUser,
  updateSafetyZoneForUser,
} from '@/db/repository.ts';
import { safetyZonePatchSchema } from '@/lib/validation.ts';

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
    const body = await request.json();
    const parsed = safetyZonePatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please check the updated zone details.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const zone = await updateSafetyZoneForUser(user.id, id, parsed.data);
    if (!zone) {
      return NextResponse.json({ error: 'Safety zone not found.' }, { status: 404 });
    }
    return NextResponse.json({ zone });
  } catch (err) {
    console.error('PATCH /api/zones/[id] failed:', err);
    return NextResponse.json({ error: 'Could not update safety zone.' }, { status: 500 });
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
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const deleted = await deleteSafetyZoneForUser(user.id, id);
    if (!deleted) {
      return NextResponse.json({ error: 'Safety zone not found.' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/zones/[id] failed:', err);
    return NextResponse.json({ error: 'Could not delete safety zone.' }, { status: 500 });
  }
}
