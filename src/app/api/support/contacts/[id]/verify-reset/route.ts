import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  getOrCreateUser,
  resetSupportContactVerificationForUser,
} from '@/db/repository.ts';

export const runtime = 'nodejs';

export async function POST(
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
    const contact = await resetSupportContactVerificationForUser(user.id, id);
    if (!contact) {
      return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
    }
    return NextResponse.json({ contact });
  } catch (err) {
    console.error('POST /api/support/contacts/[id]/verify-reset failed:', err);
    return NextResponse.json(
      { error: 'Could not generate a new verification link.' },
      { status: 500 }
    );
  }
}
