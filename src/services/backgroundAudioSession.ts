/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Dedicated Background Audio Session Manager:
 * - Maintains a persistent HTML5 <audio> keep-alive anchor playing an in-memory silent PCM WAV
 *   at `volume = 0.01`, `loop = true`, `playsInline = true` for the entire duration of active narration.
 * - Started synchronously inside the user's Play gesture so Android/iOS OS keeps the media session
 *   alive when the screen locks or the user switches apps.
 * - Manages a separate persistent playback <audio> element for offline WAV segments (Piper/Kokoro)
 *   and revokes previous `blob:` URLs ONLY after the next segment has started playing.
 */

import { createSilentWavBlob } from '../utils/wavGenerator';
import { bindBackgroundKeepAliveHooks } from './platform/webAdapters';

class BackgroundAudioSessionManager {
  private keepAliveAudio: HTMLAudioElement | null = null;
  private keepAliveUrl: string | null = null;
  private playbackAudio: HTMLAudioElement | null = null;
  private activePlaybackBlobUrl: string | null = null;
  private isKeepAliveActive = false;

  private ensureElements(): void {
    if (typeof document === 'undefined' || typeof Audio === 'undefined') return;

    if (!this.keepAliveUrl) {
      const silentBlob = createSilentWavBlob(2, 8000);
      this.keepAliveUrl = URL.createObjectURL(silentBlob);
    }

    if (!this.keepAliveAudio) {
      const el = document.createElement('audio');
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      el.preload = 'auto';
      el.loop = true;
      el.volume = 0.01;
      el.src = this.keepAliveUrl;
      el.style.display = 'none';
      document.body?.appendChild(el);
      this.keepAliveAudio = el;
    }

    if (!this.playbackAudio) {
      const el = document.createElement('audio');
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      el.preload = 'auto';
      el.loop = false;
      el.volume = 1;
      el.style.display = 'none';
      document.body?.appendChild(el);
      this.playbackAudio = el;
    }
  }

  /**
   * Call synchronously inside the user's Play tap handler.
   */
  startKeepAlive(): void {
    this.ensureElements();
    const audio = this.keepAliveAudio;
    if (!audio || !this.keepAliveUrl) return;
    this.isKeepAliveActive = true;
    audio.loop = true;
    audio.volume = 0.01;
    audio.playbackRate = 1;
    if (audio.src !== this.keepAliveUrl) {
      audio.src = this.keepAliveUrl;
    }
    if (audio.paused) {
      void audio.play().catch(() => {
        // Autoplay restriction before gesture; ignored safely
      });
    }
  }

  /**
   * Call on Pause, Stop, End of Book, or Sleep Timer completion to save battery.
   */
  stopKeepAlive(): void {
    this.isKeepAliveActive = false;
    if (this.keepAliveAudio) {
      try {
        this.keepAliveAudio.pause();
      } catch {
        // Ignore pause errors
      }
    }
    this.stopPlaybackAudio();
  }

  /**
   * Ensures keep-alive resumes cleanly if the OS paused it transiently while narration is still active.
   */
  ensureKeepAliveRunningIfActive(): void {
    if (!this.isKeepAliveActive) return;
    this.startKeepAlive();
  }

  /**
   * Returns the persistent playback <audio> element reused across all offline voice segments.
   */
  getPlaybackAudioElement(): HTMLAudioElement | null {
    this.ensureElements();
    return this.playbackAudio;
  }

  /**
   * Starts playing a new WAV `blob:` URL on the persistent <audio> element and only revokes
   * any previously owned temporary URL AFTER the new segment successfully starts playing.
   */
  async playSegmentBlob(params: {
    blobUrl: string;
    rate: number;
    revokePrevious?: boolean;
    onPlaying?: () => void;
    onEnded: () => void;
    onError: () => void;
  }): Promise<void> {
    this.ensureElements();
    const audio = this.playbackAudio;
    if (!audio) {
      throw new Error('Elemento de áudio indisponível.');
    }

    const previousUrl = this.activePlaybackBlobUrl;

    audio.onplaying = () => {
      params.onPlaying?.();
      if (params.revokePrevious && previousUrl && previousUrl !== params.blobUrl) {
        try {
          URL.revokeObjectURL(previousUrl);
        } catch {
          // Ignore revoke errors
        }
      }
    };
    audio.onended = () => {
      params.onEnded();
    };
    audio.onerror = () => {
      params.onError();
    };

    audio.loop = false;
    audio.volume = 1;
    audio.src = params.blobUrl;
    audio.playbackRate = Math.max(0.5, Math.min(2.5, params.rate || 1));
    this.activePlaybackBlobUrl = params.blobUrl;

    await audio.play();
  }

  setPlaybackRate(rate: number): void {
    if (this.playbackAudio) {
      this.playbackAudio.playbackRate = Math.max(0.5, Math.min(2.5, rate || 1));
    }
  }

  stopPlaybackAudio(): void {
    if (!this.playbackAudio) return;
    this.playbackAudio.onplaying = null;
    this.playbackAudio.onended = null;
    this.playbackAudio.onerror = null;
    try {
      this.playbackAudio.pause();
    } catch {
      // Ignore pause errors
    }
  }

  dispose(): void {
    this.stopKeepAlive();
    if (this.keepAliveAudio) {
      this.keepAliveAudio.remove();
      this.keepAliveAudio = null;
    }
    if (this.playbackAudio) {
      this.playbackAudio.remove();
      this.playbackAudio = null;
    }
    if (this.keepAliveUrl) {
      URL.revokeObjectURL(this.keepAliveUrl);
      this.keepAliveUrl = null;
    }
    this.activePlaybackBlobUrl = null;
  }
}

export const backgroundAudioSession = new BackgroundAudioSessionManager();

bindBackgroundKeepAliveHooks(
  () => backgroundAudioSession.startKeepAlive(),
  () => backgroundAudioSession.stopKeepAlive()
);
