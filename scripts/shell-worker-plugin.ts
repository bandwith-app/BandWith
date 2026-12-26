import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { isOnDemandChunk, precacheList, shellWorkerSource } from '../src/sw/shellWorker';

/**
 * What the 1.1.0 web app's worker looks for before it keeps a page. It kept the
 * new release's page the moment it saw it, without that page's files: when the
 * signal went before the new worker was ready, every opening offline ended in
 * "Something went wrong". Our page writes the same element with the other
 * quotes, so that worker goes on opening its own app, whole, until ours is
 * ready. Phones and tablets keep a worker for months: leave it as it is.
 */
export const MARK_OF_1_1_0 = 'id="root"';

/** What would leave people without the app offline, in a finished build. Empty: nothing. */
export function shellFaults(dir: string, list: { precache: string[]; onDemand: string[] }): string[] {
  const faults: string[] = [];
  if (!list.precache.length) faults.push('the worker’s list of files is empty');
  // One missing file (404) and the browser refuses the whole worker.
  for (const f of ['/index.html', ...list.precache, ...list.onDemand]) {
    if (!existsSync(path.join(dir, f))) faults.push(`${f} is in the worker’s list but not in the build`);
  }
  const page = path.join(dir, 'index.html');
  if (existsSync(page) && readFileSync(page, 'utf8').includes(MARK_OF_1_1_0)) {
    faults.push(`index.html says ${MARK_OF_1_1_0}: the 1.1.0 worker would keep it without its files (write id='root')`);
  }
  return faults;
}

/**
 * The web app shell's service worker (src/sw/shellWorker.ts, Codex review
 * 12-13 B6), emitted as /sw.js with this build's files. VITE_SHELL_WORKER=off
 * emits the kill-switch worker (unregisters itself, deletes its caches).
 *
 * enforce 'post': Vite takes away the empty scripts of styles-only parts while
 * it writes the bundle. Before it, the list named one of them (accidentals,
 * found 2026-12-26 before 2.0): a 404, and no worker was ever installed.
 */
export function shellWorkerPlugin(webBuild: string): Plugin {
  let list: { precache: string[]; onDemand: string[] } = { precache: [], onDemand: [] };
  return {
    name: 'bw-shell-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      list = {
        precache: precacheList(Object.keys(bundle).filter((f) => !isOnDemandChunk(bundle[f]))),
        onDemand: precacheList(Object.keys(bundle).filter((f) => isOnDemandChunk(bundle[f]))),
      };
      // The build minute plus the file list: two builds in one minute get their own cache.
      const version = `${webBuild}-${createHash('sha256').update(list.precache.join('\n')).digest('hex').slice(0, 8)}`;
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: shellWorkerSource({ version, ...list, off: process.env.VITE_SHELL_WORKER === 'off' }),
      });
    },
    // On disk, as it will be served: a fault stops the build, here and in CI.
    writeBundle(options) {
      const faults = shellFaults(options.dir ?? 'dist', list);
      if (faults.length) this.error(`The web app would not open offline:\n- ${faults.join('\n- ')}`);
    },
  };
}

/**
 * `vite preview` answers a file that isn't there with the app's page, and 200;
 * the real server says 404. With that the worker installed in every test while
 * its list named a file that did not exist. For /assets/ ours says 404 too.
 */
export function missingAssetsPlugin(): Plugin {
  return {
    name: 'bw-missing-assets',
    configurePreviewServer(server) {
      const { root, build } = server.config;
      server.middlewares.use('/assets', (req, res, next) => {
        const file = decodeURIComponent((req.url ?? '').split('?')[0]);
        if (existsSync(path.join(path.resolve(root, build.outDir), 'assets', file))) return next();
        res.statusCode = 404;
        res.end('Not found');
      });
    },
  };
}
