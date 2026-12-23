import {
  createOutboundMessage,
  getContactById,
  getMessagingConfigSecret,
  getOutboundMessageWithBody,
  listContacts,
  listDueGraceMessages,
  updateOutboundMessageStatus,
} from '../db-circle';
import { getAppState } from '../db';
import { sendSmtpEmail } from './email';
import { sendTelegramMessage } from './telegram';
import { buildWeeklyDigestHtml, type InlineButton } from './types';
import type {
  OutboundMessage,
  OutboundMessageType,
  SharePolicy,
  SupportContact,
} from '../types';

function canReceive(contact: SupportContact, messageType: OutboundMessageType): boolean {
  if (!contact.active) return false;
  const p: SharePolicy = contact.sharePolicy;
  if (messageType === 'step_review') return p.stepReviews;
  if (messageType === 'weekly_digest') return p.weeklySummary;
  if (messageType === 'risk_alert') return p.riskAlerts;
  return true;
}

async function deliverNow(params: {
  contact: SupportContact;
  messageType: OutboundMessageType;
  subject?: string;
  body: string;
  buttons?: InlineButton[][];
}): Promise<OutboundMessage> {
  const cfg = getMessagingConfigSecret();
  const record = createOutboundMessage({
    contactId: params.contact.id,
    channel: params.contact.channel,
    recipientLabel: `${params.contact.name} (${params.contact.role})`,
    messageType: params.messageType,
    subject: params.subject ?? null,
    bodyFull: params.body,
    status: 'queued',
  });

  try {
    if (params.contact.channel === 'telegram') {
      if (!cfg.telegramBotToken) {
        throw new Error('Telegram bot token is not configured.');
      }
      if (!params.contact.telegramChatId) {
        throw new Error(`${params.contact.name} is not linked to Telegram yet.`);
      }
      const res = await sendTelegramMessage({
        botToken: cfg.telegramBotToken,
        chatId: params.contact.telegramChatId,
        text: params.body,
        buttons: params.buttons,
      });
      return (
        updateOutboundMessageStatus(record.id, {
          status: 'sent',
          externalMessageId: res.externalMessageId,
          sentAt: new Date().toISOString(),
        }) ?? record
      );
    } else {
      if (!params.contact.email) {
        throw new Error(`${params.contact.name} has no email address.`);
      }
      if (!cfg.smtpHost || !cfg.smtpFrom) {
        throw new Error('SMTP server is not configured.');
      }
      const subject = params.subject ?? 'Stillwater Recovery Update';
      const res = await sendSmtpEmail({
        smtp: {
          host: cfg.smtpHost,
          port: cfg.smtpPort,
          secure: cfg.smtpSecure,
          user: cfg.smtpUser,
          pass: cfg.smtpPass ?? '',
          from: cfg.smtpFrom,
        },
        to: params.contact.email,
        subject,
        text: params.body,
        html: buildWeeklyDigestHtml(subject, params.body),
      });
      return (
        updateOutboundMessageStatus(record.id, {
          status: 'sent',
          externalMessageId: res.externalMessageId,
          sentAt: new Date().toISOString(),
        }) ?? record
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Outbound delivery failed.';
    return (
      updateOutboundMessageStatus(record.id, {
        status: 'failed',
        error: message,
      }) ?? record
    );
  }
}

export async function dispatchStepReviewRequest(params: {
  reviewId: string;
  stepNumber: number;
  principle: string;
  scoreTotal: number;
  meetings7d: number;
  outreach7d: number;
  avgUrge7d: number | null;
  aiSummary: string;
  reviewerContactId?: string | null;
}): Promise<OutboundMessage[]> {
  const candidates = listContacts().filter((c) => {
    if (params.reviewerContactId) return c.id === params.reviewerContactId && c.active;
    return canReceive(c, 'step_review');
  });

  if (candidates.length === 0) return [];

  const alias = getAppState().profile.displayName || 'Member';
  const lines = [
    `Stillwater — Step ${params.stepNumber} (${params.principle}) ready for review`,
    `Member: ${alias}`,
    `Rhythm score (7d): ${params.scoreTotal}/100 · Meetings: ${params.meetings7d} · Outreach: ${params.outreach7d}${params.avgUrge7d !== null ? ` · Avg urge: ${params.avgUrge7d}/5` : ''}`,
    '',
    `AI Readiness Summary:`,
    params.aiSummary,
  ];
  const body = lines.join('\n');
  const buttons: InlineButton[][] = [
    [
      {
        text:
          params.stepNumber < 12
            ? `✅ Approve & Unlock Step ${params.stepNumber + 1}`
            : '✅ Approve Step 12',
        callbackData: `approve:${params.reviewId}`,
      },
    ],
    [
      {
        text: '↩ Return for revision',
        callbackData: `return:${params.reviewId}`,
      },
    ],
  ];

  const results: OutboundMessage[] = [];
  for (const contact of candidates) {
    results.push(
      await deliverNow({
        contact,
        messageType: 'step_review',
        subject: `Stillwater — Step ${params.stepNumber} ready for review`,
        body,
        buttons: contact.channel === 'telegram' ? buttons : undefined,
      })
    );
  }
  return results;
}

export async function dispatchWeeklyDigest(params: {
  headline: string;
  summaryText: string;
  strengths: string[];
  watchPoints: string[];
  sessionTopics: string[];
  scoreTotal: number;
  meetings7d: number;
  outreach7d: number;
}): Promise<OutboundMessage[]> {
  const recipients = listContacts().filter((c) => canReceive(c, 'weekly_digest'));
  if (recipients.length === 0) return [];

  const alias = getAppState().profile.displayName || 'Member';
  const body = [
    `${params.headline}`,
    `Member: ${alias} · Rhythm Score: ${params.scoreTotal}/100 · Meetings: ${params.meetings7d} · Outreach: ${params.outreach7d}`,
    '',
    params.summaryText,
    ...(params.strengths.length > 0 ? ['', 'Strengths:', ...params.strengths.map((s) => `• ${s}`)] : []),
    ...(params.watchPoints.length > 0 ? ['', 'Watch points:', ...params.watchPoints.map((w) => `• ${w}`)] : []),
    ...(params.sessionTopics.length > 0
      ? ['', 'Suggested session topics:', ...params.sessionTopics.map((t) => `• ${t}`)]
      : []),
  ].join('\n');

  const results: OutboundMessage[] = [];
  for (const contact of recipients) {
    results.push(
      await deliverNow({
        contact,
        messageType: 'weekly_digest',
        subject: `Stillwater Weekly Digest — ${alias} (${params.scoreTotal}/100)`,
        body,
      })
    );
  }
  return results;
}

export function queueDiscreteRiskAlert(params: {
  discreteAlertText: string;
  graceMinutes?: number;
}): OutboundMessage[] {
  const cfg = getMessagingConfigSecret();
  if (!cfg.riskAlertsEnabled) return [];
  const recipients = listContacts().filter((c) => canReceive(c, 'risk_alert'));
  if (recipients.length === 0) return [];

  const minutes = params.graceMinutes ?? cfg.graceMinutes;
  const graceUntil = new Date(Date.now() + minutes * 60_000).toISOString();

  return recipients.map((contact) =>
    createOutboundMessage({
      contactId: contact.id,
      channel: contact.channel,
      recipientLabel: `${contact.name} (${contact.role})`,
      messageType: 'risk_alert',
      subject: 'Stillwater check-in notice',
      bodyFull: params.discreteAlertText,
      status: 'pending_grace',
      graceUntil,
    })
  );
}

export async function sendOutboundByIdNow(id: string): Promise<OutboundMessage | null> {
  const msg = getOutboundMessageWithBody(id);
  if (!msg) return null;
  if (msg.status === 'cancelled' || msg.status === 'sent') return msg;
  const contact = msg.contactId ? getContactById(msg.contactId) : null;
  if (!contact) {
    return updateOutboundMessageStatus(id, {
      status: 'failed',
      error: 'Target contact no longer exists.',
    });
  }
  const cfg = getMessagingConfigSecret();
  try {
    if (msg.channel === 'telegram') {
      if (!cfg.telegramBotToken || !contact.telegramChatId) {
        throw new Error('Telegram bot token or linked chat ID is missing.');
      }
      const res = await sendTelegramMessage({
        botToken: cfg.telegramBotToken,
        chatId: contact.telegramChatId,
        text: msg.bodyFull,
      });
      return updateOutboundMessageStatus(id, {
        status: 'sent',
        externalMessageId: res.externalMessageId,
        sentAt: new Date().toISOString(),
        error: null,
      });
    } else {
      if (!contact.email || !cfg.smtpHost || !cfg.smtpFrom) {
        throw new Error('Email recipient or SMTP settings are missing.');
      }
      const subject = msg.subject ?? 'Stillwater check-in notice';
      const res = await sendSmtpEmail({
        smtp: {
          host: cfg.smtpHost,
          port: cfg.smtpPort,
          secure: cfg.smtpSecure,
          user: cfg.smtpUser,
          pass: cfg.smtpPass ?? '',
          from: cfg.smtpFrom,
        },
        to: contact.email,
        subject,
        text: msg.bodyFull,
        html: buildWeeklyDigestHtml(subject, msg.bodyFull),
      });
      return updateOutboundMessageStatus(id, {
        status: 'sent',
        externalMessageId: res.externalMessageId,
        sentAt: new Date().toISOString(),
        error: null,
      });
    }
  } catch (err) {
    return updateOutboundMessageStatus(id, {
      status: 'failed',
      error: err instanceof Error ? err.message : 'Delivery failed.',
    });
  }
}

export async function flushDueGraceMessages(): Promise<OutboundMessage[]> {
  const due = listDueGraceMessages();
  const results: OutboundMessage[] = [];
  for (const item of due) {
    const sent = await sendOutboundByIdNow(item.id);
    if (sent) results.push(sent);
  }
  return results;
}
