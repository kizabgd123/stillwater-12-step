import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { SEED_STEPS } from './seed-steps';
import { getLocalTodayIso, isStepUnlocked } from './progression';
import { DEFAULT_POINTS } from './scoring';
import {
  DEFAULT_CHAT_MODEL,
  DEFAULT_TTS_MODEL,
  DEFAULT_TTS_VOICE,
  maskApiKey,
  normalizeModelId,
} from './gemini-utils';
import type {
  AiConfigPublic,
  AiMessage,
  AiModelOption,
  AppState,
  BackupPayload,
  CheckinData,
  DailyCheckin,
  Framing,
  Profile,
  RecoveryStep,
  StepProgress,
  StepReflectionData,
  StoredEnvelope,
  ThemeMode,
  VaultConfig,
} from './types';

function resolveDbPath(): string {
  if (process.env.STILLWATER_DB_PATH) {
    return process.env.STILLWATER_DB_PATH;
  }
  return path.join(process.cwd(), 'data', 'stillwater.db');
}

interface DbHolder {
  instance: DatabaseSync;
  path: string;
}

const globalForDb = globalThis as unknown as { __stillwaterDb?: DbHolder };

export const LOCAL_OWNER_ID = 'local-owner';

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS steps (
      step_number INTEGER PRIMARY KEY CHECK (step_number >= 1 AND step_number <= 12),
      arc TEXT NOT NULL,
      principle TEXT NOT NULL,
      title_traditional TEXT NOT NULL,
      title_secular TEXT NOT NULL,
      summary_traditional TEXT NOT NULL,
      summary_secular TEXT NOT NULL,
      questions_json TEXT NOT NULL,
      action_traditional TEXT NOT NULL,
      action_secular TEXT NOT NULL,
      milestone_label TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      display_name TEXT NOT NULL DEFAULT '',
      sobriety_start_date TEXT,
      framing TEXT NOT NULL DEFAULT 'traditional',
      theme TEXT NOT NULL DEFAULT 'light',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      disclaimer_acknowledged_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vault_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 0,
      salt TEXT,
      iterations INTEGER,
      verifier_iv TEXT,
      verifier_ciphertext TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS step_progress (
      step_number INTEGER PRIMARY KEY REFERENCES steps(step_number),
      completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      action_completed INTEGER NOT NULL DEFAULT 0,
      reflection_envelope TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_checkins (
      id TEXT PRIMARY KEY,
      checkin_date TEXT NOT NULL,
      envelope TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_checkins_date
      ON daily_checkins(checkin_date DESC, created_at DESC);

    CREATE TABLE IF NOT EXISTS ai_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      api_key TEXT,
      chat_model TEXT NOT NULL DEFAULT '${DEFAULT_CHAT_MODEL}',
      tts_model TEXT NOT NULL DEFAULT '${DEFAULT_TTS_MODEL}',
      tts_voice TEXT NOT NULL DEFAULT '${DEFAULT_TTS_VOICE}',
      auto_play_audio INTEGER NOT NULL DEFAULT 0,
      available_chat_models_json TEXT NOT NULL DEFAULT '[]',
      available_tts_models_json TEXT NOT NULL DEFAULT '[]',
      models_fetched_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('user', 'model')),
      content TEXT NOT NULL,
      step_context INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_messages_created
      ON ai_messages(created_at ASC);

    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL DEFAULT 'local-owner' REFERENCES users(id),
      name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'twelve_step',
      schedule_note TEXT NOT NULL DEFAULT '',
      telegram_chat_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS group_memberships (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL,
      UNIQUE(group_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS support_contacts (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL DEFAULT 'local-owner' REFERENCES users(id),
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('therapist', 'sponsor', 'peer', 'sos')),
      channel TEXT NOT NULL CHECK (channel IN ('telegram', 'email')),
      email TEXT,
      telegram_chat_id TEXT,
      telegram_username TEXT,
      link_code TEXT UNIQUE,
      link_code_expires_at TEXT,
      linked_at TEXT,
      share_policy_json TEXT NOT NULL DEFAULT '{}',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'local-owner' REFERENCES users(id),
      group_id TEXT REFERENCES groups(id) ON DELETE SET NULL,
      meeting_date TEXT NOT NULL,
      meeting_type TEXT NOT NULL DEFAULT '12-Step meeting',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_meetings_date
      ON meetings(meeting_date DESC, created_at DESC);

    CREATE TABLE IF NOT EXISTS outreach_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'local-owner' REFERENCES users(id),
      contact_id TEXT REFERENCES support_contacts(id) ON DELETE SET NULL,
      log_date TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('call', 'message', 'session', 'service')),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_outreach_date
      ON outreach_logs(log_date DESC, created_at DESC);

    CREATE TABLE IF NOT EXISTS rhythm_signals (
      signal_date TEXT PRIMARY KEY,
      mood INTEGER,
      urge_level INTEGER,
      had_checkin INTEGER NOT NULL DEFAULT 0,
      meeting_count INTEGER NOT NULL DEFAULT 0,
      outreach_count INTEGER NOT NULL DEFAULT 0,
      service_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS score_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'local-owner' REFERENCES users(id),
      event_date TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('checkin', 'meeting', 'outreach', 'step_work', 'service')),
      points INTEGER NOT NULL,
      reason TEXT NOT NULL,
      source_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_score_events_date
      ON score_events(event_date DESC, created_at DESC);

    CREATE TABLE IF NOT EXISTS ai_analyses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'local-owner' REFERENCES users(id),
      analysis_type TEXT NOT NULL CHECK (analysis_type IN ('pulse', 'weekly', 'step_readiness', 'risk')),
      step_number INTEGER,
      payload_json TEXT NOT NULL,
      summary_text TEXT NOT NULL,
      model_used TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_analyses_created
      ON ai_analyses(created_at DESC);

    CREATE TABLE IF NOT EXISTS step_reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'local-owner' REFERENCES users(id),
      step_number INTEGER NOT NULL CHECK (step_number >= 1 AND step_number <= 12),
      status TEXT NOT NULL CHECK (status IN ('ai_review', 'pending_therapist', 'approved', 'needs_work', 'self_override')),
      reviewer_contact_id TEXT REFERENCES support_contacts(id) ON DELETE SET NULL,
      ai_summary TEXT NOT NULL DEFAULT '',
      ai_depth_score INTEGER,
      ai_follow_up_json TEXT NOT NULL DEFAULT '[]',
      reviewer_note TEXT NOT NULL DEFAULT '',
      score_at_submission INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT NOT NULL,
      reviewed_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_step_reviews_step
      ON step_reviews(step_number, submitted_at DESC);

    CREATE TABLE IF NOT EXISTS messaging_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      telegram_bot_token TEXT,
      telegram_bot_username TEXT,
      telegram_enabled INTEGER NOT NULL DEFAULT 0,
      telegram_last_update_id INTEGER NOT NULL DEFAULT 0,
      smtp_host TEXT NOT NULL DEFAULT '',
      smtp_port INTEGER NOT NULL DEFAULT 587,
      smtp_secure INTEGER NOT NULL DEFAULT 0,
      smtp_user TEXT NOT NULL DEFAULT '',
      smtp_pass TEXT,
      smtp_from TEXT NOT NULL DEFAULT '',
      email_enabled INTEGER NOT NULL DEFAULT 0,
      verification_enabled INTEGER NOT NULL DEFAULT 0,
      min_score_for_submit INTEGER NOT NULL DEFAULT 0,
      grace_minutes INTEGER NOT NULL DEFAULT 120,
      risk_alerts_enabled INTEGER NOT NULL DEFAULT 1,
      risk_urge_threshold INTEGER NOT NULL DEFAULT 4,
      risk_urge_consecutive_days INTEGER NOT NULL DEFAULT 2,
      silence_alert_days INTEGER NOT NULL DEFAULT 3,
      weekly_digest_day INTEGER NOT NULL DEFAULT 0,
      weekly_digest_enabled INTEGER NOT NULL DEFAULT 1,
      pending_return_review_id TEXT,
      pending_return_chat_id TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outbound_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'local-owner' REFERENCES users(id),
      contact_id TEXT REFERENCES support_contacts(id) ON DELETE SET NULL,
      group_id TEXT REFERENCES groups(id) ON DELETE SET NULL,
      channel TEXT NOT NULL CHECK (channel IN ('telegram', 'email')),
      recipient_label TEXT NOT NULL,
      message_type TEXT NOT NULL CHECK (message_type IN ('step_review', 'weekly_digest', 'risk_alert', 'user_ping', 'test', 'system')),
      subject TEXT,
      body_preview TEXT NOT NULL,
      body_full TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('queued', 'pending_grace', 'sent', 'cancelled', 'failed')),
      grace_until TEXT,
      external_message_id TEXT,
      error TEXT,
      created_at TEXT NOT NULL,
      sent_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_outbound_created
      ON outbound_messages(created_at DESC);
  `);

  ensureColumn(db, 'step_progress', 'user_id', "TEXT NOT NULL DEFAULT 'local-owner'");
  ensureColumn(db, 'daily_checkins', 'user_id', "TEXT NOT NULL DEFAULT 'local-owner'");
  ensureColumn(db, 'ai_messages', 'user_id', "TEXT NOT NULL DEFAULT 'local-owner'");

  const now = new Date().toISOString();

  const upsertStep = db.prepare(`
    INSERT INTO steps (
      step_number, arc, principle,
      title_traditional, title_secular,
      summary_traditional, summary_secular,
      questions_json, action_traditional, action_secular, milestone_label
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(step_number) DO UPDATE SET
      arc = excluded.arc,
      principle = excluded.principle,
      title_traditional = excluded.title_traditional,
      title_secular = excluded.title_secular,
      summary_traditional = excluded.summary_traditional,
      summary_secular = excluded.summary_secular,
      questions_json = excluded.questions_json,
      action_traditional = excluded.action_traditional,
      action_secular = excluded.action_secular,
      milestone_label = excluded.milestone_label
  `);

  const ensureProgress = db.prepare(`
    INSERT OR IGNORE INTO step_progress (
      step_number, completed, completed_at, action_completed, reflection_envelope, updated_at
    ) VALUES (?, 0, NULL, 0, NULL, ?)
  `);

  for (const step of SEED_STEPS) {
    upsertStep.run(
      step.stepNumber,
      step.arc,
      step.principle,
      step.titleTraditional,
      step.titleSecular,
      step.summaryTraditional,
      step.summarySecular,
      JSON.stringify(step.questions),
      step.actionTraditional,
      step.actionSecular,
      step.milestoneLabel
    );
    ensureProgress.run(step.stepNumber, now);
  }

  db.prepare(`
    INSERT OR IGNORE INTO profile (
      id, display_name, sobriety_start_date, framing, theme,
      onboarding_completed, disclaimer_acknowledged_at, updated_at
    ) VALUES (1, '', NULL, 'traditional', 'light', 0, NULL, ?)
  `).run(now);

  db.prepare(`
    INSERT OR IGNORE INTO vault_config (
      id, enabled, salt, iterations, verifier_iv, verifier_ciphertext, updated_at
    ) VALUES (1, 0, NULL, NULL, NULL, NULL, ?)
  `).run(now);

  db.prepare(`
    INSERT OR IGNORE INTO users (id, display_name, role, created_at, updated_at)
    VALUES (?, '', 'member', ?, ?)
  `).run(LOCAL_OWNER_ID, now, now);

  db.prepare(`
    INSERT OR IGNORE INTO messaging_config (id, updated_at) VALUES (1, ?)
  `).run(now);

  db.prepare(`
    INSERT OR IGNORE INTO ai_config (
      id, api_key, chat_model, tts_model, tts_voice, auto_play_audio,
      available_chat_models_json, available_tts_models_json, models_fetched_at, updated_at
    ) VALUES (1, NULL, ?, ?, ?, 0, '[]', '[]', NULL, ?)
  `).run(DEFAULT_CHAT_MODEL, DEFAULT_TTS_MODEL, DEFAULT_TTS_VOICE, now);
}

export function getDb(): DatabaseSync {
  const dbPath = resolveDbPath();
  if (globalForDb.__stillwaterDb && globalForDb.__stillwaterDb.path === dbPath) {
    return globalForDb.__stillwaterDb.instance;
  }
  if (globalForDb.__stillwaterDb) {
    try {
      globalForDb.__stillwaterDb.instance.close();
    } catch {
      // ignore close errors during path switch
    }
  }
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  globalForDb.__stillwaterDb = { instance: db, path: dbPath };
  return db;
}

export function closeDb(): void {
  if (globalForDb.__stillwaterDb) {
    globalForDb.__stillwaterDb.instance.close();
    globalForDb.__stillwaterDb = undefined;
  }
}

export function runInTransaction(db: DatabaseSync, fn: () => void): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    fn();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function parseEnvelope<T>(raw: string | null): StoredEnvelope<T> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredEnvelope<T>;
  } catch {
    return null;
  }
}

function mapProfile(row: Record<string, unknown>): Profile {
  return {
    displayName: String(row.display_name ?? ''),
    sobrietyStartDate: row.sobriety_start_date ? String(row.sobriety_start_date) : null,
    framing: (row.framing === 'secular' ? 'secular' : 'traditional') as Framing,
    theme: (row.theme === 'dark' ? 'dark' : 'light') as ThemeMode,
    onboardingCompleted: Number(row.onboarding_completed) === 1,
    disclaimerAcknowledgedAt: row.disclaimer_acknowledged_at
      ? String(row.disclaimer_acknowledged_at)
      : null,
    updatedAt: String(row.updated_at),
  };
}

function mapVault(row: Record<string, unknown>): VaultConfig {
  return {
    enabled: Number(row.enabled) === 1,
    salt: row.salt ? String(row.salt) : null,
    iterations: row.iterations != null ? Number(row.iterations) : null,
    verifierIv: row.verifier_iv ? String(row.verifier_iv) : null,
    verifierCiphertext: row.verifier_ciphertext ? String(row.verifier_ciphertext) : null,
    updatedAt: String(row.updated_at),
  };
}

function mapStep(row: Record<string, unknown>): RecoveryStep {
  return {
    stepNumber: Number(row.step_number),
    arc: String(row.arc) as RecoveryStep['arc'],
    principle: String(row.principle),
    titleTraditional: String(row.title_traditional),
    titleSecular: String(row.title_secular),
    summaryTraditional: String(row.summary_traditional),
    summarySecular: String(row.summary_secular),
    questions: JSON.parse(String(row.questions_json)),
    actionTraditional: String(row.action_traditional),
    actionSecular: String(row.action_secular),
    milestoneLabel: String(row.milestone_label),
  };
}

function mapProgress(row: Record<string, unknown>): StepProgress {
  return {
    stepNumber: Number(row.step_number),
    completed: Number(row.completed) === 1,
    completedAt: row.completed_at ? String(row.completed_at) : null,
    actionCompleted: Number(row.action_completed) === 1,
    reflectionEnvelope: parseEnvelope<StepReflectionData>(
      row.reflection_envelope ? String(row.reflection_envelope) : null
    ),
    updatedAt: String(row.updated_at),
  };
}

function mapCheckin(row: Record<string, unknown>): DailyCheckin {
  const parsed = parseEnvelope<CheckinData>(String(row.envelope));
  if (!parsed) {
    throw new Error(`Corrupt check-in envelope for ${String(row.id)}`);
  }
  return {
    id: String(row.id),
    checkinDate: String(row.checkin_date),
    envelope: parsed,
    createdAt: String(row.created_at),
  };
}

function parseModelList(raw: unknown): AiModelOption[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(String(raw));
    return Array.isArray(arr) ? (arr as AiModelOption[]) : [];
  } catch {
    return [];
  }
}

function mapAiConfigPublic(row: Record<string, unknown>): AiConfigPublic {
  const rawKey = row.api_key ? String(row.api_key) : null;
  const trimmedKey = rawKey && rawKey.trim().length > 0 ? rawKey.trim() : null;
  return {
    hasApiKey: trimmedKey !== null,
    apiKeyMasked: maskApiKey(trimmedKey),
    chatModel: String(row.chat_model || DEFAULT_CHAT_MODEL),
    ttsModel: String(row.tts_model || DEFAULT_TTS_MODEL),
    ttsVoice: String(row.tts_voice || DEFAULT_TTS_VOICE),
    autoPlayAudio: Number(row.auto_play_audio) === 1,
    availableChatModels: parseModelList(row.available_chat_models_json),
    availableTtsModels: parseModelList(row.available_tts_models_json),
    modelsFetchedAt: row.models_fetched_at ? String(row.models_fetched_at) : null,
    updatedAt: String(row.updated_at),
  };
}

function mapAiMessage(row: Record<string, unknown>): AiMessage {
  return {
    id: String(row.id),
    role: row.role === 'model' ? 'model' : 'user',
    content: String(row.content),
    stepContext: row.step_context != null ? Number(row.step_context) : null,
    createdAt: String(row.created_at),
  };
}

export interface AiConfigPatch {
  apiKey?: string | null;
  chatModel?: string;
  ttsModel?: string;
  ttsVoice?: string;
  autoPlayAudio?: boolean;
  availableChatModels?: AiModelOption[];
  availableTtsModels?: AiModelOption[];
  modelsFetchedAt?: string | null;
}

export function getAiConfigPublic(): AiConfigPublic {
  const db = getDb();
  const row = db.prepare('SELECT * FROM ai_config WHERE id = 1').get() as Record<string, unknown>;
  return mapAiConfigPublic(row);
}

/**
 * Server-only helper returning the stored Gemini API key for outbound requests.
 * Never serialize the return value directly to API responses.
 */
export function getAiConfigSecret(): AiConfigPublic & { apiKey: string | null } {
  const db = getDb();
  const row = db.prepare('SELECT * FROM ai_config WHERE id = 1').get() as Record<string, unknown>;
  const rawKey = row.api_key ? String(row.api_key).trim() : '';
  return {
    ...mapAiConfigPublic(row),
    apiKey: rawKey.length > 0 ? rawKey : null,
  };
}

export function updateAiConfig(patch: AiConfigPatch): AiConfigPublic {
  const db = getDb();
  const current = db.prepare('SELECT * FROM ai_config WHERE id = 1').get() as Record<
    string,
    unknown
  >;
  const now = new Date().toISOString();

  const nextApiKey =
    patch.apiKey !== undefined
      ? patch.apiKey && patch.apiKey.trim().length > 0
        ? patch.apiKey.trim()
        : null
      : current.api_key
        ? String(current.api_key)
        : null;

  const nextChatModel =
    patch.chatModel !== undefined
      ? normalizeModelId(patch.chatModel)
      : String(current.chat_model || DEFAULT_CHAT_MODEL);
  const nextTtsModel =
    patch.ttsModel !== undefined
      ? normalizeModelId(patch.ttsModel)
      : String(current.tts_model || DEFAULT_TTS_MODEL);
  const nextTtsVoice =
    patch.ttsVoice !== undefined
      ? patch.ttsVoice.trim()
      : String(current.tts_voice || DEFAULT_TTS_VOICE);
  const nextAutoPlay =
    patch.autoPlayAudio !== undefined
      ? patch.autoPlayAudio
        ? 1
        : 0
      : Number(current.auto_play_audio) === 1
        ? 1
        : 0;
  const nextChatModelsJson =
    patch.availableChatModels !== undefined
      ? JSON.stringify(patch.availableChatModels)
      : String(current.available_chat_models_json ?? '[]');
  const nextTtsModelsJson =
    patch.availableTtsModels !== undefined
      ? JSON.stringify(patch.availableTtsModels)
      : String(current.available_tts_models_json ?? '[]');
  const nextFetchedAt =
    patch.modelsFetchedAt !== undefined
      ? patch.modelsFetchedAt
      : current.models_fetched_at
        ? String(current.models_fetched_at)
        : null;

  db.prepare(`
    UPDATE ai_config SET
      api_key = ?,
      chat_model = ?,
      tts_model = ?,
      tts_voice = ?,
      auto_play_audio = ?,
      available_chat_models_json = ?,
      available_tts_models_json = ?,
      models_fetched_at = ?,
      updated_at = ?
    WHERE id = 1
  `).run(
    nextApiKey,
    nextChatModel,
    nextTtsModel,
    nextTtsVoice,
    nextAutoPlay,
    nextChatModelsJson,
    nextTtsModelsJson,
    nextFetchedAt,
    now
  );

  return getAiConfigPublic();
}

export function clearAiApiKey(): AiConfigPublic {
  return updateAiConfig({
    apiKey: null,
    availableChatModels: [],
    availableTtsModels: [],
    modelsFetchedAt: null,
  });
}

export function listAiMessages(limit = 100): AiMessage[] {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT * FROM (SELECT * FROM ai_messages ORDER BY created_at DESC LIMIT ?) ORDER BY created_at ASC'
    )
    .all(limit) as Record<string, unknown>[];
  return rows.map(mapAiMessage);
}

export function appendAiMessage(input: {
  role: 'user' | 'model';
  content: string;
  stepContext?: number | null;
}): AiMessage {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO ai_messages (id, role, content, step_context, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, input.role, input.content, input.stepContext ?? null, now);
  const row = db.prepare('SELECT * FROM ai_messages WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapAiMessage(row);
}

export function clearAiMessages(): void {
  const db = getDb();
  db.prepare('DELETE FROM ai_messages').run();
}

export function getAppState(): AppState {
  const db = getDb();
  const profileRow = db.prepare('SELECT * FROM profile WHERE id = 1').get() as Record<
    string,
    unknown
  >;
  const vaultRow = db.prepare('SELECT * FROM vault_config WHERE id = 1').get() as Record<
    string,
    unknown
  >;
  const aiRow = db.prepare('SELECT * FROM ai_config WHERE id = 1').get() as Record<
    string,
    unknown
  >;
  const stepRows = db
    .prepare('SELECT * FROM steps ORDER BY step_number ASC')
    .all() as Record<string, unknown>[];
  const progressRows = db
    .prepare('SELECT * FROM step_progress ORDER BY step_number ASC')
    .all() as Record<string, unknown>[];
  const checkinRows = db
    .prepare('SELECT * FROM daily_checkins ORDER BY checkin_date DESC, created_at DESC LIMIT 90')
    .all() as Record<string, unknown>[];

  return {
    profile: mapProfile(profileRow),
    vault: mapVault(vaultRow),
    aiConfig: mapAiConfigPublic(aiRow),
    steps: stepRows.map(mapStep),
    progress: progressRows.map(mapProgress),
    checkins: checkinRows.map(mapCheckin),
  };
}

export function completeOnboarding(input: {
  displayName: string;
  sobrietyStartDate?: string | null;
  framing: Framing;
  theme: ThemeMode;
  vault?: Omit<VaultConfig, 'updatedAt'>;
  ai?: AiConfigPatch;
}): AppState {
  const db = getDb();
  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(`
      UPDATE profile SET
        display_name = ?,
        sobriety_start_date = ?,
        framing = ?,
        theme = ?,
        onboarding_completed = 1,
        disclaimer_acknowledged_at = ?,
        updated_at = ?
      WHERE id = 1
    `).run(
      input.displayName,
      input.sobrietyStartDate ?? null,
      input.framing,
      input.theme,
      now,
      now
    );

    if (input.vault) {
      db.prepare(`
        UPDATE vault_config SET
          enabled = ?,
          salt = ?,
          iterations = ?,
          verifier_iv = ?,
          verifier_ciphertext = ?,
          updated_at = ?
        WHERE id = 1
      `).run(
        input.vault.enabled ? 1 : 0,
        input.vault.salt,
        input.vault.iterations,
        input.vault.verifierIv,
        input.vault.verifierCiphertext,
        now
      );
    }

    if (input.ai) {
      const currentAi = db.prepare('SELECT * FROM ai_config WHERE id = 1').get() as Record<
        string,
        unknown
      >;
      db.prepare(`
        UPDATE ai_config SET
          api_key = ?,
          chat_model = ?,
          tts_model = ?,
          tts_voice = ?,
          auto_play_audio = ?,
          available_chat_models_json = ?,
          available_tts_models_json = ?,
          models_fetched_at = ?,
          updated_at = ?
        WHERE id = 1
      `).run(
        input.ai.apiKey !== undefined
          ? input.ai.apiKey && input.ai.apiKey.trim().length > 0
            ? input.ai.apiKey.trim()
            : null
          : currentAi.api_key
            ? String(currentAi.api_key)
            : null,
        input.ai.chatModel ? normalizeModelId(input.ai.chatModel) : String(currentAi.chat_model),
        input.ai.ttsModel ? normalizeModelId(input.ai.ttsModel) : String(currentAi.tts_model),
        input.ai.ttsVoice ? input.ai.ttsVoice.trim() : String(currentAi.tts_voice),
        input.ai.autoPlayAudio !== undefined
          ? input.ai.autoPlayAudio
            ? 1
            : 0
          : Number(currentAi.auto_play_audio),
        input.ai.availableChatModels !== undefined
          ? JSON.stringify(input.ai.availableChatModels)
          : String(currentAi.available_chat_models_json ?? '[]'),
        input.ai.availableTtsModels !== undefined
          ? JSON.stringify(input.ai.availableTtsModels)
          : String(currentAi.available_tts_models_json ?? '[]'),
        input.ai.modelsFetchedAt !== undefined
          ? input.ai.modelsFetchedAt
          : currentAi.models_fetched_at
            ? String(currentAi.models_fetched_at)
            : null,
        now
      );
    }
  });
  return getAppState();
}

export function updateProfile(patch: {
  displayName?: string;
  sobrietyStartDate?: string | null;
  framing?: Framing;
  theme?: ThemeMode;
}): Profile {
  const db = getDb();
  const current = mapProfile(
    db.prepare('SELECT * FROM profile WHERE id = 1').get() as Record<string, unknown>
  );
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE profile SET
      display_name = ?,
      sobriety_start_date = ?,
      framing = ?,
      theme = ?,
      updated_at = ?
    WHERE id = 1
  `).run(
    patch.displayName !== undefined ? patch.displayName : current.displayName,
    patch.sobrietyStartDate !== undefined
      ? patch.sobrietyStartDate
      : current.sobrietyStartDate,
    patch.framing !== undefined ? patch.framing : current.framing,
    patch.theme !== undefined ? patch.theme : current.theme,
    now
  );
  return mapProfile(
    db.prepare('SELECT * FROM profile WHERE id = 1').get() as Record<string, unknown>
  );
}

export class StepLockedError extends Error {
  constructor(stepNumber: number) {
    super(`Step ${stepNumber} is still locked until Step ${stepNumber - 1} is complete.`);
    this.name = 'StepLockedError';
  }
}

export class StepReviewRequiredError extends Error {
  constructor(stepNumber: number) {
    super(
      `Step ${stepNumber} requires AI readiness check and therapist/sponsor approval before unlocking the next step.`
    );
    this.name = 'StepReviewRequiredError';
  }
}

function recordScoreEventOnce(
  db: DatabaseSync,
  input: {
    eventDate: string;
    category: 'checkin' | 'meeting' | 'outreach' | 'step_work' | 'service';
    points: number;
    reason: string;
    sourceId: string;
  }
): void {
  const existing = db
    .prepare('SELECT id FROM score_events WHERE source_id = ? LIMIT 1')
    .get(input.sourceId);
  if (existing) return;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO score_events (id, user_id, event_date, category, points, reason, source_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    LOCAL_OWNER_ID,
    input.eventDate,
    input.category,
    input.points,
    input.reason,
    input.sourceId,
    now
  );
}

export function updateStepProgress(
  stepNumber: number,
  patch: {
    completed?: boolean;
    actionCompleted?: boolean;
    reflectionEnvelope?: StoredEnvelope<StepReflectionData> | null;
    selfOverride?: boolean;
    _fromApproval?: boolean;
  }
): StepProgress {
  if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 12) {
    throw new RangeError('Step number must be between 1 and 12.');
  }
  const db = getDb();
  const allRows = db
    .prepare('SELECT * FROM step_progress ORDER BY step_number ASC')
    .all() as Record<string, unknown>[];
  const allProgress = allRows.map(mapProgress);

  if (!isStepUnlocked(stepNumber, allProgress)) {
    throw new StepLockedError(stepNumber);
  }

  const current = allProgress.find((p) => p.stepNumber === stepNumber);
  if (!current) {
    throw new Error(`Missing step progress row for step ${stepNumber}`);
  }

  if (patch.completed === true && !current.completed && !patch._fromApproval) {
    const cfg = db
      .prepare('SELECT verification_enabled FROM messaging_config WHERE id = 1')
      .get() as { verification_enabled?: number } | undefined;
    if (Number(cfg?.verification_enabled) === 1 && !patch.selfOverride) {
      throw new StepReviewRequiredError(stepNumber);
    }
  }

  const now = new Date().toISOString();
  const todayIso = getLocalTodayIso();
  const nextCompleted = patch.completed !== undefined ? patch.completed : current.completed;
  const nextCompletedAt =
    patch.completed === undefined
      ? current.completedAt
      : patch.completed
        ? current.completedAt ?? now
        : null;
  const nextActionCompleted =
    patch.actionCompleted !== undefined ? patch.actionCompleted : current.actionCompleted;
  const nextEnvelopeJson =
    patch.reflectionEnvelope !== undefined
      ? patch.reflectionEnvelope === null
        ? null
        : JSON.stringify(patch.reflectionEnvelope)
      : current.reflectionEnvelope === null
        ? null
        : JSON.stringify(current.reflectionEnvelope);

  runInTransaction(db, () => {
    db.prepare(`
      UPDATE step_progress SET
        completed = ?,
        completed_at = ?,
        action_completed = ?,
        reflection_envelope = ?,
        updated_at = ?
      WHERE step_number = ?
    `).run(
      nextCompleted ? 1 : 0,
      nextCompletedAt,
      nextActionCompleted ? 1 : 0,
      nextEnvelopeJson,
      now,
      stepNumber
    );

    if (patch.reflectionEnvelope) {
      recordScoreEventOnce(db, {
        eventDate: todayIso,
        category: 'step_work',
        points: DEFAULT_POINTS.stepWorkSave,
        reason: `Reflected on Step ${stepNumber}`,
        sourceId: `step-work-${stepNumber}-${todayIso}`,
      });
    }

    if (patch.actionCompleted === true && !current.actionCompleted) {
      recordScoreEventOnce(db, {
        eventDate: todayIso,
        category: 'step_work',
        points: DEFAULT_POINTS.practicalAction,
        reason: `Completed practical action for Step ${stepNumber}`,
        sourceId: `step-action-${stepNumber}`,
      });
    }

    if (patch.completed === true && !current.completed && patch.selfOverride) {
      db.prepare(`
        INSERT INTO step_reviews (
          id, user_id, step_number, status, reviewer_contact_id, ai_summary,
          ai_depth_score, ai_follow_up_json, reviewer_note, score_at_submission,
          submitted_at, reviewed_at, updated_at
        ) VALUES (?, ?, ?, 'self_override', NULL, 'Completed via explicit self-override.', NULL, '[]', '', 0, ?, ?, ?)
      `).run(crypto.randomUUID(), LOCAL_OWNER_ID, stepNumber, now, now, now);
    }

    if (patch.completed === true && !current.completed && patch._fromApproval) {
      recordScoreEventOnce(db, {
        eventDate: todayIso,
        category: 'step_work',
        points: DEFAULT_POINTS.stepApproved,
        reason: `Step ${stepNumber} verified and unlocked next step`,
        sourceId: `step-approved-${stepNumber}`,
      });
    }
  });

  const updatedRow = db
    .prepare('SELECT * FROM step_progress WHERE step_number = ?')
    .get(stepNumber) as Record<string, unknown>;
  return mapProgress(updatedRow);
}

export function createCheckin(input: {
  checkinDate: string;
  envelope: StoredEnvelope<CheckinData>;
  signal?: { mood: number; urgeLevel: number };
}): DailyCheckin {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const mood =
    input.signal?.mood ?? (!input.envelope.encrypted ? input.envelope.data.mood : null);
  const urgeLevel =
    input.signal?.urgeLevel ?? (!input.envelope.encrypted ? input.envelope.data.urgeLevel : null);

  runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO daily_checkins (id, user_id, checkin_date, envelope, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, LOCAL_OWNER_ID, input.checkinDate, JSON.stringify(input.envelope), now);

    db.prepare(`
      INSERT INTO rhythm_signals (signal_date, mood, urge_level, had_checkin, meeting_count, outreach_count, service_count, updated_at)
      VALUES (?, ?, ?, 1, 0, 0, 0, ?)
      ON CONFLICT(signal_date) DO UPDATE SET
        mood = COALESCE(excluded.mood, rhythm_signals.mood),
        urge_level = COALESCE(excluded.urge_level, rhythm_signals.urge_level),
        had_checkin = 1,
        updated_at = excluded.updated_at
    `).run(input.checkinDate, mood, urgeLevel, now);

    recordScoreEventOnce(db, {
      eventDate: input.checkinDate,
      category: 'checkin',
      points: DEFAULT_POINTS.checkin,
      reason: `Daily check-in (${input.checkinDate})`,
      sourceId: `checkin-${input.checkinDate}`,
    });
  });

  const row = db
    .prepare('SELECT * FROM daily_checkins WHERE id = ?')
    .get(id) as Record<string, unknown>;
  return mapCheckin(row);
}

export function deleteCheckin(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM daily_checkins WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

export function rotateVault(input: {
  vault: Omit<VaultConfig, 'updatedAt'>;
  steps: Array<{
    stepNumber: number;
    reflectionEnvelope: StoredEnvelope<StepReflectionData> | null;
  }>;
  checkins: Array<{
    id: string;
    envelope: StoredEnvelope<CheckinData>;
  }>;
}): AppState {
  const db = getDb();
  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(`
      UPDATE vault_config SET
        enabled = ?,
        salt = ?,
        iterations = ?,
        verifier_iv = ?,
        verifier_ciphertext = ?,
        updated_at = ?
      WHERE id = 1
    `).run(
      input.vault.enabled ? 1 : 0,
      input.vault.salt,
      input.vault.iterations,
      input.vault.verifierIv,
      input.vault.verifierCiphertext,
      now
    );

    const updateStepStmt = db.prepare(`
      UPDATE step_progress SET reflection_envelope = ?, updated_at = ?
      WHERE step_number = ?
    `);
    for (const item of input.steps) {
      updateStepStmt.run(
        item.reflectionEnvelope ? JSON.stringify(item.reflectionEnvelope) : null,
        now,
        item.stepNumber
      );
    }

    const updateCheckinStmt = db.prepare(`
      UPDATE daily_checkins SET envelope = ? WHERE id = ?
    `);
    for (const item of input.checkins) {
      updateCheckinStmt.run(JSON.stringify(item.envelope), item.id);
    }
  });
  return getAppState();
}

export function buildExportPayload(): BackupPayload {
  const state = getAppState();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: state.profile,
    vault: state.vault,
    progress: state.progress,
    checkins: state.checkins,
  };
}

export function importBackup(payload: Omit<BackupPayload, 'vault'> & {
  vault: Omit<VaultConfig, 'updatedAt'> & { updatedAt?: string };
}): AppState {
  const db = getDb();
  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(`
      UPDATE profile SET
        display_name = ?,
        sobriety_start_date = ?,
        framing = ?,
        theme = ?,
        onboarding_completed = ?,
        disclaimer_acknowledged_at = ?,
        updated_at = ?
      WHERE id = 1
    `).run(
      payload.profile.displayName,
      payload.profile.sobrietyStartDate,
      payload.profile.framing,
      payload.profile.theme,
      payload.profile.onboardingCompleted ? 1 : 0,
      payload.profile.disclaimerAcknowledgedAt,
      now
    );

    db.prepare(`
      UPDATE vault_config SET
        enabled = ?,
        salt = ?,
        iterations = ?,
        verifier_iv = ?,
        verifier_ciphertext = ?,
        updated_at = ?
      WHERE id = 1
    `).run(
      payload.vault.enabled ? 1 : 0,
      payload.vault.salt,
      payload.vault.iterations,
      payload.vault.verifierIv,
      payload.vault.verifierCiphertext,
      now
    );

    db.prepare(`
      UPDATE step_progress SET
        completed = 0,
        completed_at = NULL,
        action_completed = 0,
        reflection_envelope = NULL,
        updated_at = ?
    `).run(now);

    const updateProgress = db.prepare(`
      UPDATE step_progress SET
        completed = ?,
        completed_at = ?,
        action_completed = ?,
        reflection_envelope = ?,
        updated_at = ?
      WHERE step_number = ?
    `);
    for (const p of payload.progress) {
      updateProgress.run(
        p.completed ? 1 : 0,
        p.completedAt,
        p.actionCompleted ? 1 : 0,
        p.reflectionEnvelope ? JSON.stringify(p.reflectionEnvelope) : null,
        p.updatedAt || now,
        p.stepNumber
      );
    }

    db.prepare('DELETE FROM daily_checkins').run();
    const insertCheckin = db.prepare(`
      INSERT INTO daily_checkins (id, checkin_date, envelope, created_at)
      VALUES (?, ?, ?, ?)
    `);
    for (const c of payload.checkins) {
      insertCheckin.run(c.id, c.checkinDate, JSON.stringify(c.envelope), c.createdAt);
    }
  });
  return getAppState();
}

export function resetAllUserData(): AppState {
  const db = getDb();
  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(`
      UPDATE profile SET
        display_name = '',
        sobriety_start_date = NULL,
        framing = 'traditional',
        theme = 'light',
        onboarding_completed = 0,
        disclaimer_acknowledged_at = NULL,
        updated_at = ?
      WHERE id = 1
    `).run(now);

    db.prepare(`
      UPDATE vault_config SET
        enabled = 0,
        salt = NULL,
        iterations = NULL,
        verifier_iv = NULL,
        verifier_ciphertext = NULL,
        updated_at = ?
      WHERE id = 1
    `).run(now);

    db.prepare(`
      UPDATE step_progress SET
        completed = 0,
        completed_at = NULL,
        action_completed = 0,
        reflection_envelope = NULL,
        updated_at = ?
    `).run(now);

    db.prepare('DELETE FROM daily_checkins').run();

    db.prepare(`
      UPDATE ai_config SET
        api_key = NULL,
        chat_model = ?,
        tts_model = ?,
        tts_voice = ?,
        auto_play_audio = 0,
        available_chat_models_json = '[]',
        available_tts_models_json = '[]',
        models_fetched_at = NULL,
        updated_at = ?
      WHERE id = 1
    `).run(DEFAULT_CHAT_MODEL, DEFAULT_TTS_MODEL, DEFAULT_TTS_VOICE, now);

    db.prepare('DELETE FROM ai_messages').run();
    db.prepare('DELETE FROM outbound_messages').run();
    db.prepare('DELETE FROM step_reviews').run();
    db.prepare('DELETE FROM ai_analyses').run();
    db.prepare('DELETE FROM score_events').run();
    db.prepare('DELETE FROM rhythm_signals').run();
    db.prepare('DELETE FROM outreach_logs').run();
    db.prepare('DELETE FROM meetings').run();
    db.prepare('DELETE FROM support_contacts').run();
    db.prepare('DELETE FROM group_memberships').run();
    db.prepare('DELETE FROM groups').run();
    db.prepare('DELETE FROM messaging_config').run();
    db.prepare('INSERT INTO messaging_config (id, updated_at) VALUES (1, ?)').run(now);
  });
  return getAppState();
}
