import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { AppState, AppStore } from '../store/appStore';

export const StoreContext = createContext<AppStore | null>(null);

export function useStore(): AppStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error('StoreContext is missing');
  return store;
}

export function useAppState(): AppState {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, store.getState);
}

/** The wall clock, refreshed often enough for a display in whole seconds. */
export function useNow(everyMs = 200): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

/** True until the given moment, then false. */
export function useIsBefore(epochMs: number): boolean {
  const [, refresh] = useState(0);
  useEffect(() => {
    const wait = epochMs - Date.now();
    if (wait <= 0) return;
    const id = setTimeout(() => refresh((n) => n + 1), wait + 20);
    return () => clearTimeout(id);
  }, [epochMs]);
  return Date.now() < epochMs;
}

/** Keeps the screen on while mounted. Chrome drops the lock whenever the tab is hidden, so ask again. */
export function useWakeLock(): boolean {
  const [held, setHeld] = useState(true);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const request = async () => {
      if (stopped || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) return void next.release();
        lock = next;
        setHeld(true);
      } catch {
        setHeld(false);
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
  return held;
}
