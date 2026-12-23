export type Framing = 'traditional' | 'secular';
export type ThemeMode = 'light' | 'dark';
export type StepArc = 'foundation' | 'renewal' | 'practice';

export interface StepQuestion {
  id: string;
  traditional: string;
  secular: string;
  placeholder: string;
}

export interface RecoveryStep {
  stepNumber: number;
  arc: StepArc;
  principle: string;
  titleTraditional: string;
  titleSecular: string;
  summaryTraditional: string;
  summarySecular: string;
  questions: StepQuestion[];
  actionTraditional: string;
  actionSecular: string;
  milestoneLabel: string;
}

export interface Profile {
  displayName: string;
  sobrietyStartDate: string | null;
  framing: Framing;
  theme: ThemeMode;
  onboardingCompleted: boolean;
  disclaimerAcknowledgedAt: string | null;
  updatedAt: string;
}

export interface VaultConfig {
  enabled: boolean;
  salt: string | null;
  iterations: number | null;
  verifierIv: string | null;
  verifierCiphertext: string | null;
  updatedAt: string;
}

export interface PlainEnvelope<T> {
  encrypted: false;
  data: T;
}

export interface EncryptedEnvelope {
  encrypted: true;
  v: 1;
  iv: string;
  ciphertext: string;
}

export type StoredEnvelope<T> = PlainEnvelope<T> | EncryptedEnvelope;

export interface StepReflectionData {
  answers: Record<string, string>;
  actionNote: string;
  notes: string;
}

export interface StepProgress {
  stepNumber: number;
  completed: boolean;
  completedAt: string | null;
  actionCompleted: boolean;
  reflectionEnvelope: StoredEnvelope<StepReflectionData> | null;
  readinessScore: number | null;
  readinessLabel: string | null;
  readinessConfidence: number | null;
  actionGrounded: boolean | null;
  safetyElevated: boolean;
  safetyScore: number | null;
  readinessCheckedAt: string | null;
  updatedAt: string;
}

export interface CheckinData {
  mood: number;
  urgeLevel: number;
  gratitude: string;
  focus: string;
  intention: string;
}

export interface DailyCheckin {
  id: string;
  checkinDate: string;
  envelope: StoredEnvelope<CheckinData>;
  createdAt: string;
}

export type QuoteCategory = 'stoic' | 'recovery';

export interface DailyReflectionData {
  quoteText: string;
  quoteAuthor: string;
  quoteCategory: QuoteCategory;
  prompt: string;
  response: string;
  morningIntention: string;
}

export interface DailyReflection {
  id: string;
  reflectionDate: string;
  quoteId: string;
  envelope: StoredEnvelope<DailyReflectionData>;
  createdAt: string;
}

export interface DailyRitualLog {
  id: string;
  ritualDate: string;
  ritualKey: string;
  completed: boolean;
  completedAt: string;
}

export type SupportCallMethod = 'google_meet' | 'google_voice' | 'phone';
export type SosVerificationStatus = 'pending' | 'verified' | 'declined';

export interface SupportContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  callMethod: SupportCallMethod;
  meetUrl: string;
  note: string;
  isPrimary: boolean;
  verificationStatus: SosVerificationStatus;
  verificationToken: string;
  verifiedAt: string | null;
  verifiedBy: string | null;
  createdAt: string;
}

export interface CopingStrategy {
  id: string;
  title: string;
  detail: string;
  createdAt: string;
}

export type SafetyZoneType = 'blue' | 'yellow' | 'red';

export interface SafetyZone {
  id: string;
  name: string;
  zoneType: SafetyZoneType;
  lat: number;
  lng: number;
  radiusMeters: number;
  triggerNote: string;
  avoidancePlan: string;
  createdAt: string;
}

export interface AiModelOption {
  id: string;
  displayName: string;
  description: string;
}

export interface AiConfigPublic {
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  chatModel: string;
  ttsModel: string;
  ttsVoice: string;
  autoPlayAudio: boolean;
  availableChatModels: AiModelOption[];
  availableTtsModels: AiModelOption[];
  modelsFetchedAt: string | null;
  updatedAt: string;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  stepContext: number | null;
  createdAt: string;
}

export interface AiContextSnapshot {
  stepReflections: Array<{
    stepNumber: number;
    answers: Record<string, string>;
    actionNote: string;
    notes: string;
  }>;
  checkins: Array<{
    checkinDate: string;
    mood: number;
    urgeLevel: number;
    gratitude: string;
    focus: string;
    intention: string;
  }>;
  vaultLocked?: boolean;
}

export interface AppState {
  profile: Profile;
  vault: VaultConfig;
  aiConfig: AiConfigPublic;
  steps: RecoveryStep[];
  progress: StepProgress[];
  checkins: DailyCheckin[];
  reflections: DailyReflection[];
  rituals: DailyRitualLog[];
  supportContacts: SupportContact[];
  copingStrategies: CopingStrategy[];
  userEmail?: string;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  profile: Profile;
  vault: VaultConfig;
  progress: StepProgress[];
  checkins: DailyCheckin[];
  reflections?: DailyReflection[];
  rituals?: DailyRitualLog[];
  supportContacts?: SupportContact[];
  copingStrategies?: CopingStrategy[];
}

export type StepAccessStatus = 'completed' | 'current' | 'preview';
