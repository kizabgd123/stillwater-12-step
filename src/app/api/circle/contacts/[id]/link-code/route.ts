import { NextResponse } from 'next/server';
import { generateContactLinkCode, getMessagingConfigPublic } from '@/lib/db-circle';

export const runtime = 'nodejs';

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const contact = generateContactLinkCode(id);
  if (!contact) return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
  const msg = getMessagingConfigPublic();
  const deepLink =
    msg.telegramBotUsername && contact.linkCode
      ? `https://t.me/${msg.telegramBotUsername}?start=${contact.linkCode}`
      : null;
  return NextResponse.json({ contact, deepLink });
}
