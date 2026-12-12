import { expect, test, type Page } from '@playwright/test';
import { appendFileSync } from 'fs';

/**
 * What the scripts write on /it/ and /es/ (demos, the home's scenes and
 * pickers, the feature pages' controls) is in the page's language too. The page's
 * translator collects every unit its dictionary lacks in
 * window.__bwI18nMisses; after using every control of the page it must be
 * empty. The built HTML itself is checked by site/test/i18n.test.ts.
 */

const PAGES = [
  '', 'app/', 'get/', 'pricing/', 'features/calendar-gigs/', 'features/quotes-contracts/', 'features/money/', 'features/rehearsals-polls/',
  'features/chat/', 'features/songs/', 'features/stage/', 'features/stage-plot-rider/', 'features/people/',
  'features/privacy/', 'features/devices/', 'faq/', 'community/', 'agencies/',
];

/**
 * Pages with a known site bug (untranslated runtime units), as `${lang}/${page}` → note: marked fixme until fixed.
 * BW_I18N_ALL=1 runs them anyway. Empty: every page must pass.
 */
const KNOWN_MISSES: Record<string, string> = {};

async function stubNetwork(page: Page) {
  // No WebGL: the 3D pads are decoration only (every word is in the page) and, drawn without a GPU, they make
  // each frame of the home take seconds. The page runs as it does where 3D is off (look3d/main.ts: "3D off").
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
      return /webgl/i.test(id) ? null : (get as (...a: unknown[]) => unknown).call(this, id, ...rest);
    } as typeof get;
  });
  await page.route(/google-analytics\.com\/(g|mp)\/collect/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/api/geo', (r) => r.fulfill({ contentType: 'application/json', body: '{"country":null}' }));
}

async function misses(page: Page) {
  const [list, hits] = await page.evaluate(() => {
    const w = window as unknown as { __bwI18nMisses?: Set<string>; __bwI18nHits?: Set<string> };
    return [[...(w.__bwI18nMisses ?? [])], [...(w.__bwI18nHits ?? [])]];
  });
  // BW_I18N_DUMP=file: what's missing (for translators) and what was used (one JSON line per page).
  if (process.env.BW_I18N_DUMP) appendFileSync(process.env.BW_I18N_DUMP, JSON.stringify({ url: page.url(), list, hits }) + '\n');
  return list;
}

/** Presses every button, tab and radio in `scope` (twice: some appear only after a first press). */
async function useControls(page: Page, scope: string) {
  for (let pass = 0; pass < 2; pass++) {
    const n = await page.locator(`${scope} button, ${scope} [role="tab"], ${scope} [role="radio"]`).count();
    for (let i = 0; i < Math.min(n, 80); i++) {
      const el = page.locator(`${scope} button, ${scope} [role="tab"], ${scope} [role="radio"]`).nth(i);
      if (!(await el.isVisible().catch(() => false)) || (await el.isDisabled().catch(() => true))) continue;
      await el.click({ timeout: 1500, force: true }).catch(() => {});
      await page.waitForTimeout(120);
    }
  }
}

test.describe.configure({ mode: 'parallel' });

for (const lang of ['it', 'es'] as const) {
  for (const p of PAGES) {
    test(`/${lang}/${p}: every script-written text is translated`, async ({ page }, info) => {
      test.skip(info.project.name !== 'site-desktop', 'one browser is enough for text');
      if (!process.env.BW_I18N_ALL) test.fixme(`${lang}/${p}` in KNOWN_MISSES, `site bug: ${KNOWN_MISSES[`${lang}/${p}`]}`);
      test.setTimeout(p === '' ? 180_000 : 120_000); // the home is 25k px tall
      await stubNetwork(page);
      // Stay on the page: a control that opens another page (the Academy) would take the misses with it.
      // A navigation answered 204 No Content leaves the browser where it is.
      let loaded = false;
      await page.route('**/*', (r) => (loaded && r.request().isNavigationRequest() && r.request().frame() === page.mainFrame() ? r.fulfill({ status: 204, body: '' }) : r.fallback()));
      await page.goto(`/${lang}/${p}`);
      loaded = true;
      const url = page.url();
      await expect(page.locator('html')).toHaveAttribute('data-lang-checked', /.+/);
      // The home's hero sentence changes by itself every 4.6 s while the visitor stays on top: watch it go round.
      if (p === '') await page.waitForTimeout(15_000);
      // Then the controls of the first screen (the home's sentence picker hides once scrolled past),
      // then scroll through, so scroll-driven scenes write their text.
      await useControls(page, 'main');
      await page.evaluate(() => window.scrollTo(0, 0));
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < h; y += 800) { await page.evaluate((top) => window.scrollTo(0, top), y); await page.waitForTimeout(60); }
      // Every control of the page: the home's sentence picker and tabs, the feature demos, the roles, the flows.
      await useControls(page, 'main');
      await page.waitForTimeout(600);
      expect(page.url()).toBe(url);
      expect(await misses(page)).toEqual([]);
    });
  }
}
