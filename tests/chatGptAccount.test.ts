// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import { createHash } from 'node:crypto';
import type { ChatGptState } from '../server/chatgpt/credentials';

const { vault, verifyToken } = vi.hoisted(() => ({
  vault: { value: undefined as ChatGptState | undefined },
  verifyToken: vi.fn(),
}));
vi.mock('../server/chatgpt/credentials', () => ({
  readVault: () => Promise.resolve(structuredClone(vault.value ?? { hostId: 'urn:uuid:test-host', profiles: [] })),
  writeVault: (next: ChatGptState) => { vault.value = structuredClone(next); },
}));
vi.mock('jose', () => ({ createRemoteJWKSet: () => ({}), jwtVerify: verifyToken }));

import { aiRouter } from '../server/aiRouter';
import { cancelChatGptSignIn, signOutChatGpt } from '../server/chatgpt/account';

const realFetch = globalThis.fetch;
let server: Server | undefined;

async function listen() {
  const app = express();
  app.use('/api/ai', aiRouter);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server!.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected local HTTP listener');
  return `http://127.0.0.1:${address.port}`;
}

function post(origin: string, endpoint: string, body: unknown = {}, headers: Record<string, string> = {}) {
  return realFetch(`${origin}/api/ai/${endpoint}`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

afterEach(async () => {
  vault.value = undefined;
  cancelChatGptSignIn();
  await signOutChatGpt();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  verifyToken.mockReset();
  if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
});

describe('ChatGPT plan provider', () => {
  it('requires explicit local enablement and rejects foreign origins and forwarded requests', async () => {
    const origin = await listen();
    vi.stubEnv('CHATGPT_ACCOUNT_ENABLED', 'false');
    expect(await (await realFetch(origin + '/api/ai/chatgpt/session')).json()).toEqual({ enabled: false, connected: false });
    expect((await post(origin, 'chatgpt/sign-in')).status).toBe(403);
    vi.stubEnv('CHATGPT_ACCOUNT_ENABLED', 'true');
    expect((await post(origin, 'chatgpt/sign-in', {}, { Origin: 'https://example.com' })).status).toBe(403);
    expect((await post(origin, 'chatgpt/sign-in', {}, { 'X-Forwarded-Host': 'example.com' })).status).toBe(403);
    expect((await post(origin, 'generate', { aiPreference: 'chatgpt', prompt: 'Draw a diagram' }, { Origin: 'https://example.com' })).status).toBe(403);
    expect(vault.value).toBeUndefined();
  });

  it('exchanges the validated local callback and publishes only validated classroom tool calls', async () => {
    vi.stubEnv('CHATGPT_ACCOUNT_ENABLED', 'true');
    vi.stubEnv('CHATGPT_MODEL', '');
    const origin = await listen();
    const signIn = await post(origin, 'chatgpt/sign-in');
    expect(signIn.status).toBe(200);
    const authorization = new URL((await signIn.json()).authorizationUrl);
    const params = authorization.searchParams;
    expect(authorization.origin).toBe('https://auth.openai.com');
    expect(params.get('client_id')).toBe('dynamic_agent_client');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('scope')).toContain('chatgpt.tokens.use.direct');
    expect(params.get('ext_agent_host_id')).toBe('urn:uuid:test-host');
    const callback = new URL(params.get('redirect_uri')!);
    expect(callback.origin).toBe(origin);
    callback.searchParams.set('state', 'not-the-state');
    expect((await realFetch(callback)).status).toBe(400);

    const providerCalls: any[] = [];
    verifyToken.mockResolvedValue({ payload: { sub: 'teacher', email: 'teacher@example.com', nonce: params.get('nonce') } });
    vi.stubGlobal('fetch', vi.fn(async (request: Request | string, options?: RequestInit) => {
      const url = new URL(typeof request === 'string' ? request : request.url);
      const body = options?.body instanceof URLSearchParams ? options.body : undefined;
      if (url.pathname.endsWith('/oauth/token')) {
        expect(body?.get('client_id')).toBe('oaiapp_test');
        expect(body?.get('code')).toBe('test-code');
        expect(createHash('sha256').update(body!.get('code_verifier')!).digest('base64url')).toBe(params.get('code_challenge'));
        return Response.json({
          access_token: 'test-access-token', refresh_token: 'test-refresh-token', id_token: 'test-id-token',
          token_type: 'Bearer', expires_in: 3600, scope: 'openid chatgpt.tokens.use.direct',
        });
      }
      if (url.pathname.endsWith('/models')) {
        return Response.json({ models: [{ slug: 'test-model', visibility: 'list' }] });
      }
      expect(url.href).toBe('https://api.openai.com/v1/responses');
      const call = JSON.parse(String(options?.body || await (request as Request).text()));
      providerCalls.push(call);
      const reasoning = { type: 'reasoning', id: 'rs_test', summary: [], encrypted_content: 'opaque-test-content' };
      const output = {
        type: 'function_call', name: 'render_science_diagram', namespace: 'classroom', call_id: 'call_test',
        arguments: JSON.stringify({ template: 'water-cycle', title: 'Water Cycle', lang: 'en' }),
      };
      const events = providerCalls.length === 1
        ? [{ type: 'response.completed', response: { output: [reasoning, output] } }]
        : [
            { type: 'response.output_text.delta', delta: 'Diagram added.' },
            { type: 'response.completed', response: { output: [] } },
          ];
      return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }));

    callback.searchParams.set('state', params.get('state')!);
    callback.searchParams.set('client_id', 'oaiapp_test');
    callback.searchParams.set('code', 'test-code');
    const completed = await realFetch(callback, { redirect: 'manual' });
    expect(completed.headers.get('location')).toBe(origin + '/app?chatgpt=connected');
    expect(verifyToken).toHaveBeenCalledWith('test-id-token', expect.anything(), expect.objectContaining({ audience: 'oaiapp_test', issuer: 'https://auth.openai.com' }));

    const session = await (await realFetch(origin + '/api/ai/chatgpt/session')).json();
    expect(session.connected).toBe(true);
    expect(JSON.stringify(session)).not.toContain('test-access-token');
    const before = await (await post(origin, 'status', { aiPreference: 'chatgpt' })).json();
    expect(before.reason).toBe('configured_not_probed');
    const generated = await post(origin, 'generate', { aiPreference: 'chatgpt', prompt: 'Draw a water cycle diagram', boardLanguage: 'en' });
    const result = await generated.json();
    expect(result).toMatchObject({
      engine: 'openai', provider: 'chatgpt', textResponse: 'Diagram added.',
      functionCalls: [{ name: 'add_component', args: { componentType: 'LABELLED_DIAGRAM' } }],
    });
    expect(providerCalls[0]).toMatchObject({ model: 'test-model', store: false, stream: true, tools: [{ type: 'namespace', name: 'classroom' }] });
    expect(providerCalls[1].input).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'reasoning', encrypted_content: 'opaque-test-content' }),
      expect.objectContaining({ type: 'function_call_output', call_id: 'call_test' }),
    ]));
    expect((await (await post(origin, 'status', { aiPreference: 'chatgpt' })).json()).reason).toBe('generation_succeeded');
  });
});
