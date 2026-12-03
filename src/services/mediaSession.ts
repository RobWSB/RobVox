export interface MediaSessionHandlers {
  onPlay: () => void;
  onPause: () => void;
  onPreviousSentence: () => void;
  onNextSentence: () => void;
  onStop: () => void;
}

export interface MediaSessionTrackInfo {
  title: string;
  currentPage: number;
  totalPages: number;
  coverDataUrl: string | null;
}

export function isMediaSessionSupported(): boolean {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator;
}

export function updateMediaSessionMetadata(info: MediaSessionTrackInfo): void {
  if (!isMediaSessionSupported() || typeof MediaMetadata === 'undefined') return;

  try {
    const artwork: MediaImage[] = info.coverDataUrl
      ? [
          {
            src: info.coverDataUrl,
            sizes: '340x480',
            type: 'image/jpeg',
          },
        ]
      : [];

    navigator.mediaSession.metadata = new MediaMetadata({
      title: info.title,
      artist: 'RobVox',
      album: `Página ${info.currentPage} de ${info.totalPages}`,
      artwork,
    });
  } catch {
    // Ignore environments with restricted MediaMetadata support
  }
}

export function updateMediaSessionPlaybackState(
  state: 'playing' | 'paused' | 'none'
): void {
  if (!isMediaSessionSupported()) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    // Ignore unsupported playbackState updates
  }
}

export function registerMediaSessionHandlers(handlers: MediaSessionHandlers): () => void {
  if (!isMediaSessionSupported()) return () => {};

  const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      // Some browsers do not support every action (e.g. 'stop')
    }
  };

  safeSet('play', () => handlers.onPlay());
  safeSet('pause', () => handlers.onPause());
  safeSet('previoustrack', () => handlers.onPreviousSentence());
  safeSet('nexttrack', () => handlers.onNextSentence());
  safeSet('stop', () => handlers.onStop());

  return () => {
    safeSet('play', null);
    safeSet('pause', null);
    safeSet('previoustrack', null);
    safeSet('nexttrack', null);
    safeSet('stop', null);
  };
}
