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
  deleteCheckin,
  getAppState,
  importBackup,
  resetAllUserData,
  rotateVault,
  StepLockedError,
  updateStepProgress,
} from '../../src/lib/db.ts';
import {
  countArcCompleted,
  countCompletedSteps,
  daysSinceStart,
  getFirstIncompleteStep,
  getStepAccessStatus,
} from '../../src/lib/progression.ts';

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
