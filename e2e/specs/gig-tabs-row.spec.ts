import { test, expect } from '../fixtures';
import { eventDetail, openEvent, SEED } from '../support/flows';

/**
 * A gig beside its chat on a landscape tablet: its tabs stay on one row that
 * scrolls sideways (they wrapped, "Money" alone on a second line), and the
 * open one is in view. Every language: the names' lengths differ.
 */
for (const lang of ['en', 'it', 'es', 'fr', 'de', 'pt'] as const)
  test.describe(`gig tabs · ${lang}`, () => {
    test.use({ lang });
    test('one row beside the chat, the open tab in view', async ({ app }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'the gig has tabs, with its chat beside it, on a landscape tablet');
      await app.tab('Calendar');
      await openEvent(app, SEED.wedding);
      const tabs = eventDetail(app).getByRole('tablist', { name: app.t('Gig workspace') });
      const inView = async (name: string) => {
        const row = (await tabs.boundingBox())!;
        const tab = (await tabs.getByRole('tab', { name: app.t(name), exact: true }).boundingBox())!;
        expect(row.height, 'one row').toBeLessThan(60);
        expect(tab.x, `${name} in view`).toBeGreaterThanOrEqual(row.x - 1);
        expect(tab.x + tab.width, `${name} in view`).toBeLessThanOrEqual(row.x + row.width + 1);
      };
      await eventDetail(app).getByRole('button', { name: new RegExp(app.t('Event chat'), 'i') }).first().click();
      await expect(app.page.locator('.bw-chat-detail').last()).toBeVisible();
      await app.settle();
      for (const name of ['MONEY', 'OVERVIEW', 'RIDER & STAGE', 'SETLIST']) {
        await tabs.getByRole('tab', { name: app.t(name), exact: true }).click();
        await app.settle();
        await inView(name);
      }
      // The column is no wider than its content, and nothing on the page scrolls sideways.
      expect(await eventDetail(app).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    });
  });
