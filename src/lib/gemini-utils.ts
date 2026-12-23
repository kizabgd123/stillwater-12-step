import type { AiModelOption } from './types';

export const DEFAULT_CHAT_MODEL = 'gemini-2.5-flash';
export const DEFAULT_TTS_MODEL = 'gemini-2.5-flash-preview-tts';
export const DEFAULT_TTS_VOICE = 'Kore';

export const SUGGESTED_CHAT_MODELS: AiModelOption[] = [
  {
    id: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
    description: 'Fast, empathetic, balanced for daily recovery conversations.',
  },
  {
    id: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    description: 'Deeper reasoning for multi-step inventory reflections.',
  },
  {
    id: 'gemini-2.0-flash',
    displayName: 'Gemini 2.0 Flash',
    description: 'Lightweight conversational option.',
  },
];

export const SUGGESTED_TTS_MODELS: AiModelOption[] = [
  {
    id: 'gemini-2.5-flash-preview-tts',
    displayName: 'Gemini 2.5 Flash TTS',
    description: 'Natural, low-latency text-to-audio synthesis.',
  },
  {
    id: 'gemini-2.5-pro-preview-tts',
    displayName: 'Gemini 2.5 Pro TTS',
    description: 'Expressive studio-quality spoken reflection.',
  },
  {
    id: 'gemini-3.1-flash-tts',
    displayName: 'Gemini 3.1 Flash TTS',
    description: 'Dedicated flash-class Gemini TTS model.',
  },
];

export const GEMINI_VOICES: Array<{ id: string; tone: string }> = [
  { id: 'Kore', tone: 'Warm & steady' },
  { id: 'Vindemiatrix', tone: 'Gentle & calm' },
  { id: 'Sulafat', tone: 'Warm & grounding' },
  { id: 'Achernar', tone: 'Soft & quiet' },
  { id: 'Aoede', tone: 'Breezy & light' },
  { id: 'Callirrhoe', tone: 'Easy-going' },
  { id: 'Iapetus', tone: 'Clear & neutral' },
  { id: 'Schedar', tone: 'Even & composed' },
  { id: 'Charon', tone: 'Calm & informative' },
  { id: 'Zephyr', tone: 'Bright & reassuring' },
  { id: 'Puck', tone: 'Upbeat & friendly' },
  { id: 'Despina', tone: 'Smooth & relaxed' },
];

export function maskApiKey(key: string | null | undefined): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

/**
 * Extracts a Gemini API key from pasted text or an uploaded .txt / .env / .json file.
 */
export function parseApiKeyInput(rawText: string): string | null {
  const text = rawText.trim();
  if (!text) return null;

  // JSON format: { "apiKey": "..." } or { "GEMINI_API_KEY": "..." } etc.
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      for (const candidateKey of [
        'apiKey',
        'api_key',
        'geminiApiKey',
        'GEMINI_API_KEY',
        'GOOGLE_API_KEY',
        'key',
      ]) {
        const value = obj[candidateKey];
        if (typeof value === 'string' && value.trim().length > 0) {
          return value.trim();
        }
      }
    } catch {
      // fall through to line parsing
    }
  }

  // .env format: GEMINI_API_KEY=... or GOOGLE_API_KEY=...
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const envMatch = trimmed.match(
      /^(?:export\s+)?(?:GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_GENAI_API_KEY|API_KEY)\s*=\s*["']?([^"'\s#]+)["']?/i
    );
    if (envMatch?.[1]) {
      return envMatch[1].trim();
    }
  }

  // Plain single-token key file
  const firstNonEmpty = lines.map((l) => l.trim()).find((l) => l.length > 0 && !l.startsWith('#'));
  if (firstNonEmpty && !/\s/.test(firstNonEmpty) && firstNonEmpty.length >= 10) {
    return firstNonEmpty;
  }

  return null;
}

export function normalizeModelId(modelId: string): string {
  return modelId.trim().replace(/^models\//i, '');
}

export function parseSampleRate(mimeType: string, fallback = 24000): number {
  const match = mimeType.match(/rate=(\d+)/i);
  if (match?.[1]) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000) {
      return parsed;
    }
  }
  return fallback;
}

/**
 * Wraps raw 16-bit signed little-endian mono PCM bytes into a standard playable WAV container.
 */
export function pcmToWav(
  pcmBytes: Uint8Array,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Uint8Array {
  const headerLength = 44;
  const wav = new Uint8Array(headerLength + pcmBytes.byteLength);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcmBytes.byteLength, true);
  wav.set(pcmBytes, headerLength);

  return wav;
}

export function isRawPcmMimeType(mimeType: string): boolean {
  const lower = mimeType.toLowerCase();
  return lower.includes('audio/l16') || lower.includes('audio/pcm') || lower.includes('audio/raw');
}
