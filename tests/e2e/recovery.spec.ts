import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SCREENSHOT_DIR = path.join(process.cwd(), 'test-results', 'screenshots');

test.describe('Stillwater 12-Step Recovery Companion E2E', () => {
  test('full journey: onboarding with Gemini key/models -> Step 1 -> Steps 2..12 -> check-in -> AI chat + TTS WAV -> encryption vault', async ({
    page,
    request,
    baseURL,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const thirdPartyUrls: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('request', (req) => {
      const url = req.url();
      if (baseURL && !url.startsWith(baseURL) && !url.startsWith('data:') && !url.startsWith('blob:')) {
        thirdPartyUrls.push(url);
      }
    });

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/');

    // 1. Onboarding stage 1: non-clinical disclaimer + API/model placeholders visible immediately
    await expect(page.getByText('Non-clinical disclaimer')).toBeVisible();
    await expect(page.getByLabel('API and model setup placeholders')).toBeVisible();
    const continueBtn = page.getByRole('button', { name: 'Continue' });
    await expect(continueBtn).toBeDisabled();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-onboarding-disclaimer.png'), fullPage: true });

    await page.getByRole('checkbox').check();
    await expect(continueBtn).toBeEnabled();
    await continueBtn.click();

    // Onboarding stage 2: personal setup + Gemini API key upload & separate model selection
    await page.getByLabel('What may we call you? (optional)').fill('Alex');
    await page.getByLabel('Recovery start date (optional)').fill('2026-12-01');
    await page.getByRole('radio', { name: 'Inclusive / Secular' }).click();
    await expect(page.getByText(/willpower and solo rules stopped working|trying to control our addiction/i)).toBeVisible();
    await page.getByRole('radio', { name: 'Traditional 12-Step' }).click();

    // Upload a .env Gemini API key file and discover separate chat + TTS models
    await page.getByLabel('Upload Gemini API key file').setInputFiles({
      name: 'gemini.env',
      mimeType: 'text/plain',
      buffer: Buffer.from('GEMINI_API_KEY=AIzaMockTestKey9876\n'),
    });
    await expect(page.getByText(/Loaded key from gemini\.env/)).toBeVisible();

    await page.getByRole('button', { name: 'Load models' }).click();
    await expect(page.getByText('Discovered 2 conversation models and 2 text-to-audio models.')).toBeVisible();

    await page.locator('#gemini-chat-model-onboard').selectOption('gemini-2.5-pro');
    await page.locator('#gemini-tts-model-onboard').selectOption('gemini-3.1-flash-tts');
    await page.locator('#gemini-voice-onboard').selectOption('Vindemiatrix');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-onboarding-ai-setup.png'), fullPage: true });

    await page.getByRole('button', { name: 'Begin my roadmap' }).click();

    // Verify API key saved on local disk SQLite and masked in GET /api/ai/config
    const aiCfgRes = await request.get('/api/ai/config');
    expect(aiCfgRes.ok()).toBe(true);
    const aiCfgText = await aiCfgRes.text();
    expect(aiCfgText).not.toContain('AIzaMockTestKey9876');
    const aiCfgJson = JSON.parse(aiCfgText);
    expect(aiCfgJson.aiConfig.hasApiKey).toBe(true);
    expect(aiCfgJson.aiConfig.apiKeyMasked).toBe('••••9876');
    expect(aiCfgJson.aiConfig.chatModel).toBe('gemini-2.5-pro');
    expect(aiCfgJson.aiConfig.ttsModel).toBe('gemini-3.1-flash-tts');
    expect(aiCfgJson.aiConfig.ttsVoice).toBe('Vindemiatrix');

    // 2. Roadmap dashboard
    await expect(page.getByRole('heading', { name: 'Welcome back, Alex.' })).toBeVisible();
    await expect(page.getByText('0 of 12 completed')).toBeVisible();
    await expect(page.getByTestId('roadmap-step-1')).toContainText('Open step');
    await expect(page.getByTestId('roadmap-step-2')).toContainText('Preview · After Step 1');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-roadmap-desktop.png'), fullPage: true });

    // 3. Enforce sequential unlock (Step 2 locked before Step 1 completes)
    const lockedRes = await request.patch('/api/steps/2', { data: { completed: true } });
    expect(lockedRes.status()).toBe(409);

    await page.getByTestId('roadmap-step-2').click();
    await expect(page.getByText('Read-only preview')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark Step 2 complete' })).toBeDisabled();
    await page.getByRole('link', { name: 'Go to Step 1' }).click();

    // 4. Complete Step 1 with reflection + action + framing toggle check
    await expect(page.getByRole('heading', { name: 'Step 1' })).toBeVisible();
    const s1Text = 'Today I let go of fighting this alone and named the truth plainly.';
    await page.locator('#s1q1').fill(s1Text);
    await page.getByLabel('I completed this practical action').check();
    await page.getByRole('radio', { name: 'Inclusive' }).click();
    await expect(page.getByText(/willpower and solo rules/i)).toBeVisible();
    await page.getByRole('radio', { name: 'Traditional' }).click();
    await page.getByRole('button', { name: 'Mark Step 1 complete' }).click();
    await expect(page.getByText('Step 1 complete — Grounded in honesty')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Step 1 complete — Grounded in honesty')).toBeVisible();
    await expect(page.locator('#s1q1')).toHaveValue(s1Text);

    // 5. Complete Steps 2 through 12 sequentially
    for (let step = 2; step <= 12; step += 1) {
      await page.getByRole('link', { name: `Continue to Step ${step}` }).click();
      await expect(page.getByRole('heading', { name: `Step ${step}` })).toBeVisible();
      await page.locator(`#s${step}q1`).fill(`Honest reflection entry for Step ${step}.`);
      await page.getByRole('button', { name: `Mark Step ${step} complete` }).click();
      await expect(page.getByText(new RegExp(`Step ${step} complete`))).toBeVisible();
    }

    await page.reload();
    await expect(page.getByText('Step 12 complete — All 12 steps completed')).toBeVisible();
    await page.getByRole('link', { name: 'View progress overview' }).click();
    await expect(page.getByRole('heading', { name: 'Progress & Milestones' })).toBeVisible();
    await expect(page.getByText('12/12')).toBeVisible();

    // 6. Daily Check-in
    await page.getByRole('link', { name: 'Check-in' }).click();
    await page.getByRole('radio', { name: /Grounded/ }).click();
    await page.getByRole('radio', { name: '0', exact: true }).click();
    await page.getByLabel('One small thing I’m grateful for').fill('Calm air and honest rest');
    await page.getByLabel('Today’s steady focus').fill('Staying steady and checking in with support');
    await page.getByRole('button', { name: 'Save check-in' }).click();
    await expect(page.getByText('Calm air and honest rest')).toBeVisible();

    // 7. Gemini AI Companion: grounded conversation + persistence + separate TTS WAV audio
    await page.getByRole('link', { name: 'Companion' }).click();
    await expect(page.getByRole('heading', { name: 'Quiet Conversation' })).toBeVisible();
    await expect(page.getByText('Chat: gemini-2.5-pro')).toBeVisible();
    await expect(page.getByText('Audio: gemini-3.1-flash-tts · Vindemiatrix')).toBeVisible();

    await page
      .getByLabel('Message Stillwater companion')
      .fill('Can you remind me what helped me so far?');
    await page.getByRole('button', { name: 'Send' }).click();

    const modelReply = page.getByTestId('chat-message-model').first();
    await expect(modelReply).toContainText('gemini-2.5-pro');
    await expect(modelReply).toContainText('fighting this alone');
    await expect(modelReply).toContainText(/calm air and honest rest/i);

    // Verify TTS endpoint converts raw Gemini L16 PCM into valid RIFF/WAVE audio
    const ttsRes = await request.post('/api/ai/tts', {
      data: { text: 'Take one slow breath.' },
    });
    expect(ttsRes.ok()).toBe(true);
    expect(ttsRes.headers()['content-type']).toContain('audio/wav');
    const wavBytes = await ttsRes.body();
    expect(wavBytes.slice(0, 4).toString('ascii')).toBe('RIFF');
    expect(wavBytes.slice(8, 12).toString('ascii')).toBe('WAVE');

    // Reload and confirm conversation persisted in SQLite
    await page.reload();
    await expect(page.getByTestId('chat-message-model').first()).toContainText('fighting this alone');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-companion-chat.png'), fullPage: true });

    // 8. Optional Passphrase Encryption (AES-256-GCM)
    await page.getByRole('link', { name: 'Privacy' }).click();
    await expect(page.getByText('Saved: ••••9876')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-settings-ai.png'), fullPage: true });

    await page.getByLabel('Create passphrase').fill('still-water-2026');
    await page.getByLabel('Confirm passphrase').fill('still-water-2026');
    await page.getByRole('button', { name: 'Enable encryption' }).click();
    await expect(page.getByText('Encryption enabled. Reflections are now encrypted with AES-256-GCM.')).toBeVisible();

    const exportRes = await request.get('/api/export');
    const exportedText = await exportRes.text();
    expect(exportedText).not.toContain(s1Text);
    expect(exportedText).not.toContain('Calm air and honest rest');
    expect(exportedText).not.toContain('AIzaMockTestKey9876');
    expect(exportedText).toContain('"encrypted": true');

    // Lock vault -> Companion acknowledges locked state safely
    await page.getByRole('button', { name: 'Lock now' }).click();
    await page.goto('/companion');
    await expect(page.getByText(/Vault locked — sharing step completions/)).toBeVisible();

    // Step 1 unlock flow still works
    await page.goto('/steps/1');
    await expect(page.getByText('Unlock to view or write your Step reflections')).toBeVisible();
    await page.getByLabel('Vault passphrase').fill('incorrect-pass');
    await page.getByRole('button', { name: 'Unlock reflections' }).click();
    await expect(page.getByText('That passphrase did not unlock your vault')).toBeVisible();
    await page.getByLabel('Vault passphrase').fill('still-water-2026');
    await page.getByRole('button', { name: 'Unlock reflections' }).click();
    await expect(page.locator('#s1q1')).toHaveValue(s1Text);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(thirdPartyUrls).toEqual([]);
  });
});
