import { NextResponse } from 'next/server';
import { sendOutboundByIdNow } from '@/lib/messaging/dispatcher';

export const runtime = 'nodejs';

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const updated = await sendOutboundByIdNow(id);
  if (!updated) return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
  return NextResponse.json({ outbound: updated });
}
