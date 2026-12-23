import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  deleteSupportContactForUser,
  getOrCreateUser,
  updateSupportContactForUser,
} from '@/db/repository.ts';
import { supportContactPatchSchema } from '@/lib/validation.ts';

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
    const parsed = supportContactPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid contact update.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const contact = await updateSupportContactForUser(user.id, id, parsed.data);
    if (!contact) {
      return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
    }
    return NextResponse.json({ contact });
  } catch (err) {
    console.error('PATCH /api/support/contacts/[id] failed:', err);
    return NextResponse.json({ error: 'Could not update contact.' }, { status: 500 });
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
    const deleted = await deleteSupportContactForUser(user.id, id);
    if (!deleted) {
      return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/support/contacts/[id] failed:', err);
    return NextResponse.json({ error: 'Could not remove contact.' }, { status: 500 });
  }
}
