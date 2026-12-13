import { Capacitor } from '@capacitor/core';
import { SHELL_CACHE_PREFIX } from '@/sw/shellWorker';

/**
 * Registers the web app shell's service worker (/sw.js, src/sw/shellWorker.ts;
 * Codex review 12-13 B6) so the app, and the gigs saved for offline use, open
 * with no signal after the tab was closed.
 *
 * Only on the app's own web address, never in the native apps (they carry
 * their files inside) and never in development. Tests on another address
 * turn it on with localStorage `bw:shell-worker` = `on`.
 *
 * Kill switch: a build with VITE_SHELL_WORKER=off, or an address it is not
 * meant for, unregisters it and deletes its caches here (and that build's
 * /sw.js unregisters itself too).
 */
export const SHELL_WORKER_URL = '/sw.js';
export const SHELL_WORKER_FLAG = 'bw:shell-worker';
/** The app's production addresses (beryl: the old one, still served). */
export const SHELL_WORKER_HOSTS = ['app.bandwith.fun', 'bandwith-beryl.vercel.app'];

export function shellWorkerWanted(o: { native: boolean; hostname: string; flag: boolean; off: boolean }): boolean {
  if (o.native || o.off) return false;
  return SHELL_WORKER_HOSTS.includes(o.hostname) || o.flag;
}

type Registrations = Pick<ServiceWorkerContainer, 'getRegistrations'>;
type CacheNames = Pick<CacheStorage, 'keys' | 'delete'>;

/** Unregisters our worker and deletes its caches. Never throws. */
export async function removeShellWorker(
  container: Registrations | undefined = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
  cacheStorage: CacheNames | undefined = typeof caches !== 'undefined' ? caches : undefined,
): Promise<void> {
  try {
    const regs = container ? await container.getRegistrations() : [];
    await Promise.all(
      regs
        .filter((r) => [r.active, r.waiting, r.installing].some((w) => w?.scriptURL && new URL(w.scriptURL).pathname === SHELL_WORKER_URL))
        .map((r) => r.unregister()),
    );
  } catch {
    // Ignore
  }
  try {
    const names = cacheStorage ? await cacheStorage.keys() : [];
    await Promise.all(names.filter((n) => n.startsWith(SHELL_CACHE_PREFIX)).map((n) => cacheStorage!.delete(n)));
  } catch {
    // Ignore
  }
}

interface Options {
  native?: boolean;
  off?: boolean;
  hostname?: string;
  flag?: boolean;
  container?: ServiceWorkerContainer;
}

/** At app start (web): registers or removes the worker once the page has loaded. */
export function installWebShell(opts: Options = {}): void {
  if (typeof window === 'undefined') return;
  const container = opts.container ?? (typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined);
  if (!container) return;
  if (opts.native ?? Capacitor.isNativePlatform()) return;
  let flag = opts.flag;
  if (flag === undefined) {
    try {
      flag = localStorage.getItem(SHELL_WORKER_FLAG) === 'on';
    } catch {
      flag = false;
    }
  }
  const wanted = shellWorkerWanted({
    native: false,
    hostname: opts.hostname ?? window.location.hostname,
    flag,
    off: opts.off ?? import.meta.env.VITE_SHELL_WORKER === 'off',
  });
  const go = () => {
    if (wanted) {
      // updateViaCache 'none': every update check fetches /sw.js itself, so a
      // release (or the kill switch) reaches the worker on the next launch.
      container.register(SHELL_WORKER_URL, { scope: '/', updateViaCache: 'none' }).catch(() => {});
    } else {
      void removeShellWorker(container);
    }
  };
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}
