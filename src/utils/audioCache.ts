/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * IndexedDB Audio Cache with strict byte quota & automatic LRU eviction.
 * Used by NeuralOfflineProvider and the TTS lookahead buffer (1–2 sentences ahead)
 * so repeated sentences play instantaneously offline without unbounded storage growth.
 */

export interface AudioCacheEntryMeta {
  key: string;
  voiceId: string;
  byteLength: number;
  createdAt: number;
  lastAccessedAt: number;
}

export interface AudioCacheRecord extends AudioCacheEntryMeta {
  mimeType: string;
  data: ArrayBuffer;
}

export interface AudioCacheStats {
  entryCount: number;
  totalBytes: number;
  maxBytes: number;
}

const DB_NAME = 'robvox-tts-audio-cache-v1';
const DB_VERSION = 1;
const STORE_NAME = 'audio_segments';

export const DEFAULT_AUDIO_CACHE_MAX_BYTES = 64 * 1024 * 1024; // 64 MB cap

/**
 * Pure, deterministic LRU eviction planner (unit-testable without IndexedDB).
 * Returns keys to evict (oldest `lastAccessedAt` first) so total bytes after inserting
 * `incomingBytes` stay within `maxBytes`.
 */
export function planLruEvictions(
  entries: ReadonlyArray<Pick<AudioCacheEntryMeta, 'key' | 'byteLength' | 'lastAccessedAt'>>,
  incomingBytes: number,
  maxBytes: number,
  excludeKey?: string
): string[] {
  const safeMax = Math.max(0, maxBytes);
  const safeIncoming = Math.max(0, incomingBytes);

  const candidates = entries
    .filter((entry) => entry.key !== excludeKey)
    .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  let currentTotal = candidates.reduce((sum, item) => sum + Math.max(0, item.byteLength), 0);
  const toEvict: string[] = [];

  for (const item of candidates) {
    if (currentTotal + safeIncoming <= safeMax) {
      break;
    }
    toEvict.push(item.key);
    currentTotal -= Math.max(0, item.byteLength);
  }

  return toEvict;
}

/**
 * Deterministic lightweight FNV-1a hash for building compact IndexedDB audio cache keys.
 */
export function buildAudioCacheKey(params: {
  voiceId: string;
  spokenText: string;
  rate?: number;
}): string {
  const normalized = `${params.voiceId}|${(params.rate ?? 1).toFixed(2)}|${params.spokenText.trim()}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `${params.voiceId}:${hex}:${normalized.length}`;
}

export class TtsAudioCache {
  private readonly maxBytes: number;
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memoryFallback = new Map<string, AudioCacheRecord>();

  constructor(maxBytes: number = DEFAULT_AUDIO_CACHE_MAX_BYTES) {
    this.maxBytes = Math.max(1024 * 64, maxBytes);
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
            store.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  async get(key: string): Promise<Blob | null> {
    const now = Date.now();
    const db = await this.openDb();

    if (!db) {
      const mem = this.memoryFallback.get(key);
      if (!mem) return null;
      mem.lastAccessedAt = now;
      return new Blob([mem.data], { type: mem.mimeType });
    }

    return new Promise<Blob | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const getReq = store.get(key);
        getReq.onsuccess = () => {
          const rec = getReq.result as AudioCacheRecord | undefined;
          if (!rec || !rec.data) {
            resolve(null);
            return;
          }
          rec.lastAccessedAt = now;
          try {
            store.put(rec);
          } catch {
            // Ignore LRU touch write failure
          }
          resolve(new Blob([rec.data], { type: rec.mimeType || 'audio/wav' }));
        };
        getReq.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async set(key: string, voiceId: string, blob: Blob): Promise<void> {
    const buffer = await blob.arrayBuffer();
    const byteLength = buffer.byteLength;
    if (byteLength === 0 || byteLength > this.maxBytes) {
      return;
    }

    const now = Date.now();
    const record: AudioCacheRecord = {
      key,
      voiceId,
      byteLength,
      mimeType: blob.type || 'audio/wav',
      data: buffer,
      createdAt: now,
      lastAccessedAt: now,
    };

    const db = await this.openDb();
    if (!db) {
      const evictKeys = planLruEvictions(
        Array.from(this.memoryFallback.values()),
        byteLength,
        this.maxBytes,
        key
      );
      for (const k of evictKeys) {
        this.memoryFallback.delete(k);
      }
      this.memoryFallback.set(key, record);
      return;
    }

    const existingEntries = await this.listMetadata(db);
    const evictKeys = planLruEvictions(existingEntries, byteLength, this.maxBytes, key);

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const evictKey of evictKeys) {
          store.delete(evictKey);
        }
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async delete(key: string): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      this.memoryFallback.delete(key);
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async clear(): Promise<void> {
    this.memoryFallback.clear();
    const db = await this.openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async getStats(): Promise<AudioCacheStats> {
    const db = await this.openDb();
    if (!db) {
      const entries = Array.from(this.memoryFallback.values());
      return {
        entryCount: entries.length,
        totalBytes: entries.reduce((sum, e) => sum + e.byteLength, 0),
        maxBytes: this.maxBytes,
      };
    }

    const entries = await this.listMetadata(db);
    return {
      entryCount: entries.length,
      totalBytes: entries.reduce((sum, e) => sum + e.byteLength, 0),
      maxBytes: this.maxBytes,
    };
  }

  private listMetadata(db: IDBDatabase): Promise<AudioCacheEntryMeta[]> {
    return new Promise<AudioCacheEntryMeta[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const items: AudioCacheEntryMeta[] = [];
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            resolve(items);
            return;
          }
          const rec = cursor.value as AudioCacheRecord;
          items.push({
            key: rec.key,
            voiceId: rec.voiceId,
            byteLength: rec.byteLength ?? rec.data?.byteLength ?? 0,
            createdAt: rec.createdAt ?? 0,
            lastAccessedAt: rec.lastAccessedAt ?? 0,
          });
          cursor.continue();
        };
        cursorReq.onerror = () => resolve(items);
      } catch {
        resolve([]);
      }
    });
  }
}

export const ttsAudioCache = new TtsAudioCache();
