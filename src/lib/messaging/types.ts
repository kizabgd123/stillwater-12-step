import type { MessagingChannel } from '../types';

export interface SendMessageResult {
  externalMessageId: string | null;
}

export interface InlineButton {
  text: string;
  callbackData: string;
}

export interface MessagingProvider {
  channel: MessagingChannel;
  sendText(params: {
    target: string;
    subject?: string;
    text: string;
    html?: string;
    buttons?: InlineButton[][];
  }): Promise<SendMessageResult>;
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildWeeklyDigestHtml(subject: string, plainText: string): string {
  const safeBody = escapeHtml(plainText).replaceAll('\n', '<br />');
  return [
    '<!doctype html>',
    '<html><body style="font-family:Georgia,serif;background:#f6f3ec;color:#23201b;padding:24px;">',
    '<div style="max-width:600px;margin:0 auto;background:#fcfbf7;border:1px solid #ded7c8;border-radius:14px;padding:28px;">',
    `<p style="font-family:sans-serif;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#2e5a4c;margin:0 0 8px;">Stillwater · Weekly Recovery Digest</p>`,
    `<h2 style="font-weight:400;margin:0 0 16px;">${escapeHtml(subject)}</h2>`,
    `<div style="font-family:sans-serif;font-size:15px;line-height:1.6;">${safeBody}</div>`,
    '<p style="font-family:sans-serif;font-size:12px;color:#6f6658;margin-top:24px;border-top:1px solid #ded7c8;padding-top:12px;">Shared voluntarily through Stillwater. No raw encrypted journal entries are included.</p>',
    '</div></body></html>',
  ].join('');
}
