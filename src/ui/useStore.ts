import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { getRevision, subscribe } from '../device/store.ts';

export function useStore(): number {
  const [, redraw] = useState(0);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') redraw((n) => n + 1);
    });
    return () => listener.remove();
  }, []);
  return useSyncExternalStore(subscribe, getRevision, getRevision);
}
