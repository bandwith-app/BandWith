import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * What the site shows after the 11-22 release, in a real browser (kept by the
 * new site 12-11):
 * - the Live demo (the new Live since 12-13: the click sits in Options, Play
 *   counts the band in): the click keeps flashing on the phone apps without
 *   internet (Bluetooth), never on the web app; the count-in shows on every phone
 *   with a connection, and without one on the phone apps (Bluetooth, PR #311);
 *   a look at another song comes back by itself;
 * - the Money demo writes its log in the page's language for any order of taps;
 * - BandWith is out of beta (12-11): no page says beta or offers a waitlist;
 * - on a narrow phone the menu button stays inside the bar in every language.
 */

async function open(browser: Browser, url: string, o: { width?: number; height?: number } = {}): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: o.width ?? 1440, height: o.height ?? 900 }, locale: 'en-US', reducedMotion: 'reduce',
  });
  await context.addInitScript(() => {
    try { localStorage.setItem('bw-site-consent', 'denied'); localStorage.setItem('bw-site-lang', 'en'); } catch { /* storage blocked */ }
  });
  const page = await context.newPage();
  await page.route(/googletagmanager\.com|google-analytics\.com/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/api/geo', (r) => r.fulfill({ contentType: 'application/json', body: '{"country":null}' }));
  await page.goto(url);
  return page;
}

test.beforeEach(({}, info) => { test.skip(info.project.name !== 'site-desktop', 'each test opens its own screen'); });

test.describe('Stage demo: the click and the count-in over Bluetooth', () => {
  const phone = (page: Page, who: string) => page.locator(who === 'leo' ? '[data-sd-leader] .sdp' : `[data-sd-member="${who}"] .sdp`);

  test('without the venue Wi‑Fi the click still starts, and flashes on the phone apps only', async ({ browser }) => {
    const page = await open(browser, '/features/stage/');
    const demo = page.locator('[data-stage-demo]');
    await demo.scrollIntoViewIfNeeded();
    await demo.locator('[data-sd-wifi]').click();
    await expect(demo.locator('[data-sd-note]')).toContainText('with the click and the count-in, over Bluetooth');
    await expect(demo.locator('[data-sd-note]')).toContainText('The web app has no Bluetooth');
    await expect(demo.locator('[data-sd-note]')).not.toContainText(/click needs the internet|needs a connection|only the leader/);
    // The click lives in Options, under "For rehearsals" (StageV2Options).
    await expect(demo.locator('[data-act="click"]')).toHaveCount(0);
    await demo.locator('[data-act="opts"]').click();
    const click = demo.locator('[data-act="click"]');
    await expect(click).toBeEnabled();
    await click.click();
    await expect(click).toHaveAttribute('aria-pressed', 'true');
    // Leo (leader), Sara (iPhone) and Nico (Android) flash; Tom's web app is offline.
    for (const who of ['leo', 'sara', 'nico']) await expect(phone(page, who), who).toHaveClass(/\bbeat1?\b/);
    await expect(phone(page, 'tom')).not.toHaveClass(/\bbeat1?\b/);
    await expect(phone(page, 'tom')).toHaveClass(/is-off/);
    await expect(demo.locator('[data-sd-log] li').first()).toContainText('over Bluetooth · the web app misses it');
    // Back online the web app gets it too, and the click never stopped.
    await demo.locator('[data-sd-wifi]').click();
    await expect(click).toHaveAttribute('aria-pressed', 'true');
    await expect(phone(page, 'tom')).toHaveClass(/\bbeat1?\b/);
    await page.context().close();
  });

  test('Play: the count-in on every phone with a connection, on the phone apps over Bluetooth without one', async ({ browser }) => {
    const page = await open(browser, '/features/stage/');
    const demo = page.locator('[data-stage-demo]');
    await demo.scrollIntoViewIfNeeded();
    // The new Live: Prev, Play, Next. Nothing of the old one.
    await expect(demo.locator('[data-act="count"]')).toHaveCount(0);
    await expect(demo).not.toContainText(/Count in\b|Follow leader|Following leader/);
    const play = demo.locator('[data-act="play"]');
    await expect(play).toContainText('Play');
    await expect(play).toContainText('Count-in · 100 BPM');
    await play.click();
    await expect(demo.locator('[data-sd-count]')).toHaveCount(4);
    await expect(demo.locator('[data-sd-log] li').first()).toContainText('on every phone');
    // It runs to Go and clears by itself (5 beats at 100 BPM); then the song plays and the button is Stop.
    await expect(demo.locator('[data-sd-count] .is-go')).toHaveCount(4, { timeout: 6000 });
    await expect(demo.locator('[data-sd-count]')).toHaveCount(0, { timeout: 6000 });
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    await expect(play).toContainText('Stop');
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    await expect(demo.locator('[data-sd-log] li').first()).toContainText('Stop · for the whole band');

    // No internet: Leo, Sara (iPhone) and Nico (Android) count together; Tom's web app shows nothing.
    await demo.locator('[data-sd-wifi]').click();
    await play.click();
    await expect(demo.locator('[data-sd-count]')).toHaveCount(3);
    for (const who of ['leo', 'sara', 'nico']) await expect(phone(page, who).locator('[data-sd-count]'), who).toHaveCount(1);
    await expect(phone(page, 'tom').locator('[data-sd-count]')).toHaveCount(0);
    await expect(demo.locator('[data-sd-log] li').first()).toContainText('over Bluetooth · the web app misses it');
    // The count-in never starts the click by itself.
    await expect(demo).not.toHaveClass(/is-click/);
    // Stop ends it on every phone.
    await play.click();
    await expect(demo.locator('[data-sd-count]')).toHaveCount(0);
    // Wi‑Fi back in the middle of a count: the web app joins on the beat the others are on.
    await play.click();
    await expect(demo.locator('[data-sd-count]')).toHaveCount(3);
    await demo.locator('[data-sd-wifi]').click();
    await expect(demo.locator('[data-sd-count]')).toHaveCount(4);
    const shown = await demo.locator('[data-sd-count] b').allTextContents();
    expect(new Set(shown).size, shown.join(' ')).toBe(1);
    // Another song ends it.
    await demo.locator('[data-act="next"]').click();
    await expect(demo.locator('[data-sd-count]')).toHaveCount(0);
    await page.context().close();
  });

  // StageV2: a member who steps to another song is Looking; Back now, or 8 seconds, bring the band's song back.
  test('a look at another song: Back now with its countdown, Stay here, and the screen comes back by itself', async ({ browser }) => {
    test.slow(); // waits out the 8 seconds
    const page = await open(browser, '/features/stage/');
    const demo = page.locator('[data-stage-demo]');
    await demo.scrollIntoViewIfNeeded();
    const sara = phone(page, 'sara');
    await expect(sara.locator('.sdm__mid')).toHaveText('Following');
    await sara.locator('[data-act="mnext"]').click();
    await expect(sara.locator('.sdm__mid')).toContainText('Back now');
    await expect(sara.locator('[data-sd-auto]')).toHaveText(/^Auto in [1-8] s$/);
    await expect(sara.locator('[data-act="stay"]')).toHaveText('Stay here');
    await expect(sara).toContainText('Looking');
    // By itself, after the 8 seconds.
    await expect(sara.locator('.sdm__mid')).toHaveText('Following', { timeout: 12_000 });
    await expect(demo.locator('[data-sd-log] li').first()).toContainText('Sara is back with the band, by itself');
    // Stay here: on your own until Follow.
    await sara.locator('[data-act="mnext"]').click();
    await sara.locator('[data-act="stay"]').click();
    await expect(sara).toContainText('On your own');
    await expect(sara.locator('.sdm__mid')).toHaveText('Follow');
    await demo.locator('[data-act="next"]').click();
    await expect(sara).toContainText('On your own');
    await sara.locator('.sdm__mid').click();
    await expect(sara.locator('.sdm__mid')).toHaveText('Following');
    await page.context().close();
  });

  for (const lang of ['it', 'es'] as const) {
    test(`/${lang}/: the demo's new words are in the page's language`, async ({ browser }) => {
      const page = await open(browser, `/${lang}/features/stage/`);
      const demo = page.locator('[data-stage-demo]');
      await demo.scrollIntoViewIfNeeded();
      // Play is Play in the app's Italian and Spanish too; the line under it is translated.
      await expect(demo.locator('[data-act="play"]')).toHaveText(lang === 'it' ? /^Play\s*Conteggio · 100 BPM$/ : /^Play\s*Cuenta · 100 BPM$/);
      await demo.locator('[data-sd-wifi]').click();
      await demo.locator('[data-act="opts"]').click();
      await demo.locator('[data-act="click"]').click();
      await demo.locator('[data-act="opts"]').click();
      await phone(page, 'sara').locator('[data-act="mnext"]').click();
      await demo.locator('[data-act="play"]').click();
      await expect(demo.locator('[data-sd-count] .is-go').first()).toHaveText(lang === 'it' ? 'Via' : 'Ya', { timeout: 6000 });
      await expect(demo.locator('[data-sd-count]')).toHaveCount(0, { timeout: 6000 });
      const misses = await page.evaluate(() => [...((window as unknown as { __bwI18nMisses?: Set<string> }).__bwI18nMisses ?? [])]);
      expect(misses).toEqual([]);
      await expect(demo).not.toContainText(/Bluetooth · the web app|Count-in|needs a connection|has no Bluetooth|Back now|Auto in|Looking|Stay here|Options/);
      await page.context().close();
    });
  }
});

test.describe('Money demo: Mark as sent, Received, and the log in the page’s language, in any order of taps', () => {
  // Migration 221: the musicians are paid after the client; a payout is Sent until the musician taps Received.
  test('nobody can be marked as sent until the client has paid in full; then Sent, and Received is Paid', async ({ browser }) => {
    const page = await open(browser, '/features/money/');
    const demo = page.locator('#try-demo');
    await demo.scrollIntoViewIfNeeded();
    const phone = demo.locator('[data-md-phone]');
    await expect(phone).toContainText('Your turn · 1');
    await expect(phone).toContainText('Still to collect');
    await expect(phone).toContainText('The client hasn’t paid yet. Mark the payment, then pay the band.');
    await expect(phone).not.toContainText(/Action center|MARK ALL AS PAID|Ivo|Deputy|\bSubs?\b/i);
    const pay = (id: string) => phone.locator(`[data-md-act="pay"][data-id="${id}"]`);
    await expect(pay('sara')).toHaveCount(0);
    await demo.locator('[data-md-client]').click();
    await expect(phone).toContainText('Payouts due');
    await expect(phone).not.toContainText('The client hasn’t paid yet');
    await expect(pay('sara')).toHaveText('Mark as sent');
    await pay('sara').click();
    const last = demo.locator('[data-md-log] li').first();
    await expect(last).toContainText('Sara · Sent · $1,500 still due');
    await expect(phone).toContainText('Not confirmed yet');
    await expect(phone).toContainText('MUSICIANS · 0 OF 5 PAID');
    // On Sara's phone: the money was sent to her, and she says it arrived.
    await demo.locator('[data-md-role="member"]').click();
    await expect(phone).toContainText('$400 sent to you');
    await expect(phone).not.toContainText(/2,400|1,900|Leo M\.|Payouts due/);
    await phone.locator('[data-md-act="received"]').click();
    await expect(last).toContainText('Sara tapped Received · Paid');
    await demo.locator('[data-md-role="admin"]').click();
    await expect(phone).toContainText('MUSICIANS · 1 OF 5 PAID');
    await page.context().close();
  });

  for (const lang of ['it', 'es'] as const) {
    test(`/${lang}/features/money/: last musician first, then Received`, async ({ browser }) => {
      const page = await open(browser, `/${lang}/features/money/`);
      const demo = page.locator('#try-demo');
      await demo.scrollIntoViewIfNeeded();
      const phone = demo.locator('[data-md-phone]');
      const pay = (id: string) => phone.locator(`[data-md-act="pay"][data-id="${id}"]`);
      const last = demo.locator('[data-md-log] li').first();
      await demo.locator('[data-md-client]').click();
      await expect(last).toContainText(lang === 'it' ? 'Il cliente ha saldato tutto · ora paga la band' : 'El cliente ha pagado todo · ahora paga a la banda');
      await pay('lena').click(); // not the scripted order (Leo first)
      await expect(last).toContainText(lang === 'it' ? 'Lena P. · Inviato · mancano ancora 1.720 $' : 'Lena P. · Enviado · quedan 1720 $ por pagar');
      await pay('sara').click();
      await expect(last).toContainText(lang === 'it' ? 'Sara · Inviato · mancano ancora 1.320 $' : 'Sara · Enviado · quedan 1320 $ por pagar');
      for (const id of ['tom', 'nico', 'leo']) await pay(id).click();
      await expect(last).toContainText(lang === 'it' ? 'Leo M. · Inviato · non resta niente da pagare' : 'Leo M. · Enviado · no queda nada por pagar');
      // Leo's own share: he is the one who says it arrived.
      await phone.locator('[data-md-act="received"][data-id="leo"]').click();
      await expect(last).toContainText(lang === 'it' ? 'Leo M. ha toccato Ricevuto · Pagato' : 'Leo M. ha tocado Recibido · Pagado');
      // Both phones write a line when picked: those are in the language too.
      await demo.locator('[data-md-role="member"]').click();
      await phone.locator('[data-md-act="received"]').click();
      await demo.locator('[data-md-role="admin"]').click();
      await demo.locator('[data-md-role="member"]').click();
      await expect(demo.locator('[data-md-log]')).not.toContainText(/\bSent\b|\bpaid\b|still due|Received|nothing left/);
      await expect(phone).not.toContainText(/\bSent\b|Received|You’re owed|Payouts|Your turn|Not confirmed/);
      const misses = await page.evaluate(() => [...((window as unknown as { __bwI18nMisses?: Set<string> }).__bwI18nMisses ?? [])]);
      expect(misses).toEqual([]);
      await page.context().close();
    });
  }
});

test.describe('out of beta', () => {
  for (const url of ['/', '/it/', '/es/', '/get/', '/pricing/', '/app/', '/faq/', '/features/stage/', '/it/get/', '/es/pricing/']) {
    test(`${url}: no "beta", no waitlist`, async ({ browser }) => {
      const page = await open(browser, url);
      // What a reader, a screen reader or a crawler that runs the page gets.
      const text = await page.locator('body').innerText();
      expect(text).not.toMatch(/\bbeta\b/i);
      expect(text).not.toMatch(/\bwaitlist\b|lista d[’']attesa|lista de espera/i);
      await expect(page.locator('a[href*="#waitlist"]:visible')).toHaveCount(0);
      await page.context().close();
    });
  }
});

test.describe('narrow phones', () => {
  for (const lang of ['en', 'it', 'es'] as const) {
    for (const width of [375, 360, 320]) {
      test(`${lang} at ${width}px: the menu button sits inside the bar, next to the app button`, async ({ browser }) => {
        // 12-11: the end's "Empieza gratis en el navegador" button used to push /es/ 3px sideways at 320px.
        test.slow(); // the home with its 3D pads, drawn in software by a headless browser
        const page = await open(browser, lang === 'en' ? '/' : `/${lang}/`, { width, height: 812 });
        const box = async (sel: string) => {
          const el = page.locator(sel).first();
          await expect(el, sel).toBeVisible();
          return (await el.boundingBox())!;
        };
        const [nav, cta, menu, brand] = [await box('.nav'), await box('.nav > a.btn[data-web-cta]'), await box('.nav .burger'), await box('.nav .logo')];
        expect(menu.x + menu.width, 'menu button inside the bar').toBeLessThanOrEqual(nav.x + nav.width - 4);
        expect(cta.x + cta.width, 'app button before the menu button').toBeLessThanOrEqual(menu.x);
        expect(brand.x + brand.width, 'brand before the app button').toBeLessThanOrEqual(cta.x);
        // 12-11: the words themselves, not only their boxes: "BANDWITH" ran under "Empieza gratis", which ran out of its button
        const words = await page.evaluate(() => Object.fromEntries(['.nav .logo', '.nav > a.btn[data-web-cta]'].map((sel) => {
          const g = document.createRange(); g.selectNodeContents(document.querySelector(sel)!); const r = g.getBoundingClientRect(); return [sel, [r.left, r.right]];
        })) as Record<string, [number, number]>);
        expect(words['.nav .logo'][1], 'the brand name ends before the app button').toBeLessThanOrEqual(cta.x - 3);
        expect(words['.nav > a.btn[data-web-cta]'][0], 'the app button holds its words (left)').toBeGreaterThanOrEqual(cta.x + 6);
        expect(words['.nav > a.btn[data-web-cta]'][1], 'the app button holds its words (right)').toBeLessThanOrEqual(cta.x + cta.width - 6);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        await page.context().close();
      });
      test(`${lang} at ${width}px: the Money page has no sideways scroll`, async ({ browser }) => {
        // 12-11: the demo's role switch ("Il telefono di Sara") pushed /it/ 4px sideways at 320px.
        const page = await open(browser, `${lang === 'en' ? '' : `/${lang}`}/features/money/`, { width, height: 812 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        await page.context().close();
      });
    }
  }
});

test.describe('the film’s chapters', () => {
  // 12-11 (owner): on a ~1000px screen "Book the gig" ran over its time (0:17) and "Quotes & contracts ↗" lost its arrow.
  const SIZES: [number, number][] = [[1920, 1080], [1440, 900], [1280, 800], [1100, 800], [1000, 760], [951, 669], [951, 334], [880, 700], [820, 1180], [466, 678], [390, 844], [320, 700]];
  for (const lang of ['en', 'it', 'es'] as const) {
    test(`${lang}: each chapter's name, time and tool link fit in its box, at every size`, async ({ browser }) => {
      test.slow(); // the home with its 3D pads, drawn in software by a headless browser
      const page = await open(browser, lang === 'en' ? '/' : `/${lang}/`);
      await expect(page.locator('.chap li')).toHaveCount(6);
      await page.evaluate(() => document.fonts.ready);
      const bad: string[] = [];
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        bad.push(...await page.evaluate((size) => [...document.querySelectorAll('.chap li')].flatMap((li) => {
          const out: string[] = [];
          const r = (el: Element) => el.getBoundingClientRect();
          const box = r(li), b = li.querySelector('b')!, small = li.querySelector('small')!, a = li.querySelector('a')!;
          const name = b.textContent!.trim();
          const inside = (el: Element, what: string) => {
            const e = r(el);
            if (e.left < box.left - 0.5 || e.right > box.right + 0.5 || e.bottom > box.bottom + 0.5) out.push(`${size} ${name}: ${what} outside its box`);
          };
          inside(b, 'the name'); inside(small, 'the time'); inside(a, 'the tool link');
          const arrow = a.querySelector('svg, [data-i], .ic');
          if (arrow) inside(arrow, 'the link’s arrow');
          if (b.scrollWidth > b.clientWidth + 1) out.push(`${size} ${name}: the name is cut`);
          const [x, y] = [r(b), r(small)];
          if (x.right > y.left + 0.5 && x.left < y.right - 0.5 && x.bottom > y.top + 0.5 && x.top < y.bottom - 0.5) out.push(`${size} ${name}: the name runs over the time`);
          return out;
        }), `${width}×${height}`));
      }
      expect(bad).toEqual([]);
      await page.context().close();
    });
  }
});

test.describe('the film plays in the page', () => {
  // 12-11 (owner): pressing play also opened the film on YouTube in a new tab (the button was a link).
  for (const lang of ['en', 'it', 'es'] as const) {
    test(`${lang}: play loads the site's own film with sound, and nothing else opens`, async ({ browser }) => {
      test.slow(); // the home with its 3D pads, drawn in software by a headless browser
      const page = await open(browser, lang === 'en' ? '/' : `/${lang}/`);
      const opened: string[] = [];
      page.context().on('page', (p) => opened.push(p.url()));
      const url = page.url();
      const play = page.locator('#vplay');
      await play.scrollIntoViewIfNeeded();
      await expect(play).toBeVisible();
      expect(await play.evaluate((e) => e.tagName)).toBe('BUTTON');
      expect(await page.locator('#film a[href*="youtu"]').count(), 'no link to YouTube in the film (with the script on)').toBe(0);
      await play.click();
      await expect.poll(() => page.evaluate(() => (document.querySelector('#vid') as HTMLVideoElement).src)).toContain('/videos/film/one-gig.mp4');
      expect(await page.evaluate(() => (document.querySelector('#vid') as HTMLVideoElement).muted)).toBe(false);
      expect(await page.evaluate(() => [...document.querySelectorAll('#vid track')].map((t) => (t as HTMLTrackElement).srclang))).toEqual([lang]);
      await page.waitForTimeout(400);
      expect(page.url(), 'the page stays where it was').toBe(url);
      expect(opened, 'no new tab').toEqual([]);
      await page.context().close();
    });
  }
});
