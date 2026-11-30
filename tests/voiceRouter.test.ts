// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import { voiceRouter } from '../server/voiceRouter';
import { encodePcmWav, VOICE_SAMPLE_RATE } from '../utils/voiceAudio';

let server: Server;
const clientFetch = globalThis.fetch;
const wav = (seconds: number) => Buffer.from(encodePcmWav(new Float32Array(seconds * VOICE_SAMPLE_RATE))).toString('base64');

async function voiceUrl() {
  const app = express();
  app.use('/voice', voiceRouter);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing server address');
  return `http://127.0.0.1:${address.port}/voice`;
}

const submit = (url: string, body: object) => clientFetch(`${url}/stt`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language: 'hi', ...body }),
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
});

describe('IndicConformer voice interface', () => {
  it('sends multipart PCM audio and preserves the final text', async () => {
    vi.stubEnv('INDIC_ASR_URL', 'http://127.0.0.1:8081/transcribe');
    const url = await voiceUrl();
    const audio = wav(0.5);
    const text = ' बोर्ड पर quiz बनाओ। ';
    const provider = vi.fn(async (_endpoint: string, _init: RequestInit) => Response.json({ text }));
    vi.stubGlobal('fetch', provider);
    const response = await submit(url, { base64Audio: audio, language: 'ta' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text, language: 'ta', engine: 'ai4bharat-indicconformer' });
    expect(provider).toHaveBeenCalledOnce();
    const [endpoint, init] = provider.mock.calls[0];
    expect(endpoint).toBe('http://127.0.0.1:8081/transcribe');
    const form = init.body as FormData;
    expect(form.get('language')).toBe('ta');
    const file = form.get('file') as Blob;
    expect(file.type).toBe('audio/wav');
    expect(Buffer.from(await file.arrayBuffer()).toString('base64')).toBe(audio);
  });

  it('rejects malformed audio and ignores clips under 400 ms before requesting transcription', async () => {
    vi.stubEnv('INDIC_ASR_URL', 'http://127.0.0.1:8081/transcribe');
    const url = await voiceUrl();
    const provider = vi.fn();
    vi.stubGlobal('fetch', provider);
    expect((await submit(url, { base64Audio: 'YWJjZA==' })).status).toBe(400);
    expect((await submit(url, { base64Audio: wav(0.39) })).status).toBe(204);
    expect((await submit(url, { base64Audio: wav(120.1) })).status).toBe(413);
    expect(provider).not.toHaveBeenCalled();
  });

  it('reports an unavailable local service alongside typed and browser read-aloud support', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Local service unavailable')));
    const url = await voiceUrl();
    expect(await (await clientFetch(`${url}/status`)).json()).toMatchObject({
      provider: 'ai4bharat-indicconformer', configured: false, fallback: 'text', readAloud: 'browser',
    });
    const response = await submit(url, { base64Audio: wav(0.5) });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'indic_asr_unavailable' });
  });

  it('keeps provider errors private and rejects a blank final result', async () => {
    vi.stubEnv('INDIC_ASR_URL', 'http://127.0.0.1:8081/transcribe');
    const url = await voiceUrl();
    const provider = vi.fn().mockResolvedValueOnce(Response.json({ text: '  ' }))
      .mockResolvedValueOnce(new Response('credential-shaped provider error', { status: 401 }));
    vi.stubGlobal('fetch', provider);
    const empty = await submit(url, { base64Audio: wav(0.5) });
    expect(empty.status).toBe(422);
    expect(await empty.json()).toMatchObject({ code: 'no_speech' });
    const failed = await submit(url, { base64Audio: wav(0.5) });
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain('credential-shaped provider error');
  });
});
