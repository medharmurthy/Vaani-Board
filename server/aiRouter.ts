import { Router, json } from 'express';
import { z } from 'zod';
import { CONFIG } from '../constants';
import { SUPPORTED_LANGUAGES } from '../utils/languages';
import { generateAgentActionsCline } from './cline/clineAdapter';
import { resolveLocalClassroomCommand } from './cline/localClassroomCommands';
import { resolveProvider, providerRequestSchema, type ProviderInput } from './cline/providers';
import { classifyClassroomError, classroomRuntimeStatus } from './cline/runtimeHealth';
import { generateToolContentCline } from './cline/toolContent';
import { chatGptRouter, chatGptRuntimeStatus, generateChatGptContent, generateChatGptLesson, sendChatGptError } from './chatgpt/router';

export const aiRouter = Router();
async function classroomStatus(input: ProviderInput, browserApiKey?: string) {
  try {
    const provider=resolveProvider(input, browserApiKey);
    if (provider.providerId === 'ollama') {
      const local=await probeOllama(provider.baseUrl,provider.modelId);
      return {mode:local.online&&local.hasRequiredModel?'ollama':'unavailable',model:provider.modelId,online:local.online&&local.hasRequiredModel,
        reason:local.online ? (local.hasRequiredModel ? 'ok' : 'model_missing') : 'local_unavailable',engine:'cline',localToolsAvailable:true,
        ollamaStatus:{online:local.online,hasModel:!!local.hasRequiredModel,models:local.models,activeModel:local.activeModel}};
    }
    return classroomRuntimeStatus(input, browserApiKey);
  } catch {return classroomRuntimeStatus(input, browserApiKey);}
}

aiRouter.use(json({ limit: CONFIG.ai.request.bodyLimit }));
aiRouter.use('/chatgpt', chatGptRouter);
aiRouter.use(['/status', '/generate', '/tool-content'], (req, res, next) => {
  const browserApiKey = req.get('X-Vaani-Api-Key');
  if (browserApiKey !== undefined) {
    res.set('Cache-Control', 'no-store');
    if (!/^[!-~]{1,512}$/.test(browserApiKey) || browserApiKey.includes(',') ||
      (req.body?.aiPreference !== 'gemini' && req.body?.aiPreference !== 'cline')) {
      return res.status(400).json({ error: 'Choose Gemini or Cline and enter a valid API key.', code: 'invalid_key' });
    }
  }
  next();
});

const getOllamaUrl = () => process.env.OLLAMA_BASE_URL || process.env.OLLAMA_URL || CONFIG.ai.ollama.defaultBaseUrl;
const getOllamaModel = () => process.env.OLLAMA_MODEL || CONFIG.ai.ollama.model;

const probeOllama = async (customUrl?: string, customModel?: string) => {
  const url = customUrl || getOllamaUrl();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CONFIG.ai.ollama.probeTimeoutMs);
    const response = await fetch(`${url}/api/tags`, { signal: controller.signal });
    clearTimeout(timeout);

    if (!response.ok) return { online: false, reason: `http_${response.status}`, models: [] };

    const data = await response.json();
    const models = (data.models || []).map((m: any) => m.name);
    const configuredModel = customModel || getOllamaModel();
    
    // Check configured model, then available Vaani Board and base models
    const candidateModels = [configuredModel, 'vaani-board:latest', 'vaani-gemma:2b', 'ornith-1.5:9b', 'qwen3.5-aggressive:9b', 'gemma4:e2b', 'gemma4:latest', 'gemma2:2b'];
    let activeModel = candidateModels.find(candidate => 
      models.includes(candidate) || models.some((m: string) => m.startsWith(candidate + ':'))
    );
    if (!activeModel && models.length > 0) {
      activeModel = models[0];
    }
    const hasRequiredModel = !!activeModel;

    return {
      online: true,
      reason: hasRequiredModel ? 'ok' : 'model_missing',
      models,
      hasRequiredModel,
      activeModel: activeModel || configuredModel
    };
  } catch (e: any) {
    return { online: false, reason: e?.name === 'AbortError' ? 'timeout' : 'local_unavailable', models: [] };
  }
};

// Internal uncached implementation
aiRouter.post("/pull-model", async (req, res) => {
  const request = z.object({ model: z.string().regex(/^[a-zA-Z0-9_./:-]{1,150}$/).optional(),
    ollamaBaseUrl: z.string().max(2000).optional(), stream: z.boolean().optional() }).safeParse(req.body || {});
  if (!request.success) return res.status(400).json({ error: 'Invalid model request.' });
  let provider: ReturnType<typeof resolveProvider>;
  try {
    provider = resolveProvider({ aiPreference: 'ollama', ollamaBaseUrl: request.data.ollamaBaseUrl, selectedOllamaModel: request.data.model });
  } catch {
    return res.status(400).json({ error: 'Configure the Ollama endpoint in the server environment.' });
  }
  const url = provider.baseUrl;
  const targetModel = provider.modelId;
  const wantsStream = req.body?.stream !== false;

  if (wantsStream) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      const response = await fetch(`${url}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: targetModel, stream: true })
      });

      if (!response.ok || !response.body) {
        res.write(`data: ${JSON.stringify({ error: `Could not pull the model (${response.status}): ${response.statusText}` })}\n\n`);
        res.end();
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);
            const percent = parsed.total && parsed.completed ? Math.round((parsed.completed / parsed.total) * 100) : null;
            res.write(`data: ${JSON.stringify({ ...parsed, percent, model: targetModel })}\n\n`);
          } catch {}
        }
      }

      res.write(`data: ${JSON.stringify({ status: 'success', completed: true, model: targetModel })}\n\n`);
      res.end();
    } catch (e: any) {
      res.write(`data: ${JSON.stringify({ error: e.message || 'Could not connect to Ollama' })}\n\n`);
      res.end();
    }
  } else {
    try {
      const response = await fetch(`${url}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: targetModel, stream: false })
      });

      if (response.ok) {
        res.json({ success: true, message: `Model ${targetModel} is downloading or already installed.` });
      } else {
        res.status(response.status).json({ success: false, error: `Could not pull the model: ${response.statusText}` });
      }
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  }
});

aiRouter.get('/status', async (_req, res) => res.json(await classroomStatus({})));
aiRouter.post('/status', async (req, res) => {
  if (req.body?.aiPreference === 'chatgpt') return res.json(await chatGptRuntimeStatus(req));
  const parsed = providerRequestSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid provider settings.' });
  return res.json(await classroomStatus(parsed.data, req.get('X-Vaani-Api-Key')));
});

aiRouter.post('/generate', async (req, res) => {
  const supportedLanguage = z.enum(SUPPORTED_LANGUAGES.map(p => p.code));
  const parsed = providerRequestSchema.extend({prompt:z.string().trim().min(1).max(120000),canvasObjects:z.array(z.any()).max(300).default([]),
    lang: supportedLanguage.optional(), boardLanguage: supportedLanguage.optional(),
    viewport:z.object({width:z.number().positive().max(50000),height:z.number().positive().max(50000)}).default({width:1280,height:720}),
    domElements:z.record(z.string(),z.any()).default({})}).passthrough().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Invalid classroom request.',code:'invalid_request'});
  const controller = new AbortController();
  let providerId: string | undefined;
  const onClose = () => { if (!res.writableEnded) controller.abort(); };
  res.on('close',onClose);
  try {
    const local = resolveLocalClassroomCommand(parsed.data);
    // Deterministic operations deliberately avoid model calls.
    const useChatGpt = parsed.data.aiPreference === 'chatgpt';
    const provider = local || useChatGpt ? undefined : resolveProvider(parsed.data, req.get('X-Vaani-Api-Key'));
    if (!local) providerId = useChatGpt ? 'chatgpt' : provider?.providerId;
    const result = local || (useChatGpt ? await generateChatGptLesson(req, parsed.data, controller.signal)
      : await generateAgentActionsCline({...parsed.data,signal:controller.signal}, undefined, provider));
    if (!res.writableEnded && !controller.signal.aborted) return res.json(result);
  } catch (error:any) {
    if (controller.signal.aborted) return;
    if (providerId === 'chatgpt') return sendChatGptError(res, error);
    const {status,...failure} = classifyClassroomError(error, providerId);
    return res.status(status).json(failure);
  } finally { res.off('close',onClose); }
});

aiRouter.post('/tool-content', async (req, res) => {
  const parsed = providerRequestSchema.extend({toolId:z.enum(['mindmap','quiz','summary']),prompt:z.string().trim().min(1).max(30000)}).passthrough().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Choose mindmap, quiz or summary with a non-empty prompt. Generated websites are not classroom tools.',code:'invalid_request',retryable:false});
  let providerId: string | undefined;
  try {
    if (parsed.data.aiPreference === 'chatgpt') {
      providerId = 'chatgpt';
      return res.json(await generateChatGptContent(req, parsed.data));
    }
    const provider = resolveProvider(parsed.data, req.get('X-Vaani-Api-Key'));
    providerId = provider.providerId;
    return res.json({result:await generateToolContentCline(parsed.data, undefined, provider),engine:'cline',provider:providerId});
  } catch (error) {
    if (providerId === 'chatgpt') return sendChatGptError(res, error);
    const {status,...failure}=classifyClassroomError(error,providerId);
    return res.status(status).json(failure);
  }
});
