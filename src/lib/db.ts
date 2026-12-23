import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { SEED_STEPS } from './seed-steps';
import { isStepUnlocked } from './progression';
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
  DailyReflection,
  DailyReflectionData,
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

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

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

    CREATE TABLE IF NOT EXISTS daily_reflections (
      id TEXT PRIMARY KEY,
      reflection_date TEXT NOT NULL,
      quote_id TEXT NOT NULL,
      envelope TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_daily_reflections_date
      ON daily_reflections(reflection_date DESC, created_at DESC);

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
  `);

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

function runInTransaction(db: DatabaseSync, fn: () => void): void {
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
    readinessScore: null,
    readinessLabel: null,
    readinessConfidence: null,
    actionGrounded: null,
    safetyElevated: false,
    safetyScore: null,
    readinessCheckedAt: null,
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

function mapDailyReflection(row: Record<string, unknown>): DailyReflection {
  const parsed = parseEnvelope<DailyReflectionData>(String(row.envelope));
  if (!parsed) {
    throw new Error(`Corrupt reflection envelope for ${String(row.id)}`);
  }
  return {
    id: String(row.id),
    reflectionDate: String(row.reflection_date),
    quoteId: String(row.quote_id),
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
  const reflectionRows = db
    .prepare('SELECT * FROM daily_reflections ORDER BY reflection_date DESC, created_at DESC LIMIT 180')
    .all() as Record<string, unknown>[];

  return {
    profile: mapProfile(profileRow),
    vault: mapVault(vaultRow),
    aiConfig: mapAiConfigPublic(aiRow),
    steps: stepRows.map(mapStep),
    progress: progressRows.map(mapProgress),
    checkins: checkinRows.map(mapCheckin),
    reflections: reflectionRows.map(mapDailyReflection),
    rituals: [],
    supportContacts: [],
    copingStrategies: [],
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
    super(`Step ${stepNumber} is still in read-only preview until Step ${stepNumber - 1} is complete.`);
    this.name = 'StepLockedError';
  }
}

export function updateStepProgress(
  stepNumber: number,
  patch: {
    completed?: boolean;
    actionCompleted?: boolean;
    reflectionEnvelope?: StoredEnvelope<StepReflectionData> | null;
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

  const now = new Date().toISOString();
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

  const updatedRow = db
    .prepare('SELECT * FROM step_progress WHERE step_number = ?')
    .get(stepNumber) as Record<string, unknown>;
  return mapProgress(updatedRow);
}

export function createCheckin(input: {
  checkinDate: string;
  envelope: StoredEnvelope<CheckinData>;
}): DailyCheckin {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO daily_checkins (id, checkin_date, envelope, created_at)
    VALUES (?, ?, ?, ?)
  `).run(id, input.checkinDate, JSON.stringify(input.envelope), now);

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

export function createDailyReflection(input: {
  reflectionDate: string;
  quoteId: string;
  envelope: StoredEnvelope<DailyReflectionData>;
}): DailyReflection {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO daily_reflections (id, reflection_date, quote_id, envelope, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, input.reflectionDate, input.quoteId, JSON.stringify(input.envelope), now);

  const row = db
    .prepare('SELECT * FROM daily_reflections WHERE id = ?')
    .get(id) as Record<string, unknown>;
  return mapDailyReflection(row);
}

export function updateDailyReflection(
  id: string,
  input: { envelope: StoredEnvelope<DailyReflectionData> }
): DailyReflection | null {
  const db = getDb();
  const result = db
    .prepare('UPDATE daily_reflections SET envelope = ? WHERE id = ?')
    .run(JSON.stringify(input.envelope), id);
  if (Number(result.changes) === 0) return null;
  const row = db
    .prepare('SELECT * FROM daily_reflections WHERE id = ?')
    .get(id) as Record<string, unknown>;
  return mapDailyReflection(row);
}

export function deleteDailyReflection(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM daily_reflections WHERE id = ?').run(id);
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
  reflections?: Array<{
    id: string;
    envelope: StoredEnvelope<DailyReflectionData>;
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

    if (input.reflections?.length) {
      const updateReflectionStmt = db.prepare(`
        UPDATE daily_reflections SET envelope = ? WHERE id = ?
      `);
      for (const item of input.reflections) {
        updateReflectionStmt.run(JSON.stringify(item.envelope), item.id);
      }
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
    reflections: state.reflections,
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

    db.prepare('DELETE FROM daily_reflections').run();
    if (payload.reflections?.length) {
      const insertReflection = db.prepare(`
        INSERT INTO daily_reflections (id, reflection_date, quote_id, envelope, created_at)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const r of payload.reflections) {
        insertReflection.run(
          r.id,
          r.reflectionDate,
          r.quoteId,
          JSON.stringify(r.envelope),
          r.createdAt
        );
      }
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
    db.prepare('DELETE FROM daily_reflections').run();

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
  });
  return getAppState();
}
