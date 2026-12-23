import { NextResponse } from 'next/server';
import { clearAiMessages, listAiMessages } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    return NextResponse.json({ messages: listAiMessages(100) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('GET /api/ai/messages failed:', err);
    return NextResponse.json({ error: 'Unable to load conversation history.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    clearAiMessages();
    return NextResponse.json({ cleared: true });
  } catch (err) {
    console.error('DELETE /api/ai/messages failed:', err);
    return NextResponse.json({ error: 'Unable to clear conversation history.' }, { status: 500 });
  }
}
