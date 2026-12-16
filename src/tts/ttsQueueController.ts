/**
 * RobVox v2.0 — Ref-Isolated Chained TTS Queue Controller & Pre-Warming Coordinator
 *
 * Lives strictly outside React's render lifecycle (`useRef` container) so auto-scroll,
 * highlight updates, and component re-renders NEVER cancel or interrupt speech!
 */

import { sliceSpeechTextForEngine, DEFAULT_SAFE_TTS_SLICE_MAX } from './sentenceSlicer';

/**
 * Fine-grained speed presets including 1.05x, 1.10x, and 1.15x for natural academic listening.
 */
export const TTS_FINE_SPEED_PRESETS = [
  0.75,
  0.9,
  1.0,
  1.05,
  1.1,
  1.15,
  1.25,
  1.5,
  1.75,
  2.0,
] as const;

export interface TtsQueueSessionState {
  sessionId: number;
  paragraphIndex: number;
  slices: string[];
  sliceIndex: number;
  prefetchedNextSlice: string | null;
  isActive: boolean;
}

export class TtsChainedQueueController {
  private sessionId = 0;
  private paragraphIndex = 0;
  private slices: string[] = [];
  private sliceIndex = 0;
  private isActive = false;

  /**
   * Starts a new chained utterance session for a paragraph's `speechText`,
   * immediately returning the first slice and the prefetched next slice.
   */
  public startParagraph(
    paragraphIndex: number,
    speechText: string,
    maxSliceChars: number = DEFAULT_SAFE_TTS_SLICE_MAX
  ): {
    sessionId: number;
    firstSlice: string | null;
    nextSlice: string | null;
    totalSlices: number;
  } {
    this.sessionId += 1;
    this.paragraphIndex = paragraphIndex;
    this.slices = sliceSpeechTextForEngine(speechText, maxSliceChars);
    this.sliceIndex = 0;
    this.isActive = this.slices.length > 0;

    return {
      sessionId: this.sessionId,
      firstSlice: this.slices[0] ?? null,
      nextSlice: this.slices[1] ?? null,
      totalSlices: this.slices.length,
    };
  }

  /**
   * Advances to the next chained slice inside the active paragraph when `onEnd` fires.
   * Rejects stale callbacks whose `sessionId` does not match the current session.
   */
  public advanceOnEnd(callbackSessionId: number): {
    valid: boolean;
    nextSlice: string | null;
    prefetchedFollowingSlice: string | null;
    paragraphCompleted: boolean;
  } {
    if (!this.isActive || callbackSessionId !== this.sessionId) {
      return {
        valid: false,
        nextSlice: null,
        prefetchedFollowingSlice: null,
        paragraphCompleted: false,
      };
    }

    const nextIdx = this.sliceIndex + 1;
    if (nextIdx >= this.slices.length) {
      this.isActive = false;
      return {
        valid: true,
        nextSlice: null,
        prefetchedFollowingSlice: null,
        paragraphCompleted: true,
      };
    }

    this.sliceIndex = nextIdx;
    return {
      valid: true,
      nextSlice: this.slices[nextIdx] ?? null,
      prefetchedFollowingSlice: this.slices[nextIdx + 1] ?? null,
      paragraphCompleted: false,
    };
  }

  public cancel(): number {
    this.sessionId += 1;
    this.isActive = false;
    this.slices = [];
    this.sliceIndex = 0;
    return this.sessionId;
  }

  public getSnapshot(): TtsQueueSessionState {
    return {
      sessionId: this.sessionId,
      paragraphIndex: this.paragraphIndex,
      slices: [...this.slices],
      sliceIndex: this.sliceIndex,
      prefetchedNextSlice: this.slices[this.sliceIndex + 1] ?? null,
      isActive: this.isActive,
    };
  }
}

/**
 * Retries native AndroidTTS voice enumeration (handling cold-start TextToSpeech initialization delay)
 * and checks whether at least one local `pt-BR` voice is installed on the device.
 */
export async function enumerateAndroidVoicesWithRetry<
  TVoice extends { lang: string; localService?: boolean; name: string }
>(
  readVoices: () => TVoice[],
  options?: { maxAttempts?: number; retryDelayMs?: number }
): Promise<{
  voices: TVoice[];
  hasLocalPtBr: boolean;
  attemptsUsed: number;
}> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 4);
  const retryDelayMs = Math.max(0, options?.retryDelayMs ?? 180);

  let latest: TVoice[] = [];
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    latest = readVoices();
    const hasLocalPtBr = latest.some(
      (v) => v.lang.toLowerCase().startsWith('pt') && v.localService !== false
    );
    if (latest.length > 0 && hasLocalPtBr) {
      return { voices: latest, hasLocalPtBr: true, attemptsUsed: attempt };
    }
    if (attempt < maxAttempts && retryDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  const hasLocalPtBr = latest.some(
    (v) => v.lang.toLowerCase().startsWith('pt') && v.localService !== false
  );
  return { voices: latest, hasLocalPtBr, attemptsUsed: maxAttempts };
}
