import { NextResponse } from 'next/server';
import { flushDueGraceMessages } from '@/lib/messaging/dispatcher';
import { pollTelegramUpdates, TelegramApiError } from '@/lib/messaging/telegram';

export const runtime = 'nodejs';

export async function POST() {
  try {
    const [telegram, flushedAlerts] = await Promise.all([
      pollTelegramUpdates(),
      flushDueGraceMessages(),
    ]);
    return NextResponse.json({ telegram, flushedAlerts });
  } catch (err) {
    if (err instanceof TelegramApiError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    console.error('POST /api/messaging/poll failed:', err);
    return NextResponse.json({ error: 'Could not poll Telegram updates.' }, { status: 500 });
  }
}
