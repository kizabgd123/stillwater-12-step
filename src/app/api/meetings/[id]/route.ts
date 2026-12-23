import { NextResponse } from 'next/server';
import { deleteMeeting, getScoreSummary } from '@/lib/db-circle';

export const runtime = 'nodejs';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ok = deleteMeeting(id);
  if (!ok) return NextResponse.json({ error: 'Meeting not found.' }, { status: 404 });
  return NextResponse.json({ deleted: true, score: getScoreSummary() });
}
