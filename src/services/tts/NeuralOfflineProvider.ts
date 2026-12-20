/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * NeuralOfflineProvider:
 * Offline high-naturalness neural TTS provider powered by Piper / ONNX Runtime
 * (`onnxruntime-web` worker for PWA/Web + clean Capacitor/Android native bridge hook).
 * - Uses `ttsAudioCache` (IndexedDB with automatic LRU eviction) for instant replay & lookahead prefetching.
 * - Never embeds `.onnx` models in the initial app bundle.
 */

import { synthesizeSentenceInWorker } from '../offlineTtsClient';
import { verifyVoicePackBytesIntegrity } from '../voicePackManager';
import {
  PIPER_FABER_VOICE_ID,
  getAllAvailableOfflineVoices,
  resolveOfflineVoiceSpec,
} from '../../utils/offlineVoicePacks';
import { buildAudioCacheKey, ttsAudioCache, type TtsAudioCache } from '../../utils/audioCache';
import {
  DEFAULT_PT_BR_TTS_TUNING,
  type TtsProvider,
  type TtsSpeakOptions,
  type TtsVoiceDescriptor,
} from './types';

interface CapacitorNeuralTtsPlugin {
  isModelReady?: (opts?: { voiceId?: string }) => Promise<{ ready: boolean }>;
  synthesize?: (opts: { text: string; voiceId: string; rate: number }) => Promise<{ audioBase64: string; mimeType?: string }>;
  stop?: () => Promise<void>;
}

function getCapacitorNeuralPlugin(): CapacitorNeuralTtsPlugin | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {
        RobVoxNeuralTts?: CapacitorNeuralTtsPlugin;
      };
    };
  };
  if (win.Capacitor?.isNativePlatform?.() && win.Capacitor.Plugins?.RobVoxNeuralTts) {
    return win.Capacitor.Plugins.RobVoxNeuralTts;
  }
  return null;
}

function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export class NeuralOfflineProvider implements TtsProvider {
  readonly id = 'neural' as const;
  readonly displayName = 'Voz Neural Offline (Alta Naturalidade)';

  private readonly cache: TtsAudioCache;
  private activeAudio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private progressTimer: ReturnType<typeof setInterval> | null = null;
  private utteranceSeq = 0;
  private inFlightSyntheses = new Map<string, Promise<Blob>>();

  constructor(cache: TtsAudioCache = ttsAudioCache) {
    this.cache = cache;
  }

  isSupported(): boolean {
    if (getCapacitorNeuralPlugin()) return true;
    return typeof window !== 'undefined' && typeof Worker !== 'undefined';
  }

  async isReady(voiceId: string = PIPER_FABER_VOICE_ID): Promise<boolean> {
    const nativePlugin = getCapacitorNeuralPlugin();
    if (nativePlugin?.isModelReady) {
      try {
        const res = await nativePlugin.isModelReady({ voiceId });
        return Boolean(res?.ready);
      } catch {
        return false;
      }
    }

    const spec = resolveOfflineVoiceSpec(voiceId) ?? resolveOfflineVoiceSpec('faber');
    if (!spec) return false;
    try {
      const check = await verifyVoicePackBytesIntegrity(spec.canonicalId);
      return check.valid;
    } catch {
      return false;
    }
  }

  async getVoices(): Promise<TtsVoiceDescriptor[]> {
    const piperVoices = getAllAvailableOfflineVoices().filter((v) => v.engine === 'piper');
    const results: TtsVoiceDescriptor[] = [];
    for (const spec of piperVoices) {
      const ready = await this.isReady(spec.id);
      results.push({
        id: spec.id,
        name: `${spec.displayName} · Piper ONNX`,
        lang: spec.language || 'pt-BR',
        provider: 'neural',
        localService: true,
        isPortuguese: (spec.language || 'pt-BR').toLowerCase().startsWith('pt'),
        offlineBadge: ready ? '100% offline' : 'Download sob demanda',
      });
    }
    return results;
  }

  private async synthesizeToBlob(spokenText: string, voiceId: string): Promise<Blob> {
    const spec = resolveOfflineVoiceSpec(voiceId) ?? resolveOfflineVoiceSpec('faber');
    if (!spec) {
      throw new Error(`Modelo neural não encontrado para ${voiceId}`);
    }

    const cacheKey = buildAudioCacheKey({
      voiceId: spec.id,
      spokenText,
      rate: 1.0,
    });

    // 1. Check persistent IndexedDB LRU audio cache first
    const cached = await this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    // 2. Deduplicate concurrent prefetch + active synthesis calls for the same sentence
    const inFlight = this.inFlightSyntheses.get(cacheKey);
    if (inFlight) {
      return inFlight;
    }

    const synthPromise = (async () => {
      const nativePlugin = getCapacitorNeuralPlugin();
      let blob: Blob;

      if (nativePlugin?.synthesize) {
        const nativeResult = await nativePlugin.synthesize({
          text: spokenText,
          voiceId: spec.modelVoiceId,
          rate: 1.0,
        });
        blob = base64ToBlob(nativeResult.audioBase64, nativeResult.mimeType || 'audio/wav');
      } else {
        const ready = await this.isReady(spec.id);
        if (!ready) {
          throw new Error('Pacote de voz neural offline ainda não baixado.');
        }
        const utteranceId = ++this.utteranceSeq;
        const res = await synthesizeSentenceInWorker({
          engine: spec.engine,
          modelVoiceId: spec.modelVoiceId,
          modelUrl: spec.modelUrl,
          configUrl: spec.configUrl,
          text: spokenText,
          utteranceId,
          speed: 1.0,
        });
        blob = res.blob;
      }

      // Persist asynchronously in bounded IndexedDB LRU cache
      void this.cache.set(cacheKey, spec.id, blob).catch(() => undefined);
      return blob;
    })().finally(() => {
      this.inFlightSyntheses.delete(cacheKey);
    });

    this.inFlightSyntheses.set(cacheKey, synthPromise);
    return synthPromise;
  }

  /**
   * Lookahead background prefetch (called 1–2 sentences ahead while current sentence plays).
   */
  async prefetch(
    spokenText: string,
    options?: Pick<TtsSpeakOptions, 'voiceId' | 'rate' | 'lang'>
  ): Promise<void> {
    const clean = spokenText.trim();
    if (!clean) return;
    const voiceId = options?.voiceId || PIPER_FABER_VOICE_ID;
    const ready = await this.isReady(voiceId);
    if (!ready) return;
    await this.synthesizeToBlob(clean, voiceId).catch(() => undefined);
  }

  stop(): void {
    if (this.progressTimer !== null) {
      clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
    if (this.activeAudio) {
      this.activeAudio.onended = null;
      this.activeAudio.onerror = null;
      this.activeAudio.pause();
      this.activeAudio = null;
    }
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
    const nativePlugin = getCapacitorNeuralPlugin();
    void nativePlugin?.stop?.().catch(() => undefined);
  }

  async speak(spokenText: string, options: TtsSpeakOptions = {}): Promise<void> {
    const clean = spokenText.trim();
    if (!clean) {
      options.onEnd?.();
      return;
    }

    this.stop();

    const voiceId = options.voiceId || PIPER_FABER_VOICE_ID;
    const rate = Math.max(0.75, Math.min(2.5, options.rate ?? DEFAULT_PT_BR_TTS_TUNING.rate));
    const volume = Math.max(0, Math.min(1, options.volume ?? DEFAULT_PT_BR_TTS_TUNING.volume));

    const blob = await this.synthesizeToBlob(clean, voiceId);
    const objectUrl = URL.createObjectURL(blob);
    this.activeObjectUrl = objectUrl;

    const audio = new Audio(objectUrl);
    audio.playbackRate = rate;
    audio.volume = volume;
    this.activeAudio = audio;

    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        if (this.progressTimer !== null) {
          clearInterval(this.progressTimer);
          this.progressTimer = null;
        }
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (this.activeObjectUrl === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          this.activeObjectUrl = null;
        }
      };

      audio.onplay = () => {
        options.onStart?.();
        if (options.onBoundary) {
          this.progressTimer = setInterval(() => {
            if (!audio.duration || !Number.isFinite(audio.duration)) return;
            const ratio = Math.min(0.99, Math.max(0, audio.currentTime / audio.duration));
            options.onBoundary?.({
              charIndex: Math.floor(ratio * clean.length),
              elapsedTimeMs: audio.currentTime * 1000,
              source: 'estimated-fallback',
            });
          }, 180);
        }
      };

      audio.onended = () => {
        cleanup();
        options.onEnd?.();
        resolve();
      };

      audio.onerror = () => {
        cleanup();
        const err = new Error('Falha ao reproduzir áudio da voz neural offline.');
        options.onError?.(err);
        reject(err);
      };

      void audio.play().catch((err) => {
        cleanup();
        const error = err instanceof Error ? err : new Error(String(err));
        options.onError?.(error);
        reject(error);
      });
    });
  }
}
