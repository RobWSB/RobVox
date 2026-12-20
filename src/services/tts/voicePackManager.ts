/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Silent Background Voice Pack Sync Manager (`src/services/tts/voicePackManager.ts`):
 * - Never bundles heavy `.onnx` models into the initial web/APK/AAB build.
 * - After app boot, optionally syncs the `pt-BR` Piper neural voice pack silently in the
 *   background ONLY when online and preferably on Wi-Fi (via Network Information API).
 * - Validates persisted bytes (Cache Storage + size/JSON integrity) with retry support.
 * - Exposes discreet progress & completion status ("Voz neural offline pronta para uso")
 *   for Settings without interrupting reading.
 */

import {
  installOfficialVoicePack,
  verifyVoicePackBytesIntegrity,
} from '../voicePackManager';
import {
  FABER_VOICE_PACK_ID,
  PIPER_FABER_DIRECT_MODEL_URL,
} from '../../utils/offlineVoicePacks';
import type { VoicePackSyncSnapshot } from './types';

type SyncListener = (snapshot: VoicePackSyncSnapshot) => void;

interface NetworkConnectionLike {
  type?: string;
  effectiveType?: string;
  saveData?: boolean;
}

export interface BackgroundSyncPolicyInput {
  online: boolean;
  wifiOnly: boolean;
  connection?: NetworkConnectionLike | null;
}

/**
 * Resolves the optional custom neural voice model URL from environment variables,
 * falling back cleanly to the official Piper `pt_BR-faber-medium` model URL.
 */
export function resolveConfiguredNeuralModelUrl(
  env?: Record<string, string | undefined>
): string {
  const sourceEnv: Record<string, string | undefined> =
    env ??
    ((): Record<string, string | undefined> => {
      try {
        return (
          (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {}
        );
      } catch {
        return {};
      }
    })();

  const configured =
    sourceEnv.VITE_NEURAL_VOICE_MODEL_URL?.trim() ||
    sourceEnv.NEURAL_VOICE_MODEL_URL?.trim();

  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  return PIPER_FABER_DIRECT_MODEL_URL;
}

/**
 * Pure policy check deciding whether silent background download should run right now.
 * Respects `navigator.onLine`, `saveData`, and prefers Wi-Fi when `wifiOnly` is enabled.
 */
export function canRunSilentVoicePackSync(input: BackgroundSyncPolicyInput): {
  allowed: boolean;
  reason: 'ok' | 'offline' | 'save-data' | 'cellular-deferred';
} {
  if (!input.online) {
    return { allowed: false, reason: 'offline' };
  }

  const conn = input.connection;
  if (conn?.saveData) {
    return { allowed: false, reason: 'save-data' };
  }

  if (input.wifiOnly && conn) {
    const connType = (conn.type || '').toLowerCase();
    // When the browser explicitly reports cellular/bluetooth/none, defer until Wi-Fi
    if (connType && connType !== 'wifi' && connType !== 'ethernet') {
      return { allowed: false, reason: 'cellular-deferred' };
    }
    const eff = (conn.effectiveType || '').toLowerCase();
    if (!connType && (eff === 'slow-2g' || eff === '2g' || eff === '3g')) {
      return { allowed: false, reason: 'cellular-deferred' };
    }
  }

  return { allowed: true, reason: 'ok' };
}

class SilentVoicePackSyncManager {
  private snapshot: VoicePackSyncSnapshot = {
    status: 'idle',
    packId: FABER_VOICE_PACK_ID,
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    notice: null,
    errorMessage: null,
    wifiOnlyPreferred: true,
    retriesAttempted: 0,
  };

  private listeners = new Set<SyncListener>();
  private inProgress = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  getSnapshot(): VoicePackSyncSnapshot {
    return { ...this.snapshot };
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  clearNotice(): void {
    if (!this.snapshot.notice) return;
    this.update({ notice: null });
  }

  private update(patch: Partial<VoicePackSyncSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  async refreshReadyStatus(): Promise<boolean> {
    try {
      const integrity = await verifyVoicePackBytesIntegrity(FABER_VOICE_PACK_ID);
      if (integrity.valid) {
        this.update({
          status: 'ready',
          progress: 100,
          downloadedBytes: integrity.totalVerifiedBytes,
          totalBytes: integrity.totalVerifiedBytes,
          errorMessage: null,
        });
        return true;
      }
      if (this.snapshot.status === 'ready') {
        this.update({ status: 'idle', progress: 0 });
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Starts a non-blocking background download of the `pt-BR` Piper neural voice pack
   * with automatic retry (up to 2 retries) and Wi-Fi preference.
   */
  async syncInBackground(options?: {
    wifiOnly?: boolean;
    maxRetries?: number;
  }): Promise<boolean> {
    if (this.inProgress) return false;
    const wifiOnly = options?.wifiOnly ?? true;
    const maxRetries = Math.max(0, Math.min(3, options?.maxRetries ?? 2));

    const alreadyReady = await this.refreshReadyStatus();
    if (alreadyReady) return true;

    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const conn =
      (nav as (Navigator & { connection?: NetworkConnectionLike }) | null)?.connection ?? null;

    const policy = canRunSilentVoicePackSync({
      online: nav ? nav.onLine !== false : false,
      wifiOnly,
      connection: conn,
    });

    if (!policy.allowed) {
      this.update({
        status: policy.reason === 'cellular-deferred' ? 'waiting-wifi' : 'idle',
        wifiOnlyPreferred: wifiOnly,
      });
      return false;
    }

    this.inProgress = true;
    this.update({
      status: 'downloading',
      progress: 1,
      errorMessage: null,
      wifiOnlyPreferred: wifiOnly,
    });

    try {
      await installOfficialVoicePack(FABER_VOICE_PACK_ID, (ev) => {
        this.update({
          status: ev.progress >= 94 ? 'verifying' : 'downloading',
          progress: ev.progress,
          downloadedBytes: ev.downloadedBytes,
          totalBytes: ev.totalBytes,
        });
      });

      const verified = await verifyVoicePackBytesIntegrity(FABER_VOICE_PACK_ID);
      if (!verified.valid) {
        throw new Error(verified.missingLabel || 'Integridade do pacote neural não confirmada.');
      }

      this.update({
        status: 'ready',
        progress: 100,
        downloadedBytes: verified.totalVerifiedBytes,
        totalBytes: verified.totalVerifiedBytes,
        notice: 'Voz neural offline pronta para uso',
        errorMessage: null,
        retriesAttempted: 0,
      });
      return true;
    } catch (err) {
      const nextRetry = this.snapshot.retriesAttempted + 1;
      const msg = err instanceof Error ? err.message : 'Falha na sincronização silenciosa.';
      this.update({
        status: 'error',
        errorMessage: msg,
        retriesAttempted: nextRetry,
      });

      if (nextRetry <= maxRetries && typeof window !== 'undefined' && navigator.onLine) {
        const backoffMs = 8000 * nextRetry;
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          void this.syncInBackground({ wifiOnly, maxRetries });
        }, backoffMs);
      }
      return false;
    } finally {
      this.inProgress = false;
    }
  }

  /**
   * Schedules a gentle post-startup check so initial paint & reading are never slowed down.
   */
  scheduleAfterStartup(options?: { delayMs?: number; wifiOnly?: boolean }): () => void {
    if (typeof window === 'undefined') return () => undefined;
    const delayMs = options?.delayMs ?? 4500;
    const timer = setTimeout(() => {
      void this.syncInBackground({ wifiOnly: options?.wifiOnly ?? true });
    }, delayMs);

    const handleOnline = () => {
      if (this.snapshot.status === 'idle' || this.snapshot.status === 'waiting-wifi') {
        void this.syncInBackground({ wifiOnly: options?.wifiOnly ?? true });
      }
    };

    window.addEventListener('online', handleOnline);
    return () => {
      clearTimeout(timer);
      if (this.retryTimer) {
        clearTimeout(this.retryTimer);
        this.retryTimer = null;
      }
      window.removeEventListener('online', handleOnline);
    };
  }
}

export const silentVoicePackManager = new SilentVoicePackSyncManager();
