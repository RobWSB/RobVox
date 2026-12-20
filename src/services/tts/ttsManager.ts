/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Unified Hybrid TTS Manager (`src/services/tts/ttsManager.ts`):
 * - Orchestrates `NativeTtsProvider` ("Voz do Dispositivo (Rápida)") and
 *   `NeuralOfflineProvider` ("Voz Neural Offline (Alta Naturalidade)").
 * - Applies `normalizeTextForTts()` right before synthesis without modifying visual text.
 * - Pre-buffers 1–2 upcoming sentences asynchronously in the background while speaking.
 * - Inserts natural configurable pauses between sentences, paragraphs, and headings.
 * - Automatically falls back to `NativeTtsProvider` if the neural model isn't ready or errors.
 */

import {
  DEFAULT_TTS_PAUSE_CONFIG,
  normalizeTextForTts,
  segmentForTtsWithPauses,
  type NormalizedTtsBlock,
  type TextNormalizationOptions,
  type TtsPauseConfig,
} from '../../utils/textNormalizer';
import { NativeTtsProvider } from './NativeTtsProvider';
import { NeuralOfflineProvider } from './NeuralOfflineProvider';
import {
  DEFAULT_PT_BR_TTS_TUNING,
  type TtsBoundaryEvent,
  type TtsProvider,
  type TtsProviderId,
  type TtsSpeakOptions,
  type TtsVoiceDescriptor,
} from './types';

export interface TtsManagerBlockEvent {
  block: NormalizedTtsBlock;
  providerUsed: TtsProviderId;
  fellBackToNative: boolean;
}

export interface TtsManagerSpeakSequenceOptions extends Omit<TtsSpeakOptions, 'onEnd'> {
  /** Number of upcoming blocks to pre-synthesize asynchronously (default: 2). */
  lookaheadCount?: number;
  onBlockStart?: (event: TtsManagerBlockEvent) => void;
  onBlockBoundary?: (block: NormalizedTtsBlock, boundary: TtsBoundaryEvent) => void;
  onFallbackToNative?: (reason: string) => void;
  onSequenceComplete?: () => void;
}

export class HybridTtsManager {
  private readonly nativeProvider: TtsProvider;
  private readonly neuralProvider: TtsProvider;
  private preferredProvider: TtsProviderId = 'native';
  private normalizationOptions: TextNormalizationOptions = {
    language: 'pt-BR',
    citationMode: 'omit',
    expandStatistics: true,
    expandAbbreviations: true,
    expandScientificUnits: true,
    stripRoboticSymbols: true,
  };
  private pauseConfig: TtsPauseConfig = { ...DEFAULT_TTS_PAUSE_CONFIG };
  private runToken = 0;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps?: { nativeProvider?: TtsProvider; neuralProvider?: TtsProvider }) {
    this.nativeProvider = deps?.nativeProvider ?? new NativeTtsProvider();
    this.neuralProvider = deps?.neuralProvider ?? new NeuralOfflineProvider();
  }

  getPreferredProvider(): TtsProviderId {
    return this.preferredProvider;
  }

  setPreferredProvider(provider: TtsProviderId): void {
    this.preferredProvider = provider;
  }

  setNormalizationOptions(patch: Partial<TextNormalizationOptions>): void {
    this.normalizationOptions = { ...this.normalizationOptions, ...patch };
  }

  getNormalizationOptions(): TextNormalizationOptions {
    return { ...this.normalizationOptions };
  }

  setPauseConfig(patch: Partial<TtsPauseConfig>): void {
    this.pauseConfig = { ...this.pauseConfig, ...patch };
  }

  getPauseConfig(): TtsPauseConfig {
    return { ...this.pauseConfig };
  }

  async getAllVoices(): Promise<TtsVoiceDescriptor[]> {
    const [nativeVoices, neuralVoices] = await Promise.all([
      this.nativeProvider.getVoices(),
      this.neuralProvider.getVoices(),
    ]);
    return [...nativeVoices, ...neuralVoices];
  }

  /**
   * Normalizes a single sentence strictly for TTS without mutating visual UI text.
   */
  prepareSpokenText(rawText: string, overrideOptions?: TextNormalizationOptions): string {
    return normalizeTextForTts(rawText, {
      ...this.normalizationOptions,
      ...overrideOptions,
    });
  }

  /**
   * Splits a page/document into logical blocks with preserved `originalText`,
   * normalized `spokenText`, and natural pause durations.
   */
  prepareBlocks(
    rawDocument: string,
    overrideNorm?: TextNormalizationOptions,
    overridePauses?: Partial<TtsPauseConfig>
  ): NormalizedTtsBlock[] {
    return segmentForTtsWithPauses(
      rawDocument,
      { ...this.normalizationOptions, ...overrideNorm },
      { ...this.pauseConfig, ...overridePauses }
    );
  }

  stop(): void {
    this.runToken += 1;
    if (this.pauseTimer !== null) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    this.nativeProvider.stop();
    this.neuralProvider.stop();
  }

  /**
   * Resolves the active provider with automatic fallback to NativeTtsProvider
   * if NeuralOfflineProvider is requested but not yet downloaded/ready.
   */
  async resolveActiveProvider(
    requested: TtsProviderId = this.preferredProvider
  ): Promise<{ provider: TtsProvider; fellBack: boolean; fallbackReason?: string }> {
    if (requested === 'neural') {
      const ready = await this.neuralProvider.isReady();
      if (ready) {
        return { provider: this.neuralProvider, fellBack: false };
      }
      return {
        provider: this.nativeProvider,
        fellBack: true,
        fallbackReason:
          'Voz neural offline ainda não baixada; utilizando a Voz do Dispositivo automaticamente.',
      };
    }
    return { provider: this.nativeProvider, fellBack: false };
  }

  /**
   * Speaks a document or list of sentences sequentially using smart block chunking,
   * scientific text normalization, 1–2 sentence asynchronous lookahead prefetching,
   * natural pauses, and seamless neural->native fallback.
   */
  async speakDocument(
    rawText: string,
    options: TtsManagerSpeakSequenceOptions = {}
  ): Promise<void> {
    this.stop();
    const token = ++this.runToken;
    const blocks = this.prepareBlocks(rawText, options.normalization, options.pauses);
    if (blocks.length === 0) {
      options.onSequenceComplete?.();
      return;
    }

    const lookahead = Math.max(1, Math.min(2, options.lookaheadCount ?? 2));
    const rate = options.rate ?? DEFAULT_PT_BR_TTS_TUNING.rate;
    const pitch = options.pitch ?? DEFAULT_PT_BR_TTS_TUNING.pitch;
    const volume = options.volume ?? DEFAULT_PT_BR_TTS_TUNING.volume;
    const lang = options.lang ?? DEFAULT_PT_BR_TTS_TUNING.lang;

    let notifiedFallback = false;

    for (let i = 0; i < blocks.length; i += 1) {
      if (this.runToken !== token) return;
      const block = blocks[i];

      const resolution = await this.resolveActiveProvider(this.preferredProvider);
      if (this.runToken !== token) return;

      if (resolution.fellBack && !notifiedFallback && resolution.fallbackReason) {
        notifiedFallback = true;
        options.onFallbackToNative?.(resolution.fallbackReason);
      }

      // Background lookahead buffer: asynchronously pre-synthesize next 1–2 sentences
      if (resolution.provider.prefetch) {
        for (let offset = 1; offset <= lookahead; offset += 1) {
          const upcoming = blocks[i + offset];
          if (upcoming?.spokenText) {
            void resolution.provider
              .prefetch(upcoming.spokenText, { voiceId: options.voiceId, rate, lang })
              .catch(() => undefined);
          }
        }
      }

      const speakWithProvider = async (
        targetProvider: TtsProvider,
        fellBack: boolean
      ): Promise<void> => {
        options.onBlockStart?.({
          block,
          providerUsed: targetProvider.id,
          fellBackToNative: fellBack,
        });
        await targetProvider.speak(block.spokenText, {
          lang,
          rate,
          pitch,
          volume,
          voiceId: options.voiceId,
          onStart: options.onStart,
          onBoundary: (ev) => options.onBlockBoundary?.(block, ev),
        });
      };

      try {
        await speakWithProvider(resolution.provider, resolution.fellBack);
      } catch {
        if (this.runToken !== token) return;
        // Automatic fallback to NativeTtsProvider if NeuralOfflineProvider fails mid-reading
        if (resolution.provider.id === 'neural') {
          if (!notifiedFallback) {
            notifiedFallback = true;
            options.onFallbackToNative?.(
              'Falha temporária na voz neural offline; alternando automaticamente para a Voz do Dispositivo.'
            );
          }
          await speakWithProvider(this.nativeProvider, true);
        } else {
          throw new Error('Falha ao narrar bloco com a voz do dispositivo.');
        }
      }

      if (this.runToken !== token) return;

      // Apply natural pause between blocks (except after the final block)
      if (i < blocks.length - 1 && block.pauseAfterMs > 0) {
        const scaledPauseMs = Math.max(60, Math.round(block.pauseAfterMs / Math.sqrt(rate)));
        await new Promise<void>((resolve) => {
          this.pauseTimer = setTimeout(() => {
            this.pauseTimer = null;
            resolve();
          }, scaledPauseMs);
        });
      }
    }

    if (this.runToken === token) {
      options.onSequenceComplete?.();
    }
  }
}

export const ttsManager = new HybridTtsManager();
