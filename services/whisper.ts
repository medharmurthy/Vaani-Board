import { create } from 'zustand';
import type { SupportedLanguage } from '../types';
import { WHISPER_CACHE, WHISPER_READY_MARKER, type WhisperRequest, type WhisperResponse } from './whisperProtocol';

interface WhisperStatus {
  state: 'checking' | 'missing' | 'downloading' | 'ready';
  progress: number;
  error?: string;
}

export const useWhisper = create<WhisperStatus>(() => ({ state: 'checking', progress: 0 }));
let worker: Worker | undefined;
let nextRequestId = 0;

export const whisperSupported = () =>
  typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined' && typeof caches !== 'undefined';

export async function checkWhisperDownload() {
  if (useWhisper.getState().state !== 'checking') return;
  const cached = whisperSupported() && await caches.match(WHISPER_READY_MARKER, { cacheName: WHISPER_CACHE })
    .catch(() => undefined);
  if (useWhisper.getState().state === 'checking') useWhisper.setState({ state: cached ? 'ready' : 'missing' });
}

type RequestPayload = { type: 'download' } | { type: 'transcribe'; samples: Float32Array; language: SupportedLanguage };

function requestWhisper(payload: RequestPayload, signal?: AbortSignal): Promise<string | undefined> {
  signal?.throwIfAborted();
  const currentWorker = worker ??= new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
  const id = ++nextRequestId;

  return new Promise((resolve, reject) => {
    function cleanup() {
      currentWorker.removeEventListener('message', onMessage);
      currentWorker.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    }
    function onAbort() {
      cleanup();
      reject(signal?.reason);
    }
    function onError() {
      cleanup();
      if (worker === currentWorker) {
        worker = undefined;
        currentWorker.terminate();
      }
      reject(new Error('This browser could not start Whisper. Try a recent browser with WebAssembly support.'));
    }
    function onMessage({ data }: MessageEvent<WhisperResponse>) {
      if (data.id !== id) return;
      if (data.type === 'progress') {
        useWhisper.setState({ progress: data.percent });
        return;
      }
      cleanup();
      if (data.type === 'done') resolve(data.text);
      else {
        if (data.code === 'download') useWhisper.setState({ state: 'missing', error: data.message });
        reject(new Error(data.message));
      }
    }
    currentWorker.addEventListener('message', onMessage);
    currentWorker.addEventListener('error', onError);
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const request: WhisperRequest = { ...payload, id };
      currentWorker.postMessage(request, payload.type === 'transcribe' ? [payload.samples.buffer as ArrayBuffer] : []);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export async function downloadWhisper() {
  if (!whisperSupported() || useWhisper.getState().state === 'downloading') return;
  useWhisper.setState({ state: 'downloading', progress: 0, error: undefined });
  try {
    await requestWhisper({ type: 'download' });
    useWhisper.setState({ state: 'ready', progress: 100 });
  } catch (error) {
    useWhisper.setState({ state: 'missing', error: error instanceof Error ? error.message : 'Whisper download failed.' });
  }
}

export async function transcribeWithWhisper(samples: Float32Array, language: SupportedLanguage, signal?: AbortSignal) {
  if (useWhisper.getState().state !== 'ready') throw new Error('Download Whisper in Voice settings before recording.');
  return requestWhisper({ type: 'transcribe', samples, language }, signal);
}
