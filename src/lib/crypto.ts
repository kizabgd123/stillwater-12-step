import type {
  EncryptedEnvelope,
  PlainEnvelope,
  StoredEnvelope,
  VaultConfig,
} from './types';

export const VAULT_ITERATIONS = 210_000;
const VERIFIER_SENTINEL = 'stillwater-vault-v1';

function getSubtle(): SubtleCrypto {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  return cryptoObj.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    const copy = new Uint8Array(new ArrayBuffer(buf.length));
    copy.set(buf);
    return copy;
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function deriveVaultKey(
  passphrase: string,
  saltBase64: string,
  iterations: number = VAULT_ITERATIONS
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const saltBytes = base64ToBytes(saltBase64);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function createVaultSetup(passphrase: string): Promise<{
  key: CryptoKey;
  vaultConfig: Omit<VaultConfig, 'updatedAt'>;
}> {
  if (passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters.');
  }
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const saltBase64 = bytesToBase64(salt);
  const key = await deriveVaultKey(passphrase, saltBase64, VAULT_ITERATIONS);
  const verifier = await encryptEnvelope(key, { check: VERIFIER_SENTINEL });
  return {
    key,
    vaultConfig: {
      enabled: true,
      salt: saltBase64,
      iterations: VAULT_ITERATIONS,
      verifierIv: verifier.iv,
      verifierCiphertext: verifier.ciphertext,
    },
  };
}

export async function unlockVaultWithPassphrase(
  passphrase: string,
  vault: VaultConfig
): Promise<CryptoKey | null> {
  if (
    !vault.enabled ||
    !vault.salt ||
    !vault.iterations ||
    !vault.verifierIv ||
    !vault.verifierCiphertext
  ) {
    return null;
  }
  try {
    const key = await deriveVaultKey(passphrase, vault.salt, vault.iterations);
    const decoded = await decryptEnvelope<{ check: string }>(key, {
      encrypted: true,
      v: 1,
      iv: vault.verifierIv,
      ciphertext: vault.verifierCiphertext,
    });
    return decoded.check === VERIFIER_SENTINEL ? key : null;
  } catch {
    return null;
  }
}

export function makePlainEnvelope<T>(data: T): PlainEnvelope<T> {
  return { encrypted: false, data };
}

export async function encryptEnvelope<T>(
  key: CryptoKey,
  data: T
): Promise<EncryptedEnvelope> {
  const subtle = getSubtle();
  const iv = new Uint8Array(new ArrayBuffer(12));
  globalThis.crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const cipherBuffer = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    encrypted: true,
    v: 1,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptEnvelope<T>(
  key: CryptoKey,
  envelope: EncryptedEnvelope
): Promise<T> {
  const subtle = getSubtle();
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const plainBuffer = await subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  const json = new TextDecoder().decode(plainBuffer);
  return JSON.parse(json) as T;
}

export async function sealEnvelope<T>(
  data: T,
  key: CryptoKey | null
): Promise<StoredEnvelope<T>> {
  if (!key) return makePlainEnvelope(data);
  return encryptEnvelope(key, data);
}

export async function openEnvelope<T>(
  envelope: StoredEnvelope<T> | null,
  key: CryptoKey | null
): Promise<T | null> {
  if (!envelope) return null;
  if (!envelope.encrypted) return envelope.data;
  if (!key) return null;
  return decryptEnvelope<T>(key, envelope);
}
