/**
 * RobVox v2.0 — Layer 3: Native Disk Repository (`Directory.Cache` via Capacitor Filesystem) + LRU Policy
 *
 * Stores heavy binary assets (WebP/JPEG figure/table crops, chapter audio caches, offline voice packs)
 * organized per book under `robvox_cache/<fileHash>/`:
 * - Uses `Capacitor.Plugins.Filesystem` (`Directory.Cache`, and `Directory.Data` for Plus offline promotion)
 *   and serves assets via native URIs (`Capacitor.convertFileSrc`) — ZERO heavy Base64 over the bridge!
 * - Transparently falls back to Cache Storage API + Blob ObjectURLs on standard Web browsers.
 * - Enforces an automatic LRU eviction policy with a configurable disk cap (default: 200 MB),
 *   removing the least-recently-accessed book cache folder whenever the limit is exceeded.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { isNativeCapacitorPlatform } from './platformRuntime';

export const DEFAULT_CACHE_LIMIT_BYTES = 200 * 1024 * 1024; // 200 MB configurable cap
export const NATIVE_CACHE_ROOT_DIR = 'robvox_cache' as const;
const WEB_BINARY_CACHE_NAME = 'robvox-v2-binary-disk-cache';
const WEB_BINARY_IDB_NAME = 'robvox_v2_binary_fallback_db';
const LRU_MANIFEST_KEY = 'robvox_v2_lru_manifest_v1';

interface WebBinaryFallbackSchema extends DBSchema {
  blobs: {
    key: string;
    value: {
      assetPath: string;
      fileHash: string;
      blob: Blob;
      updatedAt: number;
    };
    indexes: { 'by-fileHash': string };
  };
}

let webBinaryIdbPromise: Promise<IDBPDatabase<WebBinaryFallbackSchema>> | null = null;

function getWebBinaryIdb(): Promise<IDBPDatabase<WebBinaryFallbackSchema>> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!webBinaryIdbPromise) {
    webBinaryIdbPromise = openDB<WebBinaryFallbackSchema>(WEB_BINARY_IDB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('blobs')) {
          const store = db.createObjectStore('blobs', { keyPath: 'assetPath' });
          store.createIndex('by-fileHash', 'fileHash');
        }
      },
    });
  }
  return webBinaryIdbPromise;
}

export type CacheAssetCategory = 'figures' | 'audio' | 'voices';
export type NativeStorageDirectory = 'CACHE' | 'DATA';

export interface BookCacheLruEntry {
  fileHash: string;
  lastAccessedAt: number;
  totalBytes: number;
  assetPaths: string[];
}

export interface LruEvictionPlan {
  evictFileHashes: string[];
  remainingEntries: BookCacheLruEntry[];
  freedBytes: number;
  totalBytesAfter: number;
}

export interface CapacitorFilesystemLike {
  writeFile: (opts: {
    path: string;
    data: string;
    directory: NativeStorageDirectory;
    recursive?: boolean;
  }) => Promise<{ uri: string }>;
  getUri: (opts: { path: string; directory: NativeStorageDirectory }) => Promise<{ uri: string }>;
  stat: (opts: { path: string; directory: NativeStorageDirectory }) => Promise<{ size: number; uri?: string }>;
  rmdir: (opts: { path: string; directory: NativeStorageDirectory; recursive?: boolean }) => Promise<void>;
  copy?: (opts: {
    from: string;
    to: string;
    directory: NativeStorageDirectory;
    toDirectory: NativeStorageDirectory;
  }) => Promise<{ uri: string }>;
}

export interface CapacitorGlobalLike {
  isNativePlatform?: () => boolean;
  convertFileSrc?: (filePath: string) => string;
  Plugins?: {
    Filesystem?: CapacitorFilesystemLike;
    App?: {
      addListener?: (eventName: string, cb: (data: { url?: string }) => void) => Promise<{ remove: () => void }> | { remove: () => void };
      getLaunchUrl?: () => Promise<{ url?: string } | undefined>;
    };
  };
}

declare global {
  interface Window {
    Capacitor?: CapacitorGlobalLike;
  }
}

/**
 * Pure LRU eviction planner — deterministic and unit-tested.
 * Evicts the oldest-accessed book directories until total bytes <= `maxBytes`,
 * protecting `protectedFileHash` (currently open book) unless it alone exceeds the cap.
 */
export function computeLruEvictionPlan(
  entries: BookCacheLruEntry[],
  maxBytes: number = DEFAULT_CACHE_LIMIT_BYTES,
  protectedFileHash?: string
): LruEvictionPlan {
  const sorted = [...entries].sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
  let total = sorted.reduce((acc, item) => acc + Math.max(0, item.totalBytes), 0);

  if (total <= maxBytes) {
    return {
      evictFileHashes: [],
      remainingEntries: sorted,
      freedBytes: 0,
      totalBytesAfter: total,
    };
  }

  const evictSet = new Set<string>();
  let freedBytes = 0;

  // Pass 1: evict least-recently-used non-protected books
  for (const entry of sorted) {
    if (total <= maxBytes) break;
    if (protectedFileHash && entry.fileHash === protectedFileHash) continue;
    evictSet.add(entry.fileHash);
    total -= Math.max(0, entry.totalBytes);
    freedBytes += Math.max(0, entry.totalBytes);
  }

  // Pass 2: if still above limit, allow evicting even oldest protected entries if needed
  if (total > maxBytes) {
    for (const entry of sorted) {
      if (total <= maxBytes) break;
      if (evictSet.has(entry.fileHash)) continue;
      evictSet.add(entry.fileHash);
      total -= Math.max(0, entry.totalBytes);
      freedBytes += Math.max(0, entry.totalBytes);
    }
  }

  return {
    evictFileHashes: Array.from(evictSet),
    remainingEntries: sorted.filter((e) => !evictSet.has(e.fileHash)),
    freedBytes,
    totalBytesAfter: Math.max(0, total),
  };
}

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'item';
}

export function buildBookCacheAssetPath(
  fileHash: string,
  category: CacheAssetCategory,
  fileName: string
): string {
  return `${NATIVE_CACHE_ROOT_DIR}/${sanitizeSegment(fileHash)}/${category}/${sanitizeSegment(fileName)}`;
}

function getCapacitorFilesystem(): CapacitorFilesystemLike | null {
  if (!isNativeCapacitorPlatform()) return null;
  const fs = window.Capacitor?.Plugins?.Filesystem;
  if (!fs || typeof fs.writeFile !== 'function' || typeof fs.getUri !== 'function') {
    return null;
  }
  return fs;
}

function convertToNativeWebViewSrc(nativeUri: string): string {
  if (isNativeCapacitorPlatform() && typeof window.Capacitor?.convertFileSrc === 'function') {
    return window.Capacitor.convertFileSrc(nativeUri);
  }
  return nativeUri;
}

function loadLruManifest(): BookCacheLruEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LRU_MANIFEST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLruManifest(entries: BookCacheLruEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LRU_MANIFEST_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

async function blobToRawBase64ForNativeWrite(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

// Track active Web ObjectURLs so we reuse them cleanly without leaking RAM
const activeWebObjectUrls = new Map<string, string>();

function buildWebCacheRequestUrl(assetPath: string): string {
  return `https://robvox.local/${assetPath}`;
}

export class NativeCacheRepository {
  private maxBytes: number;

  constructor(maxBytes: number = DEFAULT_CACHE_LIMIT_BYTES) {
    this.maxBytes = Math.max(10 * 1024 * 1024, maxBytes);
  }

  public setMaxBytes(nextMaxBytes: number): void {
    this.maxBytes = Math.max(10 * 1024 * 1024, nextMaxBytes);
  }

  public getMaxBytes(): number {
    return this.maxBytes;
  }

  /**
   * Marks a book folder as recently accessed in the LRU manifest.
   */
  public touchBook(fileHash: string): void {
    if (!fileHash) return;
    const manifest = loadLruManifest();
    const existing = manifest.find((e) => e.fileHash === fileHash);
    if (existing) {
      existing.lastAccessedAt = Date.now();
      saveLruManifest(manifest);
    }
  }

  /**
   * Resolves an already-cached asset directly as a native URI (`Capacitor.convertFileSrc`)
   * or a Web Blob ObjectURL — ZERO Base64 returned over the bridge!
   */
  public async getCachedAssetUri(
    fileHash: string,
    category: CacheAssetCategory,
    fileName: string,
    directory: NativeStorageDirectory = 'CACHE'
  ): Promise<string | null> {
    const assetPath = buildBookCacheAssetPath(fileHash, category, fileName);
    const fs = getCapacitorFilesystem();

    if (fs) {
      try {
        await fs.stat({ path: assetPath, directory });
        const { uri } = await fs.getUri({ path: assetPath, directory });
        this.touchBook(fileHash);
        return convertToNativeWebViewSrc(uri);
      } catch {
        return null;
      }
    }

    // Web fallback using Cache Storage + reusable Blob ObjectURL
    const existingObjUrl = activeWebObjectUrls.get(assetPath);
    if (existingObjUrl) {
      this.touchBook(fileHash);
      return existingObjUrl;
    }

    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(WEB_BINARY_CACHE_NAME);
        const hit = await cache.match(buildWebCacheRequestUrl(assetPath));
        if (hit) {
          const blob = await hit.blob();
          const objUrl = URL.createObjectURL(blob);
          activeWebObjectUrls.set(assetPath, objUrl);
          this.touchBook(fileHash);
          return objUrl;
        }
      } catch {
        // Fall through to IndexedDB Blob fallback
      }
    }

    // Secondary Web/PWA fallback: IndexedDB Blob store (for environments where Cache API is restricted)
    const idb = getWebBinaryIdb();
    if (idb) {
      try {
        const db = await idb;
        const row = await db.get('blobs', assetPath);
        if (row?.blob) {
          const objUrl = URL.createObjectURL(row.blob);
          activeWebObjectUrls.set(assetPath, objUrl);
          this.touchBook(fileHash);
          return objUrl;
        }
      } catch {
        return null;
      }
    }

    return null;
  }

  /**
   * Writes a binary Blob (WebP/JPEG figure crop, chapter audio, or voice file) to native disk
   * (`Directory.Cache`) or Web Cache Storage, updates LRU metadata, runs LRU eviction if > cap,
   * and returns the direct native URI / ObjectURL.
   */
  public async writeAssetBlob(params: {
    fileHash: string;
    category: CacheAssetCategory;
    fileName: string;
    blob: Blob;
    directory?: NativeStorageDirectory;
  }): Promise<{ uri: string; sizeBytes: number; assetPath: string }> {
    const { fileHash, category, fileName, blob, directory = 'CACHE' } = params;
    const assetPath = buildBookCacheAssetPath(fileHash, category, fileName);
    const sizeBytes = blob.size;
    const fs = getCapacitorFilesystem();

    let resolvedUri = '';

    if (fs) {
      const base64Payload = await blobToRawBase64ForNativeWrite(blob);
      const { uri } = await fs.writeFile({
        path: assetPath,
        data: base64Payload,
        directory,
        recursive: true,
      });
      resolvedUri = convertToNativeWebViewSrc(uri);
    } else {
      let persistedInCacheApi = false;
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(WEB_BINARY_CACHE_NAME);
          await cache.put(
            buildWebCacheRequestUrl(assetPath),
            new Response(blob, {
              headers: {
                'Content-Type': blob.type || 'application/octet-stream',
                'Content-Length': String(sizeBytes),
              },
            })
          );
          persistedInCacheApi = true;
        } catch {
          // Fall through to IndexedDB Blob fallback
        }
      }
      if (!persistedInCacheApi) {
        const idb = getWebBinaryIdb();
        if (idb) {
          try {
            const db = await idb;
            await db.put('blobs', {
              assetPath,
              fileHash,
              blob,
              updatedAt: Date.now(),
            });
          } catch {
            // Proceed with in-memory ObjectURL even if IDB quota is unavailable
          }
        }
      }
      const prevUrl = activeWebObjectUrls.get(assetPath);
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
      }
      resolvedUri = URL.createObjectURL(blob);
      activeWebObjectUrls.set(assetPath, resolvedUri);
    }

    // Update LRU manifest and enforce disk cap for `CACHE` assets
    if (directory === 'CACHE') {
      this.recordAssetInManifest(fileHash, assetPath, sizeBytes);
      await this.enforceLruCap(fileHash);
    }

    return { uri: resolvedUri, sizeBytes, assetPath };
  }

  /**
   * Plus Plan Hook: promotes a cached chapter audio file from `Directory.Cache` into
   * persistent `Directory.Data` so offline downloaded chapters survive OS cache sweeps.
   */
  public async promoteChapterAudioToPersistentData(
    fileHash: string,
    chapterFileName: string
  ): Promise<{ promoted: boolean; uri: string | null }> {
    const assetPath = buildBookCacheAssetPath(fileHash, 'audio', chapterFileName);
    const fs = getCapacitorFilesystem();

    if (fs && typeof fs.copy === 'function') {
      try {
        const { uri } = await fs.copy({
          from: assetPath,
          to: assetPath,
          directory: 'CACHE',
          toDirectory: 'DATA',
        });
        return { promoted: true, uri: convertToNativeWebViewSrc(uri) };
      } catch {
        return { promoted: false, uri: null };
      }
    }

    // On Web, assets in Cache Storage are already persistent once navigator.storage.persist() is granted
    const existing = await this.getCachedAssetUri(fileHash, 'audio', chapterFileName, 'CACHE');
    return { promoted: Boolean(existing), uri: existing };
  }

  /**
   * Removes an entire book's disk cache directory (`robvox_cache/<fileHash>/`).
   */
  public async deleteBookCache(fileHash: string): Promise<void> {
    const bookDir = `${NATIVE_CACHE_ROOT_DIR}/${sanitizeSegment(fileHash)}`;
    const fs = getCapacitorFilesystem();

    if (fs) {
      try {
        await fs.rmdir({ path: bookDir, directory: 'CACHE', recursive: true });
      } catch {
        // Ignore if directory does not exist
      }
    }

    // Clean Web Cache Storage entries and revoke ObjectURLs for this book
    const prefix = `${bookDir}/`;
    for (const [path, objUrl] of activeWebObjectUrls.entries()) {
      if (path.startsWith(prefix)) {
        URL.revokeObjectURL(objUrl);
        activeWebObjectUrls.delete(path);
      }
    }

    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(WEB_BINARY_CACHE_NAME);
        const requests = await cache.keys();
        const urlPrefix = buildWebCacheRequestUrl(prefix);
        for (const req of requests) {
          if (req.url.startsWith(urlPrefix)) {
            await cache.delete(req);
          }
        }
      } catch {
        // Ignore
      }
    }

    // Also remove from IndexedDB Blob fallback store (keeps LRU eviction synchronized)
    const idb = getWebBinaryIdb();
    if (idb) {
      try {
        const db = await idb;
        const tx = db.transaction('blobs', 'readwrite');
        const keys = await tx.store.index('by-fileHash').getAllKeys(fileHash);
        for (const k of keys) {
          await tx.store.delete(k);
        }
        await tx.done;
      } catch {
        // Ignore
      }
    }

    const nextManifest = loadLruManifest().filter((e) => e.fileHash !== fileHash);
    saveLruManifest(nextManifest);
  }

  /**
   * Enforces the configurable LRU disk cap (default 200 MB), deleting oldest books first.
   */
  public async enforceLruCap(protectedFileHash?: string): Promise<LruEvictionPlan> {
    const manifest = loadLruManifest();
    const plan = computeLruEvictionPlan(manifest, this.maxBytes, protectedFileHash);

    for (const oldHash of plan.evictFileHashes) {
      await this.deleteBookCache(oldHash);
    }

    saveLruManifest(plan.remainingEntries);
    return plan;
  }

  public getCacheSummary(): { totalBytes: number; maxBytes: number; bookCount: number } {
    const manifest = loadLruManifest();
    const totalBytes = manifest.reduce((sum, e) => sum + Math.max(0, e.totalBytes), 0);
    return {
      totalBytes,
      maxBytes: this.maxBytes,
      bookCount: manifest.length,
    };
  }

  private recordAssetInManifest(fileHash: string, assetPath: string, sizeBytes: number): void {
    const manifest = loadLruManifest();
    const existing = manifest.find((e) => e.fileHash === fileHash);
    if (existing) {
      existing.lastAccessedAt = Date.now();
      if (!existing.assetPaths.includes(assetPath)) {
        existing.assetPaths.push(assetPath);
        existing.totalBytes += Math.max(0, sizeBytes);
      }
    } else {
      manifest.push({
        fileHash,
        lastAccessedAt: Date.now(),
        totalBytes: Math.max(0, sizeBytes),
        assetPaths: [assetPath],
      });
    }
    saveLruManifest(manifest);
  }
}

export const nativeCacheRepo = new NativeCacheRepository(DEFAULT_CACHE_LIMIT_BYTES);
