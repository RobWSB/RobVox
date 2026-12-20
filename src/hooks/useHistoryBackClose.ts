/**
 * React hook that synchronizes an open modal/sheet/secondary view with the browser
 * History API so the browser Back button and mobile swipe-back gesture close it cleanly.
 */

import { useEffect, useRef } from 'react';
import {
  ensureGlobalBackListener,
  globalBackNavigation,
  nextBackLayerId,
} from '../utils/backNavigation';

export function useHistoryBackClose(
  open: boolean,
  onClose: (() => void) | undefined,
  layerPrefix = 'modal'
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || !onCloseRef.current) return;
    ensureGlobalBackListener();

    const layerId = nextBackLayerId(layerPrefix);
    globalBackNavigation.registerLayer(layerId, () => {
      onCloseRef.current?.();
    });

    return () => {
      globalBackNavigation.unregisterLayer(layerId);
    };
  }, [open, layerPrefix]);
}
