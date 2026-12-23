import { NextResponse } from 'next/server';
import { updateOutboundMessageStatus } from '@/lib/db-circle';

export const runtime = 'nodejs';

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const updated = updateOutboundMessageStatus(id, { status: 'cancelled' });
  if (!updated) return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
  return NextResponse.json({ outbound: updated });
}
