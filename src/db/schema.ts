import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const steps = pgTable('steps', {
  stepNumber: integer('step_number').primaryKey(),
  arc: text('arc').notNull(),
  principle: text('principle').notNull(),
  titleTraditional: text('title_traditional').notNull(),
  titleSecular: text('title_secular').notNull(),
  summaryTraditional: text('summary_traditional').notNull(),
  summarySecular: text('summary_secular').notNull(),
  questionsJson: text('questions_json').notNull(),
  actionTraditional: text('action_traditional').notNull(),
  actionSecular: text('action_secular').notNull(),
  milestoneLabel: text('milestone_label').notNull(),
});

export const profiles = pgTable('profiles', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  displayName: text('display_name').notNull().default(''),
  sobrietyStartDate: text('sobriety_start_date'),
  framing: text('framing').notNull().default('traditional'),
  theme: text('theme').notNull().default('light'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  disclaimerAcknowledgedAt: text('disclaimer_acknowledged_at'),
  updatedAt: text('updated_at').notNull(),
});

export const vaultConfigs = pgTable('vault_configs', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  salt: text('salt'),
  iterations: integer('iterations'),
  verifierIv: text('verifier_iv'),
  verifierCiphertext: text('verifier_ciphertext'),
  updatedAt: text('updated_at').notNull(),
});

export const stepProgress = pgTable(
  'step_progress',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    stepNumber: integer('step_number')
      .notNull()
      .references(() => steps.stepNumber),
    completed: boolean('completed').notNull().default(false),
    completedAt: text('completed_at'),
    actionCompleted: boolean('action_completed').notNull().default(false),
    reflectionEnvelope: text('reflection_envelope'),
    readinessScore: real('readiness_score'),
    readinessLabel: text('readiness_label'),
    readinessConfidence: real('readiness_confidence'),
    actionGrounded: boolean('action_grounded'),
    safetyElevated: boolean('safety_elevated').notNull().default(false),
    safetyScore: real('safety_score'),
    readinessCheckedAt: text('readiness_checked_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('step_progress_user_step_idx').on(table.userId, table.stepNumber),
  ]
);

export const dailyCheckins = pgTable(
  'daily_checkins',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    checkinDate: text('checkin_date').notNull(),
    envelope: text('envelope').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('daily_checkins_user_date_idx').on(
      table.userId,
      table.checkinDate,
      table.createdAt
    ),
  ]
);

export const dailyReflections = pgTable(
  'daily_reflections',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reflectionDate: text('reflection_date').notNull(),
    quoteId: text('quote_id').notNull(),
    envelope: text('envelope').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('daily_reflections_user_date_idx').on(
      table.userId,
      table.reflectionDate,
      table.createdAt
    ),
  ]
);

export const dailyRituals = pgTable(
  'daily_rituals',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ritualDate: text('ritual_date').notNull(),
    ritualKey: text('ritual_key').notNull(),
    completed: boolean('completed').notNull().default(true),
    completedAt: text('completed_at').notNull(),
  },
  (table) => [
    uniqueIndex('daily_rituals_user_date_key_idx').on(
      table.userId,
      table.ritualDate,
      table.ritualKey
    ),
    index('daily_rituals_user_date_idx').on(table.userId, table.ritualDate),
  ]
);

export const aiConfigs = pgTable('ai_configs', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  apiKey: text('api_key'),
  chatModel: text('chat_model').notNull().default('gemini-2.5-flash'),
  ttsModel: text('tts_model').notNull().default('gemini-2.5-flash-preview-tts'),
  ttsVoice: text('tts_voice').notNull().default('Kore'),
  autoPlayAudio: boolean('auto_play_audio').notNull().default(false),
  availableChatModelsJson: text('available_chat_models_json').notNull().default('[]'),
  availableTtsModelsJson: text('available_tts_models_json').notNull().default('[]'),
  modelsFetchedAt: text('models_fetched_at'),
  updatedAt: text('updated_at').notNull(),
});

export const aiMessages = pgTable(
  'ai_messages',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    content: text('content').notNull(),
    stepContext: integer('step_context'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('ai_messages_user_created_idx').on(table.userId, table.createdAt),
  ]
);

export const migrationMeta = pgTable('migration_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  migratedByUserId: integer('migrated_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportContacts = pgTable(
  'support_contacts',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    relationship: text('relationship').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    callMethod: text('call_method').notNull().default('google_meet'),
    meetUrl: text('meet_url').notNull().default(''),
    note: text('note').notNull().default(''),
    isPrimary: boolean('is_primary').notNull().default(false),
    verificationStatus: text('verification_status').notNull().default('pending'),
    verificationToken: text('verification_token').notNull().default(''),
    verifiedAt: text('verified_at'),
    verifiedBy: text('verified_by'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('support_contacts_user_idx').on(table.userId, table.createdAt),
    index('support_contacts_token_idx').on(table.verificationToken),
  ]
);

export const copingStrategies = pgTable(
  'coping_strategies',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    detail: text('detail').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('coping_strategies_user_idx').on(table.userId, table.createdAt),
  ]
);

export const safetyZones = pgTable(
  'safety_zones',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    zoneType: text('zone_type').notNull().default('blue'),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    radiusMeters: integer('radius_meters').notNull().default(250),
    triggerNote: text('trigger_note').notNull().default(''),
    avoidancePlan: text('avoidance_plan').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('safety_zones_user_idx').on(table.userId, table.createdAt),
  ]
);

