import crypto from 'node:crypto';
import { getDb, LOCAL_OWNER_ID, runInTransaction, updateStepProgress } from './db';
import { maskApiKey } from './gemini-utils';
import { computeScoreSummary, DEFAULT_POINTS } from './scoring';
import type {
  AiAnalysisRecord,
  AiAnalysisType,
  ContactRole,
  GroupKind,
  MeetingLog,
  MessagingChannel,
  MessagingConfigPublic,
  OutboundMessage,
  OutboundMessageStatus,
  OutboundMessageType,
  OutreachKind,
  OutreachLog,
  RhythmSignal,
  ScoreEvent,
  ScoreSummary,
  SharePolicy,
  StepReview,
  StepReviewStatus,
  SupportContact,
  SupportGroup,
} from './types';

const DEFAULT_SHARE_POLICY: SharePolicy = {
  statusOnly: true,
  weeklySummary: false,
  stepReviews: false,
  riskAlerts: false,
};

function parseSharePolicy(raw: unknown): SharePolicy {
  if (!raw) return { ...DEFAULT_SHARE_POLICY };
  try {
    const parsed = JSON.parse(String(raw)) as Partial<SharePolicy>;
    return {
      statusOnly: parsed.statusOnly !== false,
      weeklySummary: Boolean(parsed.weeklySummary),
      stepReviews: Boolean(parsed.stepReviews),
      riskAlerts: Boolean(parsed.riskAlerts),
    };
  } catch {
    return { ...DEFAULT_SHARE_POLICY };
  }
}

function defaultPolicyForRole(role: ContactRole): SharePolicy {
  if (role === 'therapist') {
    return { statusOnly: true, weeklySummary: true, stepReviews: true, riskAlerts: true };
  }
  if (role === 'sponsor') {
    return { statusOnly: true, weeklySummary: false, stepReviews: true, riskAlerts: true };
  }
  if (role === 'sos') {
    return { statusOnly: false, weeklySummary: false, stepReviews: false, riskAlerts: true };
  }
  return { statusOnly: true, weeklySummary: false, stepReviews: false, riskAlerts: false };
}

function mapGroup(row: Record<string, unknown>): SupportGroup {
  return {
    id: String(row.id),
    ownerUserId: String(row.owner_user_id),
    name: String(row.name),
    kind: String(row.kind) as GroupKind,
    scheduleNote: String(row.schedule_note ?? ''),
    telegramChatId: row.telegram_chat_id ? String(row.telegram_chat_id) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapContact(row: Record<string, unknown>): SupportContact {
  return {
    id: String(row.id),
    ownerUserId: String(row.owner_user_id),
    name: String(row.name),
    role: String(row.role) as ContactRole,
    channel: String(row.channel) as MessagingChannel,
    email: row.email ? String(row.email) : null,
    telegramChatId: row.telegram_chat_id ? String(row.telegram_chat_id) : null,
    telegramUsername: row.telegram_username ? String(row.telegram_username) : null,
    linkCode: row.link_code ? String(row.link_code) : null,
    linkCodeExpiresAt: row.link_code_expires_at ? String(row.link_code_expires_at) : null,
    linkedAt: row.linked_at ? String(row.linked_at) : null,
    sharePolicy: parseSharePolicy(row.share_policy_json),
    active: Number(row.active) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapMeeting(row: Record<string, unknown>): MeetingLog {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    groupId: row.group_id ? String(row.group_id) : null,
    meetingDate: String(row.meeting_date),
    meetingType: String(row.meeting_type),
    note: String(row.note ?? ''),
    createdAt: String(row.created_at),
  };
}

function mapOutreach(row: Record<string, unknown>): OutreachLog {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    contactId: row.contact_id ? String(row.contact_id) : null,
    logDate: String(row.log_date),
    kind: String(row.kind) as OutreachKind,
    note: String(row.note ?? ''),
    createdAt: String(row.created_at),
  };
}

function mapSignal(row: Record<string, unknown>): RhythmSignal {
  return {
    signalDate: String(row.signal_date),
    mood: row.mood != null ? Number(row.mood) : null,
    urgeLevel: row.urge_level != null ? Number(row.urge_level) : null,
    hadCheckin: Number(row.had_checkin) === 1,
    meetingCount: Number(row.meeting_count ?? 0),
    outreachCount: Number(row.outreach_count ?? 0),
    serviceCount: Number(row.service_count ?? 0),
    updatedAt: String(row.updated_at),
  };
}

function mapScoreEvent(row: Record<string, unknown>): ScoreEvent {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    eventDate: String(row.event_date),
    category: String(row.category) as ScoreEvent['category'],
    points: Number(row.points),
    reason: String(row.reason),
    sourceId: row.source_id ? String(row.source_id) : null,
    createdAt: String(row.created_at),
  };
}

function mapAnalysis<T = Record<string, unknown>>(
  row: Record<string, unknown>
): AiAnalysisRecord<T> {
  let payload: unknown = {};
  try {
    payload = JSON.parse(String(row.payload_json));
  } catch {
    payload = {};
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    analysisType: String(row.analysis_type) as AiAnalysisType,
    stepNumber: row.step_number != null ? Number(row.step_number) : null,
    payload: payload as T,
    summaryText: String(row.summary_text),
    modelUsed: String(row.model_used),
    createdAt: String(row.created_at),
  };
}

function mapStepReview(row: Record<string, unknown>): StepReview {
  let followUps: string[] = [];
  try {
    const parsed = JSON.parse(String(row.ai_follow_up_json ?? '[]'));
    if (Array.isArray(parsed)) followUps = parsed.map(String);
  } catch {
    followUps = [];
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    stepNumber: Number(row.step_number),
    status: String(row.status) as StepReviewStatus,
    reviewerContactId: row.reviewer_contact_id ? String(row.reviewer_contact_id) : null,
    aiSummary: String(row.ai_summary ?? ''),
    aiDepthScore: row.ai_depth_score != null ? Number(row.ai_depth_score) : null,
    aiFollowUpQuestions: followUps,
    reviewerNote: String(row.reviewer_note ?? ''),
    scoreAtSubmission: Number(row.score_at_submission ?? 0),
    submittedAt: String(row.submitted_at),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    updatedAt: String(row.updated_at),
  };
}

function mapMessagingConfigPublic(row: Record<string, unknown>): MessagingConfigPublic {
  const tgToken = row.telegram_bot_token ? String(row.telegram_bot_token).trim() : null;
  const smtpPass = row.smtp_pass ? String(row.smtp_pass).trim() : null;
  return {
    hasTelegramToken: Boolean(tgToken),
    telegramTokenMasked: maskApiKey(tgToken),
    telegramBotUsername: row.telegram_bot_username ? String(row.telegram_bot_username) : null,
    telegramEnabled: Number(row.telegram_enabled) === 1,
    telegramLastUpdateId: Number(row.telegram_last_update_id ?? 0),
    smtpHost: String(row.smtp_host ?? ''),
    smtpPort: Number(row.smtp_port ?? 587),
    smtpSecure: Number(row.smtp_secure) === 1,
    smtpUser: String(row.smtp_user ?? ''),
    hasSmtpPass: Boolean(smtpPass),
    smtpPassMasked: maskApiKey(smtpPass),
    smtpFrom: String(row.smtp_from ?? ''),
    emailEnabled: Number(row.email_enabled) === 1,
    verificationEnabled: Number(row.verification_enabled) === 1,
    minScoreForSubmit: Number(row.min_score_for_submit ?? 0),
    graceMinutes: Number(row.grace_minutes ?? 120),
    riskAlertsEnabled: Number(row.risk_alerts_enabled) === 1,
    riskUrgeThreshold: Number(row.risk_urge_threshold ?? 4),
    riskUrgeConsecutiveDays: Number(row.risk_urge_consecutive_days ?? 2),
    silenceAlertDays: Number(row.silence_alert_days ?? 3),
    weeklyDigestDay: Number(row.weekly_digest_day ?? 0),
    weeklyDigestEnabled: Number(row.weekly_digest_enabled) === 1,
    updatedAt: String(row.updated_at),
  };
}

function mapOutboundMessage(row: Record<string, unknown>): OutboundMessage {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    contactId: row.contact_id ? String(row.contact_id) : null,
    groupId: row.group_id ? String(row.group_id) : null,
    channel: String(row.channel) as MessagingChannel,
    recipientLabel: String(row.recipient_label),
    messageType: String(row.message_type) as OutboundMessageType,
    subject: row.subject ? String(row.subject) : null,
    bodyPreview: String(row.body_preview),
    status: String(row.status) as OutboundMessageStatus,
    graceUntil: row.grace_until ? String(row.grace_until) : null,
    externalMessageId: row.external_message_id ? String(row.external_message_id) : null,
    error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at),
    sentAt: row.sent_at ? String(row.sent_at) : null,
  };
}

/* Groups */
export function listGroups(): SupportGroup[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM groups ORDER BY created_at DESC').all() as Record<
    string,
    unknown
  >[];
  return rows.map(mapGroup);
}

export function createGroup(input: {
  name: string;
  kind: GroupKind;
  scheduleNote?: string;
  telegramChatId?: string | null;
}): SupportGroup {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO groups (id, owner_user_id, name, kind, schedule_note, telegram_chat_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      LOCAL_OWNER_ID,
      input.name,
      input.kind,
      input.scheduleNote ?? '',
      input.telegramChatId?.trim() || null,
      now,
      now
    );
    db.prepare(`
      INSERT OR IGNORE INTO group_memberships (id, group_id, user_id, role, joined_at)
      VALUES (?, ?, ?, 'admin', ?)
    `).run(crypto.randomUUID(), id, LOCAL_OWNER_ID, now);
  });
  const row = db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as Record<string, unknown>;
  return mapGroup(row);
}

export function updateGroup(
  id: string,
  patch: Partial<{
    name: string;
    kind: GroupKind;
    scheduleNote: string;
    telegramChatId: string | null;
  }>
): SupportGroup | null {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE groups SET name = ?, kind = ?, schedule_note = ?, telegram_chat_id = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.name !== undefined ? patch.name : String(existing.name),
    patch.kind !== undefined ? patch.kind : String(existing.kind),
    patch.scheduleNote !== undefined ? patch.scheduleNote : String(existing.schedule_note ?? ''),
    patch.telegramChatId !== undefined
      ? patch.telegramChatId?.trim() || null
      : existing.telegram_chat_id
        ? String(existing.telegram_chat_id)
        : null,
    now,
    id
  );
  const row = db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as Record<string, unknown>;
  return mapGroup(row);
}

export function deleteGroup(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM groups WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

/* Support Contacts */
export function listContacts(): SupportContact[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM support_contacts ORDER BY role ASC, created_at DESC')
    .all() as Record<string, unknown>[];
  return rows.map(mapContact);
}

export function getContactById(id: string): SupportContact | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM support_contacts WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapContact(row) : null;
}

export function createContact(input: {
  name: string;
  role: ContactRole;
  channel: MessagingChannel;
  email?: string | null;
  telegramChatId?: string | null;
  sharePolicy?: SharePolicy;
  active?: boolean;
}): SupportContact {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const policy = input.sharePolicy ?? defaultPolicyForRole(input.role);
  const tgId = input.telegramChatId?.trim() || null;

  runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO support_contacts (
        id, owner_user_id, name, role, channel, email,
        telegram_chat_id, telegram_username, link_code, link_code_expires_at,
        linked_at, share_policy_json, active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?)
    `).run(
      id,
      LOCAL_OWNER_ID,
      input.name,
      input.role,
      input.channel,
      input.email?.trim() || null,
      tgId,
      tgId ? now : null,
      JSON.stringify(policy),
      input.active === false ? 0 : 1,
      now,
      now
    );

    // Adding an active therapist/sponsor reviewer with stepReviews enabled automatically activates verification mode.
    if (policy.stepReviews && (input.role === 'therapist' || input.role === 'sponsor')) {
      db.prepare(`
        UPDATE messaging_config SET verification_enabled = 1, updated_at = ? WHERE id = 1
      `).run(now);
    }
  });

  const row = db.prepare('SELECT * FROM support_contacts WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapContact(row);
}

export function updateContact(
  id: string,
  patch: Partial<{
    name: string;
    role: ContactRole;
    channel: MessagingChannel;
    email: string | null;
    telegramChatId: string | null;
    telegramUsername: string | null;
    sharePolicy: SharePolicy;
    active: boolean;
  }>
): SupportContact | null {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM support_contacts WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;
  const now = new Date().toISOString();
  const nextTgId =
    patch.telegramChatId !== undefined
      ? patch.telegramChatId?.trim() || null
      : existing.telegram_chat_id
        ? String(existing.telegram_chat_id)
        : null;
  const nextLinkedAt =
    nextTgId && !existing.linked_at
      ? now
      : existing.linked_at
        ? String(existing.linked_at)
        : null;
  const nextPolicy = patch.sharePolicy ?? parseSharePolicy(existing.share_policy_json);

  db.prepare(`
    UPDATE support_contacts SET
      name = ?, role = ?, channel = ?, email = ?,
      telegram_chat_id = ?, telegram_username = ?,
      linked_at = ?, share_policy_json = ?, active = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.name !== undefined ? patch.name : String(existing.name),
    patch.role !== undefined ? patch.role : String(existing.role),
    patch.channel !== undefined ? patch.channel : String(existing.channel),
    patch.email !== undefined
      ? patch.email?.trim() || null
      : existing.email
        ? String(existing.email)
        : null,
    nextTgId,
    patch.telegramUsername !== undefined
      ? patch.telegramUsername
      : existing.telegram_username
        ? String(existing.telegram_username)
        : null,
    nextLinkedAt,
    JSON.stringify(nextPolicy),
    patch.active !== undefined ? (patch.active ? 1 : 0) : Number(existing.active),
    now,
    id
  );
  const row = db.prepare('SELECT * FROM support_contacts WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapContact(row);
}

export function deleteContact(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM support_contacts WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function generateContactLinkCode(id: string): SupportContact | null {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM support_contacts WHERE id = ?').get(id);
  if (!existing) return null;
  const code = `sw_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 48 * 3_600_000).toISOString();
  db.prepare(`
    UPDATE support_contacts SET link_code = ?, link_code_expires_at = ?, updated_at = ?
    WHERE id = ?
  `).run(code, expiresAt, now.toISOString(), id);
  const row = db.prepare('SELECT * FROM support_contacts WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapContact(row);
}

export function linkContactByCode(
  code: string,
  telegramChatId: string,
  telegramUsername: string | null
): SupportContact | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM support_contacts WHERE link_code = ? LIMIT 1')
    .get(code.trim()) as Record<string, unknown> | undefined;
  if (!row) return null;
  const now = new Date().toISOString();
  if (row.link_code_expires_at && String(row.link_code_expires_at) < now) {
    return null;
  }
  db.prepare(`
    UPDATE support_contacts SET
      telegram_chat_id = ?,
      telegram_username = ?,
      link_code = NULL,
      link_code_expires_at = NULL,
      linked_at = ?,
      updated_at = ?
    WHERE id = ?
  `).run(telegramChatId, telegramUsername, now, now, String(row.id));
  const updated = db
    .prepare('SELECT * FROM support_contacts WHERE id = ?')
    .get(String(row.id)) as Record<string, unknown>;
  return mapContact(updated);
}

/* Meetings */
export function listMeetings(limit = 60): MeetingLog[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM meetings ORDER BY meeting_date DESC, created_at DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map(mapMeeting);
}

export function createMeeting(input: {
  groupId?: string | null;
  meetingDate: string;
  meetingType: string;
  note?: string;
}): MeetingLog {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO meetings (id, user_id, group_id, meeting_date, meeting_type, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      LOCAL_OWNER_ID,
      input.groupId || null,
      input.meetingDate,
      input.meetingType,
      input.note ?? '',
      now
    );

    db.prepare(`
      INSERT INTO rhythm_signals (signal_date, mood, urge_level, had_checkin, meeting_count, outreach_count, service_count, updated_at)
      VALUES (?, NULL, NULL, 0, 1, 0, 0, ?)
      ON CONFLICT(signal_date) DO UPDATE SET
        meeting_count = rhythm_signals.meeting_count + 1,
        updated_at = excluded.updated_at
    `).run(input.meetingDate, now);

    db.prepare(`
      INSERT INTO score_events (id, user_id, event_date, category, points, reason, source_id, created_at)
      VALUES (?, ?, ?, 'meeting', ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      LOCAL_OWNER_ID,
      input.meetingDate,
      DEFAULT_POINTS.meeting,
      `Attended ${input.meetingType}`,
      `meeting-${id}`,
      now
    );
  });
  const row = db.prepare('SELECT * FROM meetings WHERE id = ?').get(id) as Record<string, unknown>;
  return mapMeeting(row);
}

export function deleteMeeting(id: string): boolean {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM meetings WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return false;
  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare('DELETE FROM meetings WHERE id = ?').run(id);
    db.prepare('DELETE FROM score_events WHERE source_id = ?').run(`meeting-${id}`);
    db.prepare(`
      UPDATE rhythm_signals SET
        meeting_count = MAX(0, meeting_count - 1),
        updated_at = ?
      WHERE signal_date = ?
    `).run(now, String(existing.meeting_date));
  });
  return true;
}

/* Outreach & Service */
export function listOutreach(limit = 60): OutreachLog[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM outreach_logs ORDER BY log_date DESC, created_at DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map(mapOutreach);
}

export function createOutreachLog(input: {
  contactId?: string | null;
  logDate: string;
  kind: OutreachKind;
  note?: string;
}): OutreachLog {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const isService = input.kind === 'service';
  runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO outreach_logs (id, user_id, contact_id, log_date, kind, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      LOCAL_OWNER_ID,
      input.contactId || null,
      input.logDate,
      input.kind,
      input.note ?? '',
      now
    );

    if (isService) {
      db.prepare(`
        INSERT INTO rhythm_signals (signal_date, mood, urge_level, had_checkin, meeting_count, outreach_count, service_count, updated_at)
        VALUES (?, NULL, NULL, 0, 0, 0, 1, ?)
        ON CONFLICT(signal_date) DO UPDATE SET
          service_count = rhythm_signals.service_count + 1,
          updated_at = excluded.updated_at
      `).run(input.logDate, now);
    } else {
      db.prepare(`
        INSERT INTO rhythm_signals (signal_date, mood, urge_level, had_checkin, meeting_count, outreach_count, service_count, updated_at)
        VALUES (?, NULL, NULL, 0, 0, 1, 0, ?)
        ON CONFLICT(signal_date) DO UPDATE SET
          outreach_count = rhythm_signals.outreach_count + 1,
          updated_at = excluded.updated_at
      `).run(input.logDate, now);
    }

    db.prepare(`
      INSERT INTO score_events (id, user_id, event_date, category, points, reason, source_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      LOCAL_OWNER_ID,
      input.logDate,
      isService ? 'service' : 'outreach',
      isService ? DEFAULT_POINTS.service : DEFAULT_POINTS.outreach,
      isService ? 'Service / supporting someone else' : `Human outreach (${input.kind})`,
      `outreach-${id}`,
      now
    );
  });
  const row = db.prepare('SELECT * FROM outreach_logs WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapOutreach(row);
}

export function deleteOutreachLog(id: string): boolean {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM outreach_logs WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return false;
  const now = new Date().toISOString();
  const isService = String(existing.kind) === 'service';
  runInTransaction(db, () => {
    db.prepare('DELETE FROM outreach_logs WHERE id = ?').run(id);
    db.prepare('DELETE FROM score_events WHERE source_id = ?').run(`outreach-${id}`);
    if (isService) {
      db.prepare(
        'UPDATE rhythm_signals SET service_count = MAX(0, service_count - 1), updated_at = ? WHERE signal_date = ?'
      ).run(now, String(existing.log_date));
    } else {
      db.prepare(
        'UPDATE rhythm_signals SET outreach_count = MAX(0, outreach_count - 1), updated_at = ? WHERE signal_date = ?'
      ).run(now, String(existing.log_date));
    }
  });
  return true;
}

/* Signals & Scoring */
export function listRhythmSignals(limit = 60): RhythmSignal[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM rhythm_signals ORDER BY signal_date DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map(mapSignal);
}

export function listScoreEvents(limit = 200): ScoreEvent[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM score_events ORDER BY event_date DESC, created_at DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map(mapScoreEvent);
}

export function getScoreSummary(todayIso?: string): ScoreSummary {
  return computeScoreSummary({
    events: listScoreEvents(400),
    signals: listRhythmSignals(90),
    todayIso,
  });
}

/* AI Analyses */
export function saveAiAnalysis<T>(input: {
  analysisType: AiAnalysisType;
  stepNumber?: number | null;
  payload: T;
  summaryText: string;
  modelUsed: string;
}): AiAnalysisRecord<T> {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO ai_analyses (id, user_id, analysis_type, step_number, payload_json, summary_text, model_used, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    LOCAL_OWNER_ID,
    input.analysisType,
    input.stepNumber ?? null,
    JSON.stringify(input.payload),
    input.summaryText,
    input.modelUsed,
    now
  );
  const row = db.prepare('SELECT * FROM ai_analyses WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapAnalysis<T>(row);
}

export function listAiAnalyses(limit = 20): AiAnalysisRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM ai_analyses ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map((r) => mapAnalysis(r));
}

/* Step Reviews */
export function listStepReviews(stepNumber?: number): StepReview[] {
  const db = getDb();
  const rows = (
    stepNumber !== undefined
      ? db
          .prepare('SELECT * FROM step_reviews WHERE step_number = ? ORDER BY submitted_at DESC')
          .all(stepNumber)
      : db.prepare('SELECT * FROM step_reviews ORDER BY submitted_at DESC LIMIT 100').all()
  ) as Record<string, unknown>[];
  return rows.map(mapStepReview);
}

export function getStepReviewById(id: string): StepReview | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM step_reviews WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapStepReview(row) : null;
}

export function createStepReview(input: {
  stepNumber: number;
  status: StepReviewStatus;
  reviewerContactId?: string | null;
  aiSummary: string;
  aiDepthScore: number | null;
  aiFollowUpQuestions: string[];
  scoreAtSubmission: number;
}): StepReview {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO step_reviews (
      id, user_id, step_number, status, reviewer_contact_id,
      ai_summary, ai_depth_score, ai_follow_up_json, reviewer_note,
      score_at_submission, submitted_at, reviewed_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, NULL, ?)
  `).run(
    id,
    LOCAL_OWNER_ID,
    input.stepNumber,
    input.status,
    input.reviewerContactId ?? null,
    input.aiSummary,
    input.aiDepthScore,
    JSON.stringify(input.aiFollowUpQuestions),
    input.scoreAtSubmission,
    now,
    now
  );
  const row = db.prepare('SELECT * FROM step_reviews WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapStepReview(row);
}

export function applyStepReviewDecision(input: {
  reviewId: string;
  decision: 'approved' | 'needs_work';
  note?: string;
}): StepReview | null {
  const db = getDb();
  const existing = getStepReviewById(input.reviewId);
  if (!existing) return null;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE step_reviews SET status = ?, reviewer_note = ?, reviewed_at = ?, updated_at = ?
    WHERE id = ?
  `).run(input.decision, input.note ?? existing.reviewerNote, now, now, input.reviewId);

  if (input.decision === 'approved') {
    updateStepProgress(existing.stepNumber, { completed: true, _fromApproval: true });
  }
  return getStepReviewById(input.reviewId);
}

/* Messaging Config & Outbound Audit */
export function getMessagingConfigPublic(): MessagingConfigPublic {
  const db = getDb();
  const row = db.prepare('SELECT * FROM messaging_config WHERE id = 1').get() as Record<
    string,
    unknown
  >;
  return mapMessagingConfigPublic(row);
}

export interface MessagingConfigSecret extends MessagingConfigPublic {
  telegramBotToken: string | null;
  smtpPass: string | null;
  pendingReturnReviewId: string | null;
  pendingReturnChatId: string | null;
}

export function getMessagingConfigSecret(): MessagingConfigSecret {
  const db = getDb();
  const row = db.prepare('SELECT * FROM messaging_config WHERE id = 1').get() as Record<
    string,
    unknown
  >;
  const tgToken = row.telegram_bot_token ? String(row.telegram_bot_token).trim() : '';
  const smtpPass = row.smtp_pass ? String(row.smtp_pass).trim() : '';
  return {
    ...mapMessagingConfigPublic(row),
    telegramBotToken: tgToken.length > 0 ? tgToken : null,
    smtpPass: smtpPass.length > 0 ? smtpPass : null,
    pendingReturnReviewId: row.pending_return_review_id
      ? String(row.pending_return_review_id)
      : null,
    pendingReturnChatId: row.pending_return_chat_id ? String(row.pending_return_chat_id) : null,
  };
}

export interface MessagingConfigPatch {
  telegramBotToken?: string | null;
  telegramBotUsername?: string | null;
  telegramEnabled?: boolean;
  telegramLastUpdateId?: number;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPass?: string | null;
  smtpFrom?: string;
  emailEnabled?: boolean;
  verificationEnabled?: boolean;
  minScoreForSubmit?: number;
  graceMinutes?: number;
  riskAlertsEnabled?: boolean;
  riskUrgeThreshold?: number;
  riskUrgeConsecutiveDays?: number;
  silenceAlertDays?: number;
  weeklyDigestDay?: number;
  weeklyDigestEnabled?: boolean;
  pendingReturnReviewId?: string | null;
  pendingReturnChatId?: string | null;
}

export function updateMessagingConfig(patch: MessagingConfigPatch): MessagingConfigPublic {
  const db = getDb();
  const cur = db.prepare('SELECT * FROM messaging_config WHERE id = 1').get() as Record<
    string,
    unknown
  >;
  const now = new Date().toISOString();

  const valStr = (incoming: string | null | undefined, existing: unknown): string | null => {
    if (incoming !== undefined) return incoming && incoming.trim() ? incoming.trim() : null;
    return existing ? String(existing) : null;
  };
  const valBool = (incoming: boolean | undefined, existing: unknown): number => {
    if (incoming !== undefined) return incoming ? 1 : 0;
    return Number(existing) === 1 ? 1 : 0;
  };
  const valNum = (incoming: number | undefined, existing: unknown, fallback: number): number => {
    if (incoming !== undefined) return incoming;
    return existing != null ? Number(existing) : fallback;
  };

  db.prepare(`
    UPDATE messaging_config SET
      telegram_bot_token = ?,
      telegram_bot_username = ?,
      telegram_enabled = ?,
      telegram_last_update_id = ?,
      smtp_host = ?,
      smtp_port = ?,
      smtp_secure = ?,
      smtp_user = ?,
      smtp_pass = ?,
      smtp_from = ?,
      email_enabled = ?,
      verification_enabled = ?,
      min_score_for_submit = ?,
      grace_minutes = ?,
      risk_alerts_enabled = ?,
      risk_urge_threshold = ?,
      risk_urge_consecutive_days = ?,
      silence_alert_days = ?,
      weekly_digest_day = ?,
      weekly_digest_enabled = ?,
      pending_return_review_id = ?,
      pending_return_chat_id = ?,
      updated_at = ?
    WHERE id = 1
  `).run(
    valStr(patch.telegramBotToken, cur.telegram_bot_token),
    valStr(patch.telegramBotUsername, cur.telegram_bot_username),
    valBool(patch.telegramEnabled, cur.telegram_enabled),
    valNum(patch.telegramLastUpdateId, cur.telegram_last_update_id, 0),
    patch.smtpHost !== undefined ? patch.smtpHost : String(cur.smtp_host ?? ''),
    valNum(patch.smtpPort, cur.smtp_port, 587),
    valBool(patch.smtpSecure, cur.smtp_secure),
    patch.smtpUser !== undefined ? patch.smtpUser : String(cur.smtp_user ?? ''),
    valStr(patch.smtpPass, cur.smtp_pass),
    patch.smtpFrom !== undefined ? patch.smtpFrom : String(cur.smtp_from ?? ''),
    valBool(patch.emailEnabled, cur.email_enabled),
    valBool(patch.verificationEnabled, cur.verification_enabled),
    valNum(patch.minScoreForSubmit, cur.min_score_for_submit, 0),
    valNum(patch.graceMinutes, cur.grace_minutes, 120),
    valBool(patch.riskAlertsEnabled, cur.risk_alerts_enabled),
    valNum(patch.riskUrgeThreshold, cur.risk_urge_threshold, 4),
    valNum(patch.riskUrgeConsecutiveDays, cur.risk_urge_consecutive_days, 2),
    valNum(patch.silenceAlertDays, cur.silence_alert_days, 3),
    valNum(patch.weeklyDigestDay, cur.weekly_digest_day, 0),
    valBool(patch.weeklyDigestEnabled, cur.weekly_digest_enabled),
    valStr(patch.pendingReturnReviewId, cur.pending_return_review_id),
    valStr(patch.pendingReturnChatId, cur.pending_return_chat_id),
    now
  );

  return getMessagingConfigPublic();
}

export function createOutboundMessage(input: {
  contactId?: string | null;
  groupId?: string | null;
  channel: MessagingChannel;
  recipientLabel: string;
  messageType: OutboundMessageType;
  subject?: string | null;
  bodyFull: string;
  status: OutboundMessageStatus;
  graceUntil?: string | null;
}): OutboundMessage {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const preview =
    input.bodyFull.length > 260 ? `${input.bodyFull.slice(0, 257)}…` : input.bodyFull;
  db.prepare(`
    INSERT INTO outbound_messages (
      id, user_id, contact_id, group_id, channel, recipient_label,
      message_type, subject, body_preview, body_full, status, grace_until,
      external_message_id, error, created_at, sent_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL)
  `).run(
    id,
    LOCAL_OWNER_ID,
    input.contactId ?? null,
    input.groupId ?? null,
    input.channel,
    input.recipientLabel,
    input.messageType,
    input.subject ?? null,
    preview,
    input.bodyFull,
    input.status,
    input.graceUntil ?? null,
    now
  );
  const row = db.prepare('SELECT * FROM outbound_messages WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapOutboundMessage(row);
}

export function getOutboundMessageWithBody(
  id: string
): (OutboundMessage & { bodyFull: string }) | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM outbound_messages WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return { ...mapOutboundMessage(row), bodyFull: String(row.body_full) };
}

export function updateOutboundMessageStatus(
  id: string,
  patch: {
    status: OutboundMessageStatus;
    externalMessageId?: string | null;
    error?: string | null;
    sentAt?: string | null;
  }
): OutboundMessage | null {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM outbound_messages WHERE id = ?').get(id);
  if (!existing) return null;
  db.prepare(`
    UPDATE outbound_messages SET
      status = ?,
      external_message_id = COALESCE(?, external_message_id),
      error = ?,
      sent_at = COALESCE(?, sent_at)
    WHERE id = ?
  `).run(
    patch.status,
    patch.externalMessageId ?? null,
    patch.error ?? null,
    patch.sentAt ?? null,
    id
  );
  const row = db.prepare('SELECT * FROM outbound_messages WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapOutboundMessage(row);
}

export function listOutboundMessages(limit = 50): OutboundMessage[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM outbound_messages ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map(mapOutboundMessage);
}

export function listDueGraceMessages(nowIso = new Date().toISOString()): Array<
  OutboundMessage & { bodyFull: string }
> {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM outbound_messages WHERE status = 'pending_grace' AND grace_until IS NOT NULL AND grace_until <= ? ORDER BY created_at ASC"
    )
    .all(nowIso) as Record<string, unknown>[];
  return rows.map((row) => ({ ...mapOutboundMessage(row), bodyFull: String(row.body_full) }));
}
