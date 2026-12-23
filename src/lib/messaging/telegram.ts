import {
  applyStepReviewDecision,
  getMessagingConfigSecret,
  getStepReviewById,
  linkContactByCode,
  listContacts,
  updateMessagingConfig,
} from '../db-circle';
import type { InlineButton, SendMessageResult } from './types';

function getTelegramBaseUrl(): string {
  const base = process.env.TELEGRAM_API_BASE_URL?.trim();
  if (base) return base.replace(/\/+$/, '');
  return 'https://api.telegram.org';
}

export class TelegramApiError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'TelegramApiError';
    this.status = status;
  }
}

async function telegramCall<T>(
  botToken: string,
  method: string,
  payload?: Record<string, unknown>
): Promise<T> {
  const url = `${getTelegramBaseUrl()}/bot${botToken}/${method}`;
  const res = await fetch(url, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
    cache: 'no-store',
  });

  const text = await res.text();
  let json: { ok?: boolean; result?: T; description?: string } = {};
  try {
    json = JSON.parse(text) as { ok?: boolean; result?: T; description?: string };
  } catch {
    throw new TelegramApiError(`Telegram returned invalid JSON (HTTP ${res.status}).`, res.status);
  }
  if (!res.ok || !json.ok) {
    throw new TelegramApiError(
      json.description || `Telegram API ${method} failed (HTTP ${res.status}).`,
      res.status
    );
  }
  return json.result as T;
}

export interface TelegramBotInfo {
  id: number;
  username?: string;
  first_name?: string;
}

export async function getTelegramMe(botToken: string): Promise<TelegramBotInfo> {
  return telegramCall<TelegramBotInfo>(botToken, 'getMe');
}

export async function sendTelegramMessage(params: {
  botToken: string;
  chatId: string;
  text: string;
  buttons?: InlineButton[][];
}): Promise<SendMessageResult> {
  const payload: Record<string, unknown> = {
    chat_id: params.chatId,
    text: params.text,
  };
  if (params.buttons && params.buttons.length > 0) {
    payload.reply_markup = {
      inline_keyboard: params.buttons.map((row) =>
        row.map((btn) => ({ text: btn.text, callback_data: btn.callbackData }))
      ),
    };
  }
  const result = await telegramCall<{ message_id?: number }>(
    params.botToken,
    'sendMessage',
    payload
  );
  return {
    externalMessageId: result?.message_id != null ? String(result.message_id) : null,
  };
}

export async function answerTelegramCallback(
  botToken: string,
  callbackQueryId: string,
  text: string
): Promise<void> {
  await telegramCall(botToken, 'answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text,
    show_alert: false,
  });
}

export async function clearTelegramButtons(
  botToken: string,
  chatId: string,
  messageId: number
): Promise<void> {
  await telegramCall(botToken, 'editMessageReplyMarkup', {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: [] },
  });
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type?: string };
    from?: { id: number; username?: string; first_name?: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from?: { id: number; username?: string };
    message?: { message_id: number; chat: { id: number } };
    data?: string;
  };
}

export interface PollTelegramSummary {
  fetched: number;
  linkedContacts: string[];
  approvedReviews: string[];
  returnedReviews: string[];
  notesCaptured: number;
  lastUpdateId: number;
}

export function parseStepCallbackData(
  data: string
): { action: 'approve' | 'return'; reviewId: string } | null {
  const m = data.match(/^(approve|return):([A-Za-z0-9-]+)$/);
  if (!m) return null;
  return { action: m[1] as 'approve' | 'return', reviewId: m[2] };
}

export async function pollTelegramUpdates(): Promise<PollTelegramSummary> {
  const cfg = getMessagingConfigSecret();
  if (!cfg.telegramBotToken) {
    throw new TelegramApiError('Telegram bot token is not configured.', 400);
  }
  const offset = cfg.telegramLastUpdateId > 0 ? cfg.telegramLastUpdateId + 1 : undefined;
  const updates = await telegramCall<TelegramUpdate[]>(cfg.telegramBotToken, 'getUpdates', {
    timeout: 0,
    limit: 50,
    ...(offset ? { offset } : {}),
    allowed_updates: ['message', 'callback_query'],
  });

  const summary: PollTelegramSummary = {
    fetched: updates.length,
    linkedContacts: [],
    approvedReviews: [],
    returnedReviews: [],
    notesCaptured: 0,
    lastUpdateId: cfg.telegramLastUpdateId,
  };

  for (const upd of updates) {
    if (upd.update_id > summary.lastUpdateId) {
      summary.lastUpdateId = upd.update_id;
    }

    // 1. Handle /start <code> linking & revision feedback comments
    if (upd.message?.text) {
      const chatId = String(upd.message.chat.id);
      const text = upd.message.text.trim();
      const startMatch = text.match(/^\/start(?:@[A-Za-z0-9_]+)?\s+(sw_[a-f0-9]+)$/i);
      if (startMatch) {
        const linked = linkContactByCode(
          startMatch[1],
          chatId,
          upd.message.from?.username ?? null
        );
        if (linked) {
          summary.linkedContacts.push(linked.name);
          await sendTelegramMessage({
            botToken: cfg.telegramBotToken,
            chatId,
            text: `Connected to Stillwater as ${linked.name} (${linked.role}). You will only receive updates permitted in your share policy.`,
          });
        } else {
          await sendTelegramMessage({
            botToken: cfg.telegramBotToken,
            chatId,
            text: 'That Stillwater link code is invalid or expired. Ask for a fresh link code in Circle.',
          });
        }
        continue;
      }

      // Check if this chat is currently expected to provide a revision note
      const latestCfg = getMessagingConfigSecret();
      if (
        latestCfg.pendingReturnReviewId &&
        latestCfg.pendingReturnChatId === chatId &&
        !text.startsWith('/')
      ) {
        const review = applyStepReviewDecision({
          reviewId: latestCfg.pendingReturnReviewId,
          decision: 'needs_work',
          note: text.slice(0, 1500),
        });
        updateMessagingConfig({ pendingReturnReviewId: null, pendingReturnChatId: null });
        if (review) {
          summary.notesCaptured += 1;
          await sendTelegramMessage({
            botToken: cfg.telegramBotToken,
            chatId,
            text: `Thanks — your note was saved for Step ${review.stepNumber}.`,
          });
        }
      }
    }

    // 2. Handle therapist/sponsor inline buttons
    if (upd.callback_query?.data) {
      const parsed = parseStepCallbackData(upd.callback_query.data);
      if (!parsed) continue;

      const cbChatId = upd.callback_query.message?.chat.id
        ? String(upd.callback_query.message.chat.id)
        : null;
      const review = getStepReviewById(parsed.reviewId);
      if (!review) {
        await answerTelegramCallback(cfg.telegramBotToken, upd.callback_query.id, 'Review not found.');
        continue;
      }

      // Verify sender belongs to an authorized reviewer contact (if contacts are linked)
      const linkedReviewers = listContacts().filter(
        (c) => c.active && c.sharePolicy.stepReviews && c.telegramChatId
      );
      if (
        linkedReviewers.length > 0 &&
        cbChatId &&
        !linkedReviewers.some((c) => c.telegramChatId === cbChatId)
      ) {
        await answerTelegramCallback(
          cfg.telegramBotToken,
          upd.callback_query.id,
          'Unauthorized reviewer chat.'
        );
        continue;
      }

      if (parsed.action === 'approve') {
        applyStepReviewDecision({ reviewId: review.id, decision: 'approved' });
        summary.approvedReviews.push(review.id);
        await answerTelegramCallback(
          cfg.telegramBotToken,
          upd.callback_query.id,
          `Step ${review.stepNumber} approved!`
        );
        if (cbChatId && upd.callback_query.message?.message_id) {
          await clearTelegramButtons(
            cfg.telegramBotToken,
            cbChatId,
            upd.callback_query.message.message_id
          ).catch(() => undefined);
          await sendTelegramMessage({
            botToken: cfg.telegramBotToken,
            chatId: cbChatId,
            text: `✅ Step ${review.stepNumber} approved. ${review.stepNumber < 12 ? `Step ${review.stepNumber + 1} is now unlocked.` : 'All 12 steps completed!'}`,
          });
        }
      } else {
        applyStepReviewDecision({
          reviewId: review.id,
          decision: 'needs_work',
          note: 'Returned for further reflection by reviewer.',
        });
        summary.returnedReviews.push(review.id);
        if (cbChatId) {
          updateMessagingConfig({
            pendingReturnReviewId: review.id,
            pendingReturnChatId: cbChatId,
          });
        }
        await answerTelegramCallback(
          cfg.telegramBotToken,
          upd.callback_query.id,
          `Step ${review.stepNumber} returned for revision.`
        );
        if (cbChatId && upd.callback_query.message?.message_id) {
          await clearTelegramButtons(
            cfg.telegramBotToken,
            cbChatId,
            upd.callback_query.message.message_id
          ).catch(() => undefined);
          await sendTelegramMessage({
            botToken: cfg.telegramBotToken,
            chatId: cbChatId,
            text: `↩ Step ${review.stepNumber} returned for revision. Reply to this chat with a brief note explaining what to revisit.`,
          });
        }
      }
    }
  }

  if (summary.lastUpdateId !== cfg.telegramLastUpdateId) {
    updateMessagingConfig({ telegramLastUpdateId: summary.lastUpdateId });
  }

  return summary;
}
