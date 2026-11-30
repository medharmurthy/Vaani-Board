import { CanvasObjectData } from "../types";
import { useStore } from "../store";
import { CONFIG } from "../constants";
import { aiRequestHeaders } from "./browserAiKeys";

export interface ViewportBounds {
  width: number;
  height: number;
}

export type AiErrorCode = 'invalid_key' | 'no_internet' | 'rate_limited' | 'model_not_found' | 'local_unavailable' | 'server_error' | 'billing_required' | 'missing_key' | 'provider_error' | 'request_timeout';

export class AiServiceError extends Error {
  code: AiErrorCode;
  retryable: boolean;
  status: number;

  constructor(message: string, code: AiErrorCode = 'server_error', status = 500, retryable = false) {
    super(message);
    this.name = 'AiServiceError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const friendlyMessageForStatus = (status: number, fallback?: string) => {
  if (fallback) return fallback;
  if (status === 401 || status === 403) return 'The API key or AI service permissions are invalid.';
  if (status === 404) return 'The selected AI model was not found.';
  if (status === 429) return 'The AI quota has been reached. Please try again shortly.';
  if (status >= 500) return 'The AI service is unavailable.';
  return 'The AI request could not be processed.';
};

const parseAiError = async (response: Response): Promise<AiServiceError> => {
  let body: any = null;
  try {
    body = await response.json();
  } catch {
    try {
      body = { error: await response.text() };
    } catch {
      body = null;
    }
  }

  const code = (body?.code || (response.status === 429 ? 'rate_limited' : response.status === 404 ? 'model_not_found' : response.status === 401 || response.status === 403 ? 'invalid_key' : 'server_error')) as AiErrorCode;
  const message = friendlyMessageForStatus(response.status, body?.error);
  const retryable = Boolean(body?.retryable ?? (response.status === 429 || response.status >= 500 || response.status === 503));
  return new AiServiceError(message, code, response.status, retryable);
};

const requestJson = async <T>(url: string, init: RequestInit = { method: 'GET' }, retries = CONFIG.ai.request.retryCount): Promise<T> => {
  for (let attempt = 0; attempt <= retries; attempt++) {
    // If user already aborted the operation, stop immediately
    if (init.signal?.aborted) {
      throw new DOMException('Request cancelled by the user.', 'AbortError');
    }

    const controller = new AbortController();
    const timeoutMs = 120000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    // Forward caller's abort signal to local controller
    const onCallerAbort = () => controller.abort();
    if (init.signal) {
      init.signal.addEventListener('abort', onCallerAbort, { once: true });
    }

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (init.signal) {
        init.signal.removeEventListener('abort', onCallerAbort);
      }

      if (!response.ok) {
        const error = await parseAiError(response);
        if (/\/api\/ai\/(generate|tool-content)$/.test(url)) window.dispatchEvent(new Event('vaani:ai-health-changed'));
        if (!error.retryable || attempt === retries || init.signal?.aborted) throw error;
        await wait(CONFIG.ai.request.retryBaseDelayMs * Math.pow(2, attempt));
        continue;
      }
      const data = await response.json();
      if (/\/api\/ai\/(generate|tool-content)$/.test(url) && data.engine === 'cline') window.dispatchEvent(new Event('vaani:ai-health-changed'));
      return data;
    } catch (error: any) {
      clearTimeout(timeoutId);
      if (init.signal) {
        init.signal.removeEventListener('abort', onCallerAbort);
      }

      // If user aborted, throw immediately without retrying
      if (init.signal?.aborted || error.name === 'AbortError' && init.signal?.aborted) {
        throw new DOMException('Permintaan dibatalkan oleh pengguna.', 'AbortError');
      }

      if (error instanceof AiServiceError) throw error;
      
      if (error.name === 'AbortError') {
        throw new AiServiceError(
          'The AI request timed out after 120 seconds. Please try again.',
          'server_error',
          408,
          false
        );
      }

      const networkError = new AiServiceError(
        'Could not connect to the AI service. Check your internet connection or local server.',
        'no_internet',
        0,
        true
      );
      if (attempt === retries || init.signal?.aborted) throw networkError;
      await wait(CONFIG.ai.request.retryBaseDelayMs * Math.pow(2, attempt));
    }
  }

  throw new AiServiceError('The AI request failed after several attempts.', 'server_error', 500, false);
};

export const generateAgentActions = async (
  prompt: string,
  canvasImageBase64: string,
  canvasObjects: CanvasObjectData[],
  viewport: ViewportBounds,
  highResInputImage?: string | null,
  history: { role: 'user' | 'model'; text: string }[] = [],
  pageContext?: { current: number; total: number },
  domElements: Record<string, any> = {},
  intent?: string,
  forceTools?: boolean,
  lessonContext?: {
    subject?: string;
    topic?: string;
    gradeLevel?: string;
    phase?: string;
    existingMindmapNodes?: string[];
    completedSteps?: string[];
  },
  signal?: AbortSignal
) => {
  const { aiPreference, ollamaBaseUrl, selectedGeminiModel, selectedOllamaModel, selectedVertexModel, boardLanguage, activeChapter, lessonMode } = useStore.getState();
  const apiUrl = (import.meta as any).env.VITE_API_URL || '';
  return requestJson<any>(`${apiUrl}/api/ai/generate`, {
    method: 'POST',
    signal,
    headers: aiRequestHeaders(`${apiUrl}/api/ai/generate`, aiPreference),
    body: JSON.stringify({
      prompt,
      canvasImageBase64,
      canvasObjects,
      viewport,
      highResInputImage,
      history,
      pageContext,
      domElements,
      aiPreference,
      ollamaBaseUrl,
      selectedGeminiModel,
      selectedOllamaModel,
      selectedVertexModel,
      intent,
      forceTools,
      lessonContext,
      lang: boardLanguage,
      boardLanguage,
      activeChapter,
      lessonMode,
      sessionId: useStore.getState().currentSessionId
    })
  });
};

export const generateToolContent = async (toolId: string, prompt: string): Promise<any> => {
  const { aiPreference, ollamaBaseUrl, selectedGeminiModel, selectedOllamaModel, selectedVertexModel } = useStore.getState() as any;
  const apiUrl = (import.meta as any).env.VITE_API_URL || '';
  const data = await requestJson<{ result: any }>(`${apiUrl}/api/ai/tool-content`, {
    method: 'POST',
    headers: aiRequestHeaders(`${apiUrl}/api/ai/tool-content`, aiPreference),
    body: JSON.stringify({ toolId, prompt, aiPreference, ollamaBaseUrl, selectedGeminiModel, selectedOllamaModel, selectedVertexModel })
  });

  return data.result;
};
