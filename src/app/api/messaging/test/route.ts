import { NextResponse } from 'next/server';
import {
  createOutboundMessage,
  getContactById,
  getMessagingConfigSecret,
  updateOutboundMessageStatus,
} from '@/lib/db-circle';
import { sendSmtpEmail } from '@/lib/messaging/email';
import { sendTelegramMessage } from '@/lib/messaging/telegram';
import { buildWeeklyDigestHtml } from '@/lib/messaging/types';
import { messagingTestSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = messagingTestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid test message request.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const cfg = getMessagingConfigSecret();
    const contact = parsed.data.contactId ? getContactById(parsed.data.contactId) : null;
    const text =
      'Stillwater connection test: your support channel is linked and ready for calm recovery updates.';

    if (parsed.data.channel === 'telegram') {
      const chatId = parsed.data.telegramChatId?.trim() || contact?.telegramChatId;
      if (!cfg.telegramBotToken) {
        return NextResponse.json({ error: 'Save your Telegram bot token first.' }, { status: 400 });
      }
      if (!chatId) {
        return NextResponse.json(
          { error: 'Provide a Telegram chat ID or link a contact first.' },
          { status: 400 }
        );
      }
      const record = createOutboundMessage({
        contactId: contact?.id ?? null,
        channel: 'telegram',
        recipientLabel: contact ? `${contact.name} (${contact.role})` : `Telegram ${chatId}`,
        messageType: 'test',
        bodyFull: text,
        status: 'queued',
      });
      const res = await sendTelegramMessage({
        botToken: cfg.telegramBotToken,
        chatId,
        text,
      });
      const updated = updateOutboundMessageStatus(record.id, {
        status: 'sent',
        externalMessageId: res.externalMessageId,
        sentAt: new Date().toISOString(),
      });
      return NextResponse.json({ outbound: updated });
    }

    const toEmail = parsed.data.email?.trim() || contact?.email;
    if (!cfg.smtpHost || !cfg.smtpFrom) {
      return NextResponse.json({ error: 'Configure SMTP host and From email first.' }, { status: 400 });
    }
    if (!toEmail) {
      return NextResponse.json({ error: 'Provide a target email address.' }, { status: 400 });
    }
    const record = createOutboundMessage({
      contactId: contact?.id ?? null,
      channel: 'email',
      recipientLabel: contact ? `${contact.name} (${contact.role})` : toEmail,
      messageType: 'test',
      subject: 'Stillwater connection test',
      bodyFull: text,
      status: 'queued',
    });
    const res = await sendSmtpEmail({
      smtp: {
        host: cfg.smtpHost,
        port: cfg.smtpPort,
        secure: cfg.smtpSecure,
        user: cfg.smtpUser,
        pass: cfg.smtpPass ?? '',
        from: cfg.smtpFrom,
      },
      to: toEmail,
      subject: 'Stillwater connection test',
      text,
      html: buildWeeklyDigestHtml('Stillwater connection test', text),
    });
    const updated = updateOutboundMessageStatus(record.id, {
      status: 'sent',
      externalMessageId: res.externalMessageId,
      sentAt: new Date().toISOString(),
    });
    return NextResponse.json({ outbound: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Test send failed.' },
      { status: 502 }
    );
  }
}
