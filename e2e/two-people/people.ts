import { mkdirSync, appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { expect, webkit, chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { App } from '../fixtures';
import { closeUrgentPopup } from '../fixtures';
import { settle } from '../support/settle';
import { lastTabName, pressItself, tabScreenUp, type TabName } from '../support/tabs';
import { stubNetwork } from '../support/network';
import { tr, type Locale } from '../support/i18n';

export const OUT = new URL('../.two-results/', import.meta.url).pathname;
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
export const BAND = 'The Test Pair';
export const BAND_ID = 'b0000000-0000-4000-8000-000000000001';

/** The server, asked directly (local test database only). */
export function sql<T = Record<string, unknown>>(query: string): T[] {
  const out = execFileSync('psql', [DB, '-X', '-A', '-t', '-c', `SELECT coalesce(json_agg(x), '[]') FROM (${query}) x`], { encoding: 'utf8' });
  return JSON.parse(out.trim() || '[]') as T[];
}

/** Changes made on the server as one person, like the app would. */
export function asPerson(email: string, statements: string) {
  const id = sql<{ id: string }>(`select id from profiles where email = '${email}'`)[0].id;
  execFileSync('psql', [DB, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-c', `BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${id}","role":"authenticated"}', true);\n${statements}\nCOMMIT;`], { stdio: ['ignore', 'ignore', 'pipe'] });
}
export const asToni = (statements: string) => asPerson('toni@two.test', statements);

/** One person: an account signed in on its own phone. */
export interface Person extends App {
  who: string;
  context: BrowserContext;
  offline: (on: boolean) => Promise<void>;
  /** Closes the app completely and opens it again. */
  reopen: () => Promise<void>;
  shot: (name: string) => Promise<void>;
}

const say = (line: string) => {
  mkdirSync(OUT, { recursive: true });
  appendFileSync(`${OUT}/diary.md`, `${line}\n`);
  console.log(line);
};

let n = 0;
export const person = (who: string, email: string, o: Phone = {}) => phone(who, o, email);
/** Someone with no account yet, on a link. */
export const visitor = (who: string, url: string, o: Phone = {}) => phone(who, o, null, url);
interface Phone { engine?: 'webkit' | 'chromium'; tz?: string; size?: [number, number]; lang?: Locale }
async function phone(who: string, o: Phone, email: string | null, url = '/'): Promise<{ p: Person; close: () => Promise<void> }> {
  const engine = o.engine ?? 'chromium';
  const browser: Browser = await (engine === 'webkit' ? webkit : chromium).launch();
  const [width, height] = o.size ?? [390, 844];
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    locale: 'en-US',
    timezoneId: o.tz ?? 'America/New_York',
    baseURL: 'http://127.0.0.1:4329',
  });
  await stubNetwork(context);
  const lang = o.lang ?? 'en';
  await context.addInitScript((locale) => {
    if (localStorage.getItem('bw-two')) return;
    localStorage.setItem('bw-two', '1');
    localStorage.setItem('bw-locale-v1', locale);
    for (const r of ['admin', 'member', 'solo']) localStorage.setItem(`bw-role-tour-seen:${r}`, '1');
    localStorage.setItem('bw:shell-worker', 'on');
  }, lang);
  const t = (source: string, vars?: Record<string, string | number>) => tr(lang, source, vars);
  const p = { who, context, role: 'admin', locale: lang, t, errors: [] as string[] } as unknown as Person;
  const dress = async (page: Page) => {
    page.on('pageerror', (e) => {
      p.errors.push(e.message);
      say(`  - ${who}: page error: ${e.message.split('\n')[0]}`);
    });
    page.on('response', (r) => {
      if (r.status() < 400 || !r.url().includes(':54321')) return;
      const line = `  - ${who}: ${r.status()} ${r.request().method()} ${r.url().replace(/^.*:54321/, '').slice(0, 150)}`;
      // With the server's own words, so a failure can be read (local test server only).
      r.text().then((body) => say(`${line} ${body.slice(0, 200)}`), () => say(line));
    });
    // Several pop-ups can follow one another: don't wait for the button to be gone, press the next one too.
    await page.addLocatorHandler(page.getByRole('button', { name: t('Dismiss alert'), exact: true }), closeUrgentPopup, { noWaitAfter: true });
    await page.addLocatorHandler(page.getByRole('button', { name: t('Close tour'), exact: true }), (b) => b.click());
    p.page = page;
  };
  Object.assign(p, {
    settle: () => settle(p.page),
    check: async () => {},
    button: (source: string, opts: { exact?: boolean; vars?: Record<string, string | number> } = {}) =>
      p.page.getByRole('button', { name: t(source, opts.vars), exact: opts.exact ?? false }).filter({ visible: true }),
    tab: async (name: TabName) => {
      // The last tab says "Band" to whoever has one.
      await pressItself(p.page.getByRole('button', name === 'Settings' ? { name: lastTabName(t) } : { name: t(name), exact: true }).filter({ visible: true }).first());
      await tabScreenUp(p.page, t, name);
      await settle(p.page);
    },
    offline: async (on: boolean) => {
      await context.setOffline(on);
      await p.page.waitForTimeout(500);
    },
    reopen: async () => {
      await p.page.close();
      await dress(await context.newPage());
      await p.page.goto('/');
      await expect(p.page.getByRole('button', { name: t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
      await settle(p.page);
    },
    shot: async (name: string) => {
      const base = `${OUT}/${String(++n).padStart(3, '0')}-${who}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
      await p.page.screenshot({ path: `${base}.png` }).catch(() => {});
      writeFileSync(`${base}.txt`, await p.page.locator('body').ariaSnapshot().catch((e) => String(e)));
    },
  });
  await dress(await context.newPage());
  await p.page.goto(url);
  if (email) await signIn(p, email);
  return { p, close: () => browser.close() };
}

/** From the signed-out app: in, with an account of this server. */
export async function signIn(p: Person, email: string) {
  await p.page.getByRole('button', { name: p.t('Sign in'), exact: true }).first().click();
  await p.page.getByLabel(p.t('Email'), { exact: true }).first().fill(email);
  await p.page.locator('input[type="password"]').first().fill('two-people-local');
  await p.page.getByRole('button', { name: p.t('Sign in'), exact: true }).last().click();
  await expect(p.page.getByRole('button', { name: p.t('Home'), exact: true }).first()).toBeVisible({ timeout: 40_000 }).catch(async (e) => {
    await p.shot('sign-in-failed');
    throw e;
  });
  await settle(p.page);
}

/** Steps of the script: each is tried, photographed on both phones and written down; a failure does not stop the others. */
export function diary(all: () => Person[]) {
  const failed: string[] = [];
  return {
    failed,
    step: async (name: string, run: () => Promise<void>) => {
      const from = Date.now();
      try {
        await run();
        say(`- ok ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
      } catch (e) {
        failed.push(name);
        say(`- **FAILED ${name}**: ${String((e as Error).message).replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 12).join(' / ').slice(0, 900)}`);
      }
      for (const p of all()) await p.shot(name);
    },
    note: say,
  };
}

/** Waits until the server says so. */
export const onServer = (what: string, read: () => unknown, want: unknown, timeout = 40_000) => expect.poll(read, { message: what, timeout }).toEqual(want);
export const scoreFile = () => readFileSync(new URL('../assets/scores/night-ferry.musicxml', import.meta.url));

/** Every notice written, for reading. */
export function notices() {
  say('\n## Notices written\n');
  for (const r of sql<Record<string, string>>(`select p.full_name who, n.type, n.title, n.body from notifications n join profiles p on p.id = n.user_id order by n.created_at, n.id`)) say(`- ${r.who} | ${r.type} | ${r.title} | ${r.body}`);
}
