/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Modular Platform Adapters — Architecture ready for future Android (Capacitor/APK) conversion.
 * UI & business rules talk to these interfaces so Web/PWA implementations can be swapped
 * cleanly for native Android plugins (ExoPlayer/Media3, Android Keystore, Play Billing, etc.)
 * without rewriting React components or plan logic.
 */

import type { CommercialPlanId } from '../../config/planConfig';
import type { EncryptedVaultEnvelope } from '../secureVault';

export type RuntimePlatformId = 'web-pwa' | 'android-capacitor';

export interface VoicePlaybackAdapter {
  readonly id: string;
  isDeviceSpeechSupported(): boolean;
  cancelDeviceSpeech(): void;
  playAudioBlob(audio: HTMLAudioElement, blobUrl: string, rate: number): Promise<void>;
}

export interface VoiceModelStorageAdapter {
  readonly cacheName: string;
  isSupported(): boolean;
  estimateAvailableBytes(): Promise<{ usageBytes: number; quotaBytes: number; availableBytes: number } | null>;
  saveModelAsset(url: string, buffer: ArrayBuffer, contentType?: string): Promise<void>;
  getModelAsset(url: string): Promise<Response | null>;
  hasModelAsset(url: string): Promise<boolean>;
  removeModelAssetsByPrefix(prefixes: string[]): Promise<void>;
}

export interface BackgroundMediaMetadata {
  title: string;
  currentPage: number;
  totalPages: number;
  coverDataUrl?: string | null;
}

export interface BackgroundMediaHandlers {
  onPlay: () => void;
  onPause: () => void;
  onStop?: () => void;
  onPreviousTrack: () => void;
  onNextTrack: () => void;
}

export interface BackgroundMediaAdapter {
  readonly id: string;
  startKeepAlive(): void;
  stopKeepAlive(): void;
  updateMetadata(meta: BackgroundMediaMetadata): void;
  updatePlaybackState(state: 'none' | 'paused' | 'playing'): void;
  registerHandlers(handlers: BackgroundMediaHandlers): void;
}

export interface SecureVaultAdapter {
  readonly id: string;
  sealJson<T>(data: T, opaqueHint: string): Promise<EncryptedVaultEnvelope | null>;
  unsealJson<T>(envelope: EncryptedVaultEnvelope): Promise<T | null>;
  sealPdf(bookId: string, blob: Blob): Promise<{
    opaqueKey: string;
    envelope: EncryptedVaultEnvelope | null;
    fallbackBlob?: Blob;
  }>;
  unsealPdf(envelope: EncryptedVaultEnvelope): Promise<Blob | null>;
}

export interface SubscriptionBillingAdapter {
  readonly id: string;
  isBillingEnabled(): boolean;
  getCurrentPlan(): CommercialPlanId;
  requestPlanUpgrade(targetPlan: Exclude<CommercialPlanId, 'free'>): Promise<{
    started: boolean;
    reason: 'coming-soon' | 'active' | 'error';
  }>;
}

export interface RobVoxPlatformAdapters {
  readonly platformId: RuntimePlatformId;
  voicePlayback: VoicePlaybackAdapter;
  voiceModelStorage: VoiceModelStorageAdapter;
  backgroundMedia: BackgroundMediaAdapter;
  secureVault: SecureVaultAdapter;
  subscriptionBilling: SubscriptionBillingAdapter;
}
