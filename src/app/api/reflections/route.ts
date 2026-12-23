import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { createReflectionForUser, getOrCreateUser } from '@/db/repository.ts';
import { dailyReflectionCreateSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = dailyReflectionCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid daily reflection entry.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const reflection = await createReflectionForUser(user.id, parsed.data);
    return NextResponse.json({ reflection }, { status: 201 });
  } catch (err) {
    console.error('POST /api/reflections failed:', err);
    return NextResponse.json({ error: 'Could not save daily reflection.' }, { status: 500 });
  }
}
