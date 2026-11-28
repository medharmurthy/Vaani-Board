import { Router, json } from 'express';
import { z } from 'zod';
import { LANGUAGE_PROFILES } from '../utils/languages';
import { MAX_VOICE_SECONDS, MAX_VOICE_WAV_BYTES, MIN_VOICE_SECONDS, pcmWavDuration } from '../utils/voiceAudio';

export const voiceRouter = Router();
const maxBase64Length = Math.ceil(MAX_VOICE_WAV_BYTES / 3) * 4;
voiceRouter.use(json({ limit: maxBase64Length + 1024 }));

const WISPR_TRANSCRIBE_URL = 'https://platform-api.wisprflow.ai/api/v1/dash/api';
const classroomWords = [
  'Vaani Board', 'Hinglish', 'NCERT', 'Mermaid', 'KaTeX', 'Exploration', 'Ganita Manjari',
  'pancreas', 'oesophagus', 'photosynthesis', 'chlorophyll', 'evapotranspiration',
];
const request = z.object({
  base64Audio: z.string().min(1).max(maxBase64Length),
  language: z.string().refine(code => Object.hasOwn(LANGUAGE_PROFILES, code)).default('en'),
  mode: z.enum(['command', 'dictate']).default('command'),
});

const providerErrors: Record<number, { status: number; code: string; error: string }> = {
  401: { status: 502, code: 'wispr_access', error: 'Wispr Flow rejected the API key. Check your Developer Platform credentials, or use text input.' },
  403: { status: 502, code: 'wispr_access', error: 'Wispr Flow API access was denied. Check your organization approval, or use text input.' },
  429: { status: 429, code: 'wispr_limit', error: 'Wispr Flow has reached its rate or usage limit. Retry or use text input.' },
};

voiceRouter.get('/status', (_req, res) => res.json({
  provider: 'wispr', configured: Boolean(process.env.WISPR_API_KEY?.trim()),
  lessonLanguages: Object.keys(LANGUAGE_PROFILES), fallback: 'text', readAloud: 'browser',
}));

voiceRouter.post('/stt', async (req, res) => {
  const parsed = request.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid voice request. Use a 16 kHz PCM WAV recording.' });
  const { base64Audio, language, mode } = parsed.data;
  if (base64Audio.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Audio)) {
    return res.status(400).json({ error: 'Audio must be base64-encoded PCM WAV.' });
  }

  const bytes = Buffer.from(base64Audio, 'base64');
  const duration = pcmWavDuration(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  if (duration === null) return res.status(400).json({ error: 'Audio must be mono, 16-bit PCM WAV at 16 kHz.' });
  if (duration < MIN_VOICE_SECONDS) return res.sendStatus(204);
  if (duration > MAX_VOICE_SECONDS) return res.status(413).json({ error: 'Audio must be at most two minutes.' });

  const key = process.env.WISPR_API_KEY?.trim();
  if (!key) return res.status(503).json({
    code: 'missing_key', error: 'Wispr Flow API access is not configured. Set WISPR_API_KEY on the server, or use text input.',
  });

  const controller = new AbortController();
  const cancel = () => controller.abort();
  res.on('close', cancel);
  try {
    // Include Hindi and English hints so choosing a lesson language does not force one spoken language.
    const hints = [...new Set([language === 'od' ? 'or' : language, 'hi', 'en'])];
    const response = await fetch(WISPR_TRANSCRIBE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        audio: base64Audio, language: hints,
        context: { app: { name: 'Vaani Board', type: mode === 'command' ? 'ai' : 'other' }, dictionary_context: classroomWords },
      }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(35_000)]),
    });
    if (!response.ok) {
      const failure = providerErrors[response.status] || {
        status: 502, code: 'wispr_failed', error: 'Wispr Flow could not transcribe the recording. Retry or use text input.',
      };
      return res.status(failure.status).json({ code: failure.code, error: failure.error });
    }
    const result = await response.json();
    if (typeof result.text !== 'string' || !result.text.trim()) {
      return res.status(422).json({ code: 'no_speech', error: 'No speech recognised. Speak again or type your command.' });
    }
    return res.set('Cache-Control', 'no-store').json({
      text: result.text, language: typeof result.detected_language === 'string' ? result.detected_language : null, engine: 'wispr',
    });
  } catch {
    if (controller.signal.aborted) return;
    return res.status(502).json({ code: 'wispr_failed', error: 'Wispr Flow is unavailable. Retry or use text input.' });
  } finally {
    res.off('close', cancel);
  }
});
