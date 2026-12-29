// @vitest-environment node
/**
 * The try-out status line (src/lib/trackStatus.ts) is only in a build made with VITE_TRACK_STATUS=1: Live is built
 * here as the app builds it (vite.config.ts's own switch), without the switch and with it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { build } from 'vite';
import { readFileSync } from 'fs';
import path from 'path';
import config from '../vite.config';

const root = path.resolve(__dirname, '..');
/** What only the line brings: its test id, its words, the names of what feeds it. */
const MARKS = /bw-track-status|no start yet|noteStart|noteMeasured|noteKnown|setTrackClock|declaredDelayMs|statusLines/;
const ENTRIES = ['src/app/components/dashboard/StageMode.tsx', 'src/app/components/event/useStageRegia.ts'];

async function liveBuilt(): Promise<string> {
  const define = config({ mode: 'production', command: 'build' }).define!;
  const out = await build({
    configFile: false,
    root,
    logLevel: 'silent',
    define,
    resolve: { alias: { '@': path.join(root, 'src'), 'lucide-react': path.join(root, 'src/app/components/icons') } },
    esbuild: { jsx: 'automatic' },
    build: {
      write: false,
      minify: false,
      rollupOptions: {
        input: ENTRIES.map((e) => path.join(root, e)),
        preserveEntrySignatures: 'strict',
        // The app's own code only.
        external: (id) => !/^(\.|\/|@\/|\0)/.test(id) && id !== 'lucide-react',
      },
    },
  });
  return [out].flat().flatMap((o) => ('output' in o ? o.output : [])).map((c) => (c.type === 'chunk' ? c.code : '')).join('\n');
}

afterEach(() => vi.unstubAllEnvs());

describe('the try-out status line', () => {
  it('a normal build has none of it', async () => {
    vi.stubEnv('VITE_TRACK_STATUS', '');
    const code = await liveBuilt();
    expect(code).toContain('Start the beat light');
    expect(code.match(MARKS)?.[0]).toBeUndefined();
  }, 240_000);

  it('a build made with VITE_TRACK_STATUS=1 has it', async () => {
    vi.stubEnv('VITE_TRACK_STATUS', '1');
    const code = await liveBuilt();
    for (const mark of MARKS.source.split('|')) expect(code, mark).toContain(mark);
  }, 240_000);

  it('the Play bundle for everybody drops the switch', () => {
    expect(readFileSync(path.join(root, 'scripts/release-play.sh'), 'utf8')).toContain('[ -n "$TEST" ] || unset VITE_TRACK_STATUS');
  });
});
