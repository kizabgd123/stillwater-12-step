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
});

export const checkinCreateSchema = z.object({
  checkinDate: isoDateSchema,
  envelope: checkinEnvelopeSchema,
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
