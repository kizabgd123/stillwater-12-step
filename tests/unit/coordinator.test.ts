import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  detectCrisisPhrase,
  detectDeterministicRiskSignals,
} from '../../src/lib/ai-coordinator.ts';
import {
  closeDb,
  completeOnboarding,
  createCheckin,
  getAppState,
  resetAllUserData,
  StepLockedError,
  StepReviewRequiredError,
  updateStepProgress,
} from '../../src/lib/db.ts';
import {
  applyStepReviewDecision,
  createContact,
  createGroup,
  createMeeting,
  createOutreachLog,
  createStepReview,
  generateContactLinkCode,
  getMessagingConfigPublic,
  getScoreSummary,
  linkContactByCode,
  listOutboundMessages,
  updateMessagingConfig,
  updateOutboundMessageStatus,
} from '../../src/lib/db-circle.ts';
import { queueDiscreteRiskAlert } from '../../src/lib/messaging/dispatcher.ts';
import { formatMimeMessage } from '../../src/lib/messaging/email.ts';
import { parseStepCallbackData } from '../../src/lib/messaging/telegram.ts';
import { buildWeeklyDigestHtml } from '../../src/lib/messaging/types.ts';
import { addDaysIso, getLocalTodayIso, getStepWorkflowStatus } from '../../src/lib/progression.ts';

test('scoring, dual-gate locking, two-layer vault privacy, Telegram helpers, and grace alerts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stillwater-coord-'));
  const dbPath = path.join(tmpDir, 'coord.db');
  process.env.STILLWATER_DB_PATH = dbPath;

  try {
    closeDb();
    const today = getLocalTodayIso();
    const yesterday = addDaysIso(today, -1);

    completeOnboarding({
      displayName: 'Alex',
      sobrietyStartDate: addDaysIso(today, -10),
      framing: 'secular',
      theme: 'light',
    });

    // Group + Therapist contact (auto-enables verificationEnabled)
    const group = createGroup({
      name: 'Evening 12-Step Group',
      kind: 'twelve_step',
      scheduleNote: 'Mon/Wed/Fri 19:00',
    });
    assert.ok(group.id);

    const therapist = createContact({
      name: 'Dr. Nina',
      role: 'therapist',
      channel: 'telegram',
    });
    assert.equal(getMessagingConfigPublic().verificationEnabled, true);
    assert.equal(therapist.sharePolicy.stepReviews, true);
    assert.equal(therapist.sharePolicy.riskAlerts, true);

    // Peer contact defaults to statusOnly (no stepReviews / no riskAlerts)
    const peer = createContact({
      name: 'Marko',
      role: 'peer',
      channel: 'telegram',
      telegramChatId: '999999',
    });
    assert.equal(peer.sharePolicy.statusOnly, true);
    assert.equal(peer.sharePolicy.stepReviews, false);
    assert.equal(peer.sharePolicy.riskAlerts, false);

    // Telegram /start <code> linking
    const withCode = generateContactLinkCode(therapist.id);
    assert.ok(withCode?.linkCode?.startsWith('sw_'));
    const linked = linkContactByCode(withCode!.linkCode!, '123456789', 'dr_nina');
    assert.equal(linked?.telegramChatId, '123456789');
    assert.equal(linked?.linkCode, null);

    // Encrypted check-in still populates Layer 2 rhythm_signals via signal param
    createCheckin({
      checkinDate: yesterday,
      envelope: {
        encrypted: true,
        v: 1,
        iv: 'aXZpdmF2aXZp',
        ciphertext: 'c2VjcmV0X2pvdXJuYWw=',
      },
      signal: { mood: 2, urgeLevel: 4 },
    });
    createCheckin({
      checkinDate: today,
      envelope: {
        encrypted: true,
        v: 1,
        iv: 'aXZpdmF2aXZp',
        ciphertext: 'c2VjcmV0X2pvdXJuYWw=',
      },
      signal: { mood: 2, urgeLevel: 5 },
    });

    createMeeting({
      groupId: group.id,
      meetingDate: today,
      meetingType: '12-Step home group',
      note: 'Felt grounded',
    });
    createOutreachLog({
      contactId: therapist.id,
      logDate: today,
      kind: 'call',
      note: 'Brief check-in',
    });
    createOutreachLog({
      contactId: peer.id,
      logDate: today,
      kind: 'service',
      note: 'Helped newcomer',
    });

    const score = getScoreSummary(today);
    assert.equal(score.checkinStreak, 2);
    assert.equal(score.meetings7d, 1);
    assert.equal(score.outreach7d, 1);
    assert.equal(score.service7d, 1);
    assert.equal(score.avgUrge7d, 4.5);
    assert.equal(score.totalScore, 8 + 8 + 5 + 5); // 2 check-ins (8) + 1 meeting (8) + 1 outreach (5) + 1 service (5)

    // Deterministic risk signal catches 2 consecutive days urge >= 4 without leaking encrypted text
    const risk = detectDeterministicRiskSignals({
      urgeThreshold: 4,
      urgeConsecutiveDays: 2,
      silenceAlertDays: 3,
      todayIso: today,
    });
    assert.equal(risk.triggered, true);
    assert.equal(risk.level, 'high');
    assert.ok(!risk.discreteAlertText.includes('c2VjcmV0X2pvdXJuYWw'));

    // Risk alert queues ONLY for therapist (not peer) with grace countdown, and can be cancelled
    const queued = queueDiscreteRiskAlert({
      discreteAlertText: risk.discreteAlertText,
      graceMinutes: 120,
    });
    assert.equal(queued.length, 1);
    assert.equal(queued[0].contactId, therapist.id);
    assert.equal(queued[0].status, 'pending_grace');
    const cancelled = updateOutboundMessageStatus(queued[0].id, { status: 'cancelled' });
    assert.equal(cancelled?.status, 'cancelled');

    // Dual-gate locking blocks direct completion on Step 1 and Step 2
    assert.throws(() => updateStepProgress(1, { completed: true }), StepReviewRequiredError);
    assert.throws(() => updateStepProgress(2, { completed: true }), StepLockedError);

    // Submitting and approving review unlocks Step 2
    const review = createStepReview({
      stepNumber: 1,
      status: 'pending_therapist',
      reviewerContactId: therapist.id,
      aiSummary: 'Ready for review.',
      aiDepthScore: 8,
      aiFollowUpQuestions: [],
      scoreAtSubmission: score.totalScore,
    });
    assert.equal(
      getStepWorkflowStatus(1, getAppState().progress, [review]),
      'pending_therapist'
    );
    assert.deepEqual(parseStepCallbackData(`approve:${review.id}`), {
      action: 'approve',
      reviewId: review.id,
    });
    assert.deepEqual(parseStepCallbackData(`return:${review.id}`), {
      action: 'return',
      reviewId: review.id,
    });

    const approved = applyStepReviewDecision({
      reviewId: review.id,
      decision: 'approved',
      note: 'Honest reflection.',
    });
    assert.equal(approved?.status, 'approved');
    assert.equal(getAppState().progress[0].completed, true);
    assert.equal(getStepWorkflowStatus(2, getAppState().progress, [approved!]), 'active');

    // Self-override works only when explicit and is audited
    updateStepProgress(2, { completed: true, selfOverride: true });
    assert.equal(getAppState().progress[1].completed, true);

    // Messaging config masks secrets
    updateMessagingConfig({
      telegramBotToken: '123456:ABCDEF_SECRET_9876',
      smtpPass: 'app-pass-4321',
    });
    const pubMsg = getMessagingConfigPublic();
    assert.equal(pubMsg.hasTelegramToken, true);
    assert.equal(pubMsg.telegramTokenMasked, '••••9876');
    assert.equal(pubMsg.smtpPassMasked, '••••4321');
    assert.equal('telegramBotToken' in pubMsg, false);

    // Crisis detection
    assert.equal(detectCrisisPhrase('I feel like I might relapse tonight'), true);
    assert.equal(detectCrisisPhrase('Today was a calm quiet walk'), false);

    // Email MIME & HTML escaping
    const html = buildWeeklyDigestHtml('Digest <test>', 'Line 1 & <tag>');
    assert.ok(html.includes('Digest &lt;test&gt;'));
    assert.ok(html.includes('Line 1 &amp; &lt;tag&gt;'));
    const mime = formatMimeMessage({
      from: 'a@example.com',
      to: 'b@example.com',
      subject: 'Stillwater test',
      text: 'Hello',
      html,
    });
    assert.ok(mime.includes('multipart/alternative'));

    // Reset clears new tables cleanly
    resetAllUserData();
    assert.equal(listOutboundMessages().length, 0);
    assert.equal(getScoreSummary(today).totalScore, 0);
  } finally {
    closeDb();
    delete process.env.STILLWATER_DB_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
