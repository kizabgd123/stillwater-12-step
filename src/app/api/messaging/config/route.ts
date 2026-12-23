import { NextResponse } from 'next/server';
import {
  getMessagingConfigPublic,
  getMessagingConfigSecret,
  updateMessagingConfig,
} from '@/lib/db-circle';
import { getTelegramMe } from '@/lib/messaging/telegram';
import { messagingConfigPatchSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json(
    { messagingConfig: getMessagingConfigPublic() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const parsed = messagingConfigPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid messaging configuration.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    let telegramBotUsername: string | null | undefined;
    if (parsed.data.telegramBotToken && parsed.data.telegramBotToken.trim().length > 0) {
      try {
        const me = await getTelegramMe(parsed.data.telegramBotToken.trim());
        telegramBotUsername = me.username ?? null;
      } catch (err) {
        return NextResponse.json(
          {
            error:
              err instanceof Error
                ? `Could not verify Telegram bot token: ${err.message}`
                : 'Could not verify Telegram bot token.',
          },
          { status: 400 }
        );
      }
    } else if (parsed.data.telegramBotToken === null || parsed.data.telegramBotToken === '') {
      telegramBotUsername = null;
    }

    const updated = updateMessagingConfig({
      ...parsed.data,
      ...(telegramBotUsername !== undefined ? { telegramBotUsername } : {}),
    });

    // If telegramEnabled turned on with existing token but missing username, resolve once
    if (updated.telegramEnabled && updated.hasTelegramToken && !updated.telegramBotUsername) {
      const secret = getMessagingConfigSecret();
      if (secret.telegramBotToken) {
        const me = await getTelegramMe(secret.telegramBotToken).catch(() => null);
        if (me?.username) {
          return NextResponse.json({
            messagingConfig: updateMessagingConfig({ telegramBotUsername: me.username }),
          });
        }
      }
    }

    return NextResponse.json({ messagingConfig: updated });
  } catch (err) {
    console.error('PUT /api/messaging/config failed:', err);
    return NextResponse.json({ error: 'Could not save messaging settings.' }, { status: 500 });
  }
}
