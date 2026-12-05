/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Pure testable helpers for the Unified TTS layer (AndroidTTS native bridge + Web Speech fallback).
 */

import type { LanguageCode } from '../types/robvox';
import { getLanguageBcp47 } from './languageDetector';

export interface UnifiedDeviceVoice {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
  source: 'android-native' | 'web-speech';
  rawVoice?: SpeechSynthesisVoice;
}

/**
 * Normalizes BCP-47 locale tags coming from Android TTS (`pt_BR`, `pt-br-x-afs`) into canonical form (`pt-BR`).
 */
export function normalizeVoiceLocale(rawLocale: string | undefined | null, fallbackName = ''): string {
  const candidate = (rawLocale ?? '').trim().replace(/_/g, '-');
  if (candidate) {
    const parts = candidate.split('-').filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0].toLowerCase()}-${parts[1].toUpperCase()}`;
    }
    return parts[0].toLowerCase();
  }

  // Infer from Android voice identifier (e.g. "pt-br-x-afs-local", "en-us-x-sfg-network")
  const match = fallbackName.match(/\b([a-z]{2})[-_]([a-z]{2})\b/i);
  if (match) {
    return `${match[1].toLowerCase()}-${match[2].toUpperCase()}`;
  }
  if (/\bpt\b|portugu/i.test(fallbackName)) return 'pt-BR';
  if (/\ben\b|english/i.test(fallbackName)) return 'en-US';
  if (/\bes\b|espa/i.test(fallbackName)) return 'es-ES';
  if (/\bfr\b|fran/i.test(fallbackName)) return 'fr-FR';
  return 'pt-BR';
}

function voicePriorityScore(voice: UnifiedDeviceVoice): number {
  const lang = voice.lang.toLowerCase();
  const name = voice.name.toLowerCase();
  let score = 0;

  if (lang === 'pt-br' || lang.startsWith('pt-br')) score += 1000;
  else if (lang.startsWith('pt')) score += 700;
  else if (lang.startsWith('en')) score += 200;

  if (voice.localService) score += 80;
  if (voice.default) score += 25;
  if (name.includes('neural') || name.includes('natural') || name.includes('google') || name.includes('local')) {
    score += 15;
  }

  return score;
}

export function sortUnifiedVoicesPrioritizingPtBr(
  voices: UnifiedDeviceVoice[]
): UnifiedDeviceVoice[] {
  return [...voices].sort((a, b) => {
    const diff = voicePriorityScore(b) - voicePriorityScore(a);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Parses JSON returned by `window.AndroidTTS.getVoices()`.
 * Supports arrays of objects (`{ name, lang, locale, voiceURI, local, isNetworkConnectionRequired }`)
 * as well as arrays of voice name strings.
 */
export function parseAndroidTtsVoicesJson(rawJson: string): UnifiedDeviceVoice[] {
  if (!rawJson || typeof rawJson !== 'string') return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) return [];

  const seen = new Set<string>();
  const normalized: UnifiedDeviceVoice[] = [];

  for (const item of parsed) {
    if (typeof item === 'string') {
      const name = item.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const lang = normalizeVoiceLocale('', name);
      normalized.push({
        voiceURI: name,
        name,
        lang,
        localService: !/network/i.test(name),
        default: normalized.length === 0 && lang === 'pt-BR',
        source: 'android-native',
      });
      continue;
    }

    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const rawName =
        typeof rec.name === 'string'
          ? rec.name.trim()
          : typeof rec.voiceName === 'string'
            ? rec.voiceName.trim()
            : typeof rec.id === 'string'
              ? rec.id.trim()
              : '';
      if (!rawName) continue;

      const voiceURI =
        typeof rec.voiceURI === 'string' && rec.voiceURI.trim() ? rec.voiceURI.trim() : rawName;
      if (seen.has(voiceURI)) continue;
      seen.add(voiceURI);

      const rawLang =
        typeof rec.lang === 'string'
          ? rec.lang
          : typeof rec.locale === 'string'
            ? rec.locale
            : typeof rec.language === 'string'
              ? rec.language
              : '';
      const lang = normalizeVoiceLocale(rawLang, rawName);

      const isNetwork =
        rec.isNetworkConnectionRequired === true ||
        rec.localService === false ||
        rec.local === false ||
        /network/i.test(rawName);

      normalized.push({
        voiceURI,
        name: rawName,
        lang,
        localService: !isNetwork,
        default: Boolean(rec.default),
        source: 'android-native',
      });
    }
  }

  return sortUnifiedVoicesPrioritizingPtBr(normalized);
}

/**
 * Wraps browser `SpeechSynthesisVoice` items into the unified device voice shape.
 */
export function wrapWebSpeechVoices(voices: SpeechSynthesisVoice[]): UnifiedDeviceVoice[] {
  const mapped: UnifiedDeviceVoice[] = voices.map((v) => ({
    voiceURI: v.voiceURI || v.name,
    name: v.name,
    lang: normalizeVoiceLocale(v.lang, v.name),
    localService: Boolean(v.localService),
    default: Boolean(v.default),
    source: 'web-speech',
    rawVoice: v,
  }));
  return sortUnifiedVoicesPrioritizingPtBr(mapped);
}

/**
 * Picks the best device voice for a given RobVox LanguageCode, honoring user preference
 * when it matches the target language (especially `pt-BR` for dubbing & default narration).
 */
export function pickBestUnifiedDeviceVoice(
  voices: UnifiedDeviceVoice[],
  targetLang: LanguageCode,
  preferredVoiceURI?: string
): UnifiedDeviceVoice | null {
  if (voices.length === 0) return null;

  const targetBcp47 = getLanguageBcp47(targetLang).toLowerCase();
  const baseLang = targetBcp47.split('-')[0];

  if (preferredVoiceURI) {
    const preferred = voices.find(
      (v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI
    );
    if (preferred) {
      const prefLang = preferred.lang.toLowerCase();
      if (prefLang === targetBcp47 || prefLang.startsWith(`${baseLang}-`) || prefLang === baseLang) {
        return preferred;
      }
    }
  }

  const exactMatches = voices.filter((v) => v.lang.toLowerCase() === targetBcp47);
  if (exactMatches.length > 0) {
    return sortUnifiedVoicesPrioritizingPtBr(exactMatches)[0];
  }

  const familyMatches = voices.filter((v) => {
    const l = v.lang.toLowerCase();
    return l === baseLang || l.startsWith(`${baseLang}-`);
  });
  if (familyMatches.length > 0) {
    return sortUnifiedVoicesPrioritizingPtBr(familyMatches)[0];
  }

  if (targetLang === 'pt-BR') {
    const anyPt = voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
    if (anyPt) return anyPt;
  }

  return sortUnifiedVoicesPrioritizingPtBr(voices)[0];
}

/**
 * Builds sanitized positional arguments for `window.AndroidTTS.speak(texto, idioma, velocidade, tom, nomeDaVoz)`.
 */
export function buildAndroidTtsSpeakArgs(params: {
  text: string;
  lang?: string;
  rate?: number;
  pitch?: number;
  voiceName?: string;
}): [string, string, number, number, string] {
  const safeText = params.text.trim();
  const safeLang = (params.lang && params.lang.trim()) || 'pt-BR';
  const rawRate = typeof params.rate === 'number' && Number.isFinite(params.rate) ? params.rate : 1.0;
  const clampedRate = Math.max(0.5, Math.min(2.5, Math.round(rawRate * 100) / 100));
  const rawPitch =
    typeof params.pitch === 'number' && Number.isFinite(params.pitch) ? params.pitch : 1.0;
  const clampedPitch = Math.max(0.5, Math.min(2.0, Math.round(rawPitch * 100) / 100));
  const safeVoiceName = (params.voiceName ?? '').trim();

  return [safeText, safeLang, clampedRate, clampedPitch, safeVoiceName];
}
