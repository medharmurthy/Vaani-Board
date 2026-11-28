import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { readVault, writeVault, type ChatGptState } from './credentials';

const issuer = 'https://auth.openai.com';
const oauthEndpoint = `${issuer}/api/accounts/oauth`;
export const CHATGPT_API = 'https://api.openai.com/v1';
const jwks = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer));
const planPermission = 'chatgpt.tokens.use.direct';
const pendingDuration = 10 * 60_000;

export class ChatGptError extends Error {
  constructor(readonly code: string, message: string, readonly status = 503) {
    super(message);
  }
}

export function accountEnabled() {
  return process.env.CHATGPT_ACCOUNT_ENABLED === 'true';
}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  id_token: z.string().min(1),
  token_type: z.string().regex(/^bearer$/i),
  expires_in: z.number().positive(),
  earliest_refresh_at: z.union([z.number(), z.string()]).optional(),
  scope: z.string(),
});

let vaultQueue = Promise.resolve();
function useVault<T>(operation: (vault: ChatGptState) => Promise<T> | T): Promise<T> {
  const run = vaultQueue.then(async () => {
    let vault: ChatGptState;
    try { vault = await readVault(); }
    catch { throw new ChatGptError('keyring_unavailable', 'Unlock your operating system credential store before connecting ChatGPT.'); }
    return operation(vault);
  });
  vaultQueue = run.then(() => {}, () => {});
  return run;
}

async function save(vault: ChatGptState) {
  try { await writeVault(vault); }
  catch { throw new ChatGptError('keyring_unavailable', 'Unlock your operating system credential store before connecting ChatGPT.'); }
}

interface PendingSignIn {
  state: string;
  nonce: string;
  verifier: string;
  origin: string;
  redirectUri: string;
  expiresAt: number;
  clientId?: string;
  exchanging?: boolean;
}

let pending: PendingSignIn | undefined;
let accountController = new AbortController();
let catalog: { clientId: string; slug: string; expiresAt: number } | undefined;
let verifiedAt: number | undefined;

function invalidateRequests() {
  accountController.abort();
  accountController = new AbortController();
  catalog = undefined;
  verifiedAt = undefined;
}

const activeProfile = (vault: ChatGptState) => vault.profiles.find(profile => profile.clientId === vault.activeClientId);

export function getAccountStatus() {
  return useVault(vault => {
    const profile = activeProfile(vault);
    return {
      enabled: true,
      connected: !!profile?.tokens,
      connecting: !!pending && pending.expiresAt > Date.now(),
      email: profile?.email,
      activeClientId: profile?.clientId,
      profiles: vault.profiles.map(({ clientId, email }, index) => ({ clientId, label: email ? `${email} (${index + 1})` : `Account ${index + 1}` })),
      model: catalog?.slug || process.env.CHATGPT_MODEL || '',
      verifiedAt,
    };
  });
}

export function beginChatGptSignIn(origin: string, port: number, requestedClientId?: string) {
  return useVault(async vault => {
    if (pending && pending.expiresAt > Date.now()) throw new ChatGptError('sign_in_pending', 'Finish or cancel the sign-in already in progress.', 409);
    const profile = requestedClientId ? vault.profiles.find(item => item.clientId === requestedClientId) : undefined;
    if (requestedClientId && !profile) throw new ChatGptError('profile_not_found', 'This ChatGPT account is unavailable.', 404);
    await save(vault);
    pending = {
      state: randomBytes(32).toString('base64url'),
      nonce: randomBytes(32).toString('base64url'),
      verifier: randomBytes(32).toString('base64url'),
      origin,
      redirectUri: `http://127.0.0.1:${port}/api/ai/chatgpt/callback`,
      expiresAt: Date.now() + pendingDuration,
      clientId: profile?.clientId,
    };
    const params = new URLSearchParams({
      client_id: profile?.clientId ?? 'dynamic_agent_client',
      ext_agent_host_id: vault.hostId,
      response_type: 'code',
      redirect_uri: pending.redirectUri,
      scope: `openid profile email offline_access resource.invoke ${planPermission}`,
      resource: CHATGPT_API,
      state: pending.state,
      nonce: pending.nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(pending.verifier).digest('base64url'),
    });
    if (!profile) params.set('agent_name_hint', 'Vaani Board');
    if (profile?.email) params.set('login_hint', profile.email);
    return `${issuer}/api/accounts/authorize?${params}`;
  });
}

export function cancelChatGptSignIn() {
  pending = undefined;
}

async function exchangeToken(params: Record<string, string>) {
  const response = await fetch(`${oauthEndpoint}/token`, {
    method: 'POST',
    body: new URLSearchParams({ resource: CHATGPT_API, ...params }),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    if (detail?.error === 'invalid_grant') throw new ChatGptError('invalid_grant', 'Your ChatGPT authorization expired. Sign in again.', 401);
    throw new ChatGptError('authorization_failed', 'ChatGPT authorization failed. Try again in Settings.');
  }
  const token = tokenSchema.parse(await response.json());
  if (!token.scope.split(/\s+/).includes(planPermission)) {
    throw new ChatGptError('plan_permission_required', 'Approve ChatGPT plan usage to use this provider.', 403);
  }
  return token;
}

function makeTokens(token: z.infer<typeof tokenSchema>) {
  const earliest = typeof token.earliest_refresh_at === 'number' ? token.earliest_refresh_at * 1000 : Date.parse(token.earliest_refresh_at || '');
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    idToken: token.id_token,
    expiresAt: Date.now() + token.expires_in * 1000,
    earliestRefreshAt: Number.isFinite(earliest) ? earliest : 0,
  };
}

async function verifyIdentity(idToken: string, clientId: string, nonce?: string) {
  const { payload } = await jwtVerify(idToken, jwks, { issuer, audience: clientId, algorithms: ['RS256'], requiredClaims: ['exp', 'sub'] });
  if (!payload.sub || (nonce && payload.nonce !== nonce) || (payload.azp !== undefined && payload.azp !== clientId)
    || (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId)) {
    throw new ChatGptError('identity_unverified', 'ChatGPT sign-in could not verify this account. Try again.', 401);
  }
  return { subject: payload.sub, email: typeof payload.email === 'string' ? payload.email : undefined };
}

export async function finishChatGptSignIn(query: Record<string, unknown>) {
  const attempt = pending;
  if (!attempt || attempt.expiresAt < Date.now() || query.state !== attempt.state || attempt.exchanging) return null;
  attempt.exchanging = true;
  try {
    if (query.error === 'access_denied') return { origin: attempt.origin, result: 'cancelled' };
    const clientId = attempt.clientId || query.client_id;
    if (typeof query.code !== 'string' || typeof clientId !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(clientId) || clientId === 'dynamic_agent_client'
      || (attempt.clientId && query.client_id !== undefined && query.client_id !== attempt.clientId)) {
      throw new ChatGptError('invalid_callback', 'The ChatGPT callback was incomplete.', 400);
    }
    await useVault(async vault => {
      const token = await exchangeToken({
        grant_type: 'authorization_code',
        client_id: clientId,
        code: query.code as string,
        code_verifier: attempt.verifier,
        redirect_uri: attempt.redirectUri,
      });
      const identity = await verifyIdentity(token.id_token, clientId, attempt.nonce);
      const previous = vault.profiles.find(profile => profile.clientId === clientId);
      if (previous && previous.subject !== identity.subject) throw new ChatGptError('account_mismatch', 'Choose the original ChatGPT account for this connection.', 401);
      if (pending !== attempt) throw new ChatGptError('cancelled', 'ChatGPT sign-in was cancelled.', 409);
      const profile = { ...identity, clientId, tokens: makeTokens(token) };
      if (previous) vault.profiles[vault.profiles.indexOf(previous)] = profile;
      else vault.profiles.push(profile);
      vault.activeClientId = clientId;
      await save(vault);
      invalidateRequests();
    });
    return { origin: attempt.origin, result: 'connected' };
  } catch (error) {
    return { origin: attempt.origin, result: error instanceof ChatGptError ? error.code : 'authorization_failed' };
  } finally {
    if (pending === attempt) pending = undefined;
  }
}

export function signOutChatGpt() {
  cancelChatGptSignIn();
  invalidateRequests();
  return useVault(async vault => {
    const profile = activeProfile(vault);
    if (!profile?.tokens) return { revoked: true };
    const { refreshToken } = profile.tokens;
    profile.tokens = undefined;
    await save(vault);
    try {
      const response = await fetch(`${oauthEndpoint}/revoke`, {
        method: 'POST',
        body: new URLSearchParams({ token: refreshToken, token_type_hint: 'refresh_token', client_id: profile.clientId }),
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      });
      return { revoked: response.ok };
    } catch { return { revoked: false }; }
  });
}

function accessToken() {
  return useVault(async vault => {
    const profile = activeProfile(vault);
    if (!profile?.tokens) throw new ChatGptError('sign_in_required', 'Connect your ChatGPT account in Settings.', 401);
    const { tokens } = profile;
    if (Date.now() >= tokens.earliestRefreshAt && tokens.expiresAt - Date.now() < 60_000) {
      try {
        const token = await exchangeToken({ grant_type: 'refresh_token', client_id: profile.clientId, refresh_token: tokens.refreshToken });
        const identity = await verifyIdentity(token.id_token, profile.clientId);
        if (identity.subject !== profile.subject) throw new ChatGptError('account_mismatch', 'The ChatGPT account changed. Sign in again.', 401);
        profile.tokens = makeTokens(token);
        await save(vault);
      } catch (error) {
        if (error instanceof ChatGptError && ['invalid_grant', 'account_mismatch', 'plan_permission_required'].includes(error.code)) {
          profile.tokens = undefined;
          await save(vault);
          invalidateRequests();
        }
        throw error;
      }
    }
    if (profile.tokens.expiresAt <= Date.now()) throw new ChatGptError('refresh_unavailable', 'Your ChatGPT connection could not renew yet. Try again shortly.');
    return { clientId: profile.clientId, token: profile.tokens.accessToken, accountSignal: accountController.signal };
  });
}

const modelSchema = z.object({ models: z.array(z.object({ slug: z.string(), visibility: z.string() })) });
export async function getChatGptAccess(signal?: AbortSignal) {
  const { clientId, token, accountSignal } = await accessToken();
  const requestSignal = signal ? AbortSignal.any([accountSignal, signal]) : accountSignal;
  requestSignal.throwIfAborted();
  if (catalog?.clientId !== clientId || catalog.expiresAt <= Date.now()) {
    const response = await fetch(`${CHATGPT_API}/models`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.any([requestSignal, AbortSignal.timeout(15_000)]),
      redirect: 'error',
    });
    if (!response.ok) throw new ChatGptError('model_catalog_failed', 'Could not load models for this ChatGPT account. Check your plan or sign in again.', response.status);
    const models = modelSchema.parse(await response.json()).models.filter(model => model.visibility === 'list');
    const preferred = process.env.CHATGPT_MODEL;
    const model = preferred ? models.find(model => model.slug === preferred) : models[0];
    if (!model) throw new ChatGptError('model_not_found', 'This ChatGPT account has no eligible model for the selected configuration.', 404);
    requestSignal.throwIfAborted();
    catalog = { clientId, slug: model.slug, expiresAt: Date.now() + 15 * 60_000 };
  }
  return { token, model: catalog.slug, signal: requestSignal };
}

export function recordChatGptSuccess(signal: AbortSignal) {
  if (!signal.aborted) verifiedAt = Date.now();
}
