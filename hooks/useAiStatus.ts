import { useState, useEffect } from 'react';
import { CONFIG } from '../constants';
import { useStore } from '../store';
import { aiRequestHeaders, useBrowserAiKeys } from '../services/browserAiKeys';

export interface AiStatus {
  mode: 'chatgpt' | 'cline' | 'gemini' | 'ollama' | 'vertex' | 'unavailable';
  model: string;
  online: boolean;
  verified?: boolean;
  message?: string;
  reason?: string;
  checkedAt?: number;
  ollamaStatus?: { online: boolean; hasModel: boolean; models: string[]; activeModel?: string };
  geminiStatus?: { online: boolean; reason: string };
  vertexStatus?: { online: boolean; reason: string };
}

export const useAiStatus = () => {
  const { aiPreference, ollamaBaseUrl, selectedOllamaModel, selectedVertexModel, selectedGeminiModel } = useStore();
  const browserKey = useBrowserAiKeys(state =>
    aiPreference === 'gemini' || aiPreference === 'cline' ? state.keys[aiPreference] : undefined);
  const [status, setStatus] = useState<AiStatus>({
    mode: 'unavailable',
    model: '',
    online: false
  });

  useEffect(() => {
    let alive = true;
    let latestRequest = 0;
    const fetchStatus = async () => {
      const request = ++latestRequest;
      try {
        const apiUrl = (import.meta as any).env.VITE_API_URL || '';
        const res = await fetch(`${apiUrl}/api/ai/status`, {
          method: 'POST',
          signal: AbortSignal.timeout(10000),
          headers: aiRequestHeaders(`${apiUrl}/api/ai/status`, aiPreference),
          body: JSON.stringify({ aiPreference, ollamaBaseUrl, selectedOllamaModel, selectedVertexModel, selectedGeminiModel })
        });

        if (res.ok) {
          const data = await res.json();
          if (alive && request === latestRequest) setStatus({ ...data, checkedAt: Date.now() });
        } else {
          if (alive && request === latestRequest) setStatus(s => ({ ...s, online: false, mode: 'unavailable', reason: `http_${res.status}`, checkedAt: Date.now() }));
        }
      } catch (e) {
        if (alive && request === latestRequest) setStatus(s => ({ ...s, online: false, mode: 'unavailable', reason: 'network', checkedAt: Date.now() }));
      }
    };

    fetchStatus();
    window.addEventListener('online', fetchStatus);
    window.addEventListener('offline', fetchStatus);
    window.addEventListener('vaani:ai-health-changed', fetchStatus);
    const interval = setInterval(fetchStatus, CONFIG.ui.aiStatusPollIntervalMs);
    return () => {
      alive = false;
      clearInterval(interval);
      window.removeEventListener('online', fetchStatus);
      window.removeEventListener('offline', fetchStatus);
      window.removeEventListener('vaani:ai-health-changed', fetchStatus);
    };
  }, [aiPreference, selectedOllamaModel, selectedGeminiModel, selectedVertexModel, ollamaBaseUrl, browserKey]);

  return status;
};
