import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * 12-11 audit of the new site, every page at eleven screen sizes in three
 * languages: words that left their button, tab or card, and headings that ran
 * under the text beside them. Almost all of it in Italian and Spanish, whose
 * words are longer ("Empieza gratis", "Risparmi il 17%", "FUNDADORAS.").
 *
 * Each test measures the ink of the words (a Range over the element's content)
 * against the box that should hold them, on the screen where it broke.
 */

async function open(browser: Browser, url: string, width: number, height: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    try { localStorage.setItem('bw-site-consent', 'denied'); localStorage.setItem('bw-site-lang', 'no'); } catch { /* storage blocked */ }
  });
  const page = await context.newPage();
  await page.route(/googletagmanager\.com|google-analytics\.com/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/api/geo', (r) => r.fulfill({ contentType: 'application/json', body: '{"country":null}' }));
  await go(page, url);
  return page;
}

/** Opens a page and waits for its display face, which comes from the network: the words are measured in it (a slow line falls back, as for a visitor). */
async function go(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(() => [...document.fonts].some((f) => /neue-haas/.test(f.family) && f.weight === '700' && f.status === 'loaded') && document.fonts.status === 'loaded', null, { timeout: 5000 }).catch(() => {});
}

type Box = { text: string; box: [number, number, number, number]; ink: [number, number, number, number] };

/** Every shown element matching `sel`: its box and the box of its words, in page pixels (left, top, right, bottom). */
async function boxes(page: Page, sel: string): Promise<Box[]> {
  await page.waitForSelector(sel, { state: 'attached' });
  return page.evaluate((s) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map((e) => {
    const r = e.getBoundingClientRect(); const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect();
    return { text: (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40), box: [r.left, r.top, r.right, r.bottom], ink: [t.left, t.top, t.right, t.bottom] } as Box;
  }), sel);
}

/** The words of every element matching `sel` stay inside the element, sideways. */
async function wordsInside(page: Page, sel: string, slack = 1) {
  const all = await boxes(page, sel);
  expect(all.length, `${sel} is on the page`).toBeGreaterThan(0);
  for (const b of all) {
    expect(b.ink[0], `"${b.text}" starts inside ${sel}`).toBeGreaterThanOrEqual(b.box[0] - slack);
    expect(b.ink[2], `"${b.text}" ends inside ${sel}`).toBeLessThanOrEqual(b.box[2] + slack);
  }
  return all;
}

const LANGS = [['en', ''], ['it', '/it'], ['es', '/es']] as const;

test.beforeEach(({}, info) => { test.skip(info.project.name !== 'site-desktop', 'each test opens its own screen'); });

test.describe('narrow phones: words stay in their pills, tabs and buttons', () => {
  for (const [lang, base] of LANGS) {
    for (const width of [320, 360, 390]) {
      test(`${lang} at ${width}px: the home's word chips and community tabs`, async ({ browser }) => {
        const page = await open(browser, `${base}/`, width, 700);
        // "un sostituto", "una agencia": the chips cut their words
        for (const b of await wordsInside(page, '#pick button')) expect(b.box[2], `"${b.text}" chip on the screen`).toBeLessThanOrEqual(width);
        // "Encuentra un músico / un bolo / una banda": the three tabs wrote over each other
        const tabs = await wordsInside(page, '#tabs button');
        for (let i = 1; i < tabs.length; i++) expect(tabs[i].ink[0], `"${tabs[i].text}" starts after "${tabs[i - 1].text}"`).toBeGreaterThanOrEqual(tabs[i - 1].ink[2] + 4);
        await page.context().close();
      });
    }

    test(`${lang} at 320px: Count in beside the Wi‑Fi button, the store button, the yearly saving`, async ({ browser }) => {
      const page = await open(browser, `${base}/app/`, 320, 700);
      await wordsInside(page, '.lc .btn');
      await go(page, `${base}/get/`);
      await wordsInside(page, '.gdoor__act .btn', 0);
      await go(page, `${base}/pricing/`);
      const [save] = await wordsInside(page, '.prswitch__save');
      const [label] = await boxes(page, 'label[for="period-year"]');
      expect(save.box[2], 'the saving stays inside the Yearly pill').toBeLessThanOrEqual(label.box[2] - 4);
      expect(save.box[3] - save.box[1], 'the saving is one line').toBeLessThan(24);
      await page.context().close();
    });

    test(`${lang} at 320px: the big titles of Questions and of the founding bands fit the screen`, async ({ browser }) => {
      const page = await open(browser, `${base}/faq/`, 320, 700);
      const [h1] = await boxes(page, '.faqp__title');
      expect(h1.ink[2], `"${h1.text}" ends on the screen`).toBeLessThanOrEqual(320 - 8);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), 'the page is as wide as the screen').toBeLessThanOrEqual(321);
      await go(page, `${base}/pricing/`);
      const [h2] = await boxes(page, '#found-h');
      const [panel] = await boxes(page, '.prfound__panel');
      expect(h2.ink[2], `"${h2.text}" ends inside its panel`).toBeLessThanOrEqual(panel.box[2] - 12);
      await page.context().close();
    });

    test(`${lang} at 320px: the chat demo's tabs, the three small Live cards, the footer's cookie button`, async ({ browser }) => {
      const page = await open(browser, `${base}/features/chat/`, 320, 700);
      await wordsInside(page, '.cd__tabs button');
      const cookie = page.locator('.ftb').first();
      await cookie.scrollIntoViewIfNeeded();
      expect((await cookie.boundingBox())!.height, 'the cookie button can be pressed').toBeGreaterThanOrEqual(24);
      await go(page, `${base}/features/stage/`);
      await wordsInside(page, '.fr-mini', 0);
      await page.context().close();
    });

    test(`${lang}: a heading never runs under the text beside it (founding bands, one song on every phone)`, async ({ browser }) => {
      for (const [width, height] of [[1024, 768], [1280, 720], [1920, 1080]]) {
        const page = await open(browser, `${base}/pricing/`, width, height);
        const [h2] = await boxes(page, '#found-h');
        const [who] = await boxes(page, '.prfound__who');
        expect(h2.ink[2], `${width}px: "${h2.text}" ends before the text beside it`).toBeLessThanOrEqual(who.ink[0] - 8);
        await go(page, `${base}/app/`);
        const [t] = await boxes(page, '#live .lt h2');
        const [lead] = await boxes(page, '#live .lt .lead');
        expect(t.ink[2], `${width}px: "${t.text}" ends before the text beside it`).toBeLessThanOrEqual(lead.ink[0] - 8);
        await page.context().close();
      }
    });

    test(`${lang}, phone on its side: the two buttons of The app hold their words`, async ({ browser }) => {
      const page = await open(browser, `${base}/app/`, 678, 400);
      await wordsInside(page, '.say .cta .btn');
      await page.context().close();
    });
  }

  test('es at 360px: "Todas las comprobaciones" is whole in the roles table', async ({ browser }) => {
    const page = await open(browser, '/es/features/calendar-gigs/', 360, 640);
    await page.waitForSelector('.rol td b', { state: 'attached' });
    // the cell clips: a word wider than its column lost its last letters
    const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.rol td b')].filter((e) => e.getClientRects().length)
      .map((e) => ({ text: e.textContent, over: e.scrollWidth - e.clientWidth })));
    expect(cut.map((c) => c.text)).toContain('Todas las comprobaciones');
    expect(cut.filter((c) => c.over > 1)).toEqual([]);
    await page.context().close();
  });

  test('it at 320px: in the people log the time stands clear of the sentence', async ({ browser }) => {
    const page = await open(browser, '/it/features/people/', 320, 700);
    const [time] = await boxes(page, '.pd__log li time');
    const [line] = await boxes(page, '.pd__log li span');
    expect(line.ink[0], 'the sentence starts after the time').toBeGreaterThanOrEqual(time.ink[2] + 6);
    await page.context().close();
  });
});

test.describe('the home', () => {
  for (const [lang, base] of LANGS) {
    test(`${lang}: the agency grid on a 320px and a 360px phone: month over month, never across`, async ({ browser }) => {
      for (const width of [320, 360]) {
        const page = await open(browser, `${base}/`, width, 700);
        const heads = (await boxes(page, '#grid > button')).slice(0, 5);
        expect(heads.length).toBe(5);
        for (let i = 1; i < heads.length; i++) expect(heads[i].ink[0], `${width}px: "${heads[i].text}" starts after "${heads[i - 1].text}"`).toBeGreaterThanOrEqual(heads[i - 1].ink[2] + 1);
        const [ros] = await boxes(page, '#ros');
        for (const n of await boxes(page, '#grid .n')) expect(n.ink[0], `${width}px: "${n.text}" inside the card`).toBeGreaterThanOrEqual(ros.box[0] + 6);
        await page.context().close();
      }
    });

    test(`${lang}: "Opening next" stands clear of the heading under it on a computer`, async ({ browser }) => {
      for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080]]) {
        const page = await open(browser, `${base}/`, width, height);
        // the heading's own box (its capitals nearly fill it): the label used to sit right on it.
        // Both are read in one go: the page above them can still be settling, and would move one and not the other.
        const gap = await page.evaluate(() => document.querySelector('.page .pl > h2')!.getBoundingClientRect().top - document.querySelector('.page .pl > .soon')!.getBoundingClientRect().bottom);
        expect(gap, `${width}px: the heading starts under the label`).toBeGreaterThanOrEqual(6);
        await page.context().close();
      }
    });
  }
});

/**
 * 12-11, second pass (three independent reviews of the built site): things that did not work, or that
 * left the screen, on the pages nobody had opened in Italian and Spanish or on a phone held sideways.
 */
test.describe('second review: what did not work', () => {
  for (const [lang, base] of LANGS) {
    test(`${lang}: Monthly / Yearly on the pricing page changes every price`, async ({ browser }) => {
      const page = await open(browser, `${base}/pricing/`, 1280, 800);
      const shown = () => page.evaluate(() => ['.p-year', '.p-month'].map((s) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length).length));
      const [y0, m0] = await shown();
      expect(y0, 'yearly prices show first').toBeGreaterThan(0);
      expect(m0, 'no monthly price yet').toBe(0);
      await page.locator('label[for="period-month"]').first().click();
      const [y1, m1] = await shown();
      expect(m1, 'monthly prices after the click').toBeGreaterThan(0);
      expect(y1, 'no yearly price left').toBe(0);
      await page.locator('label[for="period-year"]').first().click();
      expect(await shown()).toEqual([y0, 0]);
      await page.context().close();
    });
  }

  for (const [w, h] of [[678, 400], [390, 844], [360, 640]] as const) {
    test(`the open menu at ${w}×${h}: every row can be reached, and the language switch sits under the last one`, async ({ browser }) => {
      const page = await open(browser, '/it/pricing/', w, h);
      await page.locator('.burger').click();
      await page.waitForTimeout(700);
      const m = await page.evaluate(() => {
        const menu = document.querySelector<HTMLElement>('#menu')!, lsw = menu.querySelector<HTMLElement>('.lsw')!;
        const rows = [...menu.querySelectorAll<HTMLElement>(':scope > a')];
        const r = menu.getBoundingClientRect();
        const reach = rows.concat(lsw).map((e) => { e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return b.top >= r.top - 1 && b.bottom <= Math.min(innerHeight, r.bottom) + 1; });
        menu.scrollTop = menu.scrollHeight;
        const last = rows[rows.length - 1].getBoundingClientRect(), l = lsw.getBoundingClientRect(), cur = lsw.querySelector<HTMLElement>('[aria-current]')!;
        return { bottom: r.bottom, inner: innerHeight, reach, lswUnder: l.top - last.bottom, pos: getComputedStyle(lsw).position, cur: getComputedStyle(cur).color, size: parseFloat(getComputedStyle(cur).fontSize) };
      });
      expect(m.bottom, 'the sheet ends on the screen').toBeLessThanOrEqual(m.inner);
      expect(m.reach, 'every row and the switch can be brought on the screen').not.toContain(false);
      expect(m.pos).toBe('static');
      expect(m.lswUnder, 'the switch is under the last row, not on a row').toBeGreaterThanOrEqual(0);
      expect(m.cur, 'the current language is dark on its lime pill').toBe('rgb(0, 0, 0)');
      expect(m.size).toBeLessThanOrEqual(14);
      await page.context().close();
    });
  }

  for (const [url, sel] of [['/es/get/', '#faq-h'], ['/it/get/', '#faq-h'], ['/es/pricing/', '#prqa-h'], ['/it/pricing/', '#prqa-h']] as const) {
    for (const width of [951, 1280]) {
      test(`${url} at ${width}px: the questions' heading stays in its column`, async ({ browser }) => {
        const page = await open(browser, url, width, 720);
        const [h] = await wordsInside(page, sel);
        const [list] = await boxes(page, '.faq__grid > :nth-child(2)');
        expect(h.ink[2], `"${h.text}" ends before the questions`).toBeLessThanOrEqual(list.box[0] - 8);
        await page.context().close();
      });
    }
  }

  for (const [lang, base] of LANGS.slice(1)) {
    for (const [w, h] of [[360, 640], [390, 844], [820, 1180]] as const) {
      test(`${lang} at ${w}×${h}: each of the hero's four words stays on the screen`, async ({ browser }) => {
        const page = await open(browser, `${base}/`, w, h);
        const n = await page.locator('#pick button').count();
        for (let i = 0; i < n; i++) {
          await page.locator('#pick button').nth(i).click();
          await page.waitForTimeout(250);
          const [word] = await boxes(page, '#word');
          expect(word.ink[2], `"${word.text}"`).toBeLessThanOrEqual(w - 4);
        }
        await page.context().close();
      });
    }
  }

  for (const [lang, base] of LANGS) {
    test(`${lang} at 951×600: the note under "Band with a page" is on the screen`, async ({ browser }) => {
      const page = await open(browser, `${base}/`, 951, 600);
      await page.locator('#page .note').evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(400);
      const [note] = await boxes(page, '#page .note');
      const top = await page.evaluate(() => scrollY);
      expect(note.ink[3] - top, 'the last line of the note').toBeLessThanOrEqual(600);
      await page.context().close();
    });

    for (const width of [951, 1280]) {
      test(`${lang} at ${width}px: the steps of the date timeline do not run into each other`, async ({ browser }) => {
        const page = await open(browser, `${base}/`, width, 700);
        // The timeline fades in with the scroll: its steps are laid out from the start, and measured as laid out.
        const li = await page.evaluate(() => [...document.querySelectorAll('#when li')].map((e) => { const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(); return { text: e.textContent ?? '', left: t.left, right: t.right }; }));
        expect(li.length).toBeGreaterThan(3);
        for (let i = 1; i < li.length; i++) expect(li[i].left, `"${li[i].text}" after "${li[i - 1].text}"`).toBeGreaterThanOrEqual(li[i - 1].right + 4);
        await page.context().close();
      });
    }

    for (const width of [1280, 1920]) {
      test(`${lang} at ${width}px: the app page's act headings stay in their column`, async ({ browser }) => {
        const page = await open(browser, `${base}/app/`, width, width === 1280 ? 720 : 1080);
        await wordsInside(page, '.act h2', 2);
        await page.context().close();
      });
    }
  }
});

/**
 * The two preview pages (Community, Agencies) have the longest translated lines of the site, in tabs,
 * pills and labels drawn over pictures of screens. Same measure as above, on every heading, line,
 * button and label of the page, on phones, a phone on its side and computers.
 */
test.describe('the preview pages: no words leave their box, no sideways scroll', () => {
  const SIZES = [[320, 700], [360, 640], [390, 844], [678, 400], [1024, 768], [1280, 720], [1920, 1080]] as const;
  for (const [lang, base] of LANGS) {
    for (const key of ['community', 'agencies']) {
      for (const [w, h] of SIZES) {
        test(`${lang} /${key}/ at ${w}×${h}`, async ({ browser }) => {
          const page = await open(browser, `${base}/${key}/`, w, h);
          await page.waitForSelector('#main .pv', { state: 'attached' });
          // "Who sees what" (Community): open the view that shows the most, so its values are measured.
          // What stays under a bar for everybody ("Never shown") is not drawn, and is not measured.
          if (key === 'community') { await page.locator('#vseg button').nth(1).click(); await page.waitForTimeout(300); }
          const out = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#main :is(h1, h2, h3, h4, p, li, dt, dd, button, label, a.btn)')].filter((el) => {
            if (!el.offsetWidth || !(el.textContent ?? '').trim() || getComputedStyle(el).visibility === 'hidden') return false;
            if ([...el.children].some((c) => c.getAttribute('aria-hidden') === 'true' && getComputedStyle(c).opacity === '0')) return false;
            const box = el.getBoundingClientRect(); const g = document.createRange(); g.selectNodeContents(el); const t = g.getBoundingClientRect();
            return t.width > 0 && (t.right > box.right + 2 || t.left < box.left - 2);
          }).map((el) => `#${el.closest('section')?.id}: "${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50)}"`));
          expect(out, 'words wider than their box').toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the page is as wide as the screen').toBeLessThanOrEqual(1);
          await page.context().close();
        });
      }
    }
  }
});
