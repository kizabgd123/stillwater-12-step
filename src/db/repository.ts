import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiConfigs,
  aiMessages,
  copingStrategies,
  dailyCheckins,
  dailyReflections,
  dailyRituals,
  migrationMeta,
  profiles,
  safetyZones,
  stepProgress,
  steps,
  supportContacts,
  users,
  vaultConfigs,
} from './schema.ts';
import { SEED_STEPS } from '../lib/seed-steps.ts';
import { isStepUnlocked } from '../lib/progression.ts';
import {
  DEFAULT_CHAT_MODEL,
  DEFAULT_TTS_MODEL,
  DEFAULT_TTS_VOICE,
  maskApiKey,
  normalizeModelId,
} from '../lib/gemini-utils.ts';
import type {
  AiConfigPublic,
  AiMessage,
  AiModelOption,
  AppState,
  BackupPayload,
  CheckinData,
  CopingStrategy,
  DailyCheckin,
  DailyReflection,
  DailyReflectionData,
  DailyRitualLog,
  Framing,
  Profile,
  RecoveryStep,
  SafetyZone,
  SafetyZoneType,
  StepProgress,
  StepReflectionData,
  StoredEnvelope,
  SupportCallMethod,
  SupportContact,
  SosVerificationStatus,
  ThemeMode,
  VaultConfig,
} from '../lib/types.ts';

export class StepLockedError extends Error {
  constructor(stepNumber: number) {
    super(
      `Step ${stepNumber} is still in read-only preview until Step ${stepNumber - 1} is complete.`
    );
    this.name = 'StepLockedError';
  }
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

export interface ReadinessUpdate {
  readinessScore: number;
  readinessLabel: string;
  readinessConfidence: number;
  actionGrounded: boolean;
  safetyElevated: boolean;
  safetyScore: number;
  readinessCheckedAt: string;
}

const SQLITE_MIGRATION_KEY = 'sqlite_legacy_v1';

function wrapDbError(context: string, error: unknown): never {
  console.error(`${context}:`, error);
  throw new Error('Database request failed. Please try again later.', {
    cause: error,
  });
}

function parseEnvelope<T>(raw: string | null): StoredEnvelope<T> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredEnvelope<T>;
  } catch {
    return null;
  }
}

function parseModelList(raw: string | null | undefined): AiModelOption[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as AiModelOption[]) : [];
  } catch {
    return [];
  }
}

function mapProfile(row: typeof profiles.$inferSelect): Profile {
  return {
    displayName: row.displayName,
    sobrietyStartDate: row.sobrietyStartDate ?? null,
    framing: (row.framing === 'secular' ? 'secular' : 'traditional') as Framing,
    theme: (row.theme === 'dark' ? 'dark' : 'light') as ThemeMode,
    onboardingCompleted: row.onboardingCompleted,
    disclaimerAcknowledgedAt: row.disclaimerAcknowledgedAt ?? null,
    updatedAt: row.updatedAt,
  };
}

function mapVault(row: typeof vaultConfigs.$inferSelect): VaultConfig {
  return {
    enabled: row.enabled,
    salt: row.salt ?? null,
    iterations: row.iterations ?? null,
    verifierIv: row.verifierIv ?? null,
    verifierCiphertext: row.verifierCiphertext ?? null,
    updatedAt: row.updatedAt,
  };
}

function mapStep(row: typeof steps.$inferSelect): RecoveryStep {
  return {
    stepNumber: row.stepNumber,
    arc: row.arc as RecoveryStep['arc'],
    principle: row.principle,
    titleTraditional: row.titleTraditional,
    titleSecular: row.titleSecular,
    summaryTraditional: row.summaryTraditional,
    summarySecular: row.summarySecular,
    questions: JSON.parse(row.questionsJson),
    actionTraditional: row.actionTraditional,
    actionSecular: row.actionSecular,
    milestoneLabel: row.milestoneLabel,
  };
}

function mapProgress(row: typeof stepProgress.$inferSelect): StepProgress {
  return {
    stepNumber: row.stepNumber,
    completed: row.completed,
    completedAt: row.completedAt ?? null,
    actionCompleted: row.actionCompleted,
    reflectionEnvelope: parseEnvelope<StepReflectionData>(row.reflectionEnvelope),
    readinessScore: row.readinessScore ?? null,
    readinessLabel: row.readinessLabel ?? null,
    readinessConfidence: row.readinessConfidence ?? null,
    actionGrounded: row.actionGrounded ?? null,
    safetyElevated: row.safetyElevated,
    safetyScore: row.safetyScore ?? null,
    readinessCheckedAt: row.readinessCheckedAt ?? null,
    updatedAt: row.updatedAt,
  };
}

function mapCheckin(row: typeof dailyCheckins.$inferSelect): DailyCheckin {
  const parsed = parseEnvelope<CheckinData>(row.envelope);
  if (!parsed) {
    throw new Error('Corrupt check-in envelope.');
  }
  return {
    id: row.id,
    checkinDate: row.checkinDate,
    envelope: parsed,
    createdAt: row.createdAt,
  };
}

function mapReflection(row: typeof dailyReflections.$inferSelect): DailyReflection {
  const parsed = parseEnvelope<DailyReflectionData>(row.envelope);
  if (!parsed) {
    throw new Error('Corrupt reflection envelope.');
  }
  return {
    id: row.id,
    reflectionDate: row.reflectionDate,
    quoteId: row.quoteId,
    envelope: parsed,
    createdAt: row.createdAt,
  };
}

function mapRitual(row: typeof dailyRituals.$inferSelect): DailyRitualLog {
  return {
    id: row.id,
    ritualDate: row.ritualDate,
    ritualKey: row.ritualKey,
    completed: row.completed,
    completedAt: row.completedAt,
  };
}

function mapAiConfigPublic(row: typeof aiConfigs.$inferSelect): AiConfigPublic {
  const trimmedKey = row.apiKey && row.apiKey.trim().length > 0 ? row.apiKey.trim() : null;
  return {
    hasApiKey: trimmedKey !== null,
    apiKeyMasked: maskApiKey(trimmedKey),
    chatModel: row.chatModel || DEFAULT_CHAT_MODEL,
    ttsModel: row.ttsModel || DEFAULT_TTS_MODEL,
    ttsVoice: row.ttsVoice || DEFAULT_TTS_VOICE,
    autoPlayAudio: row.autoPlayAudio,
    availableChatModels: parseModelList(row.availableChatModelsJson),
    availableTtsModels: parseModelList(row.availableTtsModelsJson),
    modelsFetchedAt: row.modelsFetchedAt ?? null,
    updatedAt: row.updatedAt,
  };
}

function mapAiMessage(row: typeof aiMessages.$inferSelect): AiMessage {
  return {
    id: row.id,
    role: row.role === 'model' ? 'model' : 'user',
    content: row.content,
    stepContext: row.stepContext ?? null,
    createdAt: row.createdAt,
  };
}

async function ensureStepsSeeded(): Promise<void> {
  for (const step of SEED_STEPS) {
    await db
      .insert(steps)
      .values({
        stepNumber: step.stepNumber,
        arc: step.arc,
        principle: step.principle,
        titleTraditional: step.titleTraditional,
        titleSecular: step.titleSecular,
        summaryTraditional: step.summaryTraditional,
        summarySecular: step.summarySecular,
        questionsJson: JSON.stringify(step.questions),
        actionTraditional: step.actionTraditional,
        actionSecular: step.actionSecular,
        milestoneLabel: step.milestoneLabel,
      })
      .onConflictDoUpdate({
        target: steps.stepNumber,
        set: {
          arc: step.arc,
          principle: step.principle,
          titleTraditional: step.titleTraditional,
          titleSecular: step.titleSecular,
          summaryTraditional: step.summaryTraditional,
          summarySecular: step.summarySecular,
          questionsJson: JSON.stringify(step.questions),
          actionTraditional: step.actionTraditional,
          actionSecular: step.actionSecular,
          milestoneLabel: step.milestoneLabel,
        },
      });
  }
}

async function ensureUserDefaults(userId: number): Promise<void> {
  const now = new Date().toISOString();

  await db
    .insert(profiles)
    .values({
      userId,
      displayName: '',
      sobrietyStartDate: null,
      framing: 'traditional',
      theme: 'light',
      onboardingCompleted: false,
      disclaimerAcknowledgedAt: null,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: profiles.userId });

  await db
    .insert(vaultConfigs)
    .values({
      userId,
      enabled: false,
      salt: null,
      iterations: null,
      verifierIv: null,
      verifierCiphertext: null,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: vaultConfigs.userId });

  await db
    .insert(aiConfigs)
    .values({
      userId,
      apiKey: null,
      chatModel: DEFAULT_CHAT_MODEL,
      ttsModel: DEFAULT_TTS_MODEL,
      ttsVoice: DEFAULT_TTS_VOICE,
      autoPlayAudio: false,
      availableChatModelsJson: '[]',
      availableTtsModelsJson: '[]',
      modelsFetchedAt: null,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: aiConfigs.userId });

  for (const step of SEED_STEPS) {
    await db
      .insert(stepProgress)
      .values({
        userId,
        stepNumber: step.stepNumber,
        completed: false,
        completedAt: null,
        actionCompleted: false,
        reflectionEnvelope: null,
        safetyElevated: false,
        updatedAt: now,
      })
      .onConflictDoNothing({
        target: [stepProgress.userId, stepProgress.stepNumber],
      });
  }
}

/**
 * One-time idempotent migration from legacy local SQLite (./data/stillwater.db)
 * into the first signed-in user's Cloud SQL PostgreSQL workspace.
 */
async function migrateLegacySqliteIfNeeded(userId: number): Promise<void> {
  try {
    const existingFlag = await db
      .select()
      .from(migrationMeta)
      .where(eq(migrationMeta.key, SQLITE_MIGRATION_KEY));
    if (existingFlag.length > 0) return;

    const legacyPath = path.join(process.cwd(), 'data', 'stillwater.db');
    if (!fs.existsSync(legacyPath)) {
      await db
        .insert(migrationMeta)
        .values({
          key: SQLITE_MIGRATION_KEY,
          value: 'no_legacy_db',
          migratedByUserId: userId,
        })
        .onConflictDoNothing({ target: migrationMeta.key });
      return;
    }

    const { DatabaseSync } = await import('node:sqlite');
    const sqlite = new DatabaseSync(legacyPath, { readOnly: true });

    try {
      const tableExists = (name: string) => {
        const row = sqlite
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
          .get(name) as { name?: string } | undefined;
        return Boolean(row?.name);
      };

      const profileRow = tableExists('profile')
        ? (sqlite.prepare('SELECT * FROM profile WHERE id = 1').get() as Record<string, unknown> | undefined)
        : undefined;
      const vaultRow = tableExists('vault_config')
        ? (sqlite.prepare('SELECT * FROM vault_config WHERE id = 1').get() as Record<string, unknown> | undefined)
        : undefined;
      const aiRow = tableExists('ai_config')
        ? (sqlite.prepare('SELECT * FROM ai_config WHERE id = 1').get() as Record<string, unknown> | undefined)
        : undefined;
      const progressRows = tableExists('step_progress')
        ? (sqlite.prepare('SELECT * FROM step_progress ORDER BY step_number ASC').all() as Record<string, unknown>[])
        : [];
      const checkinRows = tableExists('daily_checkins')
        ? (sqlite.prepare('SELECT * FROM daily_checkins').all() as Record<string, unknown>[])
        : [];
      const reflectionRows = tableExists('daily_reflections')
        ? (sqlite.prepare('SELECT * FROM daily_reflections').all() as Record<string, unknown>[])
        : [];
      const messageRows = tableExists('ai_messages')
        ? (sqlite.prepare('SELECT * FROM ai_messages').all() as Record<string, unknown>[])
        : [];

      const hasMeaningfulData =
        Boolean(profileRow && Number(profileRow.onboarding_completed) === 1) ||
        progressRows.some((r) => Number(r.completed) === 1 || r.reflection_envelope) ||
        checkinRows.length > 0 ||
        reflectionRows.length > 0 ||
        messageRows.length > 0;

      await db.transaction(async (tx) => {
        const claim = await tx
          .insert(migrationMeta)
          .values({
            key: SQLITE_MIGRATION_KEY,
            value: hasMeaningfulData ? 'migrated' : 'empty_legacy_db',
            migratedByUserId: userId,
          })
          .onConflictDoNothing({ target: migrationMeta.key })
          .returning();

        if (claim.length === 0 || !hasMeaningfulData) return;

        if (profileRow) {
          await tx
            .update(profiles)
            .set({
              displayName: String(profileRow.display_name ?? ''),
              sobrietyStartDate: profileRow.sobriety_start_date
                ? String(profileRow.sobriety_start_date)
                : null,
              framing: profileRow.framing === 'secular' ? 'secular' : 'traditional',
              theme: profileRow.theme === 'dark' ? 'dark' : 'light',
              onboardingCompleted: Number(profileRow.onboarding_completed) === 1,
              disclaimerAcknowledgedAt: profileRow.disclaimer_acknowledged_at
                ? String(profileRow.disclaimer_acknowledged_at)
                : null,
              updatedAt: String(profileRow.updated_at ?? new Date().toISOString()),
            })
            .where(eq(profiles.userId, userId));
        }

        if (vaultRow) {
          await tx
            .update(vaultConfigs)
            .set({
              enabled: Number(vaultRow.enabled) === 1,
              salt: vaultRow.salt ? String(vaultRow.salt) : null,
              iterations: vaultRow.iterations != null ? Number(vaultRow.iterations) : null,
              verifierIv: vaultRow.verifier_iv ? String(vaultRow.verifier_iv) : null,
              verifierCiphertext: vaultRow.verifier_ciphertext
                ? String(vaultRow.verifier_ciphertext)
                : null,
              updatedAt: String(vaultRow.updated_at ?? new Date().toISOString()),
            })
            .where(eq(vaultConfigs.userId, userId));
        }

        if (aiRow) {
          await tx
            .update(aiConfigs)
            .set({
              apiKey: aiRow.api_key ? String(aiRow.api_key) : null,
              chatModel: String(aiRow.chat_model || DEFAULT_CHAT_MODEL),
              ttsModel: String(aiRow.tts_model || DEFAULT_TTS_MODEL),
              ttsVoice: String(aiRow.tts_voice || DEFAULT_TTS_VOICE),
              autoPlayAudio: Number(aiRow.auto_play_audio) === 1,
              availableChatModelsJson: String(aiRow.available_chat_models_json ?? '[]'),
              availableTtsModelsJson: String(aiRow.available_tts_models_json ?? '[]'),
              modelsFetchedAt: aiRow.models_fetched_at
                ? String(aiRow.models_fetched_at)
                : null,
              updatedAt: String(aiRow.updated_at ?? new Date().toISOString()),
            })
            .where(eq(aiConfigs.userId, userId));
        }

        for (const p of progressRows) {
          await tx
            .update(stepProgress)
            .set({
              completed: Number(p.completed) === 1,
              completedAt: p.completed_at ? String(p.completed_at) : null,
              actionCompleted: Number(p.action_completed) === 1,
              reflectionEnvelope: p.reflection_envelope
                ? String(p.reflection_envelope)
                : null,
              updatedAt: String(p.updated_at ?? new Date().toISOString()),
            })
            .where(
              and(
                eq(stepProgress.userId, userId),
                eq(stepProgress.stepNumber, Number(p.step_number))
              )
            );
        }

        for (const c of checkinRows) {
          await tx
            .insert(dailyCheckins)
            .values({
              id: String(c.id),
              userId,
              checkinDate: String(c.checkin_date),
              envelope: String(c.envelope),
              createdAt: String(c.created_at),
            })
            .onConflictDoNothing({ target: dailyCheckins.id });
        }

        for (const r of reflectionRows) {
          await tx
            .insert(dailyReflections)
            .values({
              id: String(r.id),
              userId,
              reflectionDate: String(r.reflection_date),
              quoteId: String(r.quote_id),
              envelope: String(r.envelope),
              createdAt: String(r.created_at),
            })
            .onConflictDoNothing({ target: dailyReflections.id });
        }

        for (const m of messageRows) {
          await tx
            .insert(aiMessages)
            .values({
              id: String(m.id),
              userId,
              role: m.role === 'model' ? 'model' : 'user',
              content: String(m.content),
              stepContext: m.step_context != null ? Number(m.step_context) : null,
              createdAt: String(m.created_at),
            })
            .onConflictDoNothing({ target: aiMessages.id });
        }
      });
    } finally {
      sqlite.close();
    }
  } catch (error) {
    console.error('Legacy SQLite auto-migration skipped due to error:', error);
  }
}

export async function getOrCreateUser(uid: string, email: string) {
  try {
    await ensureStepsSeeded();
    const [user] = await db
      .insert(users)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    await ensureUserDefaults(user.id);
    await migrateLegacySqliteIfNeeded(user.id);
    return user;
  } catch (error) {
    wrapDbError('getOrCreateUser failed', error);
  }
}

export async function getAppStateForUser(
  userId: number,
  userEmail?: string
): Promise<AppState> {
  try {
    const [profileRow] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, userId));
    const [vaultRow] = await db
      .select()
      .from(vaultConfigs)
      .where(eq(vaultConfigs.userId, userId));
    const [aiRow] = await db
      .select()
      .from(aiConfigs)
      .where(eq(aiConfigs.userId, userId));
    const stepRows = await db
      .select()
      .from(steps)
      .orderBy(asc(steps.stepNumber));
    const progressRows = await db
      .select()
      .from(stepProgress)
      .where(eq(stepProgress.userId, userId))
      .orderBy(asc(stepProgress.stepNumber));
    const checkinRows = await db
      .select()
      .from(dailyCheckins)
      .where(eq(dailyCheckins.userId, userId))
      .orderBy(desc(dailyCheckins.checkinDate), desc(dailyCheckins.createdAt))
      .limit(120);
    const reflectionRows = await db
      .select()
      .from(dailyReflections)
      .where(eq(dailyReflections.userId, userId))
      .orderBy(desc(dailyReflections.reflectionDate), desc(dailyReflections.createdAt))
      .limit(180);
    const ritualRows = await db
      .select()
      .from(dailyRituals)
      .where(eq(dailyRituals.userId, userId))
      .orderBy(desc(dailyRituals.ritualDate));
    const contactRows = await db
      .select()
      .from(supportContacts)
      .where(eq(supportContacts.userId, userId))
      .orderBy(desc(supportContacts.isPrimary), asc(supportContacts.createdAt));
    const copingRows = await db
      .select()
      .from(copingStrategies)
      .where(eq(copingStrategies.userId, userId))
      .orderBy(asc(copingStrategies.createdAt));

    return {
      profile: mapProfile(profileRow),
      vault: mapVault(vaultRow),
      aiConfig: mapAiConfigPublic(aiRow),
      steps: stepRows.map(mapStep),
      progress: progressRows.map(mapProgress),
      checkins: checkinRows.map(mapCheckin),
      reflections: reflectionRows.map(mapReflection),
      rituals: ritualRows.map(mapRitual),
      supportContacts: contactRows.map(mapSupportContact),
      copingStrategies: copingRows.map(mapCopingStrategy),
      userEmail,
    };
  } catch (error) {
    wrapDbError('getAppStateForUser failed', error);
  }
}

export async function completeOnboardingForUser(
  userId: number,
  input: {
    displayName: string;
    sobrietyStartDate?: string | null;
    framing: Framing;
    theme: ThemeMode;
    vault?: Omit<VaultConfig, 'updatedAt'>;
    ai?: AiConfigPatch;
  },
  userEmail?: string
): Promise<AppState> {
  try {
    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx
        .update(profiles)
        .set({
          displayName: input.displayName,
          sobrietyStartDate: input.sobrietyStartDate ?? null,
          framing: input.framing,
          theme: input.theme,
          onboardingCompleted: true,
          disclaimerAcknowledgedAt: now,
          updatedAt: now,
        })
        .where(eq(profiles.userId, userId));

      if (input.vault) {
        await tx
          .update(vaultConfigs)
          .set({
            enabled: input.vault.enabled,
            salt: input.vault.salt,
            iterations: input.vault.iterations,
            verifierIv: input.vault.verifierIv,
            verifierCiphertext: input.vault.verifierCiphertext,
            updatedAt: now,
          })
          .where(eq(vaultConfigs.userId, userId));
      }

      if (input.ai) {
        const [current] = await tx
          .select()
          .from(aiConfigs)
          .where(eq(aiConfigs.userId, userId));
        await tx
          .update(aiConfigs)
          .set({
            apiKey:
              input.ai.apiKey !== undefined
                ? input.ai.apiKey && input.ai.apiKey.trim().length > 0
                  ? input.ai.apiKey.trim()
                  : null
                : current?.apiKey ?? null,
            chatModel: input.ai.chatModel
              ? normalizeModelId(input.ai.chatModel)
              : current?.chatModel || DEFAULT_CHAT_MODEL,
            ttsModel: input.ai.ttsModel
              ? normalizeModelId(input.ai.ttsModel)
              : current?.ttsModel || DEFAULT_TTS_MODEL,
            ttsVoice: input.ai.ttsVoice
              ? input.ai.ttsVoice.trim()
              : current?.ttsVoice || DEFAULT_TTS_VOICE,
            autoPlayAudio:
              input.ai.autoPlayAudio !== undefined
                ? input.ai.autoPlayAudio
                : current?.autoPlayAudio ?? false,
            availableChatModelsJson:
              input.ai.availableChatModels !== undefined
                ? JSON.stringify(input.ai.availableChatModels)
                : current?.availableChatModelsJson ?? '[]',
            availableTtsModelsJson:
              input.ai.availableTtsModels !== undefined
                ? JSON.stringify(input.ai.availableTtsModels)
                : current?.availableTtsModelsJson ?? '[]',
            modelsFetchedAt:
              input.ai.modelsFetchedAt !== undefined
                ? input.ai.modelsFetchedAt
                : current?.modelsFetchedAt ?? null,
            updatedAt: now,
          })
          .where(eq(aiConfigs.userId, userId));
      }
    });
    return await getAppStateForUser(userId, userEmail);
  } catch (error) {
    wrapDbError('completeOnboardingForUser failed', error);
  }
}

export async function updateProfileForUser(
  userId: number,
  patch: {
    displayName?: string;
    sobrietyStartDate?: string | null;
    framing?: Framing;
    theme?: ThemeMode;
  }
): Promise<Profile> {
  try {
    const [current] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, userId));
    const now = new Date().toISOString();
    const [updated] = await db
      .update(profiles)
      .set({
        displayName:
          patch.displayName !== undefined ? patch.displayName : current.displayName,
        sobrietyStartDate:
          patch.sobrietyStartDate !== undefined
            ? patch.sobrietyStartDate
            : current.sobrietyStartDate,
        framing: patch.framing !== undefined ? patch.framing : current.framing,
        theme: patch.theme !== undefined ? patch.theme : current.theme,
        updatedAt: now,
      })
      .where(eq(profiles.userId, userId))
      .returning();
    return mapProfile(updated);
  } catch (error) {
    wrapDbError('updateProfileForUser failed', error);
  }
}

export async function updateStepProgressForUser(
  userId: number,
  stepNumber: number,
  patch: {
    completed?: boolean;
    actionCompleted?: boolean;
    reflectionEnvelope?: StoredEnvelope<StepReflectionData> | null;
  }
): Promise<StepProgress> {
  if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 12) {
    throw new RangeError('Step number must be between 1 and 12.');
  }
  try {
    const rows = await db
      .select()
      .from(stepProgress)
      .where(eq(stepProgress.userId, userId))
      .orderBy(asc(stepProgress.stepNumber));
    const allProgress = rows.map(mapProgress);

    if (!isStepUnlocked(stepNumber, allProgress)) {
      throw new StepLockedError(stepNumber);
    }

    const current = allProgress.find((p) => p.stepNumber === stepNumber);
    if (!current) {
      throw new Error(`Missing step progress row for step ${stepNumber}`);
    }

    const now = new Date().toISOString();
    const nextCompleted =
      patch.completed !== undefined ? patch.completed : current.completed;
    const nextCompletedAt =
      patch.completed === undefined
        ? current.completedAt
        : patch.completed
          ? current.completedAt ?? now
          : null;
    const nextActionCompleted =
      patch.actionCompleted !== undefined
        ? patch.actionCompleted
        : current.actionCompleted;
    const nextEnvelopeJson =
      patch.reflectionEnvelope !== undefined
        ? patch.reflectionEnvelope === null
          ? null
          : JSON.stringify(patch.reflectionEnvelope)
        : current.reflectionEnvelope === null
          ? null
          : JSON.stringify(current.reflectionEnvelope);

    const [updated] = await db
      .update(stepProgress)
      .set({
        completed: nextCompleted,
        completedAt: nextCompletedAt,
        actionCompleted: nextActionCompleted,
        reflectionEnvelope: nextEnvelopeJson,
        updatedAt: now,
      })
      .where(
        and(eq(stepProgress.userId, userId), eq(stepProgress.stepNumber, stepNumber))
      )
      .returning();

    return mapProgress(updated);
  } catch (error) {
    if (error instanceof StepLockedError || error instanceof RangeError) throw error;
    wrapDbError('updateStepProgressForUser failed', error);
  }
}

export async function saveStepReadinessForUser(
  userId: number,
  stepNumber: number,
  readiness: ReadinessUpdate
): Promise<StepProgress> {
  try {
    const [updated] = await db
      .update(stepProgress)
      .set({
        readinessScore: readiness.readinessScore,
        readinessLabel: readiness.readinessLabel,
        readinessConfidence: readiness.readinessConfidence,
        actionGrounded: readiness.actionGrounded,
        safetyElevated: readiness.safetyElevated,
        safetyScore: readiness.safetyScore,
        readinessCheckedAt: readiness.readinessCheckedAt,
        updatedAt: readiness.readinessCheckedAt,
      })
      .where(
        and(eq(stepProgress.userId, userId), eq(stepProgress.stepNumber, stepNumber))
      )
      .returning();
    return mapProgress(updated);
  } catch (error) {
    wrapDbError('saveStepReadinessForUser failed', error);
  }
}

export async function createCheckinForUser(
  userId: number,
  input: { checkinDate: string; envelope: StoredEnvelope<CheckinData> }
): Promise<DailyCheckin> {
  try {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const [row] = await db
      .insert(dailyCheckins)
      .values({
        id,
        userId,
        checkinDate: input.checkinDate,
        envelope: JSON.stringify(input.envelope),
        createdAt: now,
      })
      .returning();

    await setRitualForUser(userId, input.checkinDate, 'daily_checkin', true);
    return mapCheckin(row);
  } catch (error) {
    wrapDbError('createCheckinForUser failed', error);
  }
}

export async function deleteCheckinForUser(
  userId: number,
  id: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(dailyCheckins)
      .where(and(eq(dailyCheckins.id, id), eq(dailyCheckins.userId, userId)))
      .returning();
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteCheckinForUser failed', error);
  }
}

export async function createReflectionForUser(
  userId: number,
  input: {
    reflectionDate: string;
    quoteId: string;
    envelope: StoredEnvelope<DailyReflectionData>;
  }
): Promise<DailyReflection> {
  try {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const [row] = await db
      .insert(dailyReflections)
      .values({
        id,
        userId,
        reflectionDate: input.reflectionDate,
        quoteId: input.quoteId,
        envelope: JSON.stringify(input.envelope),
        createdAt: now,
      })
      .returning();

    await setRitualForUser(userId, input.reflectionDate, 'daily_reflection', true);
    return mapReflection(row);
  } catch (error) {
    wrapDbError('createReflectionForUser failed', error);
  }
}

export async function updateReflectionForUser(
  userId: number,
  id: string,
  input: { envelope: StoredEnvelope<DailyReflectionData> }
): Promise<DailyReflection | null> {
  try {
    const [updated] = await db
      .update(dailyReflections)
      .set({ envelope: JSON.stringify(input.envelope) })
      .where(and(eq(dailyReflections.id, id), eq(dailyReflections.userId, userId)))
      .returning();
    return updated ? mapReflection(updated) : null;
  } catch (error) {
    wrapDbError('updateReflectionForUser failed', error);
  }
}

export async function deleteReflectionForUser(
  userId: number,
  id: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(dailyReflections)
      .where(and(eq(dailyReflections.id, id), eq(dailyReflections.userId, userId)))
      .returning();
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteReflectionForUser failed', error);
  }
}

export async function setRitualForUser(
  userId: number,
  ritualDate: string,
  ritualKey: string,
  completed: boolean
): Promise<DailyRitualLog> {
  try {
    const now = new Date().toISOString();
    const [row] = await db
      .insert(dailyRituals)
      .values({
        id: crypto.randomUUID(),
        userId,
        ritualDate,
        ritualKey,
        completed,
        completedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          dailyRituals.userId,
          dailyRituals.ritualDate,
          dailyRituals.ritualKey,
        ],
        set: {
          completed,
          completedAt: now,
        },
      })
      .returning();
    return mapRitual(row);
  } catch (error) {
    wrapDbError('setRitualForUser failed', error);
  }
}

function normalizeCallMethod(raw: string | null | undefined): SupportCallMethod {
  if (raw === 'google_voice' || raw === 'phone') return raw;
  return 'google_meet';
}

function normalizeVerificationStatus(raw: string | null | undefined): SosVerificationStatus {
  if (raw === 'verified' || raw === 'declined') return raw;
  return 'pending';
}

function generateVerificationToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function mapSupportContact(row: typeof supportContacts.$inferSelect): SupportContact {
  return {
    id: row.id,
    name: row.name,
    relationship: row.relationship,
    phone: row.phone,
    email: row.email,
    callMethod: normalizeCallMethod(row.callMethod),
    meetUrl: row.meetUrl,
    note: row.note,
    isPrimary: row.isPrimary,
    verificationStatus: normalizeVerificationStatus(row.verificationStatus),
    verificationToken: row.verificationToken,
    verifiedAt: row.verifiedAt ?? null,
    verifiedBy: row.verifiedBy ?? null,
    createdAt: row.createdAt,
  };
}

function mapCopingStrategy(row: typeof copingStrategies.$inferSelect): CopingStrategy {
  return {
    id: row.id,
    title: row.title,
    detail: row.detail,
    createdAt: row.createdAt,
  };
}

export async function createSupportContactForUser(
  userId: number,
  input: {
    name: string;
    relationship: string;
    phone: string;
    email: string;
    callMethod: SupportCallMethod;
    meetUrl: string;
    note: string;
    isPrimary: boolean;
  }
): Promise<SupportContact> {
  try {
    const now = new Date().toISOString();
    const token = generateVerificationToken();
    return await db.transaction(async (tx) => {
      if (input.isPrimary) {
        await tx
          .update(supportContacts)
          .set({ isPrimary: false })
          .where(eq(supportContacts.userId, userId));
      }
      const [row] = await tx
        .insert(supportContacts)
        .values({
          id: crypto.randomUUID(),
          userId,
          name: input.name,
          relationship: input.relationship,
          phone: input.phone,
          email: input.email,
          callMethod: input.callMethod,
          meetUrl: input.meetUrl,
          note: input.note,
          isPrimary: input.isPrimary,
          verificationStatus: 'pending',
          verificationToken: token,
          verifiedAt: null,
          verifiedBy: null,
          createdAt: now,
        })
        .returning();
      return mapSupportContact(row);
    });
  } catch (error) {
    wrapDbError('createSupportContactForUser failed', error);
  }
}

export async function updateSupportContactForUser(
  userId: number,
  id: string,
  patch: Partial<{
    name: string;
    relationship: string;
    phone: string;
    email: string;
    callMethod: SupportCallMethod;
    meetUrl: string;
    note: string;
    isPrimary: boolean;
  }>
): Promise<SupportContact | null> {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(supportContacts)
        .where(and(eq(supportContacts.id, id), eq(supportContacts.userId, userId)));
      if (!existing) return null;

      if (patch.isPrimary === true) {
        await tx
          .update(supportContacts)
          .set({ isPrimary: false })
          .where(eq(supportContacts.userId, userId));
      }

      const destinationChanged =
        (patch.phone !== undefined && patch.phone !== existing.phone) ||
        (patch.email !== undefined && patch.email !== existing.email) ||
        (patch.meetUrl !== undefined && patch.meetUrl !== existing.meetUrl);

      const needsFreshToken = destinationChanged || !existing.verificationToken;

      const [updated] = await tx
        .update(supportContacts)
        .set({
          name: patch.name ?? existing.name,
          relationship: patch.relationship ?? existing.relationship,
          phone: patch.phone ?? existing.phone,
          email: patch.email ?? existing.email,
          callMethod: patch.callMethod ?? existing.callMethod,
          meetUrl: patch.meetUrl ?? existing.meetUrl,
          note: patch.note ?? existing.note,
          isPrimary: patch.isPrimary ?? existing.isPrimary,
          verificationStatus: destinationChanged ? 'pending' : existing.verificationStatus,
          verificationToken: needsFreshToken
            ? generateVerificationToken()
            : existing.verificationToken,
          verifiedAt: destinationChanged ? null : existing.verifiedAt,
          verifiedBy: destinationChanged ? null : existing.verifiedBy,
        })
        .where(and(eq(supportContacts.id, id), eq(supportContacts.userId, userId)))
        .returning();
      return updated ? mapSupportContact(updated) : null;
    });
  } catch (error) {
    wrapDbError('updateSupportContactForUser failed', error);
  }
}

export async function resetSupportContactVerificationForUser(
  userId: number,
  id: string
): Promise<SupportContact | null> {
  try {
    const [updated] = await db
      .update(supportContacts)
      .set({
        verificationStatus: 'pending',
        verificationToken: generateVerificationToken(),
        verifiedAt: null,
        verifiedBy: null,
      })
      .where(and(eq(supportContacts.id, id), eq(supportContacts.userId, userId)))
      .returning();
    return updated ? mapSupportContact(updated) : null;
  } catch (error) {
    wrapDbError('resetSupportContactVerificationForUser failed', error);
  }
}

export interface PublicSosVerificationView {
  requesterName: string;
  contactName: string;
  relationship: string;
  callMethod: SupportCallMethod;
  verificationStatus: SosVerificationStatus;
  verifiedAt: string | null;
  verifiedBy: string | null;
  meetUrl: string;
}

export async function getPublicSosVerificationByToken(
  token: string
): Promise<PublicSosVerificationView | null> {
  const clean = token.trim();
  if (!/^[a-zA-Z0-9\-_]{16,128}$/.test(clean)) return null;
  try {
    const rows = await db
      .select({
        contactName: supportContacts.name,
        relationship: supportContacts.relationship,
        callMethod: supportContacts.callMethod,
        verificationStatus: supportContacts.verificationStatus,
        verifiedAt: supportContacts.verifiedAt,
        verifiedBy: supportContacts.verifiedBy,
        meetUrl: supportContacts.meetUrl,
        requesterName: profiles.displayName,
      })
      .from(supportContacts)
      .leftJoin(profiles, eq(profiles.userId, supportContacts.userId))
      .where(eq(supportContacts.verificationToken, clean))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return {
      requesterName: row.requesterName?.trim() || 'Someone on Stillwater',
      contactName: row.contactName,
      relationship: row.relationship,
      callMethod: normalizeCallMethod(row.callMethod),
      verificationStatus: normalizeVerificationStatus(row.verificationStatus),
      verifiedAt: row.verifiedAt ?? null,
      verifiedBy: row.verifiedBy ?? null,
      meetUrl: row.meetUrl,
    };
  } catch (error) {
    wrapDbError('getPublicSosVerificationByToken failed', error);
  }
}

export async function resolveSosVerificationByToken(
  token: string,
  input: {
    action: 'accept' | 'decline';
    verifierName: string;
    meetUrl: string;
  }
): Promise<PublicSosVerificationView | null> {
  const clean = token.trim();
  if (!/^[a-zA-Z0-9\-_]{16,128}$/.test(clean)) return null;
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(supportContacts)
        .where(eq(supportContacts.verificationToken, clean))
        .limit(1);
      if (!existing) return null;

      const now = new Date().toISOString();
      const nextStatus: SosVerificationStatus =
        input.action === 'accept' ? 'verified' : 'declined';
      const nextVerifier = input.verifierName.trim() || existing.name;
      const nextMeetUrl =
        input.action === 'accept' && input.meetUrl.trim().length > 0
          ? input.meetUrl.trim()
          : existing.meetUrl;

      const [updated] = await tx
        .update(supportContacts)
        .set({
          verificationStatus: nextStatus,
          verifiedAt: now,
          verifiedBy: nextVerifier,
          meetUrl: nextMeetUrl,
        })
        .where(eq(supportContacts.id, existing.id))
        .returning();

      const [profileRow] = await tx
        .select({ displayName: profiles.displayName })
        .from(profiles)
        .where(eq(profiles.userId, existing.userId))
        .limit(1);

      return {
        requesterName: profileRow?.displayName?.trim() || 'Someone on Stillwater',
        contactName: updated.name,
        relationship: updated.relationship,
        callMethod: normalizeCallMethod(updated.callMethod),
        verificationStatus: normalizeVerificationStatus(updated.verificationStatus),
        verifiedAt: updated.verifiedAt ?? null,
        verifiedBy: updated.verifiedBy ?? null,
        meetUrl: updated.meetUrl,
      };
    });
  } catch (error) {
    wrapDbError('resolveSosVerificationByToken failed', error);
  }
}

export async function getSupportContactForUser(
  userId: number,
  id: string
): Promise<SupportContact | null> {
  try {
    const [row] = await db
      .select()
      .from(supportContacts)
      .where(and(eq(supportContacts.id, id), eq(supportContacts.userId, userId)))
      .limit(1);
    return row ? mapSupportContact(row) : null;
  } catch (error) {
    wrapDbError('getSupportContactForUser failed', error);
  }
}

export async function deleteSupportContactForUser(
  userId: number,
  id: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(supportContacts)
      .where(and(eq(supportContacts.id, id), eq(supportContacts.userId, userId)))
      .returning({ id: supportContacts.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteSupportContactForUser failed', error);
  }
}

export async function createCopingStrategyForUser(
  userId: number,
  input: { title: string; detail: string }
): Promise<CopingStrategy> {
  try {
    const now = new Date().toISOString();
    const [row] = await db
      .insert(copingStrategies)
      .values({
        id: crypto.randomUUID(),
        userId,
        title: input.title,
        detail: input.detail,
        createdAt: now,
      })
      .returning();
    return mapCopingStrategy(row);
  } catch (error) {
    wrapDbError('createCopingStrategyForUser failed', error);
  }
}

export async function deleteCopingStrategyForUser(
  userId: number,
  id: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(copingStrategies)
      .where(and(eq(copingStrategies.id, id), eq(copingStrategies.userId, userId)))
      .returning({ id: copingStrategies.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteCopingStrategyForUser failed', error);
  }
}

function normalizeZoneType(value: string): SafetyZoneType {
  if (value === 'red' || value === 'yellow' || value === 'blue') return value;
  return 'blue';
}

function mapSafetyZone(row: typeof safetyZones.$inferSelect): SafetyZone {
  return {
    id: row.id,
    name: row.name,
    zoneType: normalizeZoneType(row.zoneType),
    lat: row.lat,
    lng: row.lng,
    radiusMeters: row.radiusMeters,
    triggerNote: row.triggerNote,
    avoidancePlan: row.avoidancePlan,
    createdAt: row.createdAt,
  };
}

export async function listSafetyZonesForUser(userId: number): Promise<SafetyZone[]> {
  try {
    const rows = await db
      .select()
      .from(safetyZones)
      .where(eq(safetyZones.userId, userId))
      .orderBy(asc(safetyZones.createdAt));
    return rows.map(mapSafetyZone);
  } catch (error) {
    wrapDbError('listSafetyZonesForUser failed', error);
  }
}

export async function createSafetyZoneForUser(
  userId: number,
  input: {
    name: string;
    zoneType: SafetyZoneType;
    lat: number;
    lng: number;
    radiusMeters: number;
    triggerNote: string;
    avoidancePlan: string;
  }
): Promise<SafetyZone> {
  try {
    const now = new Date().toISOString();
    const [row] = await db
      .insert(safetyZones)
      .values({
        id: crypto.randomUUID(),
        userId,
        name: input.name,
        zoneType: input.zoneType,
        lat: input.lat,
        lng: input.lng,
        radiusMeters: input.radiusMeters,
        triggerNote: input.triggerNote,
        avoidancePlan: input.avoidancePlan,
        createdAt: now,
      })
      .returning();
    return mapSafetyZone(row);
  } catch (error) {
    wrapDbError('createSafetyZoneForUser failed', error);
  }
}

export async function updateSafetyZoneForUser(
  userId: number,
  id: string,
  patch: Partial<{
    name: string;
    zoneType: SafetyZoneType;
    lat: number;
    lng: number;
    radiusMeters: number;
    triggerNote: string;
    avoidancePlan: string;
  }>
): Promise<SafetyZone | null> {
  try {
    const [current] = await db
      .select()
      .from(safetyZones)
      .where(and(eq(safetyZones.id, id), eq(safetyZones.userId, userId)));
    if (!current) return null;

    const [updated] = await db
      .update(safetyZones)
      .set({
        name: patch.name ?? current.name,
        zoneType: patch.zoneType ?? current.zoneType,
        lat: patch.lat ?? current.lat,
        lng: patch.lng ?? current.lng,
        radiusMeters: patch.radiusMeters ?? current.radiusMeters,
        triggerNote: patch.triggerNote ?? current.triggerNote,
        avoidancePlan: patch.avoidancePlan ?? current.avoidancePlan,
      })
      .where(and(eq(safetyZones.id, id), eq(safetyZones.userId, userId)))
      .returning();
    return mapSafetyZone(updated);
  } catch (error) {
    wrapDbError('updateSafetyZoneForUser failed', error);
  }
}

export async function deleteSafetyZoneForUser(
  userId: number,
  id: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(safetyZones)
      .where(and(eq(safetyZones.id, id), eq(safetyZones.userId, userId)))
      .returning({ id: safetyZones.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteSafetyZoneForUser failed', error);
  }
}

export async function getAiConfigPublicForUser(userId: number): Promise<AiConfigPublic> {
  try {
    const [row] = await db
      .select()
      .from(aiConfigs)
      .where(eq(aiConfigs.userId, userId));
    return mapAiConfigPublic(row);
  } catch (error) {
    wrapDbError('getAiConfigPublicForUser failed', error);
  }
}

export async function getAiConfigSecretForUser(
  userId: number
): Promise<AiConfigPublic & { apiKey: string | null }> {
  try {
    const [row] = await db
      .select()
      .from(aiConfigs)
      .where(eq(aiConfigs.userId, userId));
    const trimmed = row.apiKey && row.apiKey.trim().length > 0 ? row.apiKey.trim() : null;
    return {
      ...mapAiConfigPublic(row),
      apiKey: trimmed,
    };
  } catch (error) {
    wrapDbError('getAiConfigSecretForUser failed', error);
  }
}

export async function updateAiConfigForUser(
  userId: number,
  patch: AiConfigPatch
): Promise<AiConfigPublic> {
  try {
    const [current] = await db
      .select()
      .from(aiConfigs)
      .where(eq(aiConfigs.userId, userId));
    const now = new Date().toISOString();
    const [updated] = await db
      .update(aiConfigs)
      .set({
        apiKey:
          patch.apiKey !== undefined
            ? patch.apiKey && patch.apiKey.trim().length > 0
              ? patch.apiKey.trim()
              : null
            : current.apiKey,
        chatModel:
          patch.chatModel !== undefined
            ? normalizeModelId(patch.chatModel)
            : current.chatModel || DEFAULT_CHAT_MODEL,
        ttsModel:
          patch.ttsModel !== undefined
            ? normalizeModelId(patch.ttsModel)
            : current.ttsModel || DEFAULT_TTS_MODEL,
        ttsVoice:
          patch.ttsVoice !== undefined
            ? patch.ttsVoice.trim()
            : current.ttsVoice || DEFAULT_TTS_VOICE,
        autoPlayAudio:
          patch.autoPlayAudio !== undefined
            ? patch.autoPlayAudio
            : current.autoPlayAudio,
        availableChatModelsJson:
          patch.availableChatModels !== undefined
            ? JSON.stringify(patch.availableChatModels)
            : current.availableChatModelsJson,
        availableTtsModelsJson:
          patch.availableTtsModels !== undefined
            ? JSON.stringify(patch.availableTtsModels)
            : current.availableTtsModelsJson,
        modelsFetchedAt:
          patch.modelsFetchedAt !== undefined
            ? patch.modelsFetchedAt
            : current.modelsFetchedAt,
        updatedAt: now,
      })
      .where(eq(aiConfigs.userId, userId))
      .returning();
    return mapAiConfigPublic(updated);
  } catch (error) {
    wrapDbError('updateAiConfigForUser failed', error);
  }
}

export async function clearAiApiKeyForUser(userId: number): Promise<AiConfigPublic> {
  return updateAiConfigForUser(userId, {
    apiKey: null,
    availableChatModels: [],
    availableTtsModels: [],
    modelsFetchedAt: null,
  });
}

export async function listAiMessagesForUser(
  userId: number,
  limit = 100
): Promise<AiMessage[]> {
  try {
    const rows = await db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.userId, userId))
      .orderBy(desc(aiMessages.createdAt))
      .limit(limit);
    return rows.reverse().map(mapAiMessage);
  } catch (error) {
    wrapDbError('listAiMessagesForUser failed', error);
  }
}

export async function appendAiMessageForUser(
  userId: number,
  input: { role: 'user' | 'model'; content: string; stepContext?: number | null }
): Promise<AiMessage> {
  try {
    const now = new Date().toISOString();
    const [row] = await db
      .insert(aiMessages)
      .values({
        id: crypto.randomUUID(),
        userId,
        role: input.role,
        content: input.content,
        stepContext: input.stepContext ?? null,
        createdAt: now,
      })
      .returning();
    return mapAiMessage(row);
  } catch (error) {
    wrapDbError('appendAiMessageForUser failed', error);
  }
}

export async function clearAiMessagesForUser(userId: number): Promise<void> {
  try {
    await db.delete(aiMessages).where(eq(aiMessages.userId, userId));
  } catch (error) {
    wrapDbError('clearAiMessagesForUser failed', error);
  }
}

export async function rotateVaultForUser(
  userId: number,
  input: {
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
  },
  userEmail?: string
): Promise<AppState> {
  try {
    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx
        .update(vaultConfigs)
        .set({
          enabled: input.vault.enabled,
          salt: input.vault.salt,
          iterations: input.vault.iterations,
          verifierIv: input.vault.verifierIv,
          verifierCiphertext: input.vault.verifierCiphertext,
          updatedAt: now,
        })
        .where(eq(vaultConfigs.userId, userId));

      for (const item of input.steps) {
        await tx
          .update(stepProgress)
          .set({
            reflectionEnvelope: item.reflectionEnvelope
              ? JSON.stringify(item.reflectionEnvelope)
              : null,
            updatedAt: now,
          })
          .where(
            and(
              eq(stepProgress.userId, userId),
              eq(stepProgress.stepNumber, item.stepNumber)
            )
          );
      }

      for (const item of input.checkins) {
        await tx
          .update(dailyCheckins)
          .set({ envelope: JSON.stringify(item.envelope) })
          .where(
            and(eq(dailyCheckins.id, item.id), eq(dailyCheckins.userId, userId))
          );
      }

      if (input.reflections?.length) {
        for (const item of input.reflections) {
          await tx
            .update(dailyReflections)
            .set({ envelope: JSON.stringify(item.envelope) })
            .where(
              and(
                eq(dailyReflections.id, item.id),
                eq(dailyReflections.userId, userId)
              )
            );
        }
      }
    });
    return await getAppStateForUser(userId, userEmail);
  } catch (error) {
    wrapDbError('rotateVaultForUser failed', error);
  }
}

export async function buildExportPayloadForUser(
  userId: number
): Promise<BackupPayload> {
  const state = await getAppStateForUser(userId);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: state.profile,
    vault: state.vault,
    progress: state.progress,
    checkins: state.checkins,
    reflections: state.reflections,
    rituals: state.rituals,
    supportContacts: state.supportContacts,
    copingStrategies: state.copingStrategies,
  };
}

export async function importBackupForUser(
  userId: number,
  payload: Omit<BackupPayload, 'vault'> & {
    vault: Omit<VaultConfig, 'updatedAt'> & { updatedAt?: string };
  },
  userEmail?: string
): Promise<AppState> {
  try {
    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx
        .update(profiles)
        .set({
          displayName: payload.profile.displayName,
          sobrietyStartDate: payload.profile.sobrietyStartDate,
          framing: payload.profile.framing,
          theme: payload.profile.theme,
          onboardingCompleted: payload.profile.onboardingCompleted,
          disclaimerAcknowledgedAt: payload.profile.disclaimerAcknowledgedAt,
          updatedAt: now,
        })
        .where(eq(profiles.userId, userId));

      await tx
        .update(vaultConfigs)
        .set({
          enabled: payload.vault.enabled,
          salt: payload.vault.salt,
          iterations: payload.vault.iterations,
          verifierIv: payload.vault.verifierIv,
          verifierCiphertext: payload.vault.verifierCiphertext,
          updatedAt: now,
        })
        .where(eq(vaultConfigs.userId, userId));

      await tx
        .update(stepProgress)
        .set({
          completed: false,
          completedAt: null,
          actionCompleted: false,
          reflectionEnvelope: null,
          readinessScore: null,
          readinessLabel: null,
          readinessConfidence: null,
          actionGrounded: null,
          safetyElevated: false,
          safetyScore: null,
          readinessCheckedAt: null,
          updatedAt: now,
        })
        .where(eq(stepProgress.userId, userId));

      for (const p of payload.progress) {
        await tx
          .update(stepProgress)
          .set({
            completed: p.completed,
            completedAt: p.completedAt,
            actionCompleted: p.actionCompleted,
            reflectionEnvelope: p.reflectionEnvelope
              ? JSON.stringify(p.reflectionEnvelope)
              : null,
            readinessScore: p.readinessScore ?? null,
            readinessLabel: p.readinessLabel ?? null,
            readinessConfidence: p.readinessConfidence ?? null,
            actionGrounded: p.actionGrounded ?? null,
            safetyElevated: p.safetyElevated ?? false,
            safetyScore: p.safetyScore ?? null,
            readinessCheckedAt: p.readinessCheckedAt ?? null,
            updatedAt: p.updatedAt || now,
          })
          .where(
            and(
              eq(stepProgress.userId, userId),
              eq(stepProgress.stepNumber, p.stepNumber)
            )
          );
      }

      await tx.delete(dailyCheckins).where(eq(dailyCheckins.userId, userId));
      for (const c of payload.checkins) {
        await tx
          .insert(dailyCheckins)
          .values({
            id: `${userId}-${c.id}`,
            userId,
            checkinDate: c.checkinDate,
            envelope: JSON.stringify(c.envelope),
            createdAt: c.createdAt,
          })
          .onConflictDoNothing({ target: dailyCheckins.id });
      }

      await tx
        .delete(dailyReflections)
        .where(eq(dailyReflections.userId, userId));
      if (payload.reflections?.length) {
        for (const r of payload.reflections) {
          await tx
            .insert(dailyReflections)
            .values({
              id: `${userId}-${r.id}`,
              userId,
              reflectionDate: r.reflectionDate,
              quoteId: r.quoteId,
              envelope: JSON.stringify(r.envelope),
              createdAt: r.createdAt,
            })
            .onConflictDoNothing({ target: dailyReflections.id });
        }
      }

      await tx.delete(dailyRituals).where(eq(dailyRituals.userId, userId));
      if (payload.rituals?.length) {
        for (const rt of payload.rituals) {
          await tx
            .insert(dailyRituals)
            .values({
              id: crypto.randomUUID(),
              userId,
              ritualDate: rt.ritualDate,
              ritualKey: rt.ritualKey,
              completed: rt.completed,
              completedAt: rt.completedAt,
            })
            .onConflictDoNothing({
              target: [
                dailyRituals.userId,
                dailyRituals.ritualDate,
                dailyRituals.ritualKey,
              ],
            });
        }
      }

      await tx.delete(supportContacts).where(eq(supportContacts.userId, userId));
      if (payload.supportContacts?.length) {
        for (const sc of payload.supportContacts) {
          await tx
            .insert(supportContacts)
            .values({
              id: crypto.randomUUID(),
              userId,
              name: sc.name,
              relationship: sc.relationship,
              phone: sc.phone,
              email: sc.email ?? '',
              callMethod: normalizeCallMethod(sc.callMethod),
              meetUrl: sc.meetUrl ?? '',
              note: sc.note,
              isPrimary: sc.isPrimary,
              verificationStatus: normalizeVerificationStatus(sc.verificationStatus),
              verificationToken: sc.verificationToken || generateVerificationToken(),
              verifiedAt: sc.verifiedAt ?? null,
              verifiedBy: sc.verifiedBy ?? null,
              createdAt: sc.createdAt || now,
            });
        }
      }

      await tx.delete(copingStrategies).where(eq(copingStrategies.userId, userId));
      if (payload.copingStrategies?.length) {
        for (const cs of payload.copingStrategies) {
          await tx
            .insert(copingStrategies)
            .values({
              id: crypto.randomUUID(),
              userId,
              title: cs.title,
              detail: cs.detail,
              createdAt: cs.createdAt || now,
            });
        }
      }
    });
    return await getAppStateForUser(userId, userEmail);
  } catch (error) {
    wrapDbError('importBackupForUser failed', error);
  }
}

export async function resetAllUserDataForUser(
  userId: number,
  userEmail?: string
): Promise<AppState> {
  try {
    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx
        .update(profiles)
        .set({
          displayName: '',
          sobrietyStartDate: null,
          framing: 'traditional',
          theme: 'light',
          onboardingCompleted: false,
          disclaimerAcknowledgedAt: null,
          updatedAt: now,
        })
        .where(eq(profiles.userId, userId));

      await tx
        .update(vaultConfigs)
        .set({
          enabled: false,
          salt: null,
          iterations: null,
          verifierIv: null,
          verifierCiphertext: null,
          updatedAt: now,
        })
        .where(eq(vaultConfigs.userId, userId));

      await tx
        .update(stepProgress)
        .set({
          completed: false,
          completedAt: null,
          actionCompleted: false,
          reflectionEnvelope: null,
          readinessScore: null,
          readinessLabel: null,
          readinessConfidence: null,
          actionGrounded: null,
          safetyElevated: false,
          safetyScore: null,
          readinessCheckedAt: null,
          updatedAt: now,
        })
        .where(eq(stepProgress.userId, userId));

      await tx.delete(dailyCheckins).where(eq(dailyCheckins.userId, userId));
      await tx.delete(dailyReflections).where(eq(dailyReflections.userId, userId));
      await tx.delete(dailyRituals).where(eq(dailyRituals.userId, userId));
      await tx.delete(supportContacts).where(eq(supportContacts.userId, userId));
      await tx.delete(copingStrategies).where(eq(copingStrategies.userId, userId));
      await tx.delete(safetyZones).where(eq(safetyZones.userId, userId));
      await tx.delete(aiMessages).where(eq(aiMessages.userId, userId));

      await tx
        .update(aiConfigs)
        .set({
          apiKey: null,
          chatModel: DEFAULT_CHAT_MODEL,
          ttsModel: DEFAULT_TTS_MODEL,
          ttsVoice: DEFAULT_TTS_VOICE,
          autoPlayAudio: false,
          availableChatModelsJson: '[]',
          availableTtsModelsJson: '[]',
          modelsFetchedAt: null,
          updatedAt: now,
        })
        .where(eq(aiConfigs.userId, userId));
    });
    return await getAppStateForUser(userId, userEmail);
  } catch (error) {
    wrapDbError('resetAllUserDataForUser failed', error);
  }
}
