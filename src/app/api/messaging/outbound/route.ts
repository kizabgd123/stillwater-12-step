import { NextResponse } from 'next/server';
import { listOutboundMessages } from '@/lib/db-circle';
import { flushDueGraceMessages } from '@/lib/messaging/dispatcher';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  await flushDueGraceMessages().catch(() => undefined);
  return NextResponse.json(
    { messages: listOutboundMessages(60) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
