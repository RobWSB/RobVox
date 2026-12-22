/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Media Session API service with guaranteed 512x512 PNG lock-screen artwork
 * (Android/iOS/Bluetooth lock-screen controls never fall back to broken SVG artwork).
 */

import { stopNativeMediaSession, syncNativeMediaSession } from './wakeLock';

interface MediaSessionMetadataInput {
  title: string;
  currentPage: number;
  totalPages: number;
  chapter?: string | null;
  coverDataUrl?: string | null;
}

interface MediaSessionActionHandlers {
  onPlay: () => void;
  onPause: () => void;
  onStop?: () => void;
  onPreviousTrack: () => void;
  onNextTrack: () => void;
}

let cachedDefaultArtworkPng: string | null = null;
let lastKnownTitle = 'RobVox';
let lastKnownSubtitle = 'RobVox';
let lastKnownState: 'none' | 'paused' | 'playing' = 'none';
let activeNativeMediaListener: ((event: Event) => void) | null = null;

/**
 * Generates a real 512x512 PNG data URL with RobVox's official R-wave emblem
 * and brand palette (#0E1117, #0F766E, #38BDF8) for lock-screen & Bluetooth displays.
 */
function getDefaultRobVoxArtworkPng(): string {
  if (cachedDefaultArtworkPng) return cachedDefaultArtworkPng;
  if (typeof document === 'undefined') return '';

  try {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    // Deep Audio-Night background (#0E1117)
    ctx.fillStyle = '#0E1117';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle radial teal glow
    const radial = ctx.createRadialGradient(256, 230, 40, 256, 256, 280);
    radial.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    radial.addColorStop(0.55, 'rgba(15, 118, 110, 0.16)');
    radial.addColorStop(1, 'rgba(14, 17, 23, 0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, 512, 512);

    // Gradient rounded badge frame
    const grad = ctx.createLinearGradient(96, 96, 416, 416);
    grad.addColorStop(0, '#0F766E');
    grad.addColorStop(1, '#38BDF8');

    ctx.strokeStyle = grad;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(72, 72, 368, 368, 84);
    ctx.stroke();

    // Stylized "R" monogram
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 210px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('R', 222, 266);

    // Soundwave arcs on the right side of the R
    ctx.strokeStyle = '#38BDF8';
    ctx.lineCap = 'round';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(286, 256, 52, -Math.PI * 0.32, Math.PI * 0.32);
    ctx.stroke();

    ctx.strokeStyle = '#0F766E';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(294, 256, 86, -Math.PI * 0.36, Math.PI * 0.36);
    ctx.stroke();

    cachedDefaultArtworkPng = canvas.toDataURL('image/png');
    return cachedDefaultArtworkPng;
  } catch {
    return '';
  }
}

export function isMediaSessionSupported(): boolean {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator;
}

export function updateMediaSessionMetadata(input: MediaSessionMetadataInput): void {
  const safeTitle = input.title?.trim() || 'RobVox';
  const pageLabel = `Página ${input.currentPage} de ${input.totalPages}`;
  const subtitle = input.chapter?.trim()
    ? `${input.chapter.trim()} • ${pageLabel}`
    : `RobVox • ${pageLabel}`;

  lastKnownTitle = safeTitle;
  lastKnownSubtitle = subtitle;

  if (lastKnownState !== 'none') {
    syncNativeMediaSession(lastKnownTitle, lastKnownSubtitle, lastKnownState === 'playing');
  }

  if (!isMediaSessionSupported() || typeof MediaMetadata === 'undefined') return;

  try {
    const artwork: MediaImage[] = [];
    if (input.coverDataUrl && input.coverDataUrl.startsWith('data:image/png')) {
      artwork.push({ src: input.coverDataUrl, sizes: '512x512', type: 'image/png' });
    } else if (input.coverDataUrl && input.coverDataUrl.startsWith('data:image/jpeg')) {
      artwork.push({ src: input.coverDataUrl, sizes: '512x512', type: 'image/jpeg' });
    }

    const fallbackPng = getDefaultRobVoxArtworkPng();
    if (fallbackPng) {
      artwork.push({ src: fallbackPng, sizes: '512x512', type: 'image/png' });
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: safeTitle,
      artist: subtitle,
      album: 'RobVox',
      artwork,
    });
  } catch {
    // Some WebViews restrict MediaMetadata creation; fail silently
  }
}

export function updateMediaSessionPlaybackState(state: 'none' | 'paused' | 'playing'): void {
  lastKnownState = state;

  if (state === 'none') {
    stopNativeMediaSession();
  } else {
    syncNativeMediaSession(lastKnownTitle, lastKnownSubtitle, state === 'playing');
  }

  if (!isMediaSessionSupported()) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    // Ignore unsupported browsers
  }
}

function detachNativeMediaControlListener(): void {
  if (typeof window === 'undefined' || !activeNativeMediaListener) return;
  window.removeEventListener('robvox-native-media-action', activeNativeMediaListener);
  activeNativeMediaListener = null;
}

export function registerMediaSessionHandlers(handlers: MediaSessionActionHandlers): void {
  if (typeof window !== 'undefined') {
    detachNativeMediaControlListener();
    activeNativeMediaListener = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string }>).detail;
      const action = detail?.action;
      if (action === 'play') {
        handlers.onPlay();
      } else if (action === 'pause') {
        handlers.onPause();
      } else if (action === 'previous') {
        handlers.onPreviousTrack();
      } else if (action === 'next') {
        handlers.onNextTrack();
      } else if (action === 'stop') {
        if (handlers.onStop) {
          handlers.onStop();
        } else {
          handlers.onPause();
        }
      }
    };
    window.addEventListener('robvox-native-media-action', activeNativeMediaListener);
  }

  if (!isMediaSessionSupported()) return;

  const safeSet = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
    try {
      navigator.mediaSession.setActionHandler(action, fn);
    } catch {
      // Action not supported on this platform
    }
  };

  safeSet('play', () => handlers.onPlay());
  safeSet('pause', () => handlers.onPause());
  safeSet('stop', () => (handlers.onStop ? handlers.onStop() : handlers.onPause()));
  safeSet('previoustrack', () => handlers.onPreviousTrack());
  safeSet('nexttrack', () => handlers.onNextTrack());
  safeSet('seekbackward', () => handlers.onPreviousTrack());
  safeSet('seekforward', () => handlers.onNextTrack());
}

export function clearMediaSessionHandlers(): void {
  detachNativeMediaControlListener();
  if (isMediaSessionSupported()) {
    const actions: MediaSessionAction[] = [
      'play',
      'pause',
      'stop',
      'previoustrack',
      'nexttrack',
      'seekbackward',
      'seekforward',
    ];
    for (const action of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, null);
      } catch {
        // Ignore unsupported actions
      }
    }
  }
  updateMediaSessionPlaybackState('none');
}
