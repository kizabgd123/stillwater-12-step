import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  maskApiKey,
  parseApiKeyInput,
  parseSampleRate,
  pcmToWav,
} from '../../src/lib/gemini-utils.ts';
import { buildRecoveryContextPrompt } from '../../src/lib/gemini.ts';
import {
  appendAiMessage,
  clearAiApiKey,
  closeDb,
  completeOnboarding,
  createCheckin,
  getAiConfigPublic,
  getAiConfigSecret,
  getAppState,
  listAiMessages,
  resetAllUserData,
  updateAiConfig,
  updateStepProgress,
} from '../../src/lib/db.ts';
import { makePlainEnvelope } from '../../src/lib/crypto.ts';

test('parseApiKeyInput and maskApiKey support raw, .env, and .json formats', () => {
  assert.equal(parseApiKeyInput('AIzaSyFakeKey123456789'), 'AIzaSyFakeKey123456789');
  assert.equal(
    parseApiKeyInput('# comment\nGEMINI_API_KEY="AIzaSyEnvKey987654"\n'),
    'AIzaSyEnvKey987654'
  );
  assert.equal(
    parseApiKeyInput('export GOOGLE_API_KEY=AIzaSyExported1122'),
    'AIzaSyExported1122'
  );
  assert.equal(
    parseApiKeyInput(JSON.stringify({ apiKey: 'AIzaSyJsonKey3344' })),
    'AIzaSyJsonKey3344'
  );
  assert.equal(parseApiKeyInput('   '), null);
  assert.equal(maskApiKey('AIzaSyJsonKey3344'), '••••3344');
  assert.equal(maskApiKey('short'), '••••');
  assert.equal(maskApiKey(null), null);
});

test('pcmToWav wraps raw L16 PCM into a valid RIFF/WAVE header', () => {
  assert.equal(parseSampleRate('audio/L16;rate=24000'), 24000);
  assert.equal(parseSampleRate('audio/pcm; rate=16000'), 16000);
  const pcm = new Uint8Array(400);
  const wav = pcmToWav(pcm, 24000, 1, 16);
  assert.equal(wav.byteLength, 444);
  const header = Buffer.from(wav.slice(0, 16));
  assert.equal(header.toString('ascii', 0, 4), 'RIFF');
  assert.equal(header.toString('ascii', 8, 12), 'WAVE');
  assert.equal(header.toString('ascii', 12, 16), 'fmt ');
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(view.getUint32(24, true), 24000);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 400);
});

test('SQLite stores Gemini config masked on public reads, builds grounded context, and persists chat', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stillwater-ai-unit-'));
  const dbPath = path.join(tmpDir, 'test-ai.db');
  process.env.STILLWATER_DB_PATH = dbPath;

  try {
    closeDb();
    completeOnboarding({
      displayName: 'Maya',
      sobrietyStartDate: '2026-12-01',
      framing: 'secular',
      theme: 'light',
      ai: {
        apiKey: 'AIzaSySecretLocalKey7788',
        chatModel: 'gemini-2.5-pro',
        ttsModel: 'gemini-3.1-flash-tts',
        ttsVoice: 'Vindemiatrix',
        autoPlayAudio: true,
      },
    });

    const pub = getAiConfigPublic();
    assert.equal(pub.hasApiKey, true);
    assert.equal(pub.apiKeyMasked, '••••7788');
    assert.equal('apiKey' in pub, false);
    assert.equal(pub.chatModel, 'gemini-2.5-pro');
    assert.equal(pub.ttsModel, 'gemini-3.1-flash-tts');
    assert.equal(pub.ttsVoice, 'Vindemiatrix');
    assert.equal(pub.autoPlayAudio, true);

    const secret = getAiConfigSecret();
    assert.equal(secret.apiKey, 'AIzaSySecretLocalKey7788');

    // Also update model list independently without losing key
    updateAiConfig({
      availableChatModels: [{ id: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', description: '' }],
      availableTtsModels: [{ id: 'gemini-3.1-flash-tts', displayName: 'Gemini 3.1 Flash TTS', description: '' }],
    });
    assert.equal(getAiConfigSecret().apiKey, 'AIzaSySecretLocalKey7788');
    assert.equal(getAiConfigPublic().availableTtsModels.length, 1);

    updateStepProgress(1, {
      reflectionEnvelope: makePlainEnvelope({
        answers: { s1q1: 'I noticed late evenings trigger restlessness.' },
        actionNote: 'Texted my friend.',
        notes: 'Felt steadier afterward.',
      }),
      actionCompleted: true,
      completed: true,
    });
    createCheckin({
      checkinDate: '2026-12-23',
      envelope: makePlainEnvelope({
        mood: 4,
        urgeLevel: 1,
        gratitude: 'Warm tea and silence',
        focus: 'Honest pacing',
        intention: 'Evening walk',
      }),
    });

    const state = getAppState();
    assert.equal(JSON.stringify(state).includes('AIzaSySecretLocalKey7788'), false);

    const { systemPrompt, summaryLabel } = buildRecoveryContextPrompt({
      profile: state.profile,
      steps: state.steps,
      progress: state.progress,
      checkins: state.checkins,
    });
    assert.ok(systemPrompt.includes('Maya'));
    assert.ok(systemPrompt.includes('I noticed late evenings trigger restlessness.'));
    assert.ok(systemPrompt.includes('Warm tea and silence'));
    assert.ok(systemPrompt.includes('Inclusive / secular language'));
    assert.ok(summaryLabel.includes('1/12 steps'));

    // Locked vault fallback omits journal text
    const locked = buildRecoveryContextPrompt({
      profile: state.profile,
      steps: state.steps,
      progress: state.progress,
      checkins: state.checkins,
      clientContext: { stepReflections: [], checkins: [], vaultLocked: true },
    });
    assert.ok(locked.systemPrompt.includes('currently locked'));
    assert.ok(!locked.systemPrompt.includes('Warm tea and silence'));

    appendAiMessage({ role: 'user', content: 'Hello companion', stepContext: 1 });
    appendAiMessage({ role: 'model', content: 'Glad you reached out, Maya.', stepContext: 1 });
    assert.equal(listAiMessages().length, 2);

    clearAiApiKey();
    assert.equal(getAiConfigPublic().hasApiKey, false);

    resetAllUserData();
    assert.equal(listAiMessages().length, 0);
    assert.equal(getAiConfigPublic().hasApiKey, false);
  } finally {
    closeDb();
    delete process.env.STILLWATER_DB_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
