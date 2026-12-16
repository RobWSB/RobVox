/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Unified TTS Bridge:
 * 1) Checks `window.AndroidTTS && window.AndroidTTS.isAvailable()` first (Android APK WebView).
 *    - Loads native Android device voices via `JSON.parse(window.AndroidTTS.getVoices())` prioritizing `pt-BR`.
 *    - Speaks every block/sentence via `window.AndroidTTS.speak(text, lang || 'pt-BR', rate, pitch, voiceName)`.
 *    - Listens to `window.addEventListener('android-tts-end', ...)` to advance sentences & turn 3D pages seamlessly.
 *    - Calls `window.AndroidTTS.stop()` on pause, stop, reader close, or manual page turn.
 * 2) Falls back seamlessly to `window.speechSynthesis` (waiting for `onvoiceschanged`) on Desktop/Web.
 */

import { canOpenNativeAndroidTtsSettings } from '../storage/platformRuntime';
import {
  buildAndroidTtsSpeakArgs,
  parseAndroidTtsVoicesJson,
  wrapWebSpeechVoices,
  type UnifiedDeviceVoice,
} from '../utils/unifiedTtsHelpers';

export interface AndroidTTSBridge {
  isAvailable: () => boolean;
  getVoices: () => string;
  speak: (
    text: string,
    lang: string,
    rate: number,
    pitch: number,
    voiceName: string
  ) => void;
  stop: () => void;
  openTtsSettings?: () => void;
  warmUp?: () => void;
}

export interface AndroidDeviceBridge {
  getDeviceId: () => string;
  getDeviceName?: () => string;
}

export interface AndroidNetworkBridge {
  getNetworkState?: () => string | Record<string, unknown>;
}

export interface AndroidShareBridge {
  consumePendingPdfUri?: () => string | null;
  openTtsSettings?: () => void;
}

declare global {
  interface Window {
    AndroidTTS?: AndroidTTSBridge;
    AndroidDevice?: AndroidDeviceBridge;
    AndroidNetwork?: AndroidNetworkBridge;
    AndroidShare?: AndroidShareBridge;
  }
}

let activeAndroidEndListener: ((ev: Event) => void) | null = null;

function detachActiveAndroidEndListener(): void {
  if (typeof window !== 'undefined' && activeAndroidEndListener) {
    window.removeEventListener('android-tts-end', activeAndroidEndListener);
    activeAndroidEndListener = null;
  }
}

/**
 * Returns true when running inside the RobVox Android APK with native AndroidTTS exposed.
 */
export function isAndroidTtsAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(
      window.AndroidTTS &&
        typeof window.AndroidTTS.isAvailable === 'function' &&
        window.AndroidTTS.isAvailable()
    );
  } catch {
    return false;
  }
}

/**
 * Loads real device voices synchronously from `AndroidTTS.getVoices()` (when available)
 * or from `window.speechSynthesis.getVoices()`, prioritizing `pt-BR` voices first.
 */
export function loadUnifiedDeviceVoicesSync(): UnifiedDeviceVoice[] {
  if (typeof window === 'undefined') return [];

  if (isAndroidTtsAvailable() && typeof window.AndroidTTS?.getVoices === 'function') {
    try {
      const rawJson = window.AndroidTTS.getVoices();
      const parsed = parseAndroidTtsVoicesJson(rawJson);
      if (parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Fall through safely to web speech if bridge throws
    }
  }

  if ('speechSynthesis' in window) {
    try {
      const raw = window.speechSynthesis.getVoices();
      if (raw.length > 0) {
        return wrapWebSpeechVoices(raw);
      }
    } catch {
      return [];
    }
  }

  return [];
}

/**
 * Stops any ongoing native AndroidTTS or browser speechSynthesis utterance cleanly.
 */
export function stopUnifiedDeviceSpeech(): void {
  detachActiveAndroidEndListener();

  if (isAndroidTtsAvailable() && typeof window.AndroidTTS?.stop === 'function') {
    try {
      window.AndroidTTS.stop();
    } catch {
      // Ignore bridge stop error
    }
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore web speech cancel error
    }
  }
}

export interface AndroidSpeakOptions {
  text: string;
  lang?: string;
  rate: number;
  pitch?: number;
  voiceName?: string;
  onStart?: () => void;
  onEnd: () => void;
  onError?: (message: string) => void;
}

/**
 * Speaks a single text chunk through `window.AndroidTTS.speak(...)` and resolves on
 * the global `'android-tts-end'` window event. Returns a cancel callback.
 */
export function speakViaAndroidTts(options: AndroidSpeakOptions): () => void {
  if (!isAndroidTtsAvailable() || typeof window.AndroidTTS?.speak !== 'function') {
    options.onError?.('Voz nativa do Android indisponível neste aparelho.');
    return () => undefined;
  }

  detachActiveAndroidEndListener();

  let settled = false;
  const cleanup = () => {
    if (activeAndroidEndListener === handleEnd) {
      detachActiveAndroidEndListener();
    }
  };

  const handleEnd = () => {
    if (settled) return;
    settled = true;
    cleanup();
    options.onEnd();
  };

  activeAndroidEndListener = handleEnd;
  window.addEventListener('android-tts-end', handleEnd);

  const [safeText, safeLang, clampedRate, clampedPitch, safeVoiceName] = buildAndroidTtsSpeakArgs({
    text: options.text,
    lang: options.lang || 'pt-BR',
    rate: options.rate,
    pitch: options.pitch ?? 1.0,
    voiceName: options.voiceName ?? '',
  });

  if (!safeText) {
    settled = true;
    cleanup();
    options.onEnd();
    return () => undefined;
  }

  try {
    options.onStart?.();
    window.AndroidTTS.speak(safeText, safeLang, clampedRate, clampedPitch, safeVoiceName);
  } catch {
    if (!settled) {
      settled = true;
      cleanup();
      options.onError?.('Não foi possível iniciar a voz nativa do aparelho.');
    }
  }

  return () => {
    if (!settled) {
      settled = true;
      cleanup();
      try {
        window.AndroidTTS?.stop();
      } catch {
        // Ignore stop errors
      }
    }
  };
}

/**
 * Opens Android's native `com.android.settings.TTS_SETTINGS` screen via native bridge when exposed.
 * Returns `true` if a native bridge handled the intent, `false` otherwise.
 */
export function openAndroidTtsSettings(): boolean {
  if (!canOpenNativeAndroidTtsSettings()) return false;
  try {
    if (typeof window.AndroidTTS?.openTtsSettings === 'function') {
      window.AndroidTTS.openTtsSettings();
      return true;
    }
    if (typeof window.AndroidShare?.openTtsSettings === 'function') {
      window.AndroidShare.openTtsSettings();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

