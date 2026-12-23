import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { createCheckinForUser, getOrCreateUser } from '@/db/repository.ts';
import { checkinCreateSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = checkinCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid check-in entry.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const checkin = await createCheckinForUser(user.id, parsed.data);
    return NextResponse.json({ checkin }, { status: 201 });
  } catch (err) {
    console.error('POST /api/checkins failed:', err);
    return NextResponse.json({ error: 'Could not save check-in.' }, { status: 500 });
  }
}
