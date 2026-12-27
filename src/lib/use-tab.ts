'use client';

import { useCallback, useSyncExternalStore } from 'react';

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

/** Current section kept in the address (#orders), so refresh and the back button work. */
export function useTab<T extends string>(allowed: readonly T[], fallback: T): [T, (tab: T) => void] {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => '');
  const setTab = useCallback((tab: T) => {
    window.location.hash = tab;
    window.scrollTo({ top: 0 });
  }, []);
  return [(allowed as readonly string[]).includes(hash) ? (hash as T) : fallback, setTab];
}
