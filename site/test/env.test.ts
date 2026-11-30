// @vitest-environment node
/**
 * The site's production build needs the public Supabase URL and the
 * publishable key: with them the pages read the beta's capacity, without them
 * the site says "Open beta" whatever the truth. tools/env.ts refuses a build
 * without them, and refuses a secret key outright.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { loadEnv } from 'vite';
import { publicEnvProblems } from '../tools/env';

const ROOT = path.resolve(__dirname, '../..');
const jwt = (role: string) => `e30.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;
const URL_OK = 'https://abcdefghijklmnop.supabase.co';

describe('public settings for the site build', () => {
  it('both missing, or either one, stops the build with the name of what is missing', () => {
    expect(publicEnvProblems({})).toEqual(['VITE_SUPABASE_URL is missing', 'VITE_SUPABASE_PUBLISHABLE_KEY is missing']);
    expect(publicEnvProblems({ VITE_SUPABASE_URL: URL_OK })).toEqual(['VITE_SUPABASE_PUBLISHABLE_KEY is missing']);
    expect(publicEnvProblems({ VITE_SUPABASE_URL: '  ', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' })).toEqual(['VITE_SUPABASE_URL is missing']);
  });

  it('a publishable key (or the old public "anon" key) passes', () => {
    expect(publicEnvProblems({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc123' })).toEqual([]);
    expect(publicEnvProblems({ VITE_SUPABASE_URL: `${URL_OK}/`, VITE_SUPABASE_PUBLISHABLE_KEY: jwt('anon') })).toEqual([]);
  });

  it('a secret key never gets into the bundle', () => {
    for (const key of ['sb_secret_abc123', jwt('service_role')]) {
      const problems = publicEnvProblems({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_PUBLISHABLE_KEY: key });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatch(/secret key/);
    }
    expect(publicEnvProblems({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_PUBLISHABLE_KEY: 'whatever' })[0]).toMatch(/not a publishable key/);
  });

  it('the address must be the project’s own https address', () => {
    expect(publicEnvProblems({ VITE_SUPABASE_URL: 'http://localhost:54321', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' })[0]).toMatch(/supabase\.co/);
  });

  it('this repository’s production settings pass: the live build reads the beta’s capacity', () => {
    // The same lookup vite.config.ts does for `vite build` (the tracked .env.production, or the host's variables).
    expect(publicEnvProblems(loadEnv('production', ROOT, 'VITE_SUPABASE_'))).toEqual([]);
  });

  it('the build and the deploy script both check', () => {
    const config = readFileSync(path.join(ROOT, 'site/vite.config.ts'), 'utf8');
    expect(config).toMatch(/plugins: \[publicEnv\(ENV_DIR\)/);
    expect(config).toMatch(/apply: 'build'/);
    const deploy = readFileSync(path.join(ROOT, 'scripts/deploy-site.sh'), 'utf8');
    expect(deploy).toMatch(/grep -rqF "\$SB_URL" site\/dist\/assets/);
    expect(deploy.indexOf('Not deploying')).toBeLessThan(deploy.indexOf('vercel@latest deploy'));
  });
});
