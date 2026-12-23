import { NextResponse } from 'next/server';
import { createGroup, listGroups } from '@/lib/db-circle';
import { groupCreateSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json({ groups: listGroups() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = groupCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid group payload.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const group = createGroup(parsed.data);
    return NextResponse.json({ group }, { status: 201 });
  } catch (err) {
    console.error('POST /api/circle/groups failed:', err);
    return NextResponse.json({ error: 'Could not save group.' }, { status: 500 });
  }
}
