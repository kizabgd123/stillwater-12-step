import { NextResponse } from 'next/server';
import { createCheckin } from '@/lib/db';
import { checkinCreateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = checkinCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid check-in entry.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const checkin = createCheckin(parsed.data);
    return NextResponse.json({ checkin }, { status: 201 });
  } catch (err) {
    console.error('POST /api/checkins failed:', err);
    return NextResponse.json({ error: 'Could not save check-in.' }, { status: 500 });
  }
}
