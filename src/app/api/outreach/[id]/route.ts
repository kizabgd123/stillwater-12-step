import { NextResponse } from 'next/server';
import { deleteOutreachLog, getScoreSummary } from '@/lib/db-circle';

export const runtime = 'nodejs';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ok = deleteOutreachLog(id);
  if (!ok) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 });
  return NextResponse.json({ deleted: true, score: getScoreSummary() });
}
