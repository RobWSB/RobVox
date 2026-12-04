/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { PLAN_CONFIG, type CommercialPlanId } from '../../config/planConfig';
import {
  registerMediaSessionHandlers,
  updateMediaSessionMetadata,
  updateMediaSessionPlaybackState,
} from '../mediaSession';
import {
  sealJsonRecordForVault,
  sealPdfBlobForVault,
  unsealJsonRecordFromVault,
  unsealPdfBlobFromVault,
} from '../secureVault';
import type {
  BackgroundMediaAdapter,
  RobVoxPlatformAdapters,
  SecureVaultAdapter,
  SubscriptionBillingAdapter,
  VoiceModelStorageAdapter,
  VoicePlaybackAdapter,
} from './types';

export const VOICE_MODELS_CACHE_NAME = 'robvox-voice-models-v1';

export const webVoicePlaybackAdapter: VoicePlaybackAdapter = {
  id: 'web-audio-speech',
  isDeviceSpeechSupported() {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  },
  cancelDeviceSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore platform cancel quirks
      }
    }
  },
  async playAudioBlob(audio: HTMLAudioElement, blobUrl: string, rate: number) {
    audio.loop = false;
    audio.volume = 1;
    audio.src = blobUrl;
    audio.playbackRate = rate;
    await audio.play();
  },
};

export const webVoiceModelStorageAdapter: VoiceModelStorageAdapter = {
  cacheName: VOICE_MODELS_CACHE_NAME,
  isSupported() {
    return typeof caches !== 'undefined';
  },
  async estimateAvailableBytes() {
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        const usageBytes = est.usage ?? 0;
        const quotaBytes = est.quota ?? 0;
        return {
          usageBytes,
          quotaBytes,
          availableBytes: Math.max(0, quotaBytes - usageBytes),
        };
      }
    } catch {
      // Ignore restricted browser environments
    }
    return null;
  },
  async saveModelAsset(url: string, buffer: ArrayBuffer, contentType = 'application/octet-stream') {
    if (typeof caches === 'undefined') {
      throw new Error('Armazenamento de cache offline indisponível neste navegador.');
    }
    const cache = await caches.open(VOICE_MODELS_CACHE_NAME);
    const response = new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.byteLength),
      },
    });
    await cache.put(url, response);
  },
  async getModelAsset(url: string) {
    if (typeof caches === 'undefined') return null;
    const cache = await caches.open(VOICE_MODELS_CACHE_NAME);
    const matched = await cache.match(url);
    return matched ?? null;
  },
  async hasModelAsset(url: string) {
    const matched = await this.getModelAsset(url);
    return matched !== null;
  },
  async removeModelAssetsByPrefix(prefixes: string[]) {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open(VOICE_MODELS_CACHE_NAME);
      const keys = await cache.keys();
      await Promise.all(
        keys
          .filter((req) => prefixes.some((prefix) => req.url.toLowerCase().includes(prefix.toLowerCase())))
          .map((req) => cache.delete(req))
      );
    } catch {
      // Ignore cache delete errors
    }
  },
};

let keepAliveStartHook: (() => void) | null = null;
let keepAliveStopHook: (() => void) | null = null;

export function bindBackgroundKeepAliveHooks(start: () => void, stop: () => void): void {
  keepAliveStartHook = start;
  keepAliveStopHook = stop;
}

export const webBackgroundMediaAdapter: BackgroundMediaAdapter = {
  id: 'web-media-session',
  startKeepAlive() {
    keepAliveStartHook?.();
  },
  stopKeepAlive() {
    keepAliveStopHook?.();
  },
  updateMetadata(meta) {
    updateMediaSessionMetadata(meta);
  },
  updatePlaybackState(state) {
    updateMediaSessionPlaybackState(state);
  },
  registerHandlers(handlers) {
    registerMediaSessionHandlers(handlers);
  },
};

export const webSecureVaultAdapter: SecureVaultAdapter = {
  id: 'web-crypto-aes-gcm-vault',
  sealJson: sealJsonRecordForVault,
  unsealJson: unsealJsonRecordFromVault,
  sealPdf: sealPdfBlobForVault,
  unsealPdf: unsealPdfBlobFromVault,
};

export const webSubscriptionBillingAdapter: SubscriptionBillingAdapter = {
  id: 'web-billing-locked',
  isBillingEnabled() {
    return PLAN_CONFIG.subscriptionsEnabled;
  },
  getCurrentPlan() {
    return PLAN_CONFIG.defaultUserPlan;
  },
  async requestPlanUpgrade(_targetPlan: Exclude<CommercialPlanId, 'free'>) {
    if (!PLAN_CONFIG.subscriptionsEnabled) {
      return { started: false, reason: 'coming-soon' };
    }
    return { started: false, reason: 'coming-soon' };
  },
};

let activeAdapters: RobVoxPlatformAdapters = {
  platformId: 'web-pwa',
  voicePlayback: webVoicePlaybackAdapter,
  voiceModelStorage: webVoiceModelStorageAdapter,
  backgroundMedia: webBackgroundMediaAdapter,
  secureVault: webSecureVaultAdapter,
  subscriptionBilling: webSubscriptionBillingAdapter,
};

export function getPlatformAdapters(): RobVoxPlatformAdapters {
  return activeAdapters;
}

/**
 * Allows a future Capacitor/Android bootstrap to register native adapters
 * (ExoPlayer/Media3, Android Keystore, Google Play Billing, native OPFS/files)
 * without touching any UI component or business rule.
 */
export function registerPlatformAdapters(override: Partial<RobVoxPlatformAdapters>): void {
  activeAdapters = {
    ...activeAdapters,
    ...override,
  };
}
