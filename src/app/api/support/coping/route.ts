import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { createCopingStrategyForUser, getOrCreateUser } from '@/db/repository.ts';
import { copingStrategyCreateSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = copingStrategyCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Enter a short coping card title.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const strategy = await createCopingStrategyForUser(user.id, parsed.data);
    return NextResponse.json({ strategy }, { status: 201 });
  } catch (err) {
    console.error('POST /api/support/coping failed:', err);
    return NextResponse.json({ error: 'Could not save coping card.' }, { status: 500 });
  }
}
