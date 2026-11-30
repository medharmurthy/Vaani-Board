import { create } from 'zustand';
import type { AiPreference } from '../types';

export type BrowserKeyProvider = 'gemini' | 'cline';

interface BrowserAiKeys {
  keys: Partial<Record<BrowserKeyProvider, string>>;
  setKey: (provider: BrowserKeyProvider, key: string) => void;
}

// Keep credentials out of persisted settings, board sessions, and other tabs.
export const useBrowserAiKeys = create<BrowserAiKeys>(set => ({
  keys: {},
  setKey: (provider, key) => set(state => ({ keys: { ...state.keys, [provider]: key || undefined } })),
}));

export function aiRequestHeaders(url: string, provider: AiPreference): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = provider === 'gemini' || provider === 'cline' ? useBrowserAiKeys.getState().keys[provider] : undefined;
  if (key) {
    if (!window.isSecureContext || new URL(url, window.location.href).origin !== window.location.origin) {
      throw new Error('Browser API keys require HTTPS or localhost and a same-origin AI server.');
    }
    headers['X-Vaani-Api-Key'] = key;
  }
  return headers;
}
