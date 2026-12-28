import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { duoInitScript, type DuoProfile } from './support/devices';
import { expectHealthy } from './support/health';
import { settle } from './support/settle';
import { slowMachine } from './support/slow';
import { pressItself, tabScreenUp, lastTabName } from './support/tabs';
import { stubNetwork, isCutStubbedRequest } from './support/network';
import { tr, type Locale } from './support/i18n';

export { expect };
export type { Locale };

/** The demo account (Leo M.), admin of the demo band "Velvet Static". */
export const DEMO_USER_ID = '10000001-0000-4000-8000-000000000001';
export const DB_KEY = 'bw-demo-db-v7';

/**
 * Every test runs at the same moment: Monday 16 Nov 2026, 10:00 in Milan.
 * The demo seed dates everything relative to "today" (a gig today at 21:00,
 * a rehearsal tomorrow…), so a fixed clock keeps screens identical whether
 * CI runs at noon or at midnight. Time still flows from there.
 */
export const FIXED_NOW = new Date('2026-11-16T10:00:00+01:00');

/** Init script: Date (and Date.now) shifted by `offset` ms; timers untouched. */
export function fakeDate(offset: number) {
  // Once per page: the context installs it on every page, so a second call
  // (a spec's own page script) must not shift the clock a second time.
  const g = globalThis as unknown as { __bwFakeDate?: boolean };
  if (g.__bwFakeDate) return;
  g.__bwFakeDate = true;
  const RealDate = Date;
  const now = () => RealDate.now() + offset;
  function FakeDate(this: unknown, ...args: unknown[]) {
    if (!new.target) return new RealDate(now()).toString();
    return args.length ? new (RealDate as unknown as new (...a: unknown[]) => Date)(...args) : new RealDate(now());
  }
  FakeDate.prototype = RealDate.prototype;
  FakeDate.now = now;
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  (globalThis as unknown as { Date: unknown }).Date = FakeDate;
}

/**
 * Closes the urgent pop-up for `page.addLocatorHandler`: presses its Dismiss
 * until the pop-up is gone.
 *
 * Short tries, because the pop-up may step aside on its own mid-click (a
 * sheet opened): then there is nothing left to close. But not one try: while
 * the pop-up slides in, its button is "not stable", and a runner that draws a
 * frame or two a second keeps it so for longer than a try lasts. One try
 * then gave up with the pop-up still open, and Playwright, which waits for
 * the pop-up to hide once the handler returns, spent the whole time of the
 * interrupted action waiting (CI 11-23, duo-laptop: "locator.click: Timeout
 * 10000ms exceeded" on the first Calendar tap, 30 s on the first look at Home).
 */
export async function closeUrgentPopup(dismiss: Locator) {
  for (;;) {
    // Pressed: it closes (Playwright waits for it to go).
    if (await dismiss.click({ timeout: 2_000 }).then(() => true, () => false)) return;
    // Not pressed: gone on its own (or the page is), or still on its way in.
    if (!(await dismiss.isVisible().catch(() => false))) return;
  }
}

/**
 * The guided tour's Close tour, pressed by the fixture. The card goes away while
 * another modal layer is up (GuidedTour pauses) and the urgent pop-up can come
 * up mid-click: a click that waits for the card would wait for a pop-up that the
 * other handler can't close while this one runs (merge queue flake, Dec 2026).
 * So: short tries, the pop-up closed first, and done once neither is on screen.
 */
export async function closeTourCard(close: Locator, dismiss: Locator) {
  for (let tries = 0; tries < 30; tries++) {
    if (await dismiss.isVisible().catch(() => false)) await closeUrgentPopup(dismiss);
    if (await close.click({ timeout: 1_000 }).then(() => true, () => false)) return;
    // Not pressed: gone under another layer (it comes back later and runs this
    // handler again), or the page is going; or still settling: try again.
    if (!(await close.isVisible().catch(() => false)) && !(await dismiss.isVisible().catch(() => false))) return;
  }
}

export type Role = 'admin' | 'member';
type DemoDB = Record<string, Record<string, unknown>[]>;

export interface App {
  page: Page;
  role: Role;
  locale: Locale;
  /** The visible text of `source` in the test's language. */
  t: (source: string, vars?: Record<string, string | number>) => string;
  /** Opens the app (fresh demo data for this test) and waits for Home. */
  open: (path?: string) => Promise<void>;
  /** Waits for the screen to settle, then runs the page-health check. */
  check: (where: string) => Promise<void>;
  /** Waits until layers stop moving. */
  settle: () => Promise<void>;
  /** A main tab: Home, Calendar, Create, Chat, Settings. */
  tab: (name: 'Home' | 'Calendar' | 'Create' | 'Chat' | 'Settings') => Promise<void>;
  /** Visible button (or link/tab) by its accessible name in the test's language. */
  button: (source: string, opts?: { exact?: boolean; vars?: Record<string, string | number> }) => Locator;
  /**
   * Makes the demo user (Leo M.) admin or member of the demo band and
   * reloads. Like a fresh install of that member's phone, the offline cache
   * from the previous session is cleared, unless `keepOfflineCache` is set
   * (the same device after an admin hands the band over).
   */
  setRole: (role: Role, opts?: { keepOfflineCache?: boolean }) => Promise<void>;
  /** Changes the demo database, then reloads so the app reads it. */
  editDb: (mutate: (db: DemoDB, ids: { me: string }) => void) => Promise<void>;
  /** Reads the demo database. */
  readDb: () => Promise<DemoDB>;
  /** JS errors seen so far (also checked by `check`). */
  errors: string[];
}

interface Options {
  role: Role;
  /** App language (bw-locale-v1). Not Playwright's `locale` (the browser's). */
  lang: Locale;
  profileId: string;
  duo: DuoProfile | null;
  /** Open the app before the test body (default true). */
  autoOpen: boolean;
  /** The moment the test lives at (default FIXED_NOW), as an ISO time with its zone: the turn of the year, for the money. */
  clock: string;
}

export const test = base.extend<Options & { app: App }>({
  role: ['admin', { option: true }],
  lang: ['en', { option: true }],
  profileId: ['default', { option: true }],
  duo: [null, { option: true }],
  autoOpen: [true, { option: true }],
  clock: [FIXED_NOW.toISOString(), { option: true }],

  app: async ({ page, browserName, role, lang: locale, duo, autoOpen, clock }, use, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => {
      const msg = e.message.split('\n')[0];
      // WebKit reports a stubbed outside request that a reload or navigation
      // cuts short as "… due to access control checks", although the app
      // catches the failed fetch. Only for the hosts stubNetwork answers.
      if (isCutStubbedRequest(msg)) return;
      errors.push(`pageerror: ${msg}`);
    });

    await stubNetwork(page.context());
    await slowMachine(page.context(), browserName);
    // Only Date moves to FIXED_NOW. Playwright's clock.install also fakes
    // performance.now and timers; after a page reload its performance.now
    // runs ahead of the browser's animation timeline by the time spent before
    // the reload, so exit animations (closing the urgent pop-up, sheets)
    // stall for that long. The offset is fixed per test, so time keeps
    // flowing across reloads without jumping back.
    // On the context, not the page: a second page of the same device (a tab
    // opened again after the system closed the app) must live at the same
    // moment, or data saved "on 16 Nov" reads as a month old once the real
    // date passes 16 Dec (onboarding resume keeps a draft 30 days).
    await page.context().addInitScript(fakeDate, new Date(clock).getTime() - Date.now());

    // Signed in to the demo, first-run tours already seen, language chosen.
    // Only on a fresh context: a reload keeps what the test changed.
    await page.addInitScript(
      ({ locale }) => {
        try {
          if (!localStorage.getItem('bw-e2e')) {
            localStorage.setItem('bw-e2e', '1');
            localStorage.setItem('bw-demo-session', '1');
            localStorage.setItem('bw-role-tour-seen:admin', '1');
            localStorage.setItem('bw-role-tour-seen:member', '1');
            localStorage.setItem('bw-role-tour-seen:solo', '1');
            localStorage.setItem('bw-locale-v1', locale);
          }
        } catch {
          /* storage blocked */
        }
        const errs: string[] = [];
        (window as unknown as { __e2eErrors: string[] }).__e2eErrors = errs;
        // "ResizeObserver loop …" names nothing: keep the last observers that ran, to say who resized.
        const seen: string[] = [];
        // What each of them was last told: at the error, the ones that are another size now are who did it.
        const told = new Map<Element, { w: number; h: number }>();
        const changedSince = () =>
          [...told]
            .filter(([el]) => el.isConnected)
            .map(([el, was]) => {
              const cs = getComputedStyle(el);
              const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
              const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
              return cs.display !== 'inline' && (Math.abs(w - was.w) > 1 || Math.abs(h - was.h) > 1)
                ? `${el.tagName}.${String(el.getAttribute('class')).slice(0, 60)} ${Math.round(was.w)}x${Math.round(was.h)} > ${Math.round(w)}x${Math.round(h)}`
                : '';
            })
            .filter(Boolean)
            .slice(0, 8);
        const Native = window.ResizeObserver;
        if (Native) {
          window.ResizeObserver = class extends Native {
            constructor(cb: ResizeObserverCallback) {
              super((entries, o) => {
                seen.push(
                  entries
                    .map((x) => `${x.target.tagName}.${String(x.target.getAttribute('class')).slice(0, 60)} ${Math.round(x.contentRect.width)}x${Math.round(x.contentRect.height)}`)
                    .join(', '),
                );
                if (seen.length > 6) seen.shift();
                for (const x of entries) told.set(x.target, { w: x.contentRect.width, h: x.contentRect.height });
                cb(entries, o);
              });
            }
          };
        }
        window.addEventListener('error', (e) =>
          errs.push(`error: ${e.message}${e.message.includes('ResizeObserver loop') ? ` [last observed: ${seen.join(' | ')}] [another size since: ${changedSince().join(' | ')}]` : ''}`),
        );
        window.addEventListener('unhandledrejection', (e) =>
          errs.push(`unhandled rejection: ${String((e.reason && e.reason.message) || e.reason)}`),
        );
      },
      { locale },
    );
    if (duo) await page.addInitScript(duoInitScript, { regions: duo.regions, safeBottom: duo.safeBottom });

    const t = (source: string, vars?: Record<string, string | number>) => tr(locale, source, vars);

    // The urgent pop-up (an unanswered gig invitation) shows up on its own a
    // moment after launch, over whatever the test is doing: close it whenever
    // it is in the way, like the testers did.
    await page.addLocatorHandler(page.getByRole('button', { name: t('Dismiss alert'), exact: true }), closeUrgentPopup);
    await page.addLocatorHandler(page.getByRole('button', { name: t('Close tour'), exact: true }), (b) =>
      closeTourCard(b, page.getByRole('button', { name: t('Dismiss alert'), exact: true })),
    );

    const readDb = () =>
      page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}') as DemoDB, DB_KEY);

    const waitForHome = async () => {
      await expect(page.getByRole('button', { name: t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
    };

    const app: App = {
      page,
      role,
      locale,
      t,
      errors,
      settle: () => settle(page),
      open: async (path = '/') => {
        await page.goto(path);
        await waitForHome();
        if (role === 'member') await app.setRole('member');
        await settle(page);
      },
      setRole: async (next, opts = {}) => {
        await page.evaluate(
          ({ k, id, next, clear }) => {
            const d = JSON.parse(localStorage.getItem(k) || '{}');
            for (const m of d.band_members || []) if (m.user_id === id) m.role = next;
            localStorage.setItem(k, JSON.stringify(d));
            // The page about to go still has the old data in memory: a choice it sends while it is
            // hidden (My setup) must not write that over this one.
            const write = Storage.prototype.setItem;
            Storage.prototype.setItem = function (key, value) { if (key !== k) write.call(this, key, value); };
            if (clear) {
              // src/lib/offline/storage.ts: IndexedDB with a localStorage fallback.
              for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
              indexedDB.deleteDatabase('bandwith_offline_db');
            }
          },
          { k: DB_KEY, id: DEMO_USER_ID, next, clear: !opts.keepOfflineCache },
        );
        await page.reload();
        await waitForHome();
        await settle(page);
      },
      check: async (where) => {
        await settle(page);
        const h = { foldBand: duo?.foldBand ?? null };
        await expectHealthy(page, where, h);
        expect(errors, `uncaught JS errors by "${where}"`).toEqual([]);
      },
      tab: async (name) => {
        // A tab with a count badge says it in its name ("Chat, 2 unread").
        const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const withCount = esc(t('{name}, {count} unread', { name: t(name), count: '__N__' })).replace('__N__', '\\d+\\+?');
        // The last tab is the band's page: "Band" with a band, "Settings" without.
        const label = name === 'Settings' ? lastTabName(t) : new RegExp(`^(${esc(t(name))}|${withCount})$`);
        await pressItself(page.getByRole('button', { name: label }).first());
        // The tab's own screen, not the one that is still leaving (support/tabs.ts).
        await tabScreenUp(page, t, name);
        await settle(page);
      },
      button: (source, opts = {}) => {
        const name = t(source, opts.vars);
        const exact = opts.exact ?? false;
        return page
          .getByRole('button', { name, exact })
          .or(page.getByRole('link', { name, exact }))
          .or(page.getByRole('tab', { name, exact }))
          .filter({ visible: true });
      },
      editDb: async (mutate) => {
        const db = await readDb();
        mutate(db, { me: DEMO_USER_ID });
        await page.evaluate(
          ({ k, v }) => {
            localStorage.setItem(k, v);
            // As in setRole: the page about to go writes nothing over it.
            const write = Storage.prototype.setItem;
            Storage.prototype.setItem = function (key, value) { if (key !== k) write.call(this, key, value); };
          },
          { k: DB_KEY, v: JSON.stringify(db) },
        );
        await page.reload();
        await waitForHome();
        await settle(page);
      },
      readDb,
    };

    if (autoOpen) await app.open();
    await use(app);

    // Every test ends on a healthy screen with no JS errors.
    if (testInfo.status === testInfo.expectedStatus && !page.isClosed()) {
      await app.check('end of test');
    }
  },
});
