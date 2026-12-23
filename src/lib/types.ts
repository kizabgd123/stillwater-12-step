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

/* Phase 1: Multi-user-ready circle, dual-gate reviews, scoring, AI coordinator, messaging */

export type GroupRole = 'member' | 'sponsor' | 'therapist' | 'admin';
export type GroupKind = 'twelve_step' | 'therapy' | 'online' | 'fellowship';
export type ContactRole = 'therapist' | 'sponsor' | 'peer' | 'sos';
export type MessagingChannel = 'telegram' | 'email';

export interface SharePolicy {
  statusOnly: boolean;
  weeklySummary: boolean;
  stepReviews: boolean;
  riskAlerts: boolean;
}

export interface SupportGroup {
  id: string;
  ownerUserId: string;
  name: string;
  kind: GroupKind;
  scheduleNote: string;
  telegramChatId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupportContact {
  id: string;
  ownerUserId: string;
  name: string;
  role: ContactRole;
  channel: MessagingChannel;
  email: string | null;
  telegramChatId: string | null;
  telegramUsername: string | null;
  linkCode: string | null;
  linkCodeExpiresAt: string | null;
  linkedAt: string | null;
  sharePolicy: SharePolicy;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingLog {
  id: string;
  userId: string;
  groupId: string | null;
  meetingDate: string;
  meetingType: string;
  note: string;
  createdAt: string;
}

export type OutreachKind = 'call' | 'message' | 'session' | 'service';

export interface OutreachLog {
  id: string;
  userId: string;
  contactId: string | null;
  logDate: string;
  kind: OutreachKind;
  note: string;
  createdAt: string;
}

export interface RhythmSignal {
  signalDate: string;
  mood: number | null;
  urgeLevel: number | null;
  hadCheckin: boolean;
  meetingCount: number;
  outreachCount: number;
  serviceCount: number;
  updatedAt: string;
}

export type ScoreCategory =
  | 'checkin'
  | 'meeting'
  | 'outreach'
  | 'step_work'
  | 'service';

export interface ScoreEvent {
  id: string;
  userId: string;
  eventDate: string;
  category: ScoreCategory;
  points: number;
  reason: string;
  sourceId: string | null;
  createdAt: string;
}

export interface CategoryScoreBreakdown {
  category: ScoreCategory;
  label: string;
  points: number;
  maxPoints: number;
}

export interface WeeklyScoreBucket {
  weekStart: string;
  total: number;
  categories: CategoryScoreBreakdown[];
}

export interface ScoreSummary {
  weekStart: string;
  weekEnd: string;
  totalScore: number;
  maxScore: 100;
  categories: CategoryScoreBreakdown[];
  weeklyTrend: WeeklyScoreBucket[];
  checkinStreak: number;
  avgMood7d: number | null;
  avgUrge7d: number | null;
  meetings7d: number;
  outreach7d: number;
  service7d: number;
  daysSinceCheckin: number | null;
  daysSinceMeeting: number | null;
  daysSinceOutreach: number | null;
  recentEvents: ScoreEvent[];
}

export type AiAnalysisType = 'pulse' | 'weekly' | 'step_readiness' | 'risk';

export interface PulseAnalysisPayload {
  moodTrend: 'improving' | 'stable' | 'declining' | 'insufficient_data';
  urgeTrend: 'falling' | 'stable' | 'rising' | 'insufficient_data';
  isolationWarning: boolean;
  summary: string;
  gentleNextAction: string;
}

export interface StepReadinessPayload {
  verdict: 'ready' | 'needs_work';
  depthScore: number;
  followUpQuestions: string[];
  therapistSummary: string;
  feedbackForUser: string;
}

export interface WeeklyDigestPayload {
  headline: string;
  strengths: string[];
  watchPoints: string[];
  sessionTopics: string[];
  summaryText: string;
}

export interface RiskAnalysisPayload {
  level: 'low' | 'moderate' | 'high';
  reasons: string[];
  recommendedAction: string;
  discreteAlertText: string;
}

export interface AiAnalysisRecord<T = Record<string, unknown>> {
  id: string;
  userId: string;
  analysisType: AiAnalysisType;
  stepNumber: number | null;
  payload: T;
  summaryText: string;
  modelUsed: string;
  createdAt: string;
}

export type StepReviewStatus =
  | 'ai_review'
  | 'pending_therapist'
  | 'approved'
  | 'needs_work'
  | 'self_override';

export type StepWorkflowStatus =
  | 'locked'
  | 'active'
  | 'ai_review'
  | 'pending_therapist'
  | 'needs_work'
  | 'approved'
  | 'self_override';

export interface StepReview {
  id: string;
  userId: string;
  stepNumber: number;
  status: StepReviewStatus;
  reviewerContactId: string | null;
  aiSummary: string;
  aiDepthScore: number | null;
  aiFollowUpQuestions: string[];
  reviewerNote: string;
  scoreAtSubmission: number;
  submittedAt: string;
  reviewedAt: string | null;
  updatedAt: string;
}

export interface MessagingConfigPublic {
  hasTelegramToken: boolean;
  telegramTokenMasked: string | null;
  telegramBotUsername: string | null;
  telegramEnabled: boolean;
  telegramLastUpdateId: number;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSmtpPass: boolean;
  smtpPassMasked: string | null;
  smtpFrom: string;
  emailEnabled: boolean;
  verificationEnabled: boolean;
  minScoreForSubmit: number;
  graceMinutes: number;
  riskAlertsEnabled: boolean;
  riskUrgeThreshold: number;
  riskUrgeConsecutiveDays: number;
  silenceAlertDays: number;
  weeklyDigestDay: number;
  weeklyDigestEnabled: boolean;
  updatedAt: string;
}

export type OutboundMessageStatus =
  | 'queued'
  | 'pending_grace'
  | 'sent'
  | 'cancelled'
  | 'failed';

export type OutboundMessageType =
  | 'step_review'
  | 'weekly_digest'
  | 'risk_alert'
  | 'user_ping'
  | 'test'
  | 'system';

export interface OutboundMessage {
  id: string;
  userId: string;
  contactId: string | null;
  groupId: string | null;
  channel: MessagingChannel;
  recipientLabel: string;
  messageType: OutboundMessageType;
  subject: string | null;
  bodyPreview: string;
  status: OutboundMessageStatus;
  graceUntil: string | null;
  externalMessageId: string | null;
  error: string | null;
  createdAt: string;
  sentAt: string | null;
}
