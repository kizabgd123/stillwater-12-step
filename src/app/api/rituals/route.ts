import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { getOrCreateUser, setRitualForUser } from '@/db/repository.ts';
import { ritualToggleSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = ritualToggleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid ritual update.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const ritual = await setRitualForUser(
      user.id,
      parsed.data.ritualDate,
      parsed.data.ritualKey,
      parsed.data.completed
    );
    return NextResponse.json({ ritual });
  } catch (err) {
    console.error('POST /api/rituals failed:', err);
    return NextResponse.json({ error: 'Could not update daily ritual.' }, { status: 500 });
  }
}
