/**
 * A request id for a call the server does once (260: creating or extending
 * a residency). The same id while what is asked stays the same, so a second
 * tap after a lost answer is the same request and makes nothing twice; a new
 * id once what is asked (`key`) changes, or on a new form.
 */
import { useCallback, useRef } from 'react';
import { newUuid } from './uuid';

export function useRequestId(): (key: string) => string {
  const last = useRef<{ key: string; id: string } | null>(null);
  return useCallback((key: string) => {
    if (!last.current || last.current.key !== key) last.current = { key, id: newUuid() };
    return last.current.id;
  }, []);
}
