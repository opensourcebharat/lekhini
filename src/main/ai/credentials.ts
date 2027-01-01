import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthMethod, ProviderId } from '../../shared/types';

export type StoredCredential =
  | { method: 'api_key'; apiKey: string; accountLabel?: string }
  | {
      method: 'oauth';
      accessToken: string;
      refreshToken?: string;
      expiresAt?: number;
      accountLabel?: string;
    };

const FILE_NAME = 'ai-credentials.json';

let memoryFallback: Partial<Record<ProviderId, StoredCredential>> | null = null;

function filePath(): string {
  return path.join(app.getPath('userData'), FILE_NAME);
}

function readStore(): Record<string, string> {
  try {
    const raw = fs.readFileSync(filePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: Record<string, string>): void {
  try {
    fs.writeFileSync(filePath(), JSON.stringify(store), { mode: 0o600 });
  } catch (err) {
    console.warn('[ai] failed to persist encrypted credentials store', err);
  }
}

export function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function decodeDecrypted(raw: string): StoredCredential | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && (parsed.method === 'api_key' || parsed.method === 'oauth')) {
      return parsed as StoredCredential;
    }
  } catch {
    // Legacy v1 format: raw string was the plain API key itself.
  }
  return { method: 'api_key', apiKey: raw };
}

export function setCredential(provider: ProviderId, cred: StoredCredential): void {
  if (!encryptionAvailable()) {
    if (!memoryFallback) memoryFallback = {};
    memoryFallback[provider] = cred;
    console.warn(
      '[ai] safeStorage unavailable; credential for',
      provider,
      'held in process memory only (will not persist after quit)',
    );
    return;
  }
  const cipher = safeStorage.encryptString(JSON.stringify(cred)).toString('base64');
  const store = readStore();
  store[provider] = cipher;
  writeStore(store);
}

export function getCredential(provider: ProviderId): StoredCredential | null {
  if (!encryptionAvailable()) {
    return memoryFallback?.[provider] ?? null;
  }
  const store = readStore();
  const cipher = store[provider];
  if (!cipher) return null;
  try {
    const plain = safeStorage.decryptString(Buffer.from(cipher, 'base64'));
    return decodeDecrypted(plain);
  } catch (err) {
    console.warn('[ai] failed to decrypt credential for', provider, err);
    return null;
  }
}

export function setKey(provider: ProviderId, key: string, accountLabel?: string): void {
  const trimmed = key.trim();
  if (!trimmed) {
    deleteKey(provider);
    return;
  }
  setCredential(provider, { method: 'api_key', apiKey: trimmed, accountLabel });
}

export function getKey(provider: ProviderId): string | null {
  const cred = getCredential(provider);
  if (!cred) return null;
  return cred.method === 'api_key' ? cred.apiKey : cred.accessToken;
}

export function getCredentialMeta(provider: ProviderId): {
  configured: boolean;
  authMethod?: AuthMethod;
  accountLabel?: string;
} {
  const cred = getCredential(provider);
  if (!cred) return { configured: false };
  return {
    configured: true,
    authMethod: cred.method,
    accountLabel: cred.accountLabel,
  };
}

export function hasKey(provider: ProviderId): boolean {
  return getCredential(provider) !== null;
}

export function deleteKey(provider: ProviderId): void {
  if (!encryptionAvailable()) {
    if (memoryFallback) delete memoryFallback[provider];
    return;
  }
  const store = readStore();
  delete store[provider];
  writeStore(store);
}
