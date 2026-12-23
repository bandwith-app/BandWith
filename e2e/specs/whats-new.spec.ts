import { test, expect, type App } from '../fixtures';
import { openRepertoire } from '../support/songs';

/**
 * What's new (Part N, src/lib/whatsNew.ts): the demo account dates from
 * January, so it is an account from before this release. Its cards come
 * once, never over the guided tour; the "New" badge on Repertoire › Add song
 * goes once it is opened.
 *
 * On the demo backend What's new is off unless `bw-whats-new-demo` is set
 * (so the rest of the suite never meets it): every test here turns it on.
 *
 * WHATS_NEW_SHOTS=<dir> also saves a screenshot of every card (for review).
 */

const ON = 'bw-whats-new-demo';

async function turnOn(app: App, opts: { tour?: boolean; all?: boolean } = {}) {
  await app.page.evaluate(
    ({ on, tour, all }) => {
      // 'all': every card of the release, as if all its features were on main.
      localStorage.setItem(on, all ? 'all' : '1');
      if (tour) localStorage.removeItem('bw-role-tour-seen:admin');
    },
    { on: ON, tour: !!opts.tour, all: !!opts.all },
  );
  await app.page.reload();
}

const cardsUp = (app: App) => app.page.waitForFunction(() => !!document.querySelector('[data-whats-new] [role="dialog"] h2'), null, { timeout: 30_000 });

const readCard = (app: App) =>
  app.page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-whats-new] [role="dialog"]');
    if (!card) return null;
    const r = card.getBoundingClientRect();
    return {
      title: card.querySelector('h2')?.textContent ?? '',
      box: { x: r.left, y: r.top, w: r.width, h: r.height },
      vw: window.innerWidth,
      vh: window.innerHeight,
      buttons: [...card.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || b.textContent?.trim() || ''),
    };
  });

const press = (app: App, label: string) =>
  app.page.evaluate((label) => {
    const b = [...document.querySelectorAll<HTMLButtonElement>('[data-whats-new] [role="dialog"] button')].find(
      (x) => (x.getAttribute('aria-label') || x.textContent?.trim()) === label,
    );
    if (!b) throw new Error(`no "${label}" on the What's new card`);
    b.click();
  }, label);

test('@smoke an account from before the release sees What’s new once, card by card, all on screen', async ({ app }, testInfo) => {
  await turnOn(app);
  await cardsUp(app);
  const shots = process.env.WHATS_NEW_SHOTS;
  const titles: string[] = [];
  for (let i = 0; i < 10; i++) {
    await app.settle();
    const c = (await readCard(app))!;
    titles.push(c.title);
    // Fully on screen, never under the edges.
    expect(c.box.x).toBeGreaterThanOrEqual(0);
    expect(c.box.y).toBeGreaterThanOrEqual(0);
    expect(c.box.x + c.box.w).toBeLessThanOrEqual(c.vw + 0.5);
    expect(c.box.y + c.box.h).toBeLessThanOrEqual(c.vh + 0.5);
    if (shots) await app.page.screenshot({ path: `${shots}/${testInfo.project.name}-whats-new-${i + 1}.png` });
    if (c.buttons.includes(app.t('Done'))) {
      await press(app, app.t('Done'));
      break;
    }
    await press(app, app.t('Next'));
  }
  expect(titles).toEqual([
    'To-dos, made simple',
    'Add gear in one go',
    'A contract in a few taps',
    'Only what a gig needs',
    'Lyrics that follow the song',
    'Pause, and pick up from there',
    'The next date, beside Home',
  ].map((title) => app.t(title)));
  await expect(app.page.locator('[data-whats-new]')).toHaveCount(0);

  // Seen for this release: not again at the next launch.
  await app.page.reload();
  await app.settle();
  await app.page.waitForTimeout(1500);
  await expect(app.page.locator('[data-whats-new]')).toHaveCount(0);
});

test('@smoke who closed the cards of the release before sees the new ones, once', async ({ app }) => {
  await turnOn(app);
  await cardsUp(app);
  await press(app, app.t('Skip'));
  // This device as the release before left it: its cards closed.
  const seen = await app.page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('bw:whats-new:'))!;
    const now = localStorage.getItem(key);
    localStorage.setItem(key, '2026-12-no-signal');
    return now;
  });
  expect(seen).not.toBe('2026-12-no-signal');
  await app.page.reload();
  await cardsUp(app);
  expect((await readCard(app))!.title).toBe(app.t('To-dos, made simple'));
  await press(app, app.t('Skip'));
  await app.page.reload();
  await app.settle();
  await app.page.waitForTimeout(1500);
  await expect(app.page.locator('[data-whats-new]')).toHaveCount(0);
});

test('@smoke the guided tour comes first; What’s new waits until it is closed', async ({ app }) => {
  await turnOn(app, { tour: true });
  await app.page.waitForFunction(() => !!document.querySelector('[data-guided-tour] [role="dialog"] h2'), null, { timeout: 30_000 });
  expect(await app.page.locator('[data-whats-new]').count()).toBe(0);
  await app.page.evaluate((label) => {
    const x = [...document.querySelectorAll<HTMLButtonElement>('[data-guided-tour] button')].find((b) => b.getAttribute('aria-label') === label);
    x?.click();
  }, app.t('Close tour'));
  await cardsUp(app);
  await press(app, app.t('Skip'));
  await expect(app.page.locator('[data-whats-new]')).toHaveCount(0);
});

test('the "New" badge on Add song goes once it is opened', async ({ app }) => {
  await turnOn(app);
  await cardsUp(app);
  await press(app, app.t('Skip'));
  await openRepertoire(app);
  const add = app.page.getByRole('button', { name: new RegExp(`^${app.t('Add song')}`) }).filter({ visible: true }).first();
  await expect(add.locator('[data-new-badge]')).toBeVisible();
  await add.click();
  await expect(app.page.getByRole('dialog', { name: app.t('Add song', { context: 'title' }) }).filter({ visible: true })).toBeVisible();
  // Gone for good, also at the next launch.
  await app.page.reload();
  await openRepertoire(app);
  await expect(add).toBeVisible();
  await expect(app.page.locator('[data-new-badge]')).toHaveCount(0);
});

/**
 * Hub 29 Nov: "Smaller things" with 6 lines nearly fills a 390 pt phone. On
 * the smallest screens the card's text scrolls inside it and Skip, Back,
 * Next / Done stay whole on screen and tappable, on every card.
 */
test('@smoke on the smallest screens the text scrolls and Skip, Back, Next stay in view', async ({ app }, testInfo) => {
  const p = testInfo.project.name;
  test.skip(!['phone-portrait', 'android', 'phone-landscape', 'duo-closed-landscape'].includes(p), 'small screens only');
  // iPhone SE size on the portrait phones.
  if (p === 'phone-portrait' || p === 'android') await app.page.setViewportSize({ width: 375, height: 667 });
  await turnOn(app, { all: true });
  await cardsUp(app);
  for (let i = 0; i < 10; i++) {
    await app.settle();
    const r = await app.page.evaluate(() => {
      const card = document.querySelector<HTMLElement>('[data-whats-new] [role="dialog"]')!;
      const c = card.getBoundingClientRect();
      const buttons = [...card.querySelectorAll<HTMLButtonElement>('button')].filter((b) => /^(Skip|Back|Next|Done)$/.test(b.textContent?.trim() ?? ''));
      return {
        title: card.querySelector('h2')?.textContent ?? '',
        bad: buttons
          .map((b) => {
            const x = b.getBoundingClientRect();
            const inView = x.top >= 0 && x.left >= 0 && x.bottom <= window.innerHeight + 0.5 && x.right <= window.innerWidth + 0.5;
            const inCard = x.top >= c.top - 0.5 && x.bottom <= c.bottom + 0.5;
            const t = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
            const onTop = !!t && (t === b || b.contains(t));
            return inView && inCard && onTop ? null : `${b.textContent?.trim()} (inView ${inView}, inCard ${inCard}, onTop ${onTop})`;
          })
          .filter(Boolean),
        done: buttons.some((b) => b.textContent?.trim() === 'Done'),
      };
    });
    expect(r.bad, `card "${r.title}"`).toEqual([]);
    const shots = process.env.WHATS_NEW_SHOTS;
    if (shots) await app.page.screenshot({ path: `${shots}/${p}-small-${i + 1}.png` });
    if (r.done) break;
    await press(app, app.t('Next'));
  }
});
