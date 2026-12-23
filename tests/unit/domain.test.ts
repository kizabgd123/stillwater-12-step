import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  createVaultSetup,
  decryptEnvelope,
  encryptEnvelope,
  makePlainEnvelope,
  unlockVaultWithPassphrase,
} from '../../src/lib/crypto.ts';
import {
  buildExportPayload,
  closeDb,
  completeOnboarding,
  createCheckin,
  createDailyReflection,
  deleteCheckin,
  deleteDailyReflection,
  getAppState,
  importBackup,
  resetAllUserData,
  rotateVault,
  StepLockedError,
  updateDailyReflection,
  updateStepProgress,
} from '../../src/lib/db.ts';
import {
  DAILY_QUOTES,
  filterQuotes,
  getNextQuote,
  getQuoteOfTheDay,
} from '../../src/lib/daily-quotes.ts';
import {
  countArcCompleted,
  countCompletedSteps,
  daysSinceStart,
  getFirstIncompleteStep,
  getStepAccessStatus,
} from '../../src/lib/progression.ts';
import {
  computeStreaks,
  DAILY_RITUAL_DEFINITIONS,
  getRecentIsoDates,
} from '../../src/lib/rituals.ts';
import {
  addDaysToIso,
  evaluateMilestones,
  getMilestoneAsQuote,
  getMilestoneByQuoteId,
  RECOVERY_MILESTONES,
} from '../../src/lib/milestones.ts';
import {
  getBreathingSnapshot,
  getCycleSeconds,
} from '../../src/lib/breathing.ts';
import {
  computeHaversineDistanceMeters,
  detectNewlyEnteredRedZones,
  evaluateZonesForPosition,
  formatDistanceMeters,
} from '../../src/lib/zones.ts';
import {
  buildGoogleMeetHref,
  buildGoogleVoiceHref,
  buildPrimaryCallAction,
  buildSmsHref,
  buildSosEmailMessage,
  buildTelHref,
  buildVerificationMailtoHref,
  buildVerificationSmsHref,
  CRISIS_LINES,
  HALT_CHECK_ITEMS,
  isValidGoogleMeetUrl,
  resolveSafeOrigin,
  sanitizeDialValue,
  sanitizeHeaderValue,
} from '../../src/lib/sos.ts';

test('Web Crypto vault setup, verification, and AES-GCM roundtrip', async () => {
  const { key, vaultConfig } = await createVaultSetup('calm-morning-path');
  assert.equal(vaultConfig.enabled, true);
  assert.ok(vaultConfig.salt && vaultConfig.verifierIv && vaultConfig.verifierCiphertext);

  const wrongKey = await unlockVaultWithPassphrase('wrong-passphrase', {
    ...vaultConfig,
    updatedAt: new Date().toISOString(),
  });
  assert.equal(wrongKey, null);

  const unlockedKey = await unlockVaultWithPassphrase('calm-morning-path', {
    ...vaultConfig,
    updatedAt: new Date().toISOString(),
  });
  assert.ok(unlockedKey);

  const sample = {
    answers: { s1q1: 'Private honest reflection' },
    actionNote: 'Spoke to my mentor',
    notes: 'Felt relief',
  };
  const encrypted = await encryptEnvelope(key, sample);
  assert.equal(encrypted.encrypted, true);
  assert.ok(!encrypted.ciphertext.includes('Private honest reflection'));

  const decrypted = await decryptEnvelope<typeof sample>(unlockedKey, encrypted);
  assert.deepEqual(decrypted, sample);
});

test('SQLite seeds all 12 steps, enforces sequential gating, and persists through Step 12', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stillwater-unit-'));
  const dbPath = path.join(tmpDir, 'test.db');
  process.env.STILLWATER_DB_PATH = dbPath;

  try {
    closeDb();
    const initial = getAppState();
    assert.equal(initial.steps.length, 12);
    assert.equal(initial.progress.length, 12);
    assert.equal(initial.profile.onboardingCompleted, false);
    assert.equal(getFirstIncompleteStep(initial.progress), 1);
    assert.equal(getStepAccessStatus(1, initial.progress), 'current');
    assert.equal(getStepAccessStatus(2, initial.progress), 'preview');

    // Step 2 must be locked before Step 1 completes
    assert.throws(
      () => updateStepProgress(2, { completed: true }),
      StepLockedError
    );

    const onboarded = completeOnboarding({
      displayName: 'Sam',
      sobrietyStartDate: '2026-12-01',
      framing: 'secular',
      theme: 'light',
    });
    assert.equal(onboarded.profile.onboardingCompleted, true);
    assert.equal(onboarded.profile.displayName, 'Sam');
    assert.equal(onboarded.profile.framing, 'secular');
    assert.equal(daysSinceStart('2026-12-01', '2026-12-23'), 22);

    // Complete Steps 1 through 12 sequentially
    for (let step = 1; step <= 12; step += 1) {
      updateStepProgress(step, {
        reflectionEnvelope: makePlainEnvelope({
          answers: { [`s${step}q1`]: `Honest note for step ${step}` },
          actionNote: `Action ${step}`,
          notes: '',
        }),
        actionCompleted: true,
        completed: true,
      });
    }

    // Re-open connection to verify real SQLite persistence
    closeDb();
    const afterReload = getAppState();
    assert.equal(countCompletedSteps(afterReload.progress), 12);
    assert.equal(getFirstIncompleteStep(afterReload.progress), null);
    assert.deepEqual(countArcCompleted('foundation', afterReload.progress), { completed: 3, total: 3 });
    assert.deepEqual(countArcCompleted('renewal', afterReload.progress), { completed: 6, total: 6 });
    assert.deepEqual(countArcCompleted('practice', afterReload.progress), { completed: 3, total: 3 });

    // Check-in create & delete
    const checkin = createCheckin({
      checkinDate: '2026-12-23',
      envelope: makePlainEnvelope({
        mood: 4,
        urgeLevel: 1,
        gratitude: 'Quiet morning',
        focus: 'One step at a time',
        intention: 'Call a friend',
      }),
    });
    assert.equal(getAppState().checkins.length, 1);

    // Export -> Reset -> Import roundtrip
    const backup = buildExportPayload();
    assert.equal(backup.progress.filter((p) => p.completed).length, 12);

    const wiped = resetAllUserData();
    assert.equal(wiped.profile.onboardingCompleted, false);
    assert.equal(countCompletedSteps(wiped.progress), 0);
    assert.equal(wiped.checkins.length, 0);
    assert.equal(wiped.steps.length, 12);

    const restored = importBackup(backup);
    assert.equal(restored.profile.onboardingCompleted, true);
    assert.equal(countCompletedSteps(restored.progress), 12);
    assert.equal(restored.checkins.length, 1);

    // Vault rotation updates config and envelope atomically
    rotateVault({
      vault: {
        enabled: true,
        salt: 'c2FsdHNhbHRzYWx0',
        iterations: 210_000,
        verifierIv: 'aXZpdmF2aXZp',
        verifierCiphertext: 'Y2lwaGVydGV4dA==',
      },
      steps: [
        {
          stepNumber: 1,
          reflectionEnvelope: {
            encrypted: true,
            v: 1,
            iv: 'aXZpdmF2aXZp',
            ciphertext: 'Y2lwaGVydGV4dA==',
          },
        },
      ],
      checkins: [
        {
          id: checkin.id,
          envelope: {
            encrypted: true,
            v: 1,
            iv: 'aXZpdmF2aXZp',
            ciphertext: 'Y2lwaGVydGV4dA==',
          },
        },
      ],
    });
    const afterRotate = getAppState();
    assert.equal(afterRotate.vault.enabled, true);
    assert.equal(afterRotate.progress[0].reflectionEnvelope?.encrypted, true);
    assert.equal(afterRotate.checkins[0].envelope.encrypted, true);

    assert.equal(deleteCheckin(checkin.id), true);
    assert.equal(getAppState().checkins.length, 0);
  } finally {
    closeDb();
    delete process.env.STILLWATER_DB_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Daily Reflections quotes library and SQLite journal CRUD/backup/vault rotation', () => {
  assert.ok(DAILY_QUOTES.length >= 20);
  const stoic = filterQuotes('stoic');
  const recovery = filterQuotes('recovery');
  assert.ok(stoic.length > 0 && recovery.length > 0);
  assert.equal(stoic.length + recovery.length, DAILY_QUOTES.length);

  const q1 = getQuoteOfTheDay('2026-12-23', 'all');
  const q1Repeat = getQuoteOfTheDay('2026-12-23', 'all');
  assert.equal(q1.id, q1Repeat.id);
  const next = getNextQuote(q1.id, 'all');
  assert.notEqual(next.id, q1.id);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stillwater-refl-'));
  const dbPath = path.join(tmpDir, 'test.db');
  process.env.STILLWATER_DB_PATH = dbPath;

  try {
    closeDb();
    const created = createDailyReflection({
      reflectionDate: '2026-12-23',
      quoteId: q1.id,
      envelope: makePlainEnvelope({
        quoteText: q1.text,
        quoteAuthor: q1.author,
        quoteCategory: q1.category,
        prompt: q1.prompt,
        response: 'Woke up calm and took a slow breath.',
        morningIntention: 'Pause before reacting.',
      }),
    });
    assert.equal(getAppState().reflections.length, 1);

    const updated = updateDailyReflection(created.id, {
      envelope: makePlainEnvelope({
        quoteText: q1.text,
        quoteAuthor: q1.author,
        quoteCategory: q1.category,
        prompt: q1.prompt,
        response: 'Updated morning note with extra clarity.',
        morningIntention: 'Reach out to a friend.',
      }),
    });
    assert.ok(updated);
    assert.equal(
      !updated.envelope.encrypted && updated.envelope.data.response,
      'Updated morning note with extra clarity.'
    );

    const backup = buildExportPayload();
    assert.equal(backup.reflections?.length, 1);

    const wiped = resetAllUserData();
    assert.equal(wiped.reflections.length, 0);

    const restored = importBackup(backup);
    assert.equal(restored.reflections.length, 1);

    rotateVault({
      vault: {
        enabled: true,
        salt: 'c2FsdHNhbHRzYWx0',
        iterations: 210_000,
        verifierIv: 'aXZpdmF2aXZp',
        verifierCiphertext: 'Y2lwaGVydGV4dA==',
      },
      steps: [],
      checkins: [],
      reflections: [
        {
          id: created.id,
          envelope: {
            encrypted: true,
            v: 1,
            iv: 'aXZpdmF2aXZp',
            ciphertext: 'Y2lwaGVydGV4dA==',
          },
        },
      ],
    });
    assert.equal(getAppState().reflections[0].envelope.encrypted, true);

    assert.equal(deleteDailyReflection(created.id), true);
    assert.equal(getAppState().reflections.length, 0);
  } finally {
    closeDb();
    delete process.env.STILLWATER_DB_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Daily rituals definitions, streak computation, and recent ISO window', () => {
  assert.equal(DAILY_RITUAL_DEFINITIONS.length, 6);

  const empty = computeStreaks([], '2026-12-23');
  assert.deepEqual(empty, { currentStreak: 0, longestStreak: 0, totalActiveDays: 0 });

  // Streak ending yesterday still counts as current streak
  const res = computeStreaks(
    ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-20', '2026-12-21', '2026-12-22'],
    '2026-12-23'
  );
  assert.deepEqual(res, { currentStreak: 3, longestStreak: 4, totalActiveDays: 7 });

  // Broken streak more than a day ago resets current streak to 0
  const broken = computeStreaks(['2026-12-18', '2026-12-19'], '2026-12-23');
  assert.deepEqual(broken, { currentStreak: 0, longestStreak: 2, totalActiveDays: 2 });

  const window14 = getRecentIsoDates('2026-12-23', 14);
  assert.equal(window14.length, 14);
  assert.equal(window14[0], '2026-12-10');
  assert.equal(window14[13], '2026-12-23');
});

test('Recovery milestones evaluate 7, 30, 90, and 365 day badges and keepsake quotes', () => {
  assert.deepEqual(
    RECOVERY_MILESTONES.map((m) => m.days),
    [7, 30, 90, 365]
  );

  // Without start date, none are unlocked
  const noDate = evaluateMilestones(null, '2026-12-23');
  assert.equal(noDate.currentDays, null);
  assert.equal(noDate.unlockedCount, 0);
  assert.equal(noDate.highestUnlocked, null);
  assert.equal(noDate.nextMilestone?.milestone.days, 7);

  // At 35 days: 7 and 30 unlocked, 90 is next (55 days away)
  const day35 = evaluateMilestones('2026-11-18', '2026-12-23');
  assert.equal(day35.currentDays, 35);
  assert.equal(day35.unlockedCount, 2);
  assert.equal(day35.highestUnlocked?.milestone.days, 30);
  assert.equal(day35.nextMilestone?.milestone.days, 90);
  assert.equal(day35.nextMilestone?.daysRemaining, 55);
  assert.equal(day35.items[0].reachedDateIso, addDaysToIso('2026-11-18', 7));
  assert.equal(day35.items[1].reachedDateIso, '2026-12-18');
  assert.equal(day35.items[2].unlocked, false);

  // At 400 days: all four unlocked
  const day400 = evaluateMilestones('2025-11-18', '2026-12-23');
  assert.equal(day400.unlockedCount, 4);
  assert.equal(day400.highestUnlocked?.milestone.days, 365);
  assert.equal(day400.nextMilestone, null);

  // Keepsake quote lookup
  const ms = getMilestoneByQuoteId('milestone-90');
  assert.equal(ms?.days, 90);
  const q = getMilestoneAsQuote('milestone-365');
  assert.equal(q?.id, 'milestone-365');
  assert.equal(q?.category, 'recovery');
});

test('Guided 4-7-8 and Box breathing phase timing and cycle completion', () => {
  assert.equal(getCycleSeconds('4-7-8'), 19);
  assert.equal(getCycleSeconds('box'), 16);

  // 4-7-8 cycle 1: Inhale (0-4s), Hold (4-11s), Exhale (11-19s)
  const inhale = getBreathingSnapshot('4-7-8', 1500, 2);
  assert.equal(inhale.phase.kind, 'inhale');
  assert.equal(inhale.cycleNumber, 1);
  assert.equal(inhale.secondsLeft, 3);
  assert.equal(inhale.finished, false);

  const hold = getBreathingSnapshot('4-7-8', 5000, 2);
  assert.equal(hold.phase.kind, 'hold');
  assert.equal(hold.secondsLeft, 6);

  const exhale = getBreathingSnapshot('4-7-8', 12000, 2);
  assert.equal(exhale.phase.kind, 'exhale');
  assert.equal(exhale.secondsLeft, 7);

  // Box cycle 2 rest phase: 16s + 12.5s = 28.5s
  const boxRest = getBreathingSnapshot('box', 28500, 2);
  assert.equal(boxRest.cycleNumber, 2);
  assert.equal(boxRest.phase.kind, 'rest');
  assert.equal(boxRest.secondsLeft, 4);

  // Completion after target cycles
  const done = getBreathingSnapshot('4-7-8', 38000, 2);
  assert.equal(done.finished, true);
  assert.equal(done.secondsLeft, 0);
});

test('SOS crisis lines, HALT cues, and safe tel:/sms: href sanitization', () => {
  assert.ok(CRISIS_LINES.some((l) => l.dialNumber === '988'));
  assert.equal(HALT_CHECK_ITEMS.length, 4);
  assert.equal(sanitizeDialValue('+1 (555) 234-5678 ext'), '+15552345678');
  assert.equal(buildTelHref('(800) 662-4357'), 'tel:8006624357');
  assert.equal(buildSmsHref('988'), 'sms:988');
  assert.equal(buildTelHref('javascript:alert(1)'), null);
  assert.equal(buildSmsHref('ab'), null);
});

test('SOS Google Meet, Google Voice, and verification invite link builders', () => {
  assert.equal(isValidGoogleMeetUrl('https://meet.google.com/abc-defg-hij'), true);
  assert.equal(isValidGoogleMeetUrl('javascript:alert(1)'), false);
  assert.equal(isValidGoogleMeetUrl('https://example.com/room'), false);

  assert.equal(buildGoogleMeetHref(''), 'https://meet.google.com/new');
  assert.equal(
    buildGoogleMeetHref('https://meet.google.com/abc-defg-hij'),
    'https://meet.google.com/abc-defg-hij'
  );
  assert.equal(
    buildGoogleVoiceHref('+381 64 123 4567'),
    'https://voice.google.com/u/0/calls?a=nc,%2B381641234567'
  );
  assert.equal(buildGoogleVoiceHref(''), 'https://voice.google.com/u/0/calls');

  const meetAction = buildPrimaryCallAction({
    name: 'Marko',
    phone: '',
    email: 'marko@gmail.com',
    callMethod: 'google_meet',
    meetUrl: 'https://meet.google.com/xyz-uvwx-rst',
  });
  assert.deepEqual(meetAction, {
    href: 'https://meet.google.com/xyz-uvwx-rst',
    label: 'Google Meet · Marko',
    external: true,
  });

  const voiceAction = buildPrimaryCallAction({
    name: 'Ana',
    phone: '+1 555 222 3333',
    email: '',
    callMethod: 'google_voice',
    meetUrl: '',
  });
  assert.deepEqual(voiceAction, {
    href: 'https://voice.google.com/u/0/calls?a=nc,%2B15552223333',
    label: 'Google Voice · Ana',
    external: true,
  });

  const phoneAction = buildPrimaryCallAction({
    name: 'Ivan',
    phone: '(555) 111-2222',
    email: '',
    callMethod: 'phone',
    meetUrl: '',
  });
  assert.deepEqual(phoneAction, {
    href: 'tel:5551112222',
    label: 'Call Ivan',
    external: false,
  });

  const mailto = buildVerificationMailtoHref(
    'marko@gmail.com',
    'Marko',
    'https://stillwater.app/verify-sos/token123',
    'Sam'
  );
  assert.ok(mailto?.startsWith('mailto:marko%40gmail.com?'));
  assert.ok(mailto?.includes('https%3A%2F%2Fstillwater.app%2Fverify-sos%2Ftoken123'));
  assert.equal(buildVerificationMailtoHref('bad-email', 'Marko', 'https://x.com'), null);

  const sms = buildVerificationSmsHref(
    '+381 64 123 4567',
    'https://stillwater.app/verify-sos/token123',
    'Sam'
  );
  assert.ok(sms?.startsWith('sms:+381641234567?body='));
  assert.equal(buildVerificationSmsHref('12', 'https://x.com'), null);
});

test('SOS direct Gmail MIME builder sanitizes headers and encodes base64url safely', () => {
  assert.equal(sanitizeHeaderValue('Marko\r\nBcc: evil@x.com'), 'Marko Bcc: evil@x.com');
  assert.equal(resolveSafeOrigin('https://stillwater.app/path?q=1'), 'https://stillwater.app');
  assert.equal(resolveSafeOrigin('javascript:alert(1)'), null);

  const alertMsg = buildSosEmailMessage({
    mode: 'sos_alert',
    toEmail: 'marko@gmail.com',
    contactName: 'Marko',
    senderName: 'Nikola',
    meetUrl: 'https://meet.google.com/abc-defg-hij',
    verifyUrl: 'https://stillwater.app/verify-sos/tok12345678901234',
    note: 'Treba mi razgovor.',
  });
  assert.ok(alertMsg.subject.includes('SOS: Nikola'));
  assert.ok(alertMsg.bodyText.includes('https://meet.google.com/abc-defg-hij'));
  assert.ok(alertMsg.bodyText.includes('Treba mi razgovor.'));
  assert.ok(alertMsg.bodyText.includes('verify-sos/tok12345678901234'));
  assert.ok(!/[+/=]/.test(alertMsg.raw));

  const decoded = Buffer.from(
    alertMsg.raw.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  ).toString('utf8');
  assert.ok(decoded.includes('To: marko@gmail.com'));
  assert.ok(decoded.includes('Subject: SOS: Nikola needs support right now'));

  const verifyMsg = buildSosEmailMessage({
    mode: 'verification',
    toEmail: 'marko@gmail.com',
    contactName: 'Marko',
    senderName: 'Nikola',
    meetUrl: '',
    verifyUrl: 'https://stillwater.app/verify-sos/tok12345678901234',
  });
  assert.ok(verifyMsg.subject.includes('Please verify'));
  assert.ok(verifyMsg.bodyText.includes('https://stillwater.app/verify-sos/tok12345678901234'));
});

test('Safety zone rings evaluate red core, yellow concentric buffer, blue safe zone, and clear states', () => {
  assert.equal(formatDistanceMeters(250), '250 m');
  assert.equal(formatDistanceMeters(1450), '1.5 km');

  const zones = [
    {
      id: 'red-1',
      name: 'Old hangout',
      zoneType: 'red' as const,
      lat: 44.8,
      lng: 20.45,
      radiusMeters: 200,
      triggerNote: 'Late evening stress',
      avoidancePlan: 'Walk around park',
      createdAt: '2026-12-23T00:00:00.000Z',
    },
    {
      id: 'blue-1',
      name: 'Quiet park',
      zoneType: 'blue' as const,
      lat: 44.81,
      lng: 20.45,
      radiusMeters: 250,
      triggerNote: '',
      avoidancePlan: '',
      createdAt: '2026-12-23T00:00:00.000Z',
    },
  ];

  // Inside red core
  const insideRed = evaluateZonesForPosition({ lat: 44.8005, lng: 20.45 }, zones);
  assert.equal(insideRed.activeLevel, 'red');
  assert.equal(insideRed.insideRed.length, 1);
  assert.equal(insideRed.nearestBlue?.zone.id, 'blue-1');

  // Inside yellow concentric buffer (~280m from red center, radius 200m * 1.6 = 320m)
  const inBufferDist = computeHaversineDistanceMeters({ lat: 44.8, lng: 20.45 }, { lat: 44.8025, lng: 20.45 });
  assert.ok(inBufferDist > 200 && inBufferDist <= 320);
  const inYellowBuffer = evaluateZonesForPosition({ lat: 44.8025, lng: 20.45 }, zones);
  assert.equal(inYellowBuffer.activeLevel, 'yellow');
  assert.equal(inYellowBuffer.yellowBuffers.length, 1);

  // Inside blue safe zone
  const inBlue = evaluateZonesForPosition({ lat: 44.8102, lng: 20.45 }, zones);
  assert.equal(inBlue.activeLevel, 'blue');
  assert.equal(inBlue.insideBlue.length, 1);

  // Far away from all zones
  const clear = evaluateZonesForPosition({ lat: 44.83, lng: 20.48 }, zones);
  assert.equal(clear.activeLevel, 'clear');
  assert.ok(clear.nearestRed);
  assert.ok(clear.nearestBlue);
});

test('Red zone proximity notifier fires on entry and enforces cooldown', () => {
  const redEntry = {
    zone: {
      id: 'red-1',
      name: 'Old hangout',
      zoneType: 'red' as const,
      lat: 44.8,
      lng: 20.45,
      radiusMeters: 200,
      triggerNote: 'Evening urge',
      avoidancePlan: 'Take park detour',
      createdAt: '2026-12-23T00:00:00.000Z',
    },
    distanceMeters: 85,
    insideCore: true,
    insideYellowBuffer: false,
    insideBlueBuffer: false,
  };

  // Fresh entry triggers notification
  const first = detectNewlyEnteredRedZones(new Set(), [redEntry], {}, 1000, 60_000);
  assert.equal(first.length, 1);
  assert.equal(first[0].zone.id, 'red-1');

  // Staying inside does not re-trigger
  const staying = detectNewlyEnteredRedZones(new Set(['red-1']), [redEntry], { 'red-1': 1000 }, 10_000, 60_000);
  assert.equal(staying.length, 0);

  // Quick exit and re-entry inside cooldown does not spam
  const jitter = detectNewlyEnteredRedZones(new Set(), [redEntry], { 'red-1': 1000 }, 20_000, 60_000);
  assert.equal(jitter.length, 0);

  // Re-entry after cooldown expires notifies again
  const afterCooldown = detectNewlyEnteredRedZones(new Set(), [redEntry], { 'red-1': 1000 }, 65_000, 60_000);
  assert.equal(afterCooldown.length, 1);
});

