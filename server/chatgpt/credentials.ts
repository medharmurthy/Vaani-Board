import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

const profileSchema = z.object({
  clientId: z.string(),
  subject: z.string(),
  email: z.string().optional(),
  tokens: z.object({
    accessToken: z.string(),
    refreshToken: z.string(),
    idToken: z.string(),
    expiresAt: z.number(),
    earliestRefreshAt: z.number(),
  }).optional(),
});
export type ChatGptProfile = z.infer<typeof profileSchema>;

const stateSchema = z.object({
  hostId: z.string().startsWith('urn:uuid:'),
  activeClientId: z.string().optional(),
  profiles: z.array(profileSchema),
});
export type ChatGptState = z.infer<typeof stateSchema>;

const directory = join(homedir(), '.config', 'vaani-board', 'chatgpt');
const vaultPath = join(directory, 'connections.enc');
let keyPromise: Promise<Buffer> | undefined;

async function keyFromOs(create: boolean) {
  const { AsyncEntry } = await import('@napi-rs/keyring');
  // Linux's kernel-only fallback loses keys after a reboot. Persist with the desktop credential store.
  const entry = new AsyncEntry('Vaani Board', 'ChatGPT connection encryption', { linux: { store: 'secret-service' } });
  const key = await entry.getSecret();
  if (key) {
    if (key.length !== 32) throw new Error('Invalid OS keyring entry.');
    return Buffer.from(key);
  }
  if (!create) throw new Error('The OS keyring entry for the ChatGPT vault is missing.');
  const newKey = randomBytes(32);
  await entry.setSecret(newKey);
  return newKey;
}

function vaultKey(create = false) {
  keyPromise ??= keyFromOs(create).catch(error => {
    keyPromise = undefined;
    throw error;
  });
  return keyPromise;
}

export async function readVault(): Promise<ChatGptState> {
  let bytes: Buffer;
  try {
    bytes = await readFile(vaultPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return { hostId: `urn:uuid:${randomUUID()}`, profiles: [] };
  }
  const key = await vaultKey();
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return stateSchema.parse(JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8')));
}

export async function writeVault(state: ChatGptState) {
  const key = await vaultKey(true);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(state), 'utf8'), cipher.final()]);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporaryPath = `${vaultPath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, Buffer.concat([nonce, cipher.getAuthTag(), encrypted]), { mode: 0o600 });
    await rename(temporaryPath, vaultPath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}
