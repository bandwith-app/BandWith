import { expect, test, type Page } from '@playwright/test';

/**
 * The header (the new site, 12-11): one dark pill with the logo, one list of
 * links (Features · Free tools · Pricing · Guides · Log in) and the
 * main button. Wide screens: the list sits in the pill. Phones and tablets
 * (≤1080px): the burger opens the same list as a sheet under the pill
 * (core/frame.ts).
 * Keyboard and focus as designed: the burger is a button with aria-expanded
 * and aria-controls, Enter / Space open it, Esc closes and returns focus, focus
 * moves into the open sheet and stays in the header (the page behind is inert),
 * the burger's label says Close menu while it is open, a link closes it; aria-current on the section
 * you are on (a feature page belongs to Features); 44px targets; reduced
 * motion = no movement.
 * Markup and content: site/test/menu.test.ts.
 * (The old "Features" mega panel, "The index", its hover and its accordion
 * sheet are gone by design: their tests went with them.)
 */
const quiet = async (page: Page) => {
  await page.route('**/api/geo', (r) => r.fulfill({ json: { country: null, region: '' } }));
  await page.route('**/rest/v1/**', (r) => r.fulfill({ contentType: 'application/json', body: 'null' }));
  await page.addInitScript(() => {
    try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ }
  });
};
const LIME = 'rgb(213, 251, 70)';
/** The section you are on, among the header's links (the language switch marks its own language apart). */
const CURRENT = '#menu > a[aria-current="page"]';
const LINKS = ['/app/', '/free-tools/', '/pricing/', '/guides/', 'https://app.bandwith.fun/?bw_screen=sign-in'];
/** Records where focus goes (one round trip at the end instead of one per key: the 3D pages are slow under load). */
const focusLog = async (page: Page, keys: string[]) => {
  await page.evaluate(() => {
    const w = window as unknown as { bwFocus: string[] };
    w.bwFocus = [];
    document.addEventListener('focusin', (e) => {
      const a = e.target as HTMLElement;
      // "Skip to content" sits before the header and stays out of the inert page on purpose (core/frame.ts).
      const where = a.closest('#menu') ? 'sheet' : a.closest('header.nav') ? 'header' : a.matches('a.skip') ? 'skip' : 'behind';
      w.bwFocus.push(`${where}|${(a.getAttribute('href') ?? a.id ?? a.textContent ?? '').trim().slice(0, 80)}`);
    });
  });
  for (const k of keys) await page.keyboard.press(k);
  return page.evaluate(() => (window as unknown as { bwFocus: string[] }).bwFocus);
};
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test.describe('header (wide screens)', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'site-desktop', 'the list sits in the pill from 1081px');
    await quiet(page);
  });

  test('every link in the pill, on one line, no burger; the section you are on is the lime one, and only that one', async ({ page }) => {
    await page.goto('/features/stage/');
    const menu = page.locator('#menu');
    await expect(menu).toBeVisible();
    await expect(page.locator('#burger')).toBeHidden();
    const links = menu.locator(':scope > a:not(.viaweb)');
    await expect(links).toHaveCount(LINKS.length);
    for (let i = 0; i < LINKS.length; i++) {
      await expect(links.nth(i)).toBeVisible();
      await expect(links.nth(i)).toHaveAttribute('href', LINKS[i]);
    }
    const lay = await page.evaluate(() => {
      const nav = document.querySelector('header.nav')!.getBoundingClientRect();
      const rs = [...document.querySelectorAll('#menu > a:not(.viaweb)')].map((e) => e.getBoundingClientRect());
      return { lines: new Set(rs.map((r) => Math.round(r.top))).size, outside: rs.filter((r) => r.top < nav.top - 1 || r.bottom > nav.bottom + 1).length };
    });
    expect(lay.lines, 'a link wrapped onto a second line').toBe(1);
    expect(lay.outside, 'a link sticks out of the pill').toBe(0);
    // A feature page belongs to Features.
    const current = page.locator(CURRENT);
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute('href', '/app/');
    await expect(current).toHaveCSS('color', LIME);
    await noSideScroll(page);
  });

  for (const [path, href] of [['/app/', '/app/'], ['/setlist-maker/', '/free-tools/'], ['/compare/onsong/', '/guides/'], ['/pricing/', '/pricing/'], ['/', null], ['/faq/', null]] as const) {
    test(`on ${path} the header marks ${href ?? 'nothing'}`, async ({ page }) => {
      await page.goto(path);
      const current = page.locator(CURRENT);
      if (href) {
        await expect(current).toHaveCount(1);
        await expect(current).toHaveAttribute('href', href);
      } else {
        await expect(page.locator('header.nav a').first()).toBeVisible();
        await expect(current).toHaveCount(0);
      }
    });
  }

  test('keyboard: Skip to content, the logo, every link, then the main button, in that order', async ({ page }) => {
    await page.goto('/features/stage/');
    await expect(page.locator('#menu')).toBeVisible();
    const seen = (await focusLog(page, Array(2 + LINKS.length + 1).fill('Tab'))).map((f) => f.split('|')[1]);
    expect(seen.slice(0, 2)).toEqual(['#main', '/']);
    expect(seen.slice(2, 2 + LINKS.length)).toEqual(LINKS);
    // The main button (Start free) comes right after Log in.
    expect(seen[2 + LINKS.length]).toMatch(/^https:\/\/app\.bandwith\.fun\/\?start=signup/);
  });

  test('the header steps aside while you read down and comes back when you scroll up', async ({ page }) => {
    await page.goto('/features/stage/');
    const nav = page.locator('header.nav');
    await expect(nav).toBeVisible();
    await page.mouse.move(700, 500);
    await page.mouse.wheel(0, 1600);
    await expect(nav).toHaveClass(/\bup\b/);
    // The scroll is eased: turning back before it has arrived only shortens the way down.
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(1550);
    await page.mouse.wheel(0, -500);
    await expect(nav).not.toHaveClass(/\bup\b/);
  });

  // 12-12: on GitHub the header was gone on arrival at /get/#web (the jump to the anchor counted as reading down),
  // on other runs it was there: which came first, the jump or the script.
  for (const url of ['/get/#web', '/']) {
    test(`${url}: a scroll the page makes itself keeps the header; the reader's own scroll still moves it aside`, async ({ page }) => {
      await page.goto(url);
      const nav = page.locator('header.nav');
      await expect(nav).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 420));
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
      await page.evaluate(() => window.scrollTo(0, 640));
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(560);
      await page.waitForTimeout(300);
      await expect(nav).not.toHaveClass(/\bup\b/);
      await page.mouse.move(700, 400);
      await page.mouse.wheel(0, 500);
      await expect(nav).toHaveClass(/\bup\b/);
    });
  }

  for (const lang of ['it', 'es'] as const) {
    test(`/${lang}/: the links are translated, lead to the same language and still fit the pill`, async ({ page }) => {
      await page.goto(`/${lang}/features/stage/`);
      const links = page.locator('#menu > a:not(.viaweb)');
      await expect(links.first()).toHaveAttribute('href', `/${lang}/app/`);
      await expect(page.locator(`#menu > a[href="/${lang}/pricing/"]`)).toHaveCount(1);
      await expect(page.locator(CURRENT)).toHaveAttribute('href', `/${lang}/app/`);
      await expect(links.first()).not.toHaveText('Features');
      const tops = await links.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(new Set(tops).size, 'a link wrapped onto a second line').toBe(1);
      // The last link ends before the main button starts.
      const last = (await links.last().boundingBox())!;
      const btn = (await page.locator('header.nav > a.btn').filter({ visible: true }).first().boundingBox())!;
      expect(last.x + last.width).toBeLessThanOrEqual(btn.x + 1);
      await noSideScroll(page);
    });
  }
});

test.describe('menu sheet (phones and tablets)', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'site-phone', 'the sheet exists up to 1080px');
    await quiet(page);
  });
  const burger = (page: Page) => page.locator('#burger');
  const openSheet = async (page: Page) => {
    await burger(page).click();
    await expect(page.locator('#menu')).toBeVisible();
    await page.waitForTimeout(700); // the sheet unrolls in .55s
  };

  test('closed: the list is out of sight; the burger opens every link in a sheet that fits the screen, and closes it', async ({ page }) => {
    await page.goto('/');
    const sheet = page.locator('#menu');
    const btn = burger(page);
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute('aria-controls', 'menu');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await expect(btn).toHaveAttribute('aria-label', 'Menu');
    await expect(sheet).toBeHidden();
    await openSheet(page);
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(btn).toHaveAttribute('aria-label', 'Close menu');
    const links = sheet.locator(':scope > a:not(.viaweb)');
    await expect(links).toHaveCount(LINKS.length);
    const vh = page.viewportSize()!.height;
    for (let i = 0; i < LINKS.length; i++) {
      await expect(links.nth(i)).toHaveAttribute('href', LINKS[i]);
      await expect(links.nth(i)).toBeInViewport({ ratio: 1 });
    }
    expect((await links.last().boundingBox())!.y).toBeLessThan(vh);
    // On Home no section is the current one.
    await expect(page.locator(CURRENT)).toHaveCount(0);
    await noSideScroll(page);
    await btn.click();
    await expect(sheet).toBeHidden();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await expect(btn).toHaveAttribute('aria-label', 'Menu');
  });

  test('the section you are on is marked in the sheet, and a link leads to its page and closes the sheet', async ({ page }) => {
    await page.goto('/features/stage/');
    await openSheet(page);
    const sheet = page.locator('#menu');
    const current = page.locator(CURRENT);
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute('href', '/app/');
    await expect(current).toHaveCSS('color', LIME);
    await sheet.locator('a[href="/pricing/"]').click();
    await expect(page).toHaveURL(/\/pricing\/$/);
    await expect(page.locator('#menu')).toBeHidden();
    await expect(burger(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('every control in the header and the sheet is at least 44px (the logo at least 24px)', async ({ page }) => {
    await page.goto('/features/stage/');
    // The logo is a word-mark link (24px tall, WCAG 2.5.8's minimum); everything you tap to act is 44px.
    expect((await page.locator('header.nav a.logo').boundingBox())!.height).toBeGreaterThanOrEqual(24);
    const check = async () => {
      const small = await page.locator('header.nav').locator('a[href]:not(.logo):visible, button:visible').evaluateAll((els) => els
        .map((e) => ({ t: (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width }))
        .filter((x) => x.h < 43.5 || x.w < 43.5).map((x) => `${x.t} ${Math.round(x.w)}×${Math.round(x.h)}`));
      expect(small).toEqual([]);
    };
    await check();
    await openSheet(page);
    await check();
  });

  test('keyboard: Enter and Space open it, Esc closes it and returns focus to the burger', async ({ page }) => {
    await page.goto('/features/stage/');
    const btn = burger(page);
    const sheet = page.locator('#menu');
    await expect(btn).toBeVisible();
    await btn.focus();
    await page.keyboard.press('Enter');
    await expect(sheet).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(btn).toBeFocused();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Space');
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(btn).toBeFocused();
  });

  test('reduced motion: the sheet does not unroll, it is there at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/features/stage/');
    await burger(page).click();
    const sheet = page.locator('#menu');
    await expect(sheet).toBeVisible();
    const s = await sheet.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { dur: cs.transitionDuration.split(',').every((d) => parseFloat(d) === 0), clip: cs.clipPath };
    });
    expect(s.dur).toBe(true);
    expect(s.clip).not.toMatch(/100%/);
  });

  for (const lang of ['it', 'es'] as const) {
    test(`/${lang}/: the sheet is translated, leads to the same language, and nothing is cut`, async ({ page }) => {
      await page.goto(`/${lang}/features/stage/`);
      await openSheet(page);
      const sheet = page.locator('#menu');
      const links = sheet.locator(':scope > a:not(.viaweb)');
      await expect(links.first()).toHaveAttribute('href', `/${lang}/app/`);
      await expect(links.first()).not.toHaveText('Features');
      await expect(page.locator(CURRENT)).toHaveAttribute('href', `/${lang}/app/`);
      const w = page.viewportSize()!.width;
      const cut = await links.evaluateAll((els, vw) => els
        .filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > vw)
        .map((e) => e.textContent!.trim()), w);
      expect(cut).toEqual([]);
      for (let i = 0; i < LINKS.length; i++) await expect(links.nth(i)).toBeInViewport({ ratio: 1 });
      await noSideScroll(page);
    });
  }

  test('the sheet offers the other languages for the same page', async ({ page }) => {
    await page.goto('/features/stage/');
    await openSheet(page);
    const sw = page.locator('#menu [data-lang-switch]');
    await expect(sw).toBeVisible();
    await expect(sw.locator('a')).toHaveText(['EN', 'IT', 'ES']);
    await expect(sw.locator('a[hreflang="it"]')).toHaveAttribute('href', '/it/features/stage/');
    await expect(sw.locator('[aria-current="page"]')).toHaveText('EN');
  });
});

/* Chromium at a phone's width: WebKit's Tab skips links (Safari's default), so it can't tell where focus goes. */
test.describe('menu sheet focus (Chromium, phone width)', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'site-desktop', 'Chromium tabs through links; the phone project is WebKit');
    await quiet(page);
  });
  const burger = (page: Page) => page.locator('#burger');
  const openSheet = async (page: Page) => {
    await burger(page).click();
    await expect(page.locator('#menu')).toBeVisible();
    await page.waitForTimeout(700);
  };

  test('focus goes into the open sheet and stays in the header: Tab and Shift+Tab never reach the page behind', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Reduced motion: the page behind stops animating, so each key press is answered quickly (focus works the same).
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/features/stage/');
    await openSheet(page);
    // Opening puts focus on the sheet's first link.
    await expect(page.locator('#menu a').first()).toBeFocused();
    // Across the edge both ways: back from the first link past the logo, then forward past the burger and round
    // again (the sheet has 8 links with the languages, plus the logo, Start free and the burger). Every focused
    // control is in the sheet or the pill (or the skip link before it); nothing in the page behind takes focus.
    const log = await focusLog(page, [...Array(3).fill('Shift+Tab'), ...Array(12).fill('Tab')]);
    const where = log.map((f) => f.split('|')[0]);
    expect(log.filter((f) => f.startsWith('behind'))).toEqual([]);
    expect(where.length).toBeGreaterThanOrEqual(13);
    expect(where).toContain('sheet');
    expect(where).toContain('header');
  });
});
