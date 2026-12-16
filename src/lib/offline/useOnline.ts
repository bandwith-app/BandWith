import { useEffect, useState } from 'react';
import { getIsNetworkOnline, subscribeNetworkStatus } from './networkState';

/**
 * Online as the app's offline bar reads it: the device's online / offline
 * events and a hung request reported by the offline layer (networkState.ts).
 * For actions that can't wait in the offline queue: their button is off and
 * the screen says "Needs internet: you're offline." before the tap, not
 * after it (audit 12-15 C-15).
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => getIsNetworkOnline());
  useEffect(() => {
    const read = () => setOnline(getIsNetworkOnline());
    const off = subscribeNetworkStatus(read);
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    read();
    return () => {
      off();
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);
  return online;
}
