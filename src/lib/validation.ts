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

export const quoteCategorySchema = z.enum(['stoic', 'recovery']);

export const dailyReflectionDataSchema = z.object({
  quoteText: z.string().min(1).max(2_000),
  quoteAuthor: z.string().min(1).max(200),
  quoteCategory: quoteCategorySchema,
  prompt: z.string().max(1_000),
  response: z.string().max(12_000),
  morningIntention: z.string().max(2_000),
});

export const dailyReflectionEnvelopeSchema = z.union([
  z.object({ encrypted: z.literal(false), data: dailyReflectionDataSchema }),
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

export const dailyReflectionCreateSchema = z.object({
  reflectionDate: isoDateSchema,
  quoteId: z.string().trim().min(1).max(80),
  envelope: dailyReflectionEnvelopeSchema,
});

export const dailyReflectionUpdateSchema = z.object({
  envelope: dailyReflectionEnvelopeSchema,
});

export const ritualToggleSchema = z.object({
  ritualDate: isoDateSchema,
  ritualKey: z.enum([
    'morning_stillness',
    'daily_reflection',
    'daily_checkin',
    'recovery_reading',
    'connection',
    'evening_gratitude',
  ]),
  completed: z.boolean(),
});

export const stepReadinessRequestSchema = z.object({
  reflection: stepReflectionDataSchema,
  actionCompleted: z.boolean().optional(),
});

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(32)
  .refine((v) => v === '' || /^[+()0-9\s.\-*#]{3,32}$/.test(v), {
    message: 'Enter a valid phone number.',
  });

const optionalEmailSchema = z
  .string()
  .trim()
  .max(160)
  .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: 'Enter a valid email address.',
  });

const optionalMeetUrlSchema = z
  .string()
  .trim()
  .max(240)
  .refine(
    (v) =>
      v === '' ||
      /^https:\/\/meet\.google\.com\/[a-zA-Z0-9\-_/?=&]+$/.test(v),
    {
      message: 'Enter a valid https://meet.google.com/... link.',
    }
  );

export const supportCallMethodSchema = z.enum(['google_meet', 'google_voice', 'phone']);

export const supportContactCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    relationship: z.string().trim().max(60).default(''),
    phone: optionalPhoneSchema.default(''),
    email: optionalEmailSchema.default(''),
    callMethod: supportCallMethodSchema.default('google_meet'),
    meetUrl: optionalMeetUrlSchema.default(''),
    note: z.string().trim().max(160).default(''),
    isPrimary: z.boolean().default(false),
  })
  .refine(
    (data) =>
      data.phone.length >= 3 ||
      data.email.length >= 3 ||
      data.meetUrl.length > 0 ||
      data.callMethod === 'google_meet',
    {
      message: 'Add a Google email, Meet link, or phone number.',
    }
  );

export const supportContactPatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  relationship: z.string().trim().max(60).optional(),
  phone: optionalPhoneSchema.optional(),
  email: optionalEmailSchema.optional(),
  callMethod: supportCallMethodSchema.optional(),
  meetUrl: optionalMeetUrlSchema.optional(),
  note: z.string().trim().max(160).optional(),
  isPrimary: z.boolean().optional(),
});

export const sosVerifyDecisionSchema = z.object({
  action: z.enum(['accept', 'decline']),
  verifierName: z.string().trim().max(80).default(''),
  meetUrl: optionalMeetUrlSchema.default(''),
});

export const sosSendEmailSchema = z.object({
  contactId: z.string().trim().min(1).max(128),
  mode: z.enum(['sos_alert', 'verification']),
  note: z.string().trim().max(400).optional(),
  origin: z.string().trim().max(240).optional(),
});

export const copingStrategyCreateSchema = z.object({
  title: z.string().trim().min(1).max(120),
  detail: z.string().trim().max(300).default(''),
});

export const safetyZoneTypeSchema = z.enum(['blue', 'yellow', 'red']);

export const safetyZoneCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  zoneType: safetyZoneTypeSchema,
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  radiusMeters: z.number().int().min(50).max(5000).default(250),
  triggerNote: z.string().trim().max(300).default(''),
  avoidancePlan: z.string().trim().max(400).default(''),
});

export const safetyZonePatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  zoneType: safetyZoneTypeSchema.optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  radiusMeters: z.number().int().min(50).max(5000).optional(),
  triggerNote: z.string().trim().max(300).optional(),
  avoidancePlan: z.string().trim().max(400).optional(),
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
  reflections: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        envelope: dailyReflectionEnvelopeSchema,
      })
    )
    .optional(),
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
      readinessScore: z.number().nullable().default(null),
      readinessLabel: z.string().nullable().default(null),
      readinessConfidence: z.number().nullable().default(null),
      actionGrounded: z.boolean().nullable().default(null),
      safetyElevated: z.boolean().default(false),
      safetyScore: z.number().nullable().default(null),
      readinessCheckedAt: z.string().nullable().default(null),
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
  reflections: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        reflectionDate: isoDateSchema,
        quoteId: z.string().min(1).max(80),
        envelope: dailyReflectionEnvelopeSchema,
        createdAt: z.string(),
      })
    )
    .optional(),
  rituals: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        ritualDate: isoDateSchema,
        ritualKey: z.string().min(1).max(64),
        completed: z.boolean(),
        completedAt: z.string(),
      })
    )
    .optional(),
  supportContacts: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        name: z.string().trim().min(1).max(80),
        relationship: z.string().trim().max(60).default(''),
        phone: z.string().trim().max(32).default(''),
        email: z.string().trim().max(160).default(''),
        callMethod: supportCallMethodSchema.default('google_meet'),
        meetUrl: z.string().trim().max(240).default(''),
        note: z.string().trim().max(160).default(''),
        isPrimary: z.boolean().default(false),
        verificationStatus: z.enum(['pending', 'verified', 'declined']).default('pending'),
        verificationToken: z.string().trim().max(128).default(''),
        verifiedAt: z.string().nullable().default(null),
        verifiedBy: z.string().nullable().default(null),
        createdAt: z.string(),
      })
    )
    .optional(),
  copingStrategies: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        title: z.string().trim().min(1).max(120),
        detail: z.string().trim().max(300).default(''),
        createdAt: z.string(),
      })
    )
    .optional(),
});
