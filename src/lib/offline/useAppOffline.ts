import { useEffect, useState } from 'react';
import { getIsNetworkOnline, subscribeNetworkStatus } from '@/lib/offline/networkState';

/**
 * The app's own offline bar is up (no signal, or a hung request): it already says "Offline", what
 * waits and Send now, so Live doesn't say it again under it (audit 12-15 C-13), and a singer's step stays (useStageLive).
 */
export function useAppOffline(): boolean {
  const [offline, setOffline] = useState(() => !getIsNetworkOnline());
  useEffect(() => {
    const read = () => setOffline(!getIsNetworkOnline());
    const off = subscribeNetworkStatus(() => read());
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    read();
    return () => {
      off();
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);
  return offline;
}
