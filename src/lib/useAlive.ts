import { useEffect, useRef } from 'react';

/**
 * False once the component is gone. A load that awaits and then sets state
 * checks it first: an answer that arrives after the screen closed is
 * dropped. Setting state then threw out of the promise once the test
 * environment was torn down ("window is not defined", CI 12-02).
 */
export function useAlive(): { readonly current: boolean } {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}
