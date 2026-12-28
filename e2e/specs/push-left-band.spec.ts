import { test, expect, type App } from '../fixtures';
import { DUO_BOOK } from '../support/devices';

/**
 * Walk I, what reaches people about a band somebody has left:
 * I3 a direct chat with them said "only available with band admins",
 * I4 "Left the band" was tagged "Invite",
 * I5 an old notification from a band I left opened the current band's Quotes: "This quote was deleted."
 * The screens are kept in e2e/.results/shots.
 */
const shot = async (app: App, name: string) => {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/walk-${name}.png` });
};

const views = [
  { name: 'phone-390', use: {} },
  { name: 'tablet-1024', use: { viewport: { width: 1024, height: 768 } } },
  { name: 'duo-book', use: { viewport: { width: 951, height: 669 }, duo: { posture: 'book' as const, regions: DUO_BOOK } } },
  { name: 'phone-390-de', use: { lang: 'de' as const } },
];

for (const view of views) {
  test.describe(view.name, () => {
    test.use(view.use);
    // The views are set here: one run, on the phone project only.
    test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone-portrait'));

    test('a band somebody left: the chat, the notice and an old push say what happened', async ({ app }) => {
      await app.editDb((db, { me }) => {
        const marta = db.profiles.find((p) => p.email === 'marta@example.com')!;
        db.band_members = db.band_members.filter((m) => m.user_id !== marta.id);
        db.notifications.push({
          id: 'e2e00000-0000-4000-8000-0000000f1000', user_id: me, band_id: db.bands[0].id, type: 'member_left', title: 'Left the band (walk)',
          body: `${marta.full_name} · ${db.bands[0].name}`, data: { member_user_id: marta.id }, read: false, archived: false, priority: 'normal',
          created_at: new Date().toISOString(),
        });
      });

      // I5: the push of a band that is not one of mine.
      await app.page.evaluate(() => window.dispatchEvent(new CustomEvent('push-navigate', {
        detail: { screen: 'quotes', quoteId: 'e2e00000-0000-4000-8000-0000000e1000', bandId: 'e2e00000-0000-4000-8000-0000000a9999' },
      })));
      await expect(app.page.getByText(app.t('You’re no longer in that band.'))).toBeVisible({ timeout: 15_000 });
      await expect(app.page.getByText(app.t('This quote was deleted.'))).toHaveCount(0);
      await shot(app, `I5-left-band-push-${view.name}`);

      // I4: the notice.
      await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).filter({ visible: true }).first().click();
      await app.page.getByRole('button', { name: /Left the band \(walk\)/ }).filter({ visible: true }).first().click();
      await expect(app.page.getByText(app.t('Members'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await shot(app, `I4-left-the-band-${view.name}`);

      // I3: the direct chat with them.
      await app.page.goto('/');
      await app.tab('Chat');
      await app.page.getByRole('button', { name: /^Marta/ }).filter({ visible: true }).first().click();
      await expect(app.page.getByText(new RegExp(app.t('{name} is no longer in the band.', { name: '.*' }))).filter({ visible: true }).first()).toBeVisible();
      await shot(app, `I3-chat-left-member-${view.name}`);
    });
  });
}
