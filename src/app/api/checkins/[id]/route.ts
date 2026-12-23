import { NextResponse } from 'next/server';
import { deleteCheckin } from '@/lib/db';

export const runtime = 'nodejs';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || id.length > 128) {
      return NextResponse.json({ error: 'Invalid check-in ID.' }, { status: 400 });
    }
    const deleted = deleteCheckin(id);
    if (!deleted) {
      return NextResponse.json({ error: 'Check-in not found.' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/checkins/[id] failed:', err);
    return NextResponse.json({ error: 'Could not delete check-in.' }, { status: 500 });
  }
}
