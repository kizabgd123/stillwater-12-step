import { NextResponse } from 'next/server';
import { createMeeting, getScoreSummary, listMeetings } from '@/lib/db-circle';
import { meetingCreateSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json(
    { meetings: listMeetings(60), score: getScoreSummary() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = meetingCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid meeting entry.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const meeting = createMeeting(parsed.data);
    return NextResponse.json({ meeting, score: getScoreSummary() }, { status: 201 });
  } catch (err) {
    console.error('POST /api/meetings failed:', err);
    return NextResponse.json({ error: 'Could not log meeting.' }, { status: 500 });
  }
}
