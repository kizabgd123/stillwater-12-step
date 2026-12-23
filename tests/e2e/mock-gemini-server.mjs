import http from 'node:http';

const PORT = 4199;

function makePcmTone(durationMs = 250, sampleRate = 24000) {
  const numSamples = Math.floor((sampleRate * durationMs) / 1000);
  const buf = Buffer.alloc(numSamples * 2);
  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 4000);
    buf.writeInt16LE(sample, i * 2);
  }
  return buf;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  const apiKey = req.headers['x-goog-api-key'];
  if (!apiKey || typeof apiKey !== 'string' || !apiKey.startsWith('AIza')) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Invalid mock API key.' } }));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/v1beta/models') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        models: [
          {
            name: 'models/gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            description: 'Fast conversational model',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-2.5-pro',
            displayName: 'Gemini 2.5 Pro',
            description: 'Deeper reasoning model',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-2.5-flash-preview-tts',
            displayName: 'Gemini 2.5 Flash TTS',
            description: 'Fast text-to-audio model',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-3.1-flash-tts',
            displayName: 'Gemini 3.1 Flash TTS',
            description: 'Dedicated flash TTS model',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/text-embedding-004',
            displayName: 'Embedding Model',
            supportedGenerationMethods: ['embedContent'],
          },
        ],
      })
    );
    return;
  }

  if (req.method === 'POST' && url.pathname.endsWith(':generateContent')) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));

    const isTts = body?.generationConfig?.responseModalities?.includes('AUDIO');
    if (isTts) {
      const voice = body?.generationConfig?.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName;
      if (!voice) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Missing TTS voiceName.' } }));
        return;
      }
      const pcm = makePcmTone(250, 24000);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/L16;rate=24000',
                      data: pcm.toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
        })
      );
      return;
    }

    const systemText = body?.systemInstruction?.parts?.[0]?.text ?? '';
    const hasStep1 = systemText.includes('fighting this alone');
    const hasCheckin = systemText.includes('Calm air and honest rest');
    const modelName = decodeURIComponent(url.pathname.split('/')[3] ?? '').replace(':generateContent', '');
    const reply = `I hear you (${modelName}). ${
      hasStep1 ? 'I remember you wrote about letting go of fighting this alone in Step 1. ' : ''
    }${
      hasCheckin ? 'And today you felt grateful for calm air and honest rest. ' : ''
    }Take one steady breath—what feels most helpful right now?`;

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: reply }],
            },
          },
        ],
      })
    );
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: { message: 'Not found' } }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Mock Gemini server listening on http://127.0.0.1:${PORT}`);
});
