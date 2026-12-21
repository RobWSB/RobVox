/**
 * RobVox — Immersive Reader & Safe Web Fullscreen Hook (`src/hooks/useImmersiveReader.ts`)
 *
 * Synchronizes reading immersive/fullscreen state with:
 * - Web/PWA Fullscreen API (with silent fallback when unsupported or denied)
 * - Capacitor Android sticky immersive bridge (`window.RobVoxNativeDisplay.setImmersiveMode`)
 */

import { useEffect } from 'react';
import { setNativeImmersiveMode } from '../services/wakeLock';

interface WebkitFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function getActiveFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as WebkitFullscreenDocument;
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export async function requestSafeBrowserFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (getActiveFullscreenElement()) return true;

  const target = document.documentElement as WebkitFullscreenElement | null;
  if (!target) return false;

  try {
    if (typeof target.requestFullscreen === 'function') {
      await target.requestFullscreen({ navigationUI: 'hide' });
      return true;
    }
    if (typeof target.webkitRequestFullscreen === 'function') {
      await target.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // Silent fallback on iOS Safari, iframes, or non-user-gesture calls
  }
  return false;
}

export async function exitSafeBrowserFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  if (!getActiveFullscreenElement()) return;

  const doc = document as WebkitFullscreenDocument;
  try {
    if (typeof document.exitFullscreen === 'function') {
      await document.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Silent fallback
  }
}

export function useImmersiveReader(
  immersiveActive: boolean,
  onExitFromBrowser?: () => void
): void {
  // Always ensure Android APK sticky immersive mode stays active in reader
  useEffect(() => {
    setNativeImmersiveMode(true);
  }, []);

  // Sync Web/PWA Fullscreen API with reader immersive/focus toggle
  useEffect(() => {
    if (immersiveActive) {
      setNativeImmersiveMode(true);
      void requestSafeBrowserFullscreen();
    } else {
      void exitSafeBrowserFullscreen();
    }
  }, [immersiveActive]);

  // If the user presses Escape or system Back to exit browser fullscreen, reflect it
  useEffect(() => {
    if (!immersiveActive || !onExitFromBrowser) return undefined;

    let enteredFullscreen = Boolean(getActiveFullscreenElement());

    const handleFullscreenChange = () => {
      const currentlyFullscreen = Boolean(getActiveFullscreenElement());
      if (currentlyFullscreen) {
        enteredFullscreen = true;
      } else if (enteredFullscreen) {
        enteredFullscreen = false;
        onExitFromBrowser();
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, [immersiveActive, onExitFromBrowser]);

  // Cleanly exit browser fullscreen when leaving the reader
  useEffect(() => {
    return () => {
      void exitSafeBrowserFullscreen();
    };
  }, []);
}
