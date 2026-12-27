import { test, expect, DB_KEY, type App } from '../fixtures';
import { besideList, openHubPage } from '../support/hub';

/**
 * 12-20 feedback, block 6 (Contracts & docs), on every device:
 * #167 the send screen opens on the ways to send (Email, Copy link, WhatsApp)
 * with the PDF preview under them (review M1: a contract goes out as its
 * client link); #166 a signed contract offers its signed copy;
 * #170 a contract whose gig moved says so and offers Update and send again.
 */

const doc = (app: App, title: string) => app.page.getByRole('heading', { name: title, exact: true }).first();

test('Contracts: send screen, signed copy, gig moved', async ({ app }) => {
  // The wedding's contract still carries the date before the gig moved a week.
  await app.page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k) || '{}');
    const wedding = (d.contracts as { title: string; event_date: string }[]).find((c) => c.title === 'Wedding performance agreement')!;
    const day = new Date(`${wedding.event_date.slice(0, 10)}T12:00:00`);
    day.setDate(day.getDate() - 7);
    wedding.event_date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    localStorage.setItem(k, JSON.stringify(d));
  }, DB_KEY);
  await app.page.reload();
  await openHubPage(app, 'Contracts & docs');

  // #167: Send opens on the ways to send it.
  await doc(app, 'Spring gala agreement').click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Resend'), exact: true }).last().click();
  await app.settle();
  const ways = app.page.getByRole('group', { name: app.t('How to send it') });
  // 2.0: the email is the button at the bottom, with who receives it beside it.
  await expect(app.page.getByRole('button', { name: app.t('Send by email'), exact: true })).toBeInViewport();
  await expect(ways.getByRole('button', { name: app.t('WhatsApp'), exact: true })).toBeEnabled();
  await expect(ways.getByRole('button', { name: app.t('Copy link'), exact: true })).toBeEnabled();
  await expect(app.page.getByText(app.t('BandWith emails the client a link to the contract, with the PDF on its page.'))).toBeVisible();
  await expect(app.page.getByRole('button', { name: app.t('Preview the PDF') })).toBeVisible();
  await app.check('contract send screen: ways to send first');
  await app.page.keyboard.press('Escape');
  await app.settle();

  // #166 and #170 on the wedding: signed, and its gig moved since. (Beside the list, its row is there already.)
  if (!(await besideList(app))) await app.page.keyboard.press('Escape');
  await app.settle();
  await doc(app, 'Wedding performance agreement').click();
  await app.settle();
  await expect(app.page.getByTestId('gig-moved').last()).toBeVisible();
  await expect(app.page.getByRole('button', { name: app.t('Update and send again') }).last()).toBeVisible();
  await expect(app.page.getByRole('button', { name: app.t('Attach the signed copy'), exact: true }).last()).toBeVisible();
  await app.check('signed contract: gig moved, attach the signed copy');
});

/**
 * Review H2: on a 320 px phone the longest labels (German "Unterschriebene
 * Kopie anhängen", "Aktualisieren und erneut senden") wrap inside their
 * buttons; nothing runs out of the screen.
 */
test.describe('Contracts at 320 px in German', () => {
  test.use({ lang: 'de' });

  test('signed contract whose gig moved: every button fits', async ({ app }) => {
    await app.page.evaluate((k) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const wedding = (d.contracts as { title: string; event_date: string }[]).find((c) => c.title === 'Wedding performance agreement')!;
      const day = new Date(`${wedding.event_date.slice(0, 10)}T12:00:00`);
      day.setDate(day.getDate() - 7);
      wedding.event_date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      localStorage.setItem(k, JSON.stringify(d));
    }, DB_KEY);
    await app.page.setViewportSize({ width: 320, height: 700 });
    await app.page.reload();
    await openHubPage(app, 'Contracts & docs');
    await doc(app, 'Wedding performance agreement').click();
    await app.settle();
    const attach = app.page.getByRole('button', { name: app.t('Attach the signed copy'), exact: true }).last();
    const update = app.page.getByRole('button', { name: app.t('Update and send again') }).last();
    await expect(attach).toBeVisible();
    await expect(update).toBeVisible();
    await app.page.evaluate(() => document.fonts.ready);
    for (const button of [attach, update, app.page.getByRole('button', { name: app.t('Keep this date') }).last()]) {
      const box = await button.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, overflow: el.scrollWidth > el.clientWidth + 1 };
      });
      expect(box.overflow).toBe(false);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(320);
    }
    await app.check('signed contract at 320 px in German: labels wrap, nothing overflows');
  });
});

/**
 * Review M1: the client's contract page (/contract.html), in the page's
 * demo mode (local development): the contract's printable fields, the PDF
 * to download, "updating" for a contract changed after sending; nothing
 * runs out of a 320 px phone.
 */
test.describe('The client\'s contract page', () => {
  test('shows the contract and offers the PDF', async ({ app }) => {
    await app.page.goto('/contract.html?t=demo');
    await expect(app.page.getByRole('heading', { level: 1, name: 'Spring gala agreement' })).toBeVisible();
    await expect(app.page.getByText('Northwind Conferences')).toBeVisible();
    await expect(app.page.getByTestId('terms')).toContainText('A $1,410 deposit confirms the date');
    await expect(app.page.getByTestId('download')).toBeEnabled();
    await app.check('contract page: the contract and its PDF');
  });

  test('a contract the band is updating says so, with no PDF', async ({ app }) => {
    await app.page.goto('/contract.html?t=demo&state=updating');
    await expect(app.page.getByText('Velvet Static is updating this contract')).toBeVisible();
    await expect(app.page.getByTestId('download')).toHaveCount(0);
  });

  test('at 320 px in German nothing runs out of the screen', async ({ app }) => {
    await app.page.setViewportSize({ width: 320, height: 700 });
    await app.page.goto('/contract.html?t=demo&state=signed&l=de');
    await expect(app.page.getByTestId('signed')).toBeVisible();
    const wide = await app.page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide).toBeLessThanOrEqual(320);
  });
});
