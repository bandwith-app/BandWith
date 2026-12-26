/**
 * The builds the E2E suites serve, written once for the Playwright configs and
 * for CI's "Build E2E apps" job.
 *
 * - app: the demo-mode web app (in-memory fake backend; `import.meta.env.DEV`
 *   must be true, hence NODE_ENV/--mode development) into e2e/.app.
 * - site: the product site (site/) into e2e/.site.
 * - prod: the web app as it is released, into e2e/.prod (prod.config.ts). Its
 *   server address doesn't exist, so a test never reaches the real one.
 *
 * Locally, `pnpm e2e` / `pnpm e2e:site` build first, as always. CI builds both
 * once (`pnpm e2e:build app site`), hands them to every shard as artifacts, and
 * the shards set E2E_PREBUILT=1 so the configs only serve what is there.
 * Commands run from the repository root.
 */
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_BUILD =
  'NODE_ENV=development VITE_DEMO_MODE=true vite build --mode development --outDir e2e/.app --emptyOutDir --logLevel warn';
export const SITE_BUILD = 'vite build --config site/vite.config.ts --outDir ../e2e/.site --emptyOutDir --logLevel warn';
export const PROD_BUILD =
  'VITE_SUPABASE_URL=https://e2e.invalid VITE_SUPABASE_WEB_URL=https://e2e.invalid VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e VITE_DEMO_MODE=false vite build --outDir e2e/.prod --emptyOutDir --logLevel warn';

/** CI downloaded the builds: serve them instead of building again. */
export const PREBUILT = process.env.E2E_PREBUILT === '1';

/** The webServer command: build (unless prebuilt), then serve. */
export function serveCommand(build: string, serve: string): string {
  return PREBUILT ? serve : `${build} && ${serve}`;
}

// `node e2e/build.ts app site` (pnpm e2e:build app site): run the builds.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const builds: Record<string, string> = { app: APP_BUILD, site: SITE_BUILD, prod: PROD_BUILD };
  const wanted = process.argv.slice(2);
  if (!wanted.length || wanted.some((w) => !(w in builds))) {
    console.error('usage: node e2e/build.ts app|site|prod [...]');
    process.exit(2);
  }
  for (const w of wanted) execSync(builds[w], { cwd: root, stdio: 'inherit' });
}
