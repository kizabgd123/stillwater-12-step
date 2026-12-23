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
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  profile: Profile;
  vault: VaultConfig;
  progress: StepProgress[];
  checkins: DailyCheckin[];
}

export type StepAccessStatus = 'completed' | 'current' | 'preview';
