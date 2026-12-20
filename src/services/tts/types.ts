/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Unified Hybrid TTS Provider Types (`NativeTtsProvider` + `NeuralOfflineProvider`).
 */

import type { TextNormalizationOptions, TtsPauseConfig } from '../../utils/textNormalizer';

export type TtsProviderId = 'native' | 'neural';

export interface TtsVoiceDescriptor {
  id: string;
  name: string;
  lang: string;
  provider: TtsProviderId;
  /** True when the voice works 100% locally without internet dependency. */
  localService: boolean;
  /** True when voice is pt-BR or Portuguese. */
  isPortuguese: boolean;
  /** Human-friendly offline badge label. */
  offlineBadge: string | null;
}

export interface TtsBoundaryEvent {
  charIndex: number;
  charLength?: number;
  elapsedTimeMs?: number;
  source: 'native-boundary' | 'estimated-fallback';
}

export interface TtsSpeakOptions {
  /** Spoken language BCP-47 tag (default: 'pt-BR'). */
  lang?: string;
  /** Playback rate (0.75 – 2.5, default: 1.0). */
  rate?: number;
  /** Voice pitch (0.5 – 1.5, default: 1.0). */
  pitch?: number;
  /** Output volume (0.0 – 1.0, default: 1.0). */
  volume?: number;
  /** Preferred voice URI / ID. */
  voiceId?: string;
  /** Optional normalization options applied before synthesis. */
  normalization?: TextNormalizationOptions;
  /** Optional pause tuning between blocks. */
  pauses?: Partial<TtsPauseConfig>;
  /** Fired right when audio output starts. */
  onStart?: () => void;
  /** Fired on word/character boundary (with automatic fallback timer when engine lacks onboundary). */
  onBoundary?: (event: TtsBoundaryEvent) => void;
  /** Fired when this utterance finishes naturally. */
  onEnd?: () => void;
  /** Fired on unrecoverable playback failure. */
  onError?: (error: Error) => void;
}

export interface TtsProvider {
  readonly id: TtsProviderId;
  readonly displayName: string;
  isSupported(): boolean;
  isReady(): Promise<boolean>;
  getVoices(): Promise<TtsVoiceDescriptor[]>;
  prefetch?(spokenText: string, options?: Pick<TtsSpeakOptions, 'voiceId' | 'rate' | 'lang'>): Promise<void>;
  speak(spokenText: string, options?: TtsSpeakOptions): Promise<void>;
  stop(): void;
}

export const DEFAULT_PT_BR_TTS_TUNING = Object.freeze({
  lang: 'pt-BR',
  rate: 1.0,
  pitch: 1.0,
  volume: 1.0,
});

export type VoicePackSyncStatus =
  | 'idle'
  | 'waiting-wifi'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'error';

export interface VoicePackSyncSnapshot {
  status: VoicePackSyncStatus;
  packId: string;
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  /** Discreet notice shown when sync completes ("Voz neural offline pronta para uso"). */
  notice: string | null;
  errorMessage: string | null;
  wifiOnlyPreferred: boolean;
  retriesAttempted: number;
}
