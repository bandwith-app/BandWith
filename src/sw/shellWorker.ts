/**
 * The web app's service worker (Codex review 12-13 B6): the app shell only.
 *
 * Without it, a gig saved for offline use on the web (its live pack, in
 * IndexedDB) could not be reached once the tab was closed: with no signal the
 * browser had no page to open. The worker keeps the files of the current
 * build (index.html, scripts, styles, fonts) so the app opens offline and
 * reads the pack from the device as it does in the native apps.
 *
 * - Only same-origin GETs: Supabase (another origin) and every other server
 *   are never touched, so no account data is ever cached here.
 * - Pages: network first. Online, a new release is what opens (a hanging
 *   network falls back to the kept page after NAV_TIMEOUT_MS). Offline, the
 *   kept shell: always the page this worker was installed with, whose files
 *   are here too.
 * - /assets/*: hashed file names that never change, so cache first.
 * - A new build installs at once (skipWaiting). The old files go when no tab
 *   that was open then is left: offline, such a tab still opens its screens.
 * - Kill switch: a build with VITE_SHELL_WORKER=off emits this worker with
 *   `off`: it caches nothing, deletes its caches and unregisters itself (and
 *   the page unregisters it too: src/lib/webShell.ts).
 *
 * Registered only on app.bandwith.fun, never in the native apps (they carry
 * their files inside). scripts/shell-worker-plugin.ts emits it as /sw.js with
 * `(${shellWorker})(self, config)`: so it uses no imports and no outside
 * names, and reaches caches and fetch through `sw` (tests pass a fake).
 */

export interface ShellWorkerConfig {
  /** Build id: the cache name, so a new build gets new files. */
  version: string;
  /** Same-origin paths of the build's files to keep (besides /index.html). */
  precache: string[];
  /** Files loaded only when needed: a new build brings the ones this device already had. */
  onDemand?: string[];
  /** Kill switch: unregister and delete the caches. */
  off: boolean;
}

/** Cache names start with this; anything else in Cache Storage is not ours. */
export const SHELL_CACHE_PREFIX = 'bw-shell-';

export function shellWorker(sw: any, config: ShellWorkerConfig): void {
  const PREFIX = 'bw-shell-';
  const CACHE = PREFIX + config.version;
  const SHELL = '/index.html';
  const NAV_TIMEOUT_MS = 4000;

  /** A page of the app (index.html serves every route), not a file, another page or a static folder. */
  const isAppPage = (path: string) => {
    if (path === '/' || path === SHELL) return true;
    for (const dir of ['/academy', '/legal', '/brand', '/icons', '/images', '/badges']) {
      if (path === dir || path.startsWith(`${dir}/`)) return false;
    }
    const last = path.slice(path.lastIndexOf('/') + 1);
    return !last.includes('.');
  };

  const page = async (event: any) => {
    // Never kept here: the page of a newer build needs files this device doesn't
    // have yet. Its own worker keeps them together, at its install; until then
    // the app that opens offline is this one, whole.
    const fromNetwork = sw.fetch(event.request);
    fromNetwork.catch(() => {}); // after the deadline nobody waits for it any more
    const kept = () =>
      sw.caches
        .open(CACHE)
        .then((c: any) => c.match(SHELL, { ignoreVary: true }))
        .catch(() => undefined);
    let timer: any;
    const late = new Promise((resolve) => {
      timer = setTimeout(() => resolve('late'), NAV_TIMEOUT_MS);
    });
    try {
      const first: any = await Promise.race([fromNetwork, late]);
      if (first !== 'late') {
        // The server is down (5xx): the kept app rather than its error page.
        if (first.status >= 500) return (await kept()) || first;
        return first;
      }
      // The network hangs: the kept shell now, else keep waiting for it.
      return (await kept()) || (await fromNetwork);
    } catch (err) {
      const shell = await kept();
      if (shell) return shell;
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  /** Undefined when nothing comes, or not in time. */
  const answerIn = (asked: Promise<any>, ms: number): Promise<any> =>
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve(undefined), ms);
      asked
        .then(resolve, () => resolve(undefined))
        .finally(() => clearTimeout(timer));
    });

  const oldNames = async (): Promise<string[]> => (await sw.caches.keys()).filter((n: string) => n.startsWith(PREFIX) && n !== CACHE);
  const oldFile = async (request: any) => {
    for (const name of await oldNames()) {
      const hit = await (await sw.caches.open(name)).match(request, { ignoreVary: true });
      if (hit) return hit;
    }
    return undefined;
  };

  /** In this build's cache: the tabs open when it took over, and the caches kept for them. */
  const OLD_TABS = '/sw-old-tabs';
  const openTabs = async (): Promise<string[]> => (await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })).map((c: any) => c.id);
  const takeOver = async () => {
    const caches = await oldNames();
    const tabs = caches.length ? await openTabs().catch(() => []) : [];
    if (!tabs.length) return dropCaches(CACHE);
    await (await sw.caches.open(CACHE)).put(OLD_TABS, new sw.Response(JSON.stringify({ tabs, caches })));
  };
  /** Only the caches noted: one of a newer build may be filling up. */
  const dropWhenClosed = async () => {
    const cache = await sw.caches.open(CACHE);
    const noted = await cache.match(OLD_TABS);
    if (!noted) return;
    const { tabs, caches } = JSON.parse(await noted.text());
    const open = await openTabs();
    if (tabs.some((id: string) => open.includes(id))) return;
    await Promise.all(caches.map((n: string) => sw.caches.delete(n)));
    await cache.delete(OLD_TABS);
  };

  const asset = async (event: any) => {
    const request = event.request;
    let cache: any = null;
    try {
      cache = await sw.caches.open(CACHE);
      // Module scripts ask with an Origin header and servers answer with
      // Vary: a hashed file is the same for every request, so Vary is ignored
      // (else nothing kept at install ever matched: blank page offline).
      const hit = await cache.match(request, { ignoreVary: true });
      if (hit) return hit;
    } catch {
      // Cache Storage unavailable: straight to the network.
    }
    // A tab of the app before this one: the server's answer first (404: the tab reloads onto this one), and with none, or an error of its own, the file kept.
    const before = cache && (await oldFile(request).catch(() => undefined));
    const res = before ? await answerIn(sw.fetch(request), NAV_TIMEOUT_MS) : await sw.fetch(request);
    if (before && !(res?.status < 500)) return before;
    // Kept after answering: a full device or an odd response never fails the request.
    if (cache && res.ok && res.type === 'basic' && res.status === 200) {
      event.waitUntil(cache.put(request, res.clone()).catch(() => {}));
    }
    return res;
  };

  const dropCaches = async (keep: string | null) => {
    const names: string[] = await sw.caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== keep).map((n) => sw.caches.delete(n)));
  };

  /** A gig saved here keeps opening offline after a release: what drew its score, or its PDF, is renewed too. */
  const renewUsed = async (cache: any) => {
    // "/assets/name-<8 characters>.js": the same file in another build.
    const stem = (path: string) => path.replace(/-[^/]{8}\.\w+$/, '');
    const had = new Set<string>();
    for (const name of await sw.caches.keys()) {
      if (!name.startsWith(PREFIX) || name === CACHE) continue;
      for (const r of await (await sw.caches.open(name)).keys()) had.add(stem(new URL(r.url).pathname));
    }
    await cache.addAll((config.onDemand || []).filter((f) => had.has(stem(f))));
  };

  sw.addEventListener('install', (event: any) => {
    sw.skipWaiting();
    if (config.off) return;
    event.waitUntil(sw.caches.open(CACHE).then((c: any) => c.addAll([SHELL, ...config.precache]).then(() => renewUsed(c).catch(() => {}))));
  });

  sw.addEventListener('activate', (event: any) => {
    if (config.off) {
      event.waitUntil(dropCaches(null).then(() => sw.registration.unregister()));
      return;
    }
    event.waitUntil(takeOver().then(() => sw.clients.claim()));
  });

  sw.addEventListener('fetch', (event: any) => {
    if (config.off) return;
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== sw.location.origin) return;
    if (request.mode === 'navigate') {
      event.waitUntil(dropWhenClosed().catch(() => {}));
      if (isAppPage(url.pathname)) event.respondWith(page(event));
      return;
    }
    if (url.pathname.startsWith('/assets/')) event.respondWith(asset(event));
  });
}

/** The files of a build worth keeping: scripts, styles and woff2 fonts under assets/. */
export function precacheList(fileNames: string[]): string[] {
  return fileNames
    .filter((f) => f.startsWith('assets/') && /\.(js|css|woff2)$/.test(f))
    .sort()
    .map((f) => `/${f}`);
}

/**
 * A chunk that is only loaded when it is needed (pdf.js, when a PDF opens; what
 * draws a digital score): not downloaded when the app installs or first opens.
 */
export function isOnDemandChunk(file: { type: string; moduleIds?: readonly string[] }): boolean {
  return file.type === 'chunk' && !!file.moduleIds?.some((id) => /[\\/]node_modules[\\/](?:pdfjs-dist|opensheetmusicdisplay)[\\/]/.test(id));
}

/** The /sw.js source for a build. */
export function shellWorkerSource(config: ShellWorkerConfig): string {
  return `/* BandWith web app shell (src/sw/shellWorker.ts) */\n(${shellWorker.toString()})(self, ${JSON.stringify(config)});\n`;
}
