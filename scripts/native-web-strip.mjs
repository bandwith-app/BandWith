#!/usr/bin/env node
/**
 * Keeps the web-only files out of the native apps.
 *
 * The web build (`build:web`) adds the Academy's static pages for search
 * engines and AI assistants (/academy/<lang>/…, academy/sitemap.xml and
 * llms*.txt, robots.txt, llms.txt: academy/seo). The apps open the
 * interactive guide offline and don't need them (~21 MB of HTML).
 *
 * Runs as the `capacitor:copy:after` hook, so every `cap copy` / `cap sync`
 * (iOS, Android, any script) strips them from the platform's copy of dist,
 * even when the web build ran first in the same checkout. The store badges
 * (badges/) go too: only the web banner shows them.
 * Tests: scripts/native-web.test.ts.
 */
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'];
const FILES = ['robots.txt', 'llms.txt', 'academy/sitemap.xml', 'academy/llms.txt', 'academy/llms-full.txt', 'badges', '.well-known'];

/** The folder `cap copy` fills for a platform, or null (web, unknown). */
export function nativePublicDir(root, platform) {
  if (platform === 'ios') return path.join(root, 'ios/App/App/public');
  if (platform === 'android') return path.join(root, 'android/app/src/main/assets/public');
  return null;
}

/** Removes the web-only files from a copy of dist; returns what it removed (relative paths). */
export function stripWebOnly(publicDir) {
  const removed = [];
  const academy = path.join(publicDir, 'academy');
  const targets = [
    ...FILES,
    ...(existsSync(academy) ? readdirSync(academy).filter((d) => LANGS.includes(d)).map((d) => `academy/${d}`) : []),
  ];
  for (const rel of targets) {
    const abs = path.join(publicDir, rel);
    if (!existsSync(abs)) continue;
    rmSync(abs, { recursive: true, force: true });
    removed.push(rel);
  }
  return removed;
}

/**
 * Whether this copy of dist carries the store's RevenueCat public key
 * (appl_… on iOS, goog_… on Android). Without it the app buys nothing in the
 * store: TestFlight 202612071330 (12-07) went out that way and its Plan
 * screen had no buy button. The key comes from the local .env.production or
 * the build's environment, never the repository.
 */
export function hasStoreKey(publicDir, platform) {
  const prefix = platform === 'ios' ? 'appl_' : platform === 'android' ? 'goog_' : null;
  const assets = path.join(publicDir, 'assets');
  if (!prefix || !existsSync(assets)) return false;
  const re = new RegExp(`["'\`]${prefix}[A-Za-z0-9]{16,}["'\`]`);
  return readdirSync(assets)
    .filter((f) => f.endsWith('.js'))
    .some((f) => re.test(readFileSync(path.join(assets, f), 'utf8')));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.env.CAPACITOR_ROOT_DIR || process.cwd();
  const platform = process.env.CAPACITOR_PLATFORM_NAME;
  const dir = nativePublicDir(root, platform);
  if (dir && existsSync(dir)) {
    const removed = stripWebOnly(dir);
    if (removed.length) console.log(`[native-web-strip] ${platform}: removed the web-only ${removed.join(', ')}`);
    if (!hasStoreKey(dir, platform)) {
      const v = platform === 'ios' ? 'VITE_REVENUECAT_IOS_KEY' : 'VITE_REVENUECAT_ANDROID_KEY';
      console.warn(`\n[native-web-strip] WARNING ${platform}: no ${v} in this build. The store purchase is OFF: no buy button in the app. Fine for a sim or demo build; set it before any TestFlight / release build.\n`);
    }
  }
}
