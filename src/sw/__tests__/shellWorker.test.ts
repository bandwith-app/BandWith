import { describe, it, expect, vi, afterEach } from 'vitest';
import indexHtml from '../../../index.html?raw';
// The worker the 1.1.0 web app installed (src/sw/shellWorker.ts at ecbab8685, types taken off): it is on people's devices.
import worker110 from './worker-1.1.0.txt?raw';
import { shellWorker, shellWorkerSource, precacheList, isOnDemandChunk, type ShellWorkerConfig } from '../shellWorker';

// Codex review 12-13 B6: the web app shell's service worker, driven through a
// fake worker scope (Cache Storage, fetch, events).

const ORIGIN = 'https://app.bandwith.fun';

class FakeResponse {
  constructor(
    public body: string,
    public init: { status?: number; type?: string; contentType?: string; redirected?: boolean } = {},
  ) {}
  get status() {
    return this.init.status ?? 200;
  }
  get ok() {
    const s = this.init.status ?? 200;
    return s >= 200 && s < 300;
  }
  get type() {
    return this.init.type ?? 'basic';
  }
  get redirected() {
    return !!this.init.redirected;
  }
  headers = { get: (k: string) => (k.toLowerCase() === 'content-type' ? this.init.contentType ?? 'text/html; charset=utf-8' : null) };
  clone() {
    return new FakeResponse(this.body, this.init);
  }
  async text() {
    return this.body;
  }
}

function fakeScope(fetchImpl: (url: string) => Promise<FakeResponse>) {
  const stores = new Map<string, Map<string, FakeResponse>>();
  const keyOf = (r: unknown) => {
    const u = typeof r === 'string' ? r : (r as { url: string }).url;
    return new URL(u, ORIGIN).pathname;
  };
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name)!;
      return {
        // Like Cache Storage: a kept response with Vary does not match a
        // request carrying an Origin header unless ignoreVary is set.
        match: async (r: unknown, opts?: { ignoreVary?: boolean }) => {
          const res = m.get(keyOf(r));
          const origin = typeof r === 'string' ? undefined : (r as { headers?: Record<string, string> }).headers?.origin;
          if (res && origin && !opts?.ignoreVary) return undefined;
          return res;
        },
        put: async (r: unknown, res: FakeResponse) => void m.set(keyOf(r), res),
        delete: async (r: unknown) => m.delete(keyOf(r)),
        keys: async () => [...m.keys()].map((k) => ({ url: new URL(k, ORIGIN).href })),
        addAll: async (urls: string[]) => {
          for (const u of urls) {
            const res = await fetchImpl(u);
            if (!res.ok) throw new Error(`addAll: ${u}`);
            m.set(keyOf(u), res);
          }
        },
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
  };
  /** The windows open now. */
  const tabs = { open: [] as string[] };
  const listeners: Record<string, (e: unknown) => void> = {};
  const scope = {
    location: { origin: ORIGIN },
    caches,
    fetch: vi.fn((r: unknown) => fetchImpl(typeof r === 'string' ? r : (r as { url: string }).url)),
    skipWaiting: vi.fn(),
    Response: FakeResponse,
    clients: { claim: vi.fn(async () => {}), matchAll: async () => tabs.open.map((id) => ({ id })) },
    registration: { unregister: vi.fn(async () => true) },
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      listeners[type] = fn;
    },
  };
  const lifecycle = async (type: 'install' | 'activate') => {
    const waits: Promise<unknown>[] = [];
    listeners[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  /** A fetch event: the response the worker gave, or null when it let the browser handle it. */
  const request = async (path: string, init: { method?: string; mode?: string; origin?: string; noWait?: boolean } = {}) => {
    let responded: Promise<FakeResponse> | null = null;
    const waits: Promise<unknown>[] = [];
    listeners.fetch({
      request: {
        url: `${init.origin ?? ORIGIN}${path}`,
        method: init.method ?? 'GET',
        mode: init.mode ?? 'cors',
        // <script type="module" crossorigin>: sent with an Origin header.
        headers: init.mode === 'navigate' ? {} : { origin: ORIGIN },
      },
      respondWith: (p: Promise<FakeResponse>) => {
        responded = p;
      },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    });
    const given = responded as Promise<FakeResponse> | null;
    const res = given ? await given : null;
    if (!init.noWait) await Promise.all(waits);
    return res as FakeResponse | null;
  };
  return { scope, stores, tabs, lifecycle, request };
}

const config = (over: Partial<ShellWorkerConfig> = {}): ShellWorkerConfig => ({
  version: '202612131200',
  precache: ['/assets/main-abc.js', '/assets/main-abc.css'],
  off: false,
  ...over,
});

const server = (pages: Record<string, string> = {}) => async (url: string) => {
  const path = new URL(url, ORIGIN).pathname;
  if (path === '/' || path === '/index.html') return new FakeResponse(`<div id="root"></div>${pages.index ?? 'shell v1'}`);
  if (path.startsWith('/assets/')) return new FakeResponse(`file ${path}`, { contentType: 'text/javascript' });
  return new FakeResponse('not found', { status: 404 });
};
const offline = async (): Promise<FakeResponse> => {
  throw new TypeError('Failed to fetch');
};

afterEach(() => vi.useRealTimers());

describe('the web app shell worker', () => {
  it('keeps the build files at install and opens the app offline from them', async () => {
    let net: (u: string) => Promise<FakeResponse> = server();
    const w = fakeScope((u) => net(u));
    shellWorker(w.scope, config());
    await w.lifecycle('install');
    await w.lifecycle('activate');
    expect(w.scope.skipWaiting).toHaveBeenCalled();
    expect(w.scope.clients.claim).toHaveBeenCalled();

    net = offline;
    const page = await w.request('/', { mode: 'navigate' });
    expect(page?.body).toContain('shell v1');
    const deep = await w.request('/auth/callback', { mode: 'navigate' });
    expect(deep?.body).toContain('shell v1');
    const file = await w.request('/assets/main-abc.js');
    expect(file?.body).toBe('file /assets/main-abc.js');
  });

  it('a new release brings what draws the scores, on a device that had it only', async () => {
    let net: (u: string) => Promise<FakeResponse> = server();
    const w = fakeScope((u) => net(u));
    const build = async (version: string, hash: string) => {
      shellWorker(w.scope, config({ version, onDemand: [`/assets/engraver.min-${hash}.js`, `/assets/pdf-${hash}.js`] }));
      await w.lifecycle('install');
      await w.lifecycle('activate');
    };
    await build('one', 'aaaa-aaa');
    // Never used: nothing comes.
    expect([...w.stores.get('bw-shell-one')!.keys()].some((k) => k.includes('engraver'))).toBe(false);
    await w.request('/assets/engraver.min-aaaa-aaa.js');
    await build('two', 'bbbbbbbb');
    net = offline;
    expect((await w.request('/assets/engraver.min-bbbbbbbb.js'))?.body).toBe('file /assets/engraver.min-bbbbbbbb.js');
    expect([...w.stores.get('bw-shell-two')!.keys()].some((k) => k.includes('/pdf-'))).toBe(false);
  });

  it('online, a new release is what opens (network first); if the signal goes before its own worker is ready, the whole old app opens', async () => {
    let net: (u: string) => Promise<FakeResponse> = server();
    const w = fakeScope((u) => net(u));
    shellWorker(w.scope, config());
    await w.lifecycle('install');
    net = server({ index: 'shell v2 <script src="/assets/main-new.js"></script>' });
    expect((await w.request('/', { mode: 'navigate' }))?.body).toContain('shell v2');
    net = offline;
    // Not the new page: its files are not on the device ("Something went wrong").
    expect((await w.request('/', { mode: 'navigate' }))?.body).toContain('shell v1');
    expect((await w.request('/assets/main-abc.js'))?.body).toBe('file /assets/main-abc.js');
  });

  it('the 1.1.0 worker does not keep our page without its files: offline it goes on opening 1.1.0', async () => {
    let net: (u: string) => Promise<FakeResponse> = async (url) => {
      const path = new URL(url, ORIGIN).pathname;
      return path.startsWith('/assets/') ? new FakeResponse(`file ${path}`, { contentType: 'text/javascript' }) : new FakeResponse('<div id="root"></div>1.1.0');
    };
    const w = fakeScope((u) => net(u));
    new Function('self', 'config', `(${worker110})(self, config)`)(w.scope, config());
    await w.lifecycle('install');
    net = async () => new FakeResponse(indexHtml);
    expect((await w.request('/', { mode: 'navigate' }))?.body).toBe(indexHtml);
    net = offline;
    expect((await w.request('/', { mode: 'navigate' }))?.body).toContain('1.1.0');
  });

  it('a hanging network opens the kept shell after the deadline', async () => {
    let net: (u: string) => Promise<FakeResponse> = server();
    const w = fakeScope((u) => net(u));
    shellWorker(w.scope, config());
    await w.lifecycle('install');
    vi.useFakeTimers();
    net = () => new Promise(() => {});
    let done: FakeResponse | null = null;
    void w.request('/', { mode: 'navigate', noWait: true }).then((r) => (done = r));
    await vi.advanceTimersByTimeAsync(3000);
    expect(done).toBeNull();
    await vi.advanceTimersByTimeAsync(1500);
    expect(done!.body).toContain('shell v1');
  });

  it('never touches other origins (Supabase), writes, other pages or the Academy', async () => {
    const w = fakeScope(server());
    shellWorker(w.scope, config());
    await w.lifecycle('install');
    expect(await w.request('/rest/v1/events', { origin: 'https://auth.bandwith.fun' })).toBeNull();
    expect(await w.request('/auth/v1/token', { origin: 'https://xyz.supabase.co', method: 'POST' })).toBeNull();
    expect(await w.request('/assets/main-abc.js', { method: 'POST' })).toBeNull();
    expect(await w.request('/quote.html', { mode: 'navigate' })).toBeNull();
    expect(await w.request('/academy/', { mode: 'navigate' })).toBeNull();
    expect(await w.request('/favicon.svg')).toBeNull();
  });

  it('a server error opens the kept app; an error page is never kept', async () => {
    let net: (u: string) => Promise<FakeResponse> = server();
    const w = fakeScope((u) => net(u));
    shellWorker(w.scope, config());
    await w.lifecycle('install');
    net = async () => new FakeResponse('down', { status: 503 });
    expect((await w.request('/', { mode: 'navigate' }))?.body).toContain('shell v1');
    net = offline;
    expect((await w.request('/', { mode: 'navigate' }))?.body).toContain('shell v1');
  });

  it('a captive portal (or any page that is not the app) is never kept as the shell', async () => {
    let net: (u: string) => Promise<FakeResponse> = server();
    const w = fakeScope((u) => net(u));
    shellWorker(w.scope, config());
    await w.lifecycle('install');
    net = async () => new FakeResponse('<form>Hotel Wi-Fi login</form>');
    expect((await w.request('/', { mode: 'navigate' }))?.body).toContain('Hotel Wi-Fi login');
    net = offline;
    expect((await w.request('/', { mode: 'navigate' }))?.body).toContain('shell v1');
    // Static folders with their own index are not app pages.
    expect(await w.request('/academy/', { mode: 'navigate' })).toBeNull();
  });

  it('a file the device cannot keep still reaches the page', async () => {
    const w = fakeScope(server());
    shellWorker(w.scope, config({ precache: [] }));
    await w.lifecycle('install');
    const open = w.scope.caches.open;
    w.scope.caches.open = (async (name: string) => {
      const c = await open(name);
      return { ...c, put: async () => { throw new DOMException('full', 'QuotaExceededError'); } };
    }) as typeof open;
    const res = await w.request('/assets/lazy-chunk.js');
    expect(res?.body).toBe('file /assets/lazy-chunk.js');
  });

  it('a new build drops the old files', async () => {
    const w = fakeScope(server());
    shellWorker(w.scope, config({ version: 'old' }));
    await w.lifecycle('install');
    w.stores.set('not-ours', new Map());
    const next = fakeScope(server());
    // Same Cache Storage, new worker version.
    next.scope.caches = w.scope.caches;
    shellWorker(next.scope, config({ version: 'new' }));
    await next.lifecycle('install');
    await next.lifecycle('activate');
    expect(await w.scope.caches.keys()).toEqual(['not-ours', 'bw-shell-new']);
  });

  it('a tab of the old build is still open: offline it opens a screen it had not opened; its files go once it is closed', async () => {
    let net: (u: string) => Promise<FakeResponse> = server();
    const w = fakeScope((u) => net(u));
    shellWorker(w.scope, config({ version: 'old', precache: ['/assets/main-old.js', '/assets/gear-old.js'] }));
    await w.lifecycle('install');
    await w.lifecycle('activate');
    w.tabs.open = ['tab-1'];
    shellWorker(w.scope, config({ version: 'new', precache: ['/assets/main-new.js'] }));
    await w.lifecycle('install');
    await w.lifecycle('activate');

    net = offline;
    expect((await w.request('/assets/gear-old.js'))?.body).toBe('file /assets/gear-old.js');
    // The new one opens as itself.
    expect((await w.request('/assets/main-new.js'))?.body).toBe('file /assets/main-new.js');
    // Online the server doesn't have it any more: the tab hears so, and reloads onto the new build.
    net = async () => new FakeResponse('Not found', { status: 404 });
    expect((await w.request('/assets/gear-old.js'))?.status).toBe(404);
    // A server in trouble says nothing about the file: its own.
    net = async () => new FakeResponse('Bad gateway', { status: 502 });
    expect((await w.request('/assets/gear-old.js'))?.body).toBe('file /assets/gear-old.js');
    // One that no build here has: the answer as it is.
    expect((await w.request('/assets/other.js'))?.status).toBe(502);

    // Another opening while it is there; then it is closed, and a newer build is coming down.
    net = server();
    w.tabs.open = ['tab-1', 'tab-2'];
    await w.request('/', { mode: 'navigate' });
    expect(await w.scope.caches.keys()).toContain('bw-shell-old');
    w.stores.set('bw-shell-newer', new Map());
    w.tabs.open = ['tab-2'];
    await w.request('/', { mode: 'navigate' });
    expect(await w.scope.caches.keys()).toEqual(['bw-shell-new', 'bw-shell-newer']);
    net = offline;
    await expect(w.request('/assets/gear-old.js')).rejects.toThrow('Failed to fetch');
  });

  it('that tab on a Wi-Fi that carries nothing: its file after a few seconds, not an endless wait', async () => {
    let net: (u: string) => Promise<FakeResponse> = server();
    const w = fakeScope((u) => net(u));
    shellWorker(w.scope, config({ version: 'old', precache: ['/assets/gear-old.js'] }));
    await w.lifecycle('install');
    w.tabs.open = ['tab-1'];
    shellWorker(w.scope, config({ version: 'new', precache: [] }));
    await w.lifecycle('install');
    await w.lifecycle('activate');
    vi.useFakeTimers();
    net = () => new Promise(() => {});
    const got: (FakeResponse | null | undefined)[] = [];
    void w.request('/assets/gear-old.js', { noWait: true }).then((r) => got.push(r));
    await vi.advanceTimersByTimeAsync(4500);
    expect(got[0]?.body).toBe('file /assets/gear-old.js');
  });

  it('kill switch: caches nothing, deletes its caches and unregisters itself', async () => {
    const w = fakeScope(server());
    shellWorker(w.scope, config({ version: 'v1' }));
    await w.lifecycle('install');
    const kill = fakeScope(server());
    kill.scope.caches = w.scope.caches;
    shellWorker(kill.scope, config({ version: 'v2', off: true }));
    await kill.lifecycle('install');
    await kill.lifecycle('activate');
    expect(await w.scope.caches.keys()).toEqual([]);
    expect(kill.scope.registration.unregister).toHaveBeenCalled();
    expect(await kill.request('/', { mode: 'navigate' })).toBeNull();
  });
});

describe('the emitted /sw.js', () => {
  it('keeps only scripts, styles and woff2 fonts of the build', () => {
    expect(precacheList(['index.html', 'assets/b.js', 'assets/a.css', 'assets/f.woff', 'assets/f.woff2', 'icons/x.png', 'sw.js'])).toEqual([
      '/assets/a.css',
      '/assets/b.js',
      '/assets/f.woff2',
    ]);
  });

  it('is self-contained JavaScript that runs in a worker scope', async () => {
    const src = shellWorkerSource(config());
    const w = fakeScope(server());
    // Evaluated like the browser does: only `self` in scope.
    new Function('self', src)(w.scope);
    await w.lifecycle('install');
    expect([...w.stores.get('bw-shell-202612131200')!.keys()]).toEqual(['/index.html', '/assets/main-abc.js', '/assets/main-abc.css']);
  });
});

/** pdf.js is loaded when a PDF opens, never when the app is installed or first opened. */
describe('isOnDemandChunk', () => {
  it('a chunk holding pdf.js stays out of the precache; the app’s own chunks don’t', () => {
    expect(isOnDemandChunk({ type: 'chunk', moduleIds: ['/repo/node_modules/pdfjs-dist/legacy/build/pdf.mjs'] })).toBe(true);
    expect(isOnDemandChunk({ type: 'chunk', moduleIds: ['C:\\repo\\node_modules\\.pnpm\\pdfjs-dist@6.5.438\\node_modules\\pdfjs-dist\\legacy\\build\\pdf.mjs'] })).toBe(true);
    expect(isOnDemandChunk({ type: 'chunk', moduleIds: ['/repo/node_modules/.pnpm/opensheetmusicdisplay@3.0.0/node_modules/opensheetmusicdisplay/build/opensheetmusicdisplay.min.js'] })).toBe(true);
    expect(isOnDemandChunk({ type: 'chunk', moduleIds: ['/repo/src/main.tsx'] })).toBe(false);
    expect(isOnDemandChunk({ type: 'asset' })).toBe(false);
  });
});
