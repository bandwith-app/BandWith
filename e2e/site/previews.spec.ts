import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'fs';
import path from 'path';

/**
 * /community/ and /agencies/ show things that are not built yet. In a real browser, at a phone's width (390),
 * a tablet's (1024) and a desktop's (1440):
 * - every section and every mockup screen shows its label ("Opens next" / "Design preview"), big enough to read;
 * - the page never scrolls sideways and logs no error;
 * - on /it/ and /es/ everything the scripts write is in the page's language (window.__bwI18nMisses is empty
 *   after every control was used).
 * PREVIEW_SHOTS=<folder> also saves a screenshot of every section at each width.
 */
/** On Italian and Spanish pages the pictures of screens are still in English: their labels say so. */
const SCREENS_IN_ENGLISH = { it: 'schermate in inglese', es: 'pantallas en inglés' } as const;

const PREVIEWS = [
  { key: 'community', label: { en: 'Opens next', it: 'In apertura', es: 'Abre pronto' } },
  { key: 'agencies', label: { en: 'Design preview', it: 'Anteprima del design', es: 'Vista previa del diseño' } },
] as const;
const SHOTS = process.env.PREVIEW_SHOTS;

async function stubNetwork(page: Page) {
  await page.route(/google-analytics\.com\/(g|mp)\/collect/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/api/geo', (r) => r.fulfill({ contentType: 'application/json', body: '{"country":null}' }));
}

/** Console errors and uncaught exceptions of the page itself (not a blocked third party). */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const where = m.location().url;
    if (/googletagmanager|google-analytics|typekit|ERR_BLOCKED|net::ERR/.test(`${where} ${m.text()}`)) return;
    errors.push(`console: ${m.text()} (${where})`);
  });
  return errors;
}

async function open(page: Page, url: string) {
  await page.addInitScript(() => {
    try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ }
  });
  await stubNetwork(page);
  await page.goto(url);
  await expect(page.locator('#main h1')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const scrollThrough = async (page: Page, step = 450) => {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= h; y += step) { await page.evaluate((to) => window.scrollTo(0, to), y); await page.waitForTimeout(70); }
};

/** Sections whose label, or one of whose visible mockups' labels, cannot be read. */
const unlabelled = (page: Page, label: string, note = '') => page.evaluate(async ([label, note]) => {
  const bad: string[] = [];
  const seen = (el: Element) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.5;
  };
  // big enough, not cut by its own box, and inside `box` (the window for a section's label, the screen's holder for a mockup's:
  // a strip of screens scrolls sideways, and a screen waiting off to the right keeps its label with it)
  const readable = (el: Element, box = { left: 0, right: innerWidth }) => {
    const r = el.getBoundingClientRect();
    return seen(el) && parseFloat(getComputedStyle(el).fontSize) >= 12 && r.left >= box.left - 1 && r.right <= box.right + 1 && (el as HTMLElement).scrollWidth <= (el as HTMLElement).clientWidth + 2;
  };
  for (const s of document.querySelectorAll('#main > section')) {
    window.scrollTo(0, s.getBoundingClientRect().top + scrollY - 80);
    await new Promise((r) => setTimeout(r, 350));
    const labels = [...s.querySelectorAll('.pv, .soon')].filter((l) => (l.textContent ?? '').trim().startsWith(label));
    if (!labels.some((l) => readable(l))) bad.push(`#${s.id}: no readable "${label}" label`);
    for (const img of s.querySelectorAll('img')) {
      if (!seen(img)) continue;
      const holder = img.closest('.c-crop, .pv-w, figure') ?? img.closest('.c-ph, .c-win');
      const own = holder?.querySelector('.pv') ?? holder?.parentElement?.querySelector('.pv');
      if (holder && seen(holder) && !(own && (own.textContent ?? '').trim() === label && readable(own, (own.parentElement ?? holder).getBoundingClientRect()))) bad.push(`#${s.id}: ${img.getAttribute('src')} shows without a readable label`);
      // the pictures keep their English text: on Italian and Spanish pages the label says so, on English ones it adds nothing
      const after = own ? getComputedStyle(own, '::after').content.replace(/^"|"$/g, '') : '';
      if (holder && seen(holder) && (note ? !after.includes(note) : !/^(none|normal|)$/.test(after))) bad.push(`#${s.id}: ${img.getAttribute('src')} label ends with "${after}", expected ${note ? `"${note}"` : 'nothing'}`);
    }
  }
  return bad;
}, [label, note] as const);

for (const p of PREVIEWS) {
  for (const width of [390, 1024, 1440]) {
    test(`/${p.key}/ at ${width}: labels readable, no sideways scroll, no errors`, async ({ page }, info) => {
      test.skip((width === 390) !== (info.project.name === 'site-phone'), '390 on the phone, the wider ones on the desktop');
      test.setTimeout(120_000);
      if (width !== 390) await page.setViewportSize({ width, height: width === 1024 ? 768 : 900 });
      const errors = watchErrors(page);
      await open(page, `/${p.key}/`);
      await scrollThrough(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'sideways scroll').toBeLessThanOrEqual(1);
      expect(await unlabelled(page, p.label.en)).toEqual([]);
      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        const ids = await page.locator('#main > section').evaluateAll((l) => l.map((s) => s.id));
        for (const [i, id] of ids.entries()) {
          await page.evaluate((id) => { const s = document.getElementById(id)!; window.scrollTo(0, s.getBoundingClientRect().top + scrollY + (s.offsetHeight > innerHeight * 2 ? innerHeight * 0.6 : 0)); }, id);
          await page.waitForTimeout(900);
          await page.screenshot({ path: path.join(SHOTS, `${p.key}-${width}-${String(i + 1).padStart(2, '0')}-${id}.png`) });
        }
      }
      expect(errors).toEqual([]);
    });
  }

  for (const lang of ['it', 'es'] as const) {
    test(`/${lang}/${p.key}/ at 390: each picture's label says the screens are in English, and still fits`, async ({ page }, info) => {
      test.skip(info.project.name !== 'site-phone', 'the narrowest screen is the hard one for a longer label');
      test.setTimeout(120_000);
      const errors = watchErrors(page);
      await open(page, `/${lang}/${p.key}/`);
      await scrollThrough(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'sideways scroll').toBeLessThanOrEqual(1);
      expect(await unlabelled(page, p.label[lang], SCREENS_IN_ENGLISH[lang])).toEqual([]);
      // translated words are longer: no heading, line or button may run past its own box (the Spanish "encontrarlos" did)
      expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#main :is(h1, h2, h3, h4, p, li, dt, dd, button, label)')].filter((el) => {
        if (!el.offsetWidth || !(el.textContent ?? '').trim()) return false;
        const box = el.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(el); const t = r.getBoundingClientRect();
        return t.width > 0 && (t.right > box.right + 2 || t.left < box.left - 2);
      }).map((el) => `#${el.closest('section')?.id}: "${(el.textContent ?? '').trim().slice(0, 50)}"`)), 'text wider than its box').toEqual([]);
      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        await page.evaluate(() => {
          const shown = [...document.querySelectorAll('#main :is(.c-crop, .pv-w, figure) .pv')].find((l) => l.getBoundingClientRect().width > 0);
          shown?.scrollIntoView({ block: 'center' });
        });
        await page.waitForTimeout(900);
        await page.screenshot({ path: path.join(SHOTS, `${p.key}-${lang}-390-picture-label.png`) });
      }
      expect(errors).toEqual([]);
    });

    test(`/${lang}/${p.key}/: the label and every script-written text are in the page's language`, async ({ page }, info) => {
      test.skip(info.project.name !== 'site-desktop', 'one browser is enough for text');
      test.setTimeout(180_000);
      const errors = watchErrors(page);
      await open(page, `/${lang}/${p.key}/`);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await scrollThrough(page);
      expect(await unlabelled(page, p.label[lang], SCREENS_IN_ENGLISH[lang])).toEqual([]);
      // every control, twice: some appear only after a first press (the words of the sentence open a list)
      for (let pass = 0; pass < 2; pass++) {
        const all = page.locator('#main button');
        const n = await all.count();
        for (let i = 0; i < Math.min(n, 220); i++) {
          const el = all.nth(i);
          if (!(await el.isVisible().catch(() => false)) || (await el.isDisabled().catch(() => true))) continue;
          await el.click({ timeout: 1200, force: true }).catch(() => {});
          await page.waitForTimeout(90);
        }
      }
      if (p.key === 'agencies') {
        // the form: its errors, then its thanks (nothing is sent)
        await page.locator('#form').evaluate((f: HTMLFormElement) => f.requestSubmit()); // the page may still be gliding to the form: no click to miss
        await page.locator('#form [name="email"]').fill('not-an-email');
        await page.locator('#form [name="email"]').blur();
        await page.locator('#form [name="name"]').fill('Dana Reyes');
        await page.locator('#form [name="agency"]').fill('Harbor Talent');
        await page.locator('#form [name="email"]').fill('dana@example.com');
        await page.locator('#form [name="acts"]').first().evaluate((r: HTMLInputElement) => r.click());
        await page.locator('#form').evaluate((f: HTMLFormElement) => f.requestSubmit()); // the page may still be gliding to the form: no click to miss
        await expect(page.locator('#thanks')).toBeVisible();
        await expect(page.locator('#mailit')).toHaveAttribute('href', /^mailto:ciao@bandwith\.fun\?subject=.*Harbor/);
      } else {
        // "Where it opens": words and a link to the app as it is today. No field, no list to join.
        await expect(page.locator('#an form, #an input')).toHaveCount(0);
        await expect(page.locator('#an a.btn')).toHaveAttribute('href', `/${lang}/app/`);
        await page.locator('#yn').fill('Sam Carter');
      }
      await page.waitForTimeout(2500);
      const misses = await page.evaluate(() => [...((window as unknown as { __bwI18nMisses?: Set<string> }).__bwI18nMisses ?? [])]);
      expect(misses).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}

test('the footer leads to the two pages (12-26: no longer the menu or the home), and /community/#yours opens on that section', async ({ page }, info) => {
  test.skip(info.project.name !== 'site-desktop', 'one browser is enough for links');
  test.setTimeout(120_000);
  for (const lang of ['en', 'it', 'es'] as const) {
    const pre = lang === 'en' ? '' : `/${lang}`;
    await open(page, `${pre}/`);
    const hrefs = await page.locator('footer .ftn a[href]').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
    expect(hrefs, lang).toEqual([`${pre}/community/`, `${pre}/community/#yours`, `${pre}/agencies/`]);
    await expect(page.locator('#main a[href*="/community/"], #main a[href*="/agencies/"], #menu > a[href*="/community/"], #menu > a[href*="/agencies/"]')).toHaveCount(0);
  }
  await open(page, '/community/#yours');
  await expect.poll(() => page.locator('#yours').evaluate((s) => Math.round(s.getBoundingClientRect().top)), { timeout: 15_000 }).toBeLessThan(200);
  expect(await page.locator('#yours').evaluate((s) => s.getBoundingClientRect().bottom)).toBeGreaterThan(200);
});
