/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * NativeTtsProvider:
 * Instant, zero-download TTS powered by native AndroidTTS (when available) or
 * browser Web Speech API (`window.speechSynthesis`).
 * - Prioritizes `pt-BR` voices with `localService: true` (100% offline).
 * - Emits `onboundary` progress events with reliable timed fallback when `onboundary` is unsupported.
 * - Remembers the user's preferred system voice URI in localStorage.
 */

import {
  isAndroidTtsAvailable,
  loadUnifiedDeviceVoicesSync,
  speakViaAndroidTts,
  stopUnifiedDeviceSpeech,
} from '../unifiedTts';
import { pickBestUnifiedDeviceVoice } from '../../utils/unifiedTtsHelpers';
import {
  DEFAULT_PT_BR_TTS_TUNING,
  type TtsProvider,
  type TtsSpeakOptions,
  type TtsVoiceDescriptor,
} from './types';

const SAVED_NATIVE_VOICE_KEY = 'robvox_preferred_native_voice_uri';

export function readSavedNativeVoiceId(): string {
  try {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(SAVED_NATIVE_VOICE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function persistSavedNativeVoiceId(voiceId: string): void {
  try {
    if (typeof window === 'undefined') return;
    if (voiceId) {
      window.localStorage.setItem(SAVED_NATIVE_VOICE_KEY, voiceId);
    } else {
      window.localStorage.removeItem(SAVED_NATIVE_VOICE_KEY);
    }
  } catch {
    // Ignore restricted storage
  }
}

/**
 * Ranks native device voices prioritizing:
 * 1) `pt-BR` + `localService === true` (100% offline Brazilian Portuguese)
 * 2) Other `pt*` + `localService === true`
 * 3) `pt-BR` / `pt*` (cloud/hybrid)
 * 4) Remaining local voices, then others
 */
export function sortAndDescribeNativeVoices(
  voices: ReadonlyArray<{
    voiceURI: string;
    name: string;
    lang: string;
    localService?: boolean;
  }>
): TtsVoiceDescriptor[] {
  const score = (v: { lang: string; localService?: boolean }): number => {
    const lang = (v.lang || '').toLowerCase();
    const isLocal = v.localService !== false;
    if ((lang === 'pt-br' || lang === 'pt_br') && isLocal) return 100;
    if (lang.startsWith('pt') && isLocal) return 85;
    if (lang === 'pt-br' || lang === 'pt_br') return 70;
    if (lang.startsWith('pt')) return 55;
    if (isLocal) return 30;
    return 10;
  };

  return [...voices]
    .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name))
    .map((v) => {
      const langLower = (v.lang || '').toLowerCase();
      const isLocal = v.localService !== false;
      const isPt = langLower.startsWith('pt');
      return {
        id: v.voiceURI,
        name: v.name,
        lang: v.lang || 'pt-BR',
        provider: 'native',
        localService: isLocal,
        isPortuguese: isPt,
        offlineBadge: isLocal ? '100% offline' : null,
      };
    });
}

export class NativeTtsProvider implements TtsProvider {
  readonly id = 'native' as const;
  readonly displayName = 'Voz do Dispositivo (Rápida)';

  private fallbackBoundaryTimer: ReturnType<typeof setInterval> | null = null;
  private activeCancel: (() => void) | null = null;

  isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return isAndroidTtsAvailable() || 'speechSynthesis' in window;
  }

  async isReady(): Promise<boolean> {
    return this.isSupported();
  }

  async getVoices(): Promise<TtsVoiceDescriptor[]> {
    if (typeof window === 'undefined') return [];
    const loaded = loadUnifiedDeviceVoicesSync();
    return sortAndDescribeNativeVoices(loaded);
  }

  stop(): void {
    if (this.fallbackBoundaryTimer !== null) {
      clearInterval(this.fallbackBoundaryTimer);
      this.fallbackBoundaryTimer = null;
    }
    this.activeCancel?.();
    this.activeCancel = null;
    stopUnifiedDeviceSpeech();
  }

  async speak(spokenText: string, options: TtsSpeakOptions = {}): Promise<void> {
    const clean = spokenText.trim();
    if (!clean) {
      options.onEnd?.();
      return;
    }

    this.stop();

    const lang = options.lang || DEFAULT_PT_BR_TTS_TUNING.lang;
    const rate = Math.max(0.75, Math.min(2.5, options.rate ?? DEFAULT_PT_BR_TTS_TUNING.rate));
    const pitch = Math.max(0.5, Math.min(1.5, options.pitch ?? DEFAULT_PT_BR_TTS_TUNING.pitch));
    const volume = Math.max(0, Math.min(1, options.volume ?? DEFAULT_PT_BR_TTS_TUNING.volume));

    const preferredId = options.voiceId || readSavedNativeVoiceId();
    if (options.voiceId) {
      persistSavedNativeVoiceId(options.voiceId);
    }

    const deviceVoices = loadUnifiedDeviceVoicesSync();
    const matchedVoice = pickBestUnifiedDeviceVoice(
      deviceVoices,
      lang.toLowerCase().startsWith('pt') ? 'pt-BR' : 'en',
      preferredId || undefined
    );

    const clearBoundaryFallback = () => {
      if (this.fallbackBoundaryTimer !== null) {
        clearInterval(this.fallbackBoundaryTimer);
        this.fallbackBoundaryTimer = null;
      }
    };

    const startEstimatedBoundaryFallback = () => {
      if (!options.onBoundary) return;
      clearBoundaryFallback();
      const startedAt = Date.now();
      const estimatedDurationMs = Math.max(800, (clean.length * 68) / Math.max(0.75, rate));
      this.fallbackBoundaryTimer = setInterval(() => {
        const elapsed = Date.now() - startedAt;
        const ratio = Math.min(0.98, elapsed / estimatedDurationMs);
        const approxIndex = Math.min(clean.length - 1, Math.floor(ratio * clean.length));
        options.onBoundary?.({
          charIndex: approxIndex,
          elapsedTimeMs: elapsed,
          source: 'estimated-fallback',
        });
      }, 220);
    };

    if (isAndroidTtsAvailable()) {
      return new Promise<void>((resolve, reject) => {
        const cancel = speakViaAndroidTts({
          text: clean,
          lang,
          rate,
          pitch,
          voiceName: matchedVoice?.name ?? '',
          onStart: () => {
            options.onStart?.();
            startEstimatedBoundaryFallback();
          },
          onEnd: () => {
            clearBoundaryFallback();
            this.activeCancel = null;
            options.onEnd?.();
            resolve();
          },
          onError: (msg) => {
            clearBoundaryFallback();
            this.activeCancel = null;
            const err = new Error(msg);
            options.onError?.(err);
            reject(err);
          },
        });
        this.activeCancel = cancel;
      });
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      const err = new Error('Síntese de voz nativa indisponível neste navegador.');
      options.onError?.(err);
      throw err;
    }

    return new Promise<void>((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = lang;
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.volume = volume;
      if (matchedVoice?.rawVoice) {
        utterance.voice = matchedVoice.rawVoice;
      }

      let receivedNativeBoundary = false;
      let settled = false;

      const finishOk = () => {
        if (settled) return;
        settled = true;
        clearBoundaryFallback();
        this.activeCancel = null;
        options.onEnd?.();
        resolve();
      };

      const finishErr = (error: Error) => {
        if (settled) return;
        settled = true;
        clearBoundaryFallback();
        this.activeCancel = null;
        options.onError?.(error);
        reject(error);
      };

      utterance.onstart = () => {
        options.onStart?.();
        // Arm boundary fallback; canceled immediately if the engine emits real `onboundary` events
        startEstimatedBoundaryFallback();
      };

      utterance.onboundary = (ev) => {
        if (!receivedNativeBoundary) {
          receivedNativeBoundary = true;
          clearBoundaryFallback();
        }
        options.onBoundary?.({
          charIndex: typeof ev.charIndex === 'number' ? ev.charIndex : 0,
          charLength: typeof ev.charLength === 'number' ? ev.charLength : undefined,
          elapsedTimeMs: typeof ev.elapsedTime === 'number' ? ev.elapsedTime : undefined,
          source: 'native-boundary',
        });
      };

      utterance.onend = finishOk;
      utterance.onerror = (ev) => {
        if (ev.error === 'canceled' || ev.error === 'interrupted') {
          finishOk();
          return;
        }
        finishErr(new Error(`Web Speech error: ${ev.error}`));
      };

      this.activeCancel = () => {
        if (!settled) {
          settled = true;
          clearBoundaryFallback();
          try {
            window.speechSynthesis.cancel();
          } catch {
            // Ignore cancel errors
          }
          resolve();
        }
      };

      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        finishErr(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
}
