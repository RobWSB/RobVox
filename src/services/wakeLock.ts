let activeSentinel: WakeLockSentinel | null = null;

export function isWakeLockSupported(): boolean {
  try {
    return (
      typeof navigator !== 'undefined' &&
      'wakeLock' in navigator &&
      typeof navigator.wakeLock?.request === 'function'
    );
  } catch {
    return false;
  }
}

export async function acquireScreenWakeLock(): Promise<boolean> {
  if (!isWakeLockSupported()) return false;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return false;
  }
  if (activeSentinel && !activeSentinel.released) {
    return true;
  }

  try {
    activeSentinel = await navigator.wakeLock.request('screen');
    activeSentinel.addEventListener('release', () => {
      activeSentinel = null;
    });
    return true;
  } catch {
    activeSentinel = null;
    return false;
  }
}

export async function releaseScreenWakeLock(): Promise<void> {
  if (!activeSentinel) return;
  const sentinel = activeSentinel;
  activeSentinel = null;
  try {
    if (!sentinel.released) {
      await sentinel.release();
    }
  } catch {
    // Ignore already released sentinel
  }
}
