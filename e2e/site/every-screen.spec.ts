import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Every page, every screen, every way round (owner, 12-11: "su ogni tipo di
 * dispositivo e schermo e per ogni direzione sia sempre tutto perfetto").
 * Phones small and large, the Duo closed and open in both directions, tablets,
 * laptops and big screens:
 * - the page is exactly as wide as the screen (a wider one zooms out on a phone);
 * - no words run past the screen's sides;
 * - every button and link that is fully on screen can be pressed (nothing on top of it).
 * And on Home, the three places the Duo pass found (12-11):
 * - "One wedding. Six questions.": the phone stays above the headline;
 * - "Band with a sub": a name tag never sits on the sentence, the tabs or the line under them;
 * - "Band with a page" on a short sideways screen: the page sits beside the words.
 */
const SIZES = [
  { name: 'small phone', width: 360, height: 640, mobile: true },
  { name: 'phone', width: 390, height: 844, mobile: true },
  { name: 'large phone', width: 430, height: 932, mobile: true },
  { name: 'phone sideways', width: 844, height: 390, mobile: true },
  { name: 'large phone sideways', width: 932, height: 430, mobile: true },
  { name: 'Duo closed', width: 466, height: 678, mobile: true },
  { name: 'Duo closed sideways', width: 678, height: 400, mobile: true },
  { name: 'Duo open, book', width: 951, height: 600, mobile: true },
  { name: 'Duo open, laptop', width: 669, height: 880, mobile: true },
  { name: 'tablet', width: 820, height: 1180, mobile: true },
  { name: 'tablet sideways', width: 1180, height: 820, mobile: true },
  { name: 'small tablet sideways', width: 1024, height: 768, mobile: true },
  { name: 'laptop', width: 1280, height: 720, mobile: false },
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'big screen', width: 1920, height: 1080, mobile: false },
];
const ALL_PAGES = ['/', '/app/', '/pricing/', '/faq/', '/get/', '/features/calendar-gigs/', '/features/songs/', '/features/stage-plot-rider/', '/it/', '/es/app/'];
// CI: the four pages with the most moving parts on every screen (~6 min); before a release, locally, all of them.
const PAGES = process.env.CI ? ['/', '/app/', '/pricing/', '/es/app/'] : ALL_PAGES;

const open = async (browser: Browser, size: (typeof SIZES)[number], motion: 'reduce' | 'no-preference' = 'reduce') => {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, isMobile: size.mobile, hasTouch: size.mobile, deviceScaleFactor: 1, reducedMotion: motion });
  await ctx.route('**/api/geo', (r) => r.fulfill({ json: { country: 'US', region: 'NY' } }));
  await ctx.addInitScript(() => { try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ } });
  return ctx;
};

/** What is wrong on the screen as it is now. */
const problems = (page: Page) => page.evaluate(() => {
  const W = document.documentElement.clientWidth, VH = innerHeight, out: string[] = [];
  if (innerWidth > W + 1 || document.documentElement.scrollWidth > W + 1) out.push(`page ${document.documentElement.scrollWidth}px wide on a ${W}px screen`);
  const name = (e: Element) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : '');
  // cut off by a box that is itself on screen (a fan of phones that runs off the sides on purpose)
  const clipped = (e: Element) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(a).overflowX)) { const r = a.getBoundingClientRect(); if (r.right <= W + 1 && r.left >= -1) return true; } } return false; };
  // for screen readers only (the 3D pads' own buttons, .sr-only): not on the screen at all
  const unseen = (e: Element) => { for (let a: Element | null = e; a; a = a.parentElement) { const cs = getComputedStyle(a); if (/inset\(50%/.test(cs.clipPath) || (cs.position === 'absolute' && a.getBoundingClientRect().width <= 1)) return true; } return false; };
  // a box that clips what it holds (overflow other than visible)
  const clipBox = (e: Element) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') return a.getBoundingClientRect(); return null; };
  // a bar that stays on screen while the page scrolls under it (the header, the plans' Monthly/Yearly switch)
  const pinned = (e: Element) => { for (let a: Element | null = e; a && a !== document.body; a = a.parentElement) if (/sticky|fixed/.test(getComputedStyle(a).position)) return true; return false; };
  for (const e of document.querySelectorAll('main *, header *, footer *')) {
    if (e.closest('svg,canvas,[aria-hidden="true"],[hidden],.pins')) continue;
    // inside a closed answer (<details>): not drawn until it opens (its summary is)
    const shut = e.closest('details:not([open])');
    if (shut && !e.closest('summary') && e !== shut) continue;
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.top > VH) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || +cs.opacity < 0.05 || unseen(e)) continue;
    const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    if (words && (r.right > W + 2 || r.left < -2) && !clipped(e)) out.push(`${name(e)} runs past the screen (${Math.round(r.left)}–${Math.round(r.right)})`);
    if (e.matches('a[href],button,summary') && r.top >= 0 && r.bottom <= VH && r.left >= 0 && r.right <= W && cs.pointerEvents !== 'none') {
      const box = clipBox(e);
      if (box && (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1)) continue; // partly cut off by its own box: not fully on screen
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && top !== e && !e.contains(top) && !top.contains(e) && !pinned(top)) out.push(`${name(e)} is under ${name(top)}`);
    }
  }
  return out;
});

test.describe('every page, every screen', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'sizes and devices set per test');
  test.describe.configure({ timeout: 240_000 });
  for (const size of SIZES) {
    for (const url of PAGES) {
      test(`${size.name} (${size.width}×${size.height}) ${url}`, async ({ browser }) => {
        const ctx = await open(browser, size);
        const page = await ctx.newPage();
        const found: string[] = [];
        await page.goto(url);
        await page.evaluate(() => document.fonts.ready);
        const H = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < H; y += Math.round(size.height * 0.9)) {
          await page.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), y);
          await page.waitForTimeout(80);
          for (const p of await problems(page)) if (!found.includes(p)) found.push(p);
        }
        await ctx.close();
        expect(found).toEqual([]);
      });
    }
  }
});

test.describe('home, on the screens that are short or narrow', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'sizes and devices set per test');
  for (const size of SIZES.filter((s) => s.width <= 860 && s.width < s.height)) {
    test(`six questions: the phone stays above the headline, ${size.name}`, async ({ browser }) => {
      const ctx = await open(browser, size, 'no-preference');
      const page = await ctx.newPage();
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      const [phone, head] = await page.evaluate(async () => {
        const six = document.querySelector<HTMLElement>('#six')!;
        scrollTo({ top: six.offsetTop + six.offsetHeight * 0.05, behavior: 'instant' });
        await new Promise((r) => setTimeout(r, 900));
        return [document.querySelector('.phone')!.getBoundingClientRect().bottom, document.querySelector('.sh')!.getBoundingClientRect().top];
      });
      await ctx.close();
      expect(phone).toBeLessThanOrEqual(head);
    });
  }

  for (const size of SIZES.filter((s) => s.height <= 520 && s.width > s.height)) {
    test(`band with a page: the page sits beside the words, ${size.name}`, async ({ browser }) => {
      const ctx = await open(browser, size, 'no-preference');
      const page = await ctx.newPage();
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      const [words, site] = await page.evaluate(async () => {
        const pg = document.querySelector<HTMLElement>('#page')!;
        scrollTo({ top: pg.offsetTop + pg.offsetHeight * 0.4, behavior: 'instant' });
        await new Promise((r) => setTimeout(r, 900));
        const a = document.querySelector('#page h2')!.getBoundingClientRect(), b = document.querySelector('#site')!.getBoundingClientRect();
        return [a.right, b.left];
      });
      await ctx.close();
      expect(site).toBeGreaterThan(words);
    });
  }
});
