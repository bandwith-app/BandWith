// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build, type Plugin } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { shellFaults, shellWorkerPlugin } from './shell-worker-plugin';

/**
 * 2026-12-26, found before 2.0: the web app's worker listed a styles-only part
 * whose script Vite drops from the build. One 404 and the browser refuses the
 * worker: no app offline, for anyone. These are real (tiny) Vite builds.
 */
const dirs: string[] = [];
const app = (html = "<div id='root'></div>") => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'bw-shell-')));
  dirs.push(root);
  mkdirSync(path.join(root, 'src'));
  writeFileSync(path.join(root, 'index.html'), `<!doctype html><body>${html}<script type="module" src="/src/main.js"></script></body>`);
  // Styles imported by two parts of the app become a chunk of their own: its script is empty.
  writeFileSync(path.join(root, 'src/main.js'), "import('./a.js'); import('./b.js'); document.title = 'x';");
  writeFileSync(path.join(root, 'src/a.js'), "import './shared.css'; export const a = 'a';");
  writeFileSync(path.join(root, 'src/b.js'), "import './shared.css'; export const b = 'b';");
  writeFileSync(path.join(root, 'src/shared.css'), '.shared { color: red }');
  return root;
};
const run = (root: string, plugins: Plugin[]) => build({ root, configFile: false, logLevel: 'silent', plugins });
const listOf = (root: string) => {
  const sw = readFileSync(path.join(root, 'dist/sw.js'), 'utf8');
  return JSON.parse(/\)\(self, (.*)\);\n$/s.exec(sw)![1]) as { precache: string[]; onDemand: string[]; version: string };
};

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('the worker’s list of files', () => {
  it('names only files that are in the build, the styles-only part included', async () => {
    const root = app();
    await run(root, [shellWorkerPlugin('202612261200')]);
    const list = listOf(root);
    expect(list.precache.some((f) => /shared-.*\.css$/.test(f))).toBe(true);
    expect(list.precache.filter((f) => /shared-.*\.js$/.test(f))).toEqual([]);
    expect(shellFaults(path.join(root, 'dist'), list)).toEqual([]);
  });

  it('a list with a file that isn’t there stops the build', async () => {
    const root = app();
    // As it was: the list is made before Vite takes the empty script away.
    const early = { ...shellWorkerPlugin('202612261200'), enforce: undefined };
    await expect(run(root, [early])).rejects.toThrow(/shared-.*\.js is in the worker’s list but not in the build/);
  });

  it('an empty list stops the build', () => {
    const root = app();
    expect(shellFaults(root, { precache: [], onDemand: [] })).toEqual(['the worker’s list of files is empty']);
  });

  it('a page the 1.1.0 worker would keep without its files stops the build', async () => {
    await expect(run(app('<div id="root"></div>'), [shellWorkerPlugin('202612261200')])).rejects.toThrow(/the 1\.1\.0 worker would keep it/);
  });
});
