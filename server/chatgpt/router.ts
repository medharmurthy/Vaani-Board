import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  accountEnabled, beginChatGptSignIn, cancelChatGptSignIn, ChatGptError,
  finishChatGptSignIn, getAccountStatus, signOutChatGpt,
} from './account';
import { chatGptModel } from './model';
import { generateAgentActionsCline } from '../cline/clineAdapter';
import { generateToolContentCline } from '../cline/toolContent';
import type { ProviderInput } from '../cline/providers';

const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const localHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);

function localOrigin(req: Request) {
  const { remoteAddress, localAddress, localPort } = req.socket;
  if (!remoteAddress || !localAddress || !loopback.has(remoteAddress) || !loopback.has(localAddress)
    || req.get('forwarded') || req.get('x-forwarded-for') || req.get('x-forwarded-host') || req.get('x-forwarded-proto')) return null;
  try {
    const host = req.get('host');
    const url = new URL(`http://${host}`);
    if (!localHosts.has(url.hostname) || url.host !== host || Number(url.port || 80) !== localPort) return null;
    return url.origin;
  } catch { return null; }
}

function requireLocal(req: Request) {
  const origin = localOrigin(req);
  if (!accountEnabled() || !origin || (req.method === 'POST' && req.get('origin') !== origin)) {
    throw new ChatGptError('local_only', 'ChatGPT sign-in is available on the local teacher computer when enabled in the server configuration.', 403);
  }
  return origin;
}

export function sendChatGptError(res: Response, error: unknown) {
  const safe = error instanceof ChatGptError
    ? error
    : new ChatGptError('provider_error', 'ChatGPT could not complete this request. Local tools are still available.', 502);
  return res.status(safe.status).json({ error: safe.message, code: safe.code, retryable: safe.status >= 500 });
}

export const chatGptRouter = Router();
chatGptRouter.use((_req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  next();
});

chatGptRouter.get('/session', async (req, res) => {
  if (!accountEnabled() || !localOrigin(req)) return res.json({ enabled: false, connected: false });
  try { return res.json(await getAccountStatus()); }
  catch (error) { return sendChatGptError(res, error); }
});

chatGptRouter.post('/sign-in', async (req, res) => {
  try {
    const origin = requireLocal(req);
    const { clientId } = z.object({ clientId: z.string().max(200).optional() }).parse(req.body);
    return res.json({ authorizationUrl: await beginChatGptSignIn(origin, req.socket.localPort!, clientId) });
  } catch (error) { return sendChatGptError(res, error); }
});

chatGptRouter.get('/callback', async (req, res) => {
  try {
    const origin = requireLocal(req);
    if (new URL(origin).hostname !== '127.0.0.1') return res.sendStatus(400);
    const result = await finishChatGptSignIn(req.query);
    if (!result) return res.status(400).send('This ChatGPT sign-in is invalid or expired. Start again in Vaani Board Settings.');
    const destination = new URL('/app', result.origin);
    destination.searchParams.set('chatgpt', result.result);
    return res.redirect(303, destination.toString());
  } catch (error) { return sendChatGptError(res, error); }
});

chatGptRouter.post('/cancel', (req, res) => {
  try {
    requireLocal(req);
    cancelChatGptSignIn();
    return res.sendStatus(204);
  } catch (error) { return sendChatGptError(res, error); }
});

chatGptRouter.post('/sign-out', async (req, res) => {
  try {
    requireLocal(req);
    return res.json(await signOutChatGpt());
  } catch (error) { return sendChatGptError(res, error); }
});

export async function chatGptRuntimeStatus(req: Request) {
  try {
    requireLocal(req);
    const { verifiedAt, connected, model } = await getAccountStatus();
    const online = connected && !!verifiedAt && Date.now() - verifiedAt < 15 * 60_000;
    return {
      mode: 'chatgpt', model, online, verified: online, engine: 'openai', localToolsAvailable: true,
      reason: online ? 'generation_succeeded' : connected ? 'configured_not_probed' : 'sign_in_required',
      message: connected ? undefined : 'Connect your ChatGPT account in Settings.',
    };
  } catch (error) {
    return {
      mode: 'unavailable', model: '', online: false, engine: 'openai', localToolsAvailable: true,
      reason: error instanceof ChatGptError ? error.code : 'provider_error',
      message: error instanceof ChatGptError ? error.message : 'Could not check the ChatGPT connection.',
    };
  }
}

export async function generateChatGptLesson(req: Request, input: any, signal: AbortSignal) {
  requireLocal(req);
  const runtime = await chatGptModel(signal);
  try {
    const result = await generateAgentActionsCline({ ...input, signal: runtime.signal }, runtime.model);
    runtime.signal.throwIfAborted();
    runtime.markVerified();
    return { ...result, provider: 'chatgpt', model: runtime.modelId, engine: 'openai' };
  } catch (error) { throw runtime.reportedError() || error; }
}

export async function generateChatGptContent(req: Request, input: ProviderInput & { toolId: 'mindmap' | 'quiz' | 'summary'; prompt: string }) {
  requireLocal(req);
  const runtime = await chatGptModel();
  try {
    const result = await generateToolContentCline(input, runtime.model);
    runtime.signal.throwIfAborted();
    runtime.markVerified();
    return { result, provider: 'chatgpt', engine: 'openai' };
  } catch (error) { throw runtime.reportedError() || error; }
}
