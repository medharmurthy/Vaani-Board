import type { SupportedLanguage, VoiceEngine } from '../types';
import { LANGUAGE_PROFILES } from '../utils/languages';
import { encodePcmWav, MAX_VOICE_SECONDS, MIN_VOICE_SECONDS, VOICE_SAMPLE_RATE } from '../utils/voiceAudio';
import { transcribeWithWhisper } from './whisper';

export interface VoiceTranscript {
  text: string;
  language: string | null;
}

export function speechLanguageCode(configuredLanguage: string, engine: VoiceEngine = 'indicconformer'): SupportedLanguage {
  const code = configuredLanguage.split('-')[0];
  return code !== (engine === 'whisper' ? 'od' : 'en') && Object.hasOwn(LANGUAGE_PROFILES, code) ? code as SupportedLanguage : 'hi';
}

export class VoiceTranscriptionError extends Error {
  constructor(message: string, public readonly code?: string) {
    super(message);
  }
}

export function recordAudio(stream: MediaStream): MediaRecorder {
  const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
  return new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
}

export function monitorAudio(stream: MediaStream, onSample: (rms: number, spectrum: Uint8Array) => void): () => void {
  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  const silentOutput = context.createGain();
  analyser.fftSize = 512;
  silentOutput.gain.value = 0;
  source.connect(analyser);
  analyser.connect(silentOutput);
  silentOutput.connect(context.destination);
  void context.resume().catch(() => {});

  const samples = new Float32Array(analyser.fftSize);
  const interval = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
    const spectrum = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(spectrum);
    onSample(rms, spectrum);
  }, 60);
  return () => {
    clearInterval(interval);
    source.disconnect();
    analyser.disconnect();
    silentOutput.disconnect();
    void context.close().catch(() => {});
  };
}

interface AudioRange { startSeconds: number; endSeconds: number }

async function toSpeechSamples(blob: Blob, range?: AudioRange): Promise<Float32Array | null> {
  if (!blob.size) return null;
  if (blob.size > 12_000_000) throw new VoiceTranscriptionError('Choose an audio file under 12 MB.');
  const context = new AudioContext();
  let buffer: AudioBuffer;
  try {
    buffer = await context.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new VoiceTranscriptionError('This recording could not be read. Try WAV, MP3, or WebM audio.');
  } finally {
    await context.close().catch(() => {});
  }

  if (buffer.duration > MAX_VOICE_SECONDS) throw new VoiceTranscriptionError('Choose an audio clip of two minutes or less.');
  const start = range?.startSeconds || 0;
  const duration = Math.min(buffer.duration, range?.endSeconds ?? buffer.duration) - start;
  if (duration < MIN_VOICE_SECONDS) return null;
  const offline = new OfflineAudioContext(1, Math.round(duration * VOICE_SAMPLE_RATE), VOICE_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start(0, start);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new VoiceTranscriptionError('The recording could not be encoded.'));
    reader.readAsDataURL(blob);
  });
}

export async function transcribeAudio(
  blob: Blob,
  language: SupportedLanguage,
  mode: 'command' | 'dictate',
  signal?: AbortSignal,
  range?: AudioRange,
  engine: VoiceEngine = 'indicconformer',
): Promise<VoiceTranscript | null> {
  const samples = await toSpeechSamples(blob, range);
  if (!samples) return null;
  signal?.throwIfAborted();
  if (engine === 'whisper') {
    const text = await transcribeWithWhisper(samples, language, signal);
    if (!text) throw new VoiceTranscriptionError('No speech recognised. Speak again or type your command.', 'no_speech');
    return { text, language };
  }
  const base64Audio = await base64Of(new Blob([encodePcmWav(samples)], { type: 'audio/wav' }));
  const response = await fetch('/api/voice/stt', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base64Audio, language, mode }), signal,
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new VoiceTranscriptionError(data.error || 'IndicConformer is unavailable. Retry or use text input.', data.code);
  return typeof data.text === 'string' && data.text.trim() ? data : null;
}
