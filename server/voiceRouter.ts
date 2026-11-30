import { Router, json } from 'express';
import { z } from 'zod';
import { LANGUAGE_PROFILES } from '../utils/languages';
import { MAX_VOICE_SECONDS, MAX_VOICE_WAV_BYTES, MIN_VOICE_SECONDS, pcmWavDuration } from '../utils/voiceAudio';

export const voiceRouter = Router();
const maxBase64Length = Math.ceil(MAX_VOICE_WAV_BYTES / 3) * 4;
voiceRouter.use(json({ limit: maxBase64Length + 1024 }));

const DEFAULT_INDIC_ASR_URL = 'http://127.0.0.1:8081/transcribe';
const indicLanguageCodes: Partial<Record<keyof typeof LANGUAGE_PROFILES, string>> = {
  hi: 'hi', bn: 'bn', ta: 'ta', te: 'te', mr: 'mr', gu: 'gu', kn: 'kn', ml: 'ml', od: 'or', pa: 'pa',
};
const request = z.object({
  base64Audio: z.string().min(1).max(maxBase64Length),
  language: z.string().refine(code => Object.hasOwn(LANGUAGE_PROFILES, code)).default('en'),
  mode: z.enum(['command', 'dictate']).default('command'),
});

const indicAsrUrl = () => process.env.INDIC_ASR_URL?.trim() || DEFAULT_INDIC_ASR_URL;

voiceRouter.get('/status', async (_req, res) => {
  let configured = false;
  try {
    const endpoint = new URL(indicAsrUrl());
    endpoint.pathname = '/health';
    endpoint.search = '';
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(1200) });
    const status = response.ok ? await response.json() : null;
    configured = status?.ready === true;
  } catch {}
  return res.json({ provider: 'ai4bharat-indicconformer', configured, local: true,
    speechLanguages: Object.keys(indicLanguageCodes), fallback: 'text', readAloud: 'browser' });
});

voiceRouter.post('/stt', async (req, res) => {
  const parsed = request.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid voice request. Use a 16 kHz PCM WAV recording.' });
  const { base64Audio, language } = parsed.data;
  const indicLanguage = indicLanguageCodes[language as keyof typeof LANGUAGE_PROFILES];
  if (!indicLanguage) return res.status(400).json({
    code: 'unsupported_speech_language',
    error: 'Choose an Indian speech language in Settings → Voice. English speech recognition is not provided by IndicConformer.',
  });
  if (base64Audio.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Audio)) {
    return res.status(400).json({ error: 'Audio must be base64-encoded PCM WAV.' });
  }

  const bytes = Buffer.from(base64Audio, 'base64');
  const duration = pcmWavDuration(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  if (duration === null) return res.status(400).json({ error: 'Audio must be mono, 16-bit PCM WAV at 16 kHz.' });
  if (duration < MIN_VOICE_SECONDS) return res.sendStatus(204);
  if (duration > MAX_VOICE_SECONDS) return res.status(413).json({ error: 'Audio must be at most two minutes.' });

  const controller = new AbortController();
  const cancel = () => controller.abort();
  res.on('close', cancel);
  try {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'voice.wav');
    form.append('language', indicLanguage);
    const response = await fetch(indicAsrUrl(), {
      method: 'POST', body: form,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]),
    });
    if (!response.ok) {
      return res.status(502).json({ code: 'indic_asr_failed', error: 'IndicConformer could not transcribe this recording. Check its terminal for errors, or try again.' });
    }
    const result = await response.json();
    if (typeof result.text !== 'string' || !result.text.trim()) {
      return res.status(422).json({ code: 'no_speech', error: 'No speech recognised. Speak again or type your command.' });
    }
    return res.set('Cache-Control', 'no-store').json({
      text: result.text, language: indicLanguage, engine: 'ai4bharat-indicconformer',
    });
  } catch {
    if (controller.signal.aborted) return;
    return res.status(503).json({ code: 'indic_asr_unavailable', error: 'IndicConformer is unavailable or took too long. Check that its Python server is running, then retry.' });
  } finally {
    res.off('close', cancel);
  }
});
