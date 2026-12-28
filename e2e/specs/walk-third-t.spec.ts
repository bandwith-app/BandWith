import { test, expect } from '../fixtures';
import { shot } from '../support/b2';
import { openHubPage } from '../support/hub';
import { openCreate } from '../support/flows';
import { largeText } from '../support/largeText';

/**
 * Third walk, walker T (3-T): T3, the sub's answers on a phone on its side with
 * large text; T2; and two things noticed at 200% on a 360 phone: New gig's past
 * days, and the faces on Home. German unless BW_LANG says otherwise.
 */
test.use({ lang: (process.env.BW_LANG || 'de') as 'en' });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone-portrait', 'sets its own screen'));

test.describe('on its side', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('walk 3-T T3: the answers stay a third of the screen at most', async ({ app }) => {
    await openHubPage(app, 'Sub gigs');
    await largeText(app);
    const answers = app.page.locator('[data-deputy-answers]').first();
    await answers.scrollIntoViewIfNeeded();
    const look = () => answers.evaluate((el) => ({ stuck: getComputedStyle(el).position === 'sticky', share: el.getBoundingClientRect().height / window.innerHeight }));
    await expect.poll(async () => { const a = await look(); return !a.stuck || a.share <= 0.34; }).toBe(true);
    await shot(app, `walk-3T3-answers-${app.locale}`);
  });
});

test.describe('a 360 phone', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('walk 3-T: New gig’s days stay apart at 200%', async ({ app }) => {
    await openCreate(app, 'New gig');
    await largeText(app);
    const month = app.page.locator('[data-month-days] ~ *, [data-bw-heatmap]').filter({ visible: true }).first();
    await month.scrollIntoViewIfNeeded();
    await shot(app, `walk-3T-days-${app.locale}`);
    // The numbers of a week: room between one and the next.
    const closest = await app.page.evaluate(() => {
      const boxes = [...document.querySelectorAll('button[aria-label]')]
        .filter((b) => /20\d\d/.test(b.getAttribute('aria-label')!) && (b as HTMLElement).offsetParent)
        .map((b) => {
          const words = b.querySelector('span') ?? b;
          const r = document.createRange();
          r.selectNodeContents(words);
          return r.getBoundingClientRect();
        })
        .filter((r) => r.width > 0 && r.left >= 0 && r.right <= innerWidth);
      let min = 99;
      for (const a of boxes) for (const b of boxes) if (b.left > a.left && Math.abs(a.top - b.top) < 4) min = Math.min(min, b.left - a.right);
      return min;
    });
    expect(closest).toBeGreaterThanOrEqual(5);
  });

  test('walk 3-T: the faces on Home at 200%', async ({ app }) => {
    await largeText(app);
    const faces = app.page.locator('[data-faces]').first();
    await faces.scrollIntoViewIfNeeded();
    await shot(app, `walk-3T-faces-${app.locale}`);
    // No face over the next, and its letters inside it.
    expect(await faces.evaluate((el) => [...el.children].every((face, i, all) => {
      const box = face.getBoundingClientRect();
      const next = all[i + 1]?.getBoundingClientRect();
      return face.scrollWidth <= face.clientWidth && (!next || next.top > box.top + 4 || next.left >= box.right);
    }))).toBe(true);
  });
});

for (const [view, viewport] of [['phone-390', { width: 390, height: 844 }], ['tablet-1024', { width: 1024, height: 768 }]] as const) {
  test.describe(view, () => {
    test.use({ viewport });

    test(`walk 3-T T2: "You left" is a line to read, gone once seen (${view})`, async ({ app }) => {
      const { page } = app;
      await app.editDb((db, { me }) => {
        db.notifications.push({
          id: 'n-left', user_id: me, band_id: '99999999-0000-4000-8000-000000000001', type: 'member_left',
          title: 'You left The Low Tide', body: 'You’re no longer in The Low Tide.', data: { left_self: true, skip_push: true },
          read: true, created_at: new Date('2026-11-16T09:59:00+01:00').toISOString(),
        });
      });
      const bell = page.getByRole('button', { name: new RegExp(app.t('Notifications')) }).filter({ visible: true }).first();
      await bell.click();
      const line = page.getByText('You left The Low Tide').filter({ visible: true }).first();
      await expect(line).toBeVisible();
      await line.click();
      await expect(page.getByRole('button', { name: app.t('Open members') })).toHaveCount(0);
      await shot(app, `walk-3T2-left-${view}-${app.locale}`);
      await page.getByRole('button', { name: app.t('Close notifications') }).filter({ visible: true }).first().click();
      await expect.poll(async () => (await app.readDb()).notifications.some((n) => n.id === 'n-left')).toBe(false);
    });

  });
}
