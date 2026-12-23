import { z } from 'zod';

export const framingSchema = z.enum(['traditional', 'secular']);
export const themeSchema = z.enum(['light', 'dark']);
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');

export const encryptedEnvelopeSchema = z.object({
  encrypted: z.literal(true),
  v: z.literal(1),
  iv: z.string().min(8).max(128),
  ciphertext: z.string().min(4).max(200_000),
});

export const stepReflectionDataSchema = z.object({
  answers: z.record(z.string().max(64), z.string().max(10_000)),
  actionNote: z.string().max(10_000),
  notes: z.string().max(20_000),
});

export const stepEnvelopeSchema = z.union([
  z.object({ encrypted: z.literal(false), data: stepReflectionDataSchema }),
  encryptedEnvelopeSchema,
]);

export const checkinDataSchema = z.object({
  mood: z.number().int().min(1).max(5),
  urgeLevel: z.number().int().min(0).max(5),
  gratitude: z.string().max(4_000),
  focus: z.string().max(4_000),
  intention: z.string().max(4_000),
});

export const checkinEnvelopeSchema = z.union([
  z.object({ encrypted: z.literal(false), data: checkinDataSchema }),
  encryptedEnvelopeSchema,
]);

export const vaultInputSchema = z.object({
  enabled: z.boolean(),
  salt: z.string().min(8).max(128).nullable(),
  iterations: z.number().int().min(100_000).max(2_000_000).nullable(),
  verifierIv: z.string().min(8).max(128).nullable(),
  verifierCiphertext: z.string().min(8).max(1024).nullable(),
});

export const aiModelOptionSchema = z.object({
  id: z.string().trim().min(1).max(160),
  displayName: z.string().trim().min(1).max(200),
  description: z.string().max(1000).default(''),
});

export const aiConfigPatchSchema = z.object({
  apiKey: z.string().trim().max(512).nullable().optional(),
  chatModel: z.string().trim().min(1).max(160).optional(),
  ttsModel: z.string().trim().min(1).max(160).optional(),
  ttsVoice: z.string().trim().min(1).max(64).optional(),
  autoPlayAudio: z.boolean().optional(),
  availableChatModels: z.array(aiModelOptionSchema).max(200).optional(),
  availableTtsModels: z.array(aiModelOptionSchema).max(200).optional(),
  modelsFetchedAt: z.string().max(64).nullable().optional(),
});

export const aiModelsDiscoverSchema = z.object({
  apiKey: z.string().trim().min(1).max(512).optional(),
});

export const aiContextSnapshotSchema = z.object({
  stepReflections: z
    .array(
      z.object({
        stepNumber: z.number().int().min(1).max(12),
        answers: z.record(z.string().max(64), z.string().max(10_000)),
        actionNote: z.string().max(10_000),
        notes: z.string().max(20_000),
      })
    )
    .max(12),
  checkins: z
    .array(
      z.object({
        checkinDate: isoDateSchema,
        mood: z.number().int().min(1).max(5),
        urgeLevel: z.number().int().min(0).max(5),
        gratitude: z.string().max(4_000),
        focus: z.string().max(4_000),
        intention: z.string().max(4_000),
      })
    )
    .max(30),
  vaultLocked: z.boolean().optional(),
});

export const aiChatSchema = z.object({
  message: z.string().trim().min(1).max(6_000),
  stepContext: z.number().int().min(1).max(12).nullable().optional(),
  context: aiContextSnapshotSchema.optional(),
});

export const aiTtsSchema = z.object({
  text: z.string().trim().min(1).max(4_000),
  voice: z.string().trim().min(1).max(64).optional(),
  model: z.string().trim().min(1).max(160).optional(),
});

export const aiTranscribeSchema = z.object({
  audioBase64: z.string().min(16).max(8_000_000),
  mimeType: z.string().trim().min(3).max(100),
});

export const onboardingSchema = z.object({
  displayName: z.string().trim().max(80).default(''),
  sobrietyStartDate: isoDateSchema.nullable().optional(),
  framing: framingSchema.default('traditional'),
  theme: themeSchema.default('light'),
  disclaimerAccepted: z.literal(true),
  vault: vaultInputSchema.optional(),
  ai: aiConfigPatchSchema.optional(),
});

export const profilePatchSchema = z.object({
  displayName: z.string().trim().max(80).optional(),
  sobrietyStartDate: isoDateSchema.nullable().optional(),
  framing: framingSchema.optional(),
  theme: themeSchema.optional(),
});

export const stepPatchSchema = z.object({
  completed: z.boolean().optional(),
  actionCompleted: z.boolean().optional(),
  reflectionEnvelope: stepEnvelopeSchema.nullable().optional(),
  selfOverride: z.boolean().optional(),
});

export const checkinSignalSchema = z.object({
  mood: z.number().int().min(1).max(5),
  urgeLevel: z.number().int().min(0).max(5),
});

export const checkinCreateSchema = z.object({
  checkinDate: isoDateSchema,
  envelope: checkinEnvelopeSchema,
  signal: checkinSignalSchema.optional(),
});

export const vaultRotateSchema = z.object({
  vault: vaultInputSchema,
  steps: z.array(
    z.object({
      stepNumber: z.number().int().min(1).max(12),
      reflectionEnvelope: stepEnvelopeSchema.nullable(),
    })
  ),
  checkins: z.array(
    z.object({
      id: z.string().min(1).max(128),
      envelope: checkinEnvelopeSchema,
    })
  ),
});

export const backupSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  profile: z.object({
    displayName: z.string().max(80),
    sobrietyStartDate: isoDateSchema.nullable(),
    framing: framingSchema,
    theme: themeSchema,
    onboardingCompleted: z.boolean(),
    disclaimerAcknowledgedAt: z.string().nullable(),
    updatedAt: z.string(),
  }),
  vault: vaultInputSchema.extend({
    updatedAt: z.string().optional(),
  }),
  progress: z.array(
    z.object({
      stepNumber: z.number().int().min(1).max(12),
      completed: z.boolean(),
      completedAt: z.string().nullable(),
      actionCompleted: z.boolean(),
      reflectionEnvelope: stepEnvelopeSchema.nullable(),
      updatedAt: z.string(),
    })
  ),
  checkins: z.array(
    z.object({
      id: z.string().min(1).max(128),
      checkinDate: isoDateSchema,
      envelope: checkinEnvelopeSchema,
      createdAt: z.string(),
    })
  ),
});

/* Phase 1 schemas */

export const sharePolicySchema = z.object({
  statusOnly: z.boolean().default(true),
  weeklySummary: z.boolean().default(false),
  stepReviews: z.boolean().default(false),
  riskAlerts: z.boolean().default(false),
});

export const groupKindSchema = z.enum(['twelve_step', 'therapy', 'online', 'fellowship']);
export const contactRoleSchema = z.enum(['therapist', 'sponsor', 'peer', 'sos']);
export const messagingChannelSchema = z.enum(['telegram', 'email']);
export const outreachKindSchema = z.enum(['call', 'message', 'session', 'service']);

export const groupCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: groupKindSchema.default('twelve_step'),
  scheduleNote: z.string().trim().max(300).default(''),
  telegramChatId: z.string().trim().max(64).nullable().optional(),
});

export const groupPatchSchema = groupCreateSchema.partial();

export const contactCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  role: contactRoleSchema,
  channel: messagingChannelSchema,
  email: z.string().trim().email().max(160).nullable().optional(),
  telegramChatId: z.string().trim().max(64).nullable().optional(),
  sharePolicy: sharePolicySchema.optional(),
  active: z.boolean().optional(),
});

export const contactPatchSchema = contactCreateSchema.partial();

export const meetingCreateSchema = z.object({
  groupId: z.string().trim().max(128).nullable().optional(),
  meetingDate: isoDateSchema,
  meetingType: z.string().trim().min(1).max(80).default('12-Step meeting'),
  note: z.string().trim().max(1000).default(''),
});

export const outreachCreateSchema = z.object({
  contactId: z.string().trim().max(128).nullable().optional(),
  logDate: isoDateSchema,
  kind: outreachKindSchema,
  note: z.string().trim().max(1000).default(''),
});

export const aiAnalyzeSchema = z.object({
  analysisType: z.enum(['pulse', 'weekly', 'step_readiness', 'risk']),
  stepNumber: z.number().int().min(1).max(12).optional(),
  reflection: stepReflectionDataSchema.optional(),
  sendToContacts: z.boolean().optional(),
  context: aiContextSnapshotSchema.optional(),
});

export const stepSubmitSchema = z.object({
  reflection: stepReflectionDataSchema.optional(),
  reviewerContactId: z.string().trim().max(128).nullable().optional(),
  bypassScoreCheck: z.boolean().optional(),
  selfOverride: z.boolean().optional(),
});

export const reviewDecisionSchema = z.object({
  decision: z.enum(['approved', 'needs_work']),
  note: z.string().trim().max(2000).default(''),
});

export const messagingConfigPatchSchema = z.object({
  telegramBotToken: z.string().trim().max(256).nullable().optional(),
  telegramEnabled: z.boolean().optional(),
  smtpHost: z.string().trim().max(200).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().max(200).optional(),
  smtpPass: z.string().trim().max(256).nullable().optional(),
  smtpFrom: z.string().trim().max(200).optional(),
  emailEnabled: z.boolean().optional(),
  verificationEnabled: z.boolean().optional(),
  minScoreForSubmit: z.number().int().min(0).max(100).optional(),
  graceMinutes: z.number().int().min(0).max(1440).optional(),
  riskAlertsEnabled: z.boolean().optional(),
  riskUrgeThreshold: z.number().int().min(1).max(5).optional(),
  riskUrgeConsecutiveDays: z.number().int().min(1).max(7).optional(),
  silenceAlertDays: z.number().int().min(1).max(14).optional(),
  weeklyDigestDay: z.number().int().min(0).max(6).optional(),
  weeklyDigestEnabled: z.boolean().optional(),
});

export const messagingTestSchema = z.object({
  channel: messagingChannelSchema,
  contactId: z.string().trim().max(128).optional(),
  telegramChatId: z.string().trim().max(64).optional(),
  email: z.string().trim().email().max(160).optional(),
});
