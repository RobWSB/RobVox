/*
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { buildOpaqueVaultBlobKey } from '../utils/mediaAccessPolicy';

export const VAULT_ENVELOPE_MARKER = '__rvx_vault_v1__' as const;
const VAULT_KEY_DB_NAME = 'robvox-vault-keystore';
const VAULT_KEY_STORE = 'keys';
const MASTER_KEY_ID = 'rvx_master_aes_gcm_256';
const OPFS_VAULT_DIR = 'rvx_vault_store';

export interface EncryptedVaultEnvelope {
  readonly marker: typeof VAULT_ENVELOPE_MARKER;
  readonly version: 1;
  readonly alg: 'AES-GCM';
  readonly iv: Uint8Array;
  readonly ciphertext: ArrayBuffer;
  readonly opaqueRef?: string;
}

interface VaultKeyDBSchema extends DBSchema {
  keys: {
    key: string;
    value: {
      id: string;
      key: CryptoKey;
      createdAt: number;
    };
  };
}

let keyDbPromise: Promise<IDBPDatabase<VaultKeyDBSchema>> | null = null;
let cachedMasterKeyPromise: Promise<CryptoKey | null> | null = null;

function getSubtleCrypto(): SubtleCrypto | null {
  if (typeof globalThis === 'undefined') return null;
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || !cryptoObj.subtle) return null;
  return cryptoObj.subtle;
}

export function isEncryptedVaultEnvelope(value: unknown): value is EncryptedVaultEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.marker === VAULT_ENVELOPE_MARKER &&
    candidate.version === 1 &&
    candidate.alg === 'AES-GCM' &&
    candidate.iv instanceof Uint8Array &&
    candidate.iv.byteLength === 12 &&
    (candidate.ciphertext instanceof ArrayBuffer || ArrayBuffer.isView(candidate.ciphertext))
  );
}

function toArrayBuffer(data: ArrayBuffer | ArrayBufferView): ArrayBuffer {
  if (data instanceof ArrayBuffer) return data;
  const copy = new Uint8Array(data.byteLength);
  copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  return copy.buffer;
}

function getKeyDb(): Promise<IDBPDatabase<VaultKeyDBSchema>> {
  if (!keyDbPromise) {
    keyDbPromise = openDB<VaultKeyDBSchema>(VAULT_KEY_DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(VAULT_KEY_STORE)) {
          db.createObjectStore(VAULT_KEY_STORE, { keyPath: 'id' });
        }
      },
    });
  }
  return keyDbPromise;
}

/**
 * Generates an AES-GCM 256-bit CryptoKey strictly marked `extractable: false`
 * so the key material cannot be read or exported in plaintext.
 */
export async function generateNonExtractableVaultKey(
  subtle: SubtleCrypto | null = getSubtleCrypto()
): Promise<CryptoKey | null> {
  if (!subtle) return null;
  return subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // extractable: false — key material is non-exportable
    ['encrypt', 'decrypt']
  );
}

/**
 * Retrieves or lazily creates the persistent non-extractable local vault key in IndexedDB.
 */
export async function getOrCreateVaultMasterKey(): Promise<CryptoKey | null> {
  if (cachedMasterKeyPromise) return cachedMasterKeyPromise;

  cachedMasterKeyPromise = (async () => {
    const subtle = getSubtleCrypto();
    if (!subtle || typeof indexedDB === 'undefined') {
      return null;
    }

    try {
      const db = await getKeyDb();
      const existing = await db.get(VAULT_KEY_STORE, MASTER_KEY_ID);
      if (existing?.key && existing.key.extractable === false) {
        return existing.key;
      }

      const freshKey = await generateNonExtractableVaultKey(subtle);
      if (!freshKey) return null;

      await db.put(VAULT_KEY_STORE, {
        id: MASTER_KEY_ID,
        key: freshKey,
        createdAt: Date.now(),
      });
      return freshKey;
    } catch {
      return null;
    }
  })();

  const result = await cachedMasterKeyPromise;
  if (!result) {
    cachedMasterKeyPromise = null;
  }
  return result;
}

/**
 * Encrypts raw bytes with AES-GCM 256-bit using a fresh 96-bit random IV per call.
 */
export async function encryptBytesWithKey(
  plainBytes: ArrayBuffer | Uint8Array,
  key: CryptoKey,
  opaqueRef?: string,
  subtle: SubtleCrypto | null = getSubtleCrypto()
): Promise<EncryptedVaultEnvelope> {
  if (!subtle) {
    throw new Error('SubtleCrypto indisponível neste ambiente.');
  }
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const inputBuffer = toArrayBuffer(plainBytes);
  const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv }, key, inputBuffer);
  return {
    marker: VAULT_ENVELOPE_MARKER,
    version: 1,
    alg: 'AES-GCM',
    iv,
    ciphertext,
    ...(opaqueRef ? { opaqueRef } : {}),
  };
}

/**
 * Decrypts an EncryptedVaultEnvelope back into raw bytes in memory.
 */
export async function decryptBytesWithKey(
  envelope: EncryptedVaultEnvelope,
  key: CryptoKey,
  subtle: SubtleCrypto | null = getSubtleCrypto()
): Promise<ArrayBuffer> {
  if (!subtle) {
    throw new Error('SubtleCrypto indisponível neste ambiente.');
  }
  const ivCopy = new Uint8Array(envelope.iv.byteLength);
  ivCopy.set(envelope.iv);
  const cipherBuf = toArrayBuffer(envelope.ciphertext);
  return subtle.decrypt({ name: 'AES-GCM', iv: ivCopy }, key, cipherBuf);
}

export async function encryptJsonWithKey<T>(
  value: T,
  key: CryptoKey,
  opaqueRef?: string,
  subtle: SubtleCrypto | null = getSubtleCrypto()
): Promise<EncryptedVaultEnvelope> {
  const encoded = new TextEncoder().encode(JSON.stringify(value));
  return encryptBytesWithKey(encoded, key, opaqueRef, subtle);
}

export async function decryptJsonWithKey<T>(
  envelope: EncryptedVaultEnvelope,
  key: CryptoKey,
  subtle: SubtleCrypto | null = getSubtleCrypto()
): Promise<T> {
  const plainBuf = await decryptBytesWithKey(envelope, key, subtle);
  const text = new TextDecoder().decode(plainBuf);
  return JSON.parse(text) as T;
}

/**
 * Encrypts a PDF Blob into an opaque AES-GCM vault envelope (never storing real filenames or `.pdf`).
 */
export async function sealPdfBlobForVault(
  bookId: string,
  blob: Blob
): Promise<{ opaqueKey: string; envelope: EncryptedVaultEnvelope | null; fallbackBlob?: Blob }> {
  const opaqueKey = buildOpaqueVaultBlobKey(bookId);
  const key = await getOrCreateVaultMasterKey();
  if (!key) {
    return { opaqueKey, envelope: null, fallbackBlob: blob };
  }
  const rawBuffer = await blob.arrayBuffer();
  const envelope = await encryptBytesWithKey(rawBuffer, key, opaqueKey);
  return { opaqueKey, envelope };
}

/**
 * Decrypts a sealed PDF vault envelope back into an in-memory Blob (only during active reading).
 * Transparently passes through legacy unencrypted Blobs for seamless backward compatibility.
 */
export async function unsealPdfBlobFromVault(
  stored: EncryptedVaultEnvelope | Blob | null | undefined
): Promise<Blob | null> {
  if (!stored) return null;
  if (stored instanceof Blob) {
    return stored;
  }
  if (!isEncryptedVaultEnvelope(stored)) {
    return null;
  }
  const key = await getOrCreateVaultMasterKey();
  if (!key) return null;
  try {
    const plainBuffer = await decryptBytesWithKey(stored, key);
    return new Blob([plainBuffer], { type: 'application/pdf' });
  } catch {
    return null;
  }
}

/**
 * Encrypts any JSON-serializable metadata record (BookRecord, UserPreferences, GlossaryEntry)
 * using the local non-extractable AES-GCM 256-bit key.
 */
export async function sealJsonRecordForVault<T>(
  value: T,
  opaqueRef?: string
): Promise<EncryptedVaultEnvelope | null> {
  const key = await getOrCreateVaultMasterKey();
  if (!key) return null;
  return encryptJsonWithKey(value, key, opaqueRef);
}

/**
 * Decrypts a sealed JSON record or returns null if decryption fails.
 */
export async function unsealJsonRecordFromVault<T>(
  envelope: EncryptedVaultEnvelope
): Promise<T | null> {
  const key = await getOrCreateVaultMasterKey();
  if (!key) return null;
  try {
    return await decryptJsonWithKey<T>(envelope, key);
  } catch {
    return null;
  }
}

/**
 * Optional Origin Private File System (OPFS) encrypted binary mirror using strictly opaque
 * `rvx_blob_<uuid>.dat` filenames (invisible to OS file managers).
 */
async function getOpfsVaultDirectory(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_VAULT_DIR, { create: true });
  } catch {
    return null;
  }
}

export async function writeSealedBlobToOpfs(
  opaqueKey: string,
  envelope: EncryptedVaultEnvelope
): Promise<boolean> {
  try {
    const dir = await getOpfsVaultDirectory();
    if (!dir) return false;
    const handle = await dir.getFileHandle(opaqueKey, { create: true });
    const writable = await handle.createWritable();
    // Binary format: [4-byte magic "RVX1"][12-byte IV][ciphertext]
    const magic = new Uint8Array([0x52, 0x56, 0x58, 0x31]);
    const cipherBytes = new Uint8Array(toArrayBuffer(envelope.ciphertext));
    const combined = new Uint8Array(magic.byteLength + envelope.iv.byteLength + cipherBytes.byteLength);
    combined.set(magic, 0);
    combined.set(envelope.iv, 4);
    combined.set(cipherBytes, 16);
    await writable.write(combined);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export async function readSealedBlobFromOpfs(
  opaqueKey: string
): Promise<EncryptedVaultEnvelope | null> {
  try {
    const dir = await getOpfsVaultDirectory();
    if (!dir) return null;
    const handle = await dir.getFileHandle(opaqueKey, { create: false });
    const file = await handle.getFile();
    const buf = await file.arrayBuffer();
    if (buf.byteLength <= 16) return null;
    const view = new Uint8Array(buf);
    if (view[0] !== 0x52 || view[1] !== 0x56 || view[2] !== 0x58 || view[3] !== 0x31) {
      return null;
    }
    const iv = view.slice(4, 16);
    const ciphertext = buf.slice(16);
    return {
      marker: VAULT_ENVELOPE_MARKER,
      version: 1,
      alg: 'AES-GCM',
      iv,
      ciphertext,
      opaqueRef: opaqueKey,
    };
  } catch {
    return null;
  }
}

export async function deleteSealedBlobFromOpfs(opaqueKey: string): Promise<void> {
  try {
    const dir = await getOpfsVaultDirectory();
    if (!dir) return;
    await dir.removeEntry(opaqueKey);
  } catch {
    // Entry may not exist in OPFS; ignore safely
  }
}
