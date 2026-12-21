/**
 * RobVox — Central Screen Wake Lock Hook (`src/hooks/useKeepScreenAwake.ts`)
 *
 * Keeps the screen awake automatically while `active` is true (e.g. PDF reader,
 * Public Library visual reading mode, or active TTS narration), and cleanly
 * releases on exit, pause, or app minimization.
 */

import { useEffect, useId } from 'react';
import {
  handleWakeLockVisibilityChange,
  setWakeLockSource,
} from '../services/wakeLock';

export function useKeepScreenAwake(active: boolean, sourceKey?: string): void {
  const generatedId = useId();
  const sourceId = sourceKey ?? `wake-lock-${generatedId}`;

  useEffect(() => {
    void setWakeLockSource(sourceId, active);

    if (!active) {
      return undefined;
    }

    const onVisibilityChange = () => {
      void handleWakeLockVisibilityChange();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void setWakeLockSource(sourceId, false);
    };
  }, [active, sourceId]);
}
