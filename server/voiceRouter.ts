import { Router, json } from 'express';
import { z } from 'zod';
import { LANGUAGE_PROFILES } from '../utils/languages';
import { MAX_VOICE_SECONDS, MAX_VOICE_WAV_BYTES, MIN_VOICE_SECONDS, pcmWavDuration } from '../utils/voiceAudio';

export const voiceRouter = Router();
const maxBase64Length = Math.ceil(MAX_VOICE_WAV_BYTES / 3) * 4;
voiceRouter.use(json({ limit: maxBase64Length + 1024 }));

const DEFAULT_LOCAL_ASR_URL = 'http://127.0.0.1:8080/inference';
const classroomWords = [
  'Vaani Board', 'Hinglish', 'NCERT', 'Mermaid', 'KaTeX', 'Exploration', 'Ganita Manjari',
  'pancreas', 'oesophagus', 'photosynthesis', 'chlorophyll', 'evapotranspiration',
];
const request = z.object({
  base64Audio: z.string().min(1).max(maxBase64Length),
  language: z.string().refine(code => Object.hasOwn(LANGUAGE_PROFILES, code)).default('en'),
  mode: z.enum(['command', 'dictate']).default('command'),
});

const localAsrUrl = () => process.env.LOCAL_ASR_URL?.trim() || DEFAULT_LOCAL_ASR_URL;

voiceRouter.get('/status', async (_req, res) => {
  let configured = false;
  try {
    const endpoint = new URL(localAsrUrl());
    endpoint.pathname = '/';
    endpoint.search = '';
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(1200) });
    configured = response.ok;
  } catch {}
  return res.json({ provider: 'whisper.cpp', configured, local: true,
    lessonLanguages: Object.keys(LANGUAGE_PROFILES), fallback: 'text', readAloud: 'browser' });
});

voiceRouter.post('/stt', async (req, res) => {
  const parsed = request.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid voice request. Use a 16 kHz PCM WAV recording.' });
  const { base64Audio } = parsed.data;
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
    // Whisper auto-detects the spoken language. Do not force the lesson language:
    // teachers commonly speak a different language or code-switch while teaching.
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'voice.wav');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    form.append('language', 'auto');
    form.append('detect_language', 'true');
    form.append('prompt', classroomWords.join(', '));
    const response = await fetch(localAsrUrl(), {
      method: 'POST', body: form,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)]),
    });
    if (!response.ok) {
      return res.status(502).json({ code: 'local_asr_failed', error: 'Local speech recognition failed. Check that the Whisper server is running, or type your command.' });
    }
    const result = await response.json();
    if (typeof result.text !== 'string' || !result.text.trim()) {
      return res.status(422).json({ code: 'no_speech', error: 'No speech recognised. Speak again or type your command.' });
    }
    return res.set('Cache-Control', 'no-store').json({
      text: result.text, language: typeof result.language === 'string' ? result.language : null, engine: 'whisper.cpp',
    });
  } catch {
    if (controller.signal.aborted) return;
    return res.status(503).json({ code: 'local_asr_unavailable', error: 'Local speech recognition is unavailable. Start the Whisper server, then retry or type your command.' });
  } finally {
    res.off('close', cancel);
  }
});
