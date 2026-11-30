import type { SupportedLanguage } from '../types';

export const WHISPER_CACHE = 'vaani-whisper-tiny-v1';
export const WHISPER_READY_MARKER = '/.vaani/whisper-tiny-ready';

export type WhisperRequest = { id: number } & (
  | { type: 'download' }
  | { type: 'transcribe'; samples: Float32Array; language: SupportedLanguage }
);

export type WhisperResponse =
  | { id: number; type: 'progress'; percent: number }
  | { id: number; type: 'done'; text?: string }
  | { id: number; type: 'error'; code: 'download' | 'transcribe'; message: string };
