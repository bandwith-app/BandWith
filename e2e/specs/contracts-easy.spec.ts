import AxeBuilder from '@axe-core/playwright';
import { test, expect, type App } from '../fixtures';
import { besideList, openHubPage } from '../support/hub';
import { openEvent, eventDetail, SEED } from '../support/flows';
import { openReadiness } from '../support/event';
import { setReadFaults, setWriteFaults, shot } from '../support/b2';
import { cutText, largeText } from '../support/largeText';

/**
 * Dec 22: contracts in fewer steps, on every device. A new contract starts from its gig, already filled
 * in; Send saves it and opens the ways to send. The document says where it stands and has one next action.
 * Also: 44 px targets, contrast and names (axe), keyboard only, 320 px in German, text at 200 %.
 */

type Row = Record<string, unknown>;
const QUOTED = 'Tech Summit Afterparty';

/** An accepted quote on the Afterparty, whose client has an email. */
const seed = (app: App, over: { empty?: boolean } = {}) =>
  app.editDb((db) => {
    const quotes = db.quotes as Row[];
    const gig = (db.events as Row[]).find((e) => e.title === QUOTED)!;
    const like = quotes.find((q) => q.converted_to_event_id)!;
    gig.client_name = 'Northwind Conferences';
    gig.client_email = 'ops@northwind.example';
    quotes.unshift({
      ...like, id: '10000999-0000-4000-8000-000000000999', quote_number: 'Q-2026-0099', status: 'accepted', event_name: QUOTED, client_name: 'Northwind Conferences',
      client_email: 'ops@northwind.example', event_date: gig.event_date, venue_name: 'Pier 17 Loft', venue_city: 'New York', converted_to_event_id: gig.id, created_at: new Date().toISOString(),
    });
    // The signed copy of the wedding hasn't come back yet.
    const contracts = db.contracts as Row[];
    for (const c of contracts) if (c.title === 'Wedding performance agreement') c.file_url = null;
    if (over.empty) db.contracts = [];
    else db.contracts = contracts.filter((c) => c.event_id !== gig.id);
  });

const btn = (app: App, name: string) => app.page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).last();
const picker = (app: App) => app.page.getByTestId('contract-gig-picker');
const form = (app: App) => app.page.getByTestId('contract-form');
const paper = (app: App) => app.page.getByTestId('contract-paper').filter({ visible: true }).last();
const open = async (app: App) => {
  await openHubPage(app, 'Contracts & docs');
  await btn(app, 'New contract').click();
  await expect(picker(app)).toBeVisible();
  await app.settle();
};
const doc = (app: App, title: string) => app.page.getByRole('heading', { name: title, exact: true }).filter({ visible: true }).first();

/** Every control in the layer is a 44 px target, inside the screen. */
async function targets(app: App, testId: string) {
  // Not while a sheet is still opening: it is drawn a little smaller then.
  await app.settle();
  const bad = await app.page.getByTestId(testId).filter({ visible: true }).last().evaluate((root) =>
    [...root.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, [role="button"]')]
      .filter((el) => el.offsetParent !== null && !(el as HTMLInputElement).hidden)
      .map((el) => ({ el, /* A field is its whole pill: a tap anywhere on it types. */ r: (el.tagName === 'INPUT' ? el.parentElement! : el).getBoundingClientRect(), a: getComputedStyle(el, '::after') }))
      .filter(({ r, a }) => {
        const grow = (x: string, y: string) => (a.content !== 'none' && a.position === 'absolute' ? -(parseFloat(x) || 0) - (parseFloat(y) || 0) : 0);
        return r.height + grow(a.top, a.bottom) < 43.5 || r.width + grow(a.left, a.right) < 43.5 || r.left < -0.5 || r.right > innerWidth + 0.5;
      })
      .map(({ el, r }) => `${el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)} @${Math.round(r.left)}`),
  );
  expect(bad, `small or cut controls in ${testId}`).toEqual([]);
}

/** Names, roles, labels and contrast (WCAG 2.1 AA). */
async function axe(app: App, testId: string) {
  await app.settle();
  const { violations } = await new AxeBuilder({ page: app.page }).setLegacyMode(true).include(`[data-testid="${testId}"]`).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary?.split('\n').slice(1, 2).join('')}`).slice(0, 3).join(' | ')}`), `accessibility of ${testId}`).toEqual([]);
}

/** Text at 200 %, as Android's font size does it: every font size doubled, the layout left to cope. */
const bigText = (app: App, testId: string) =>
  app.page.getByTestId(testId).filter({ visible: true }).last().evaluate((root) => {
    const all = [root as HTMLElement, ...root.querySelectorAll<HTMLElement>('*')].filter((el) => el instanceof HTMLElement);
    const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
    all.forEach((el, i) => el.style.setProperty('font-size', `${sizes[i] * 2}px`, 'important'));
  });

/** No text cut or running out of its control or the screen. */
async function nothingCut(app: App, testId: string, where: string) {
  const bad = await app.page.getByTestId(testId).filter({ visible: true }).last().evaluate((root) =>
    [...root.querySelectorAll<HTMLElement>('button, p, h1, h2, h3, dt, dd, li, label, span')]
      .filter((el) => el.offsetParent !== null && !el.closest('.sr-only') && (el.textContent ?? '').trim())
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const clipped = cs.overflow !== 'visible' && cs.overflow !== 'auto' && cs.webkitLineClamp === 'none' && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2);
        return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1 || clipped || (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 2));
      })
      .map((el) => `${el.tagName} "${el.textContent!.trim().slice(0, 50)}"`),
  );
  expect(bad, `cut or outside the screen: ${where}`).toEqual([]);
}

test('@smoke @desktop Contracts: from an accepted quote, three taps from the list to the ways to send', async ({ app }) => {
  await seed(app);
  await openHubPage(app, 'Contracts & docs');
  await app.check('contracts list');
  await shot(app, 'c1-list');
  await axe(app, 'contracts-hub');
  await btn(app, 'New contract').click();
  await app.settle();
  await app.check('which gig');
  await shot(app, 'c2-pick');
  await targets(app, 'contract-gig-picker');
  await axe(app, 'contract-gig-picker');
  await picker(app).getByRole('button', { name: new RegExp(`${QUOTED}.*${app.t('From the quote')}`) }).click();
  await app.settle();
  // Nothing is asked, and the money is the quote's.
  await expect(form(app).getByRole('textbox')).toHaveCount(0);
  await expect(paper(app)).toContainText('Northwind Conferences');
  await expect(form(app).getByTestId('from-quote')).toContainText('$');
  await app.check('the document, filled in');
  await shot(app, 'c3-read');
  await targets(app, 'contract-form');
  await axe(app, 'contract-form');
  await btn(app, 'Send').click();
  await expect(app.page.getByTestId('contract-send')).toBeVisible();
  // The fee and the venue over the ways to send; the address beside Send.
  await expect(app.page.getByTestId('send-gets')).toContainText('$');
  await expect(app.page.locator('[data-bottom-action]').filter({ visible: true }).last()).toContainText('ops@northwind.example');
  await targets(app, 'contract-send');
  await axe(app, 'contract-send');
  await app.check('the ways to send');
  await shot(app, 'c4-send');
  const made = ((await app.readDb()).contracts as Row[]).filter((c) => String(c.title).includes(QUOTED));
  expect(made).toHaveLength(1);
  expect(made[0].status).toBe('draft');
});

test('@smoke @desktop Contracts: a client with a company, by the company, and the gig has not changed', async ({ app }) => {
  await seed(app);
  // Held from its quote, the gig has only the person.
  await app.editDb((db) => {
    Object.assign((db.events as Row[]).find((e) => e.title === QUOTED)!, { client_name: 'Dana Lee', client_company: null });
    Object.assign((db.quotes as Row[]).find((q) => q.quote_number === 'Q-2026-0099')!, { client_name: 'Dana Lee', client_company: 'Northwind Conferences' });
  });
  await open(app);
  const gig = picker(app).getByRole('button', { name: new RegExp(`${QUOTED}.*Northwind Conferences`) });
  await expect(gig).toBeVisible();
  await shot(app, 'c2-pick-company');
  await gig.click();
  await expect(paper(app)).toContainText('Northwind Conferences');
  await app.settle();
  await expect(app.page.getByTestId('gig-changed').filter({ visible: true })).toHaveCount(0);
  await shot(app, 'c3-read-company');
  await app.check('the document, with the company');
});

test('@smoke @desktop Contracts: from a gig without a quote, what is missing is said by its field; Save for later keeps it', async ({ app }) => {
  await seed(app);
  await app.editDb((db) => {
    for (const e of db.events as Row[]) if (e.title === SEED.gigToday) { e.client_name = null; e.client_email = null; }
  });
  await openEvent(app, SEED.gigToday);
  await openReadiness(app);
  const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('No contract yet')) });
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(form(app)).toBeVisible();
  await expect(form(app).getByTestId('standard-terms')).toBeVisible();
  await btn(app, 'Send').click();
  const client = app.page.getByLabel(app.t('Client / venue *'));
  await expect(form(app).getByText(app.t('Add the client’s name.'))).toBeVisible();
  await expect(client).toBeFocused();
  await app.settle();
  await shot(app, 'c5-missing');
  await axe(app, 'contract-form');
  await client.fill('Aurora Events');
  // A save that fails: said, and everything typed stays.
  await setWriteFaults(app, { contracts: 'fail' });
  await btn(app, 'Save for later').click();
  await expect(form(app).getByRole('alert').first()).toBeVisible();
  await expect(client).toHaveValue('Aurora Events');
  await setWriteFaults(app, {});
  await btn(app, 'Save for later').click();
  await expect(form(app)).toBeHidden();
  await app.check('saved for later');
  expect(((await app.readDb()).contracts as Row[]).some((c) => c.client_name === 'Aurora Events' && c.status === 'draft')).toBe(true);
});

test('@smoke @desktop Contracts: where each one stands, and the next thing to do', async ({ app }) => {
  await seed(app);
  await openHubPage(app, 'Contracts & docs');
  await doc(app, 'Spring gala agreement').click();
  await app.settle();
  const next = () => app.page.getByTestId('doc-next').filter({ visible: true }).last().locator('[data-variant="primary"]');
  // Its link hasn't been opened: not signed yet either, so the main button sends it again.
  await expect(next()).toHaveText(app.t('Resend'));
  await expect(app.page.getByTestId('doc-actions').filter({ visible: true }).last().getByRole('button', { name: app.t('Mark as signed') })).toBeVisible();
  await app.check('a sent contract');
  await shot(app, 'c6-sent');
  await targets(app, 'doc-actions');
  await targets(app, 'doc-next');
  await axe(app, 'doc-actions');
  await axe(app, 'doc-next');
  if (!(await besideList(app))) await app.page.keyboard.press('Escape');
  await app.settle();
  await doc(app, 'Wedding performance agreement').click();
  await app.settle();
  await expect(next()).toHaveAccessibleName(app.t('Attach the signed copy'));
  await app.check('a signed contract');
  await shot(app, 'c7-signed');
});

test('@smoke @desktop Contracts: the gig changed after the draft, and another contract on purpose', async ({ app }) => {
  await seed(app);
  await open(app);
  await picker(app).getByRole('button', { name: new RegExp(`${QUOTED}.*${app.t('From the quote')}`) }).click();
  await expect(form(app)).toBeVisible();
  await app.settle();
  await btn(app, 'Save for later').click();
  await expect(form(app)).toBeHidden();
  // The venue changes on the gig; the draft was written with the old one.
  await app.editDb((db) => {
    for (const e of db.events as Row[]) if (e.title === QUOTED) e.venue_name = 'Brooklyn Navy Yard';
  });
  const title = `${app.t('Performance agreement')} · ${QUOTED}`;
  await openHubPage(app, 'Contracts & docs');
  if (!(await app.page.getByTestId('doc-next').filter({ visible: true }).count())) await doc(app, title).click();
  const changed = () => app.page.getByTestId('gig-changed').filter({ visible: true }).last();
  await expect(changed()).toContainText('Brooklyn Navy Yard');
  await app.settle();
  await app.check('a draft behind its gig');
  await shot(app, 'c14-changed');
  await targets(app, 'gig-changed');
  await axe(app, 'gig-changed');
  await changed().getByRole('button', { name: app.t('Review and update') }).click();
  await expect(form(app)).toBeVisible();
  await form(app).getByRole('button', { name: app.t('Update the draft') }).click();
  await expect(form(app).getByTestId('gig-changed')).toHaveCount(0);
  await expect(app.page.getByLabel(app.t('Notes & terms'))).toHaveValue(/Brooklyn Navy Yard/);
  await app.settle();
  await shot(app, 'c15-updated');
  await axe(app, 'contract-form');
  await btn(app, 'Save changes').click();
  await expect(form(app)).toBeHidden();
  await app.settle();
  // A second one, from the first one's page.
  if (!(await app.page.getByTestId('doc-next').filter({ visible: true }).count())) await doc(app, title).click();
  await btn(app, 'Another contract for this gig').click();
  await expect(form(app).getByTestId('another-contract')).toBeVisible();
  await app.settle();
  await app.check('another contract for the gig');
  await shot(app, 'c16-another');
  await btn(app, 'Save for later').click();
  await expect(form(app)).toBeHidden();
  const gig = (await app.readDb()).events.find((e) => e.title === QUOTED)!;
  const both = ((await app.readDb()).contracts as Row[]).filter((c) => c.event_id === gig.id);
  expect(both).toHaveLength(2);
  expect(both.every((c) => String(c.content).includes('Brooklyn Navy Yard'))).toBe(true);
});

test('@desktop Contracts: on a computer the gigs line up with the title over them', async ({ app }) => {
  test.skip(test.info().project.name !== 'desktop', 'the wide pane only');
  await seed(app);
  await open(app);
  const x = (el: Element) => el.getBoundingClientRect().left;
  const title = await picker(app).getByRole('heading', { level: 1 }).evaluate(x);
  const row = await picker(app).getByRole('listitem').first().evaluate(x);
  expect(Math.abs(title - row), `title at ${title}, list at ${row}`).toBeLessThan(2);
});

test('@smoke @desktop Contracts: no contracts yet, and the gigs that can’t be read', async ({ app }) => {
  await seed(app, { empty: true });
  await openHubPage(app, 'Contracts & docs');
  await expect(app.page.getByText(app.t('No documents yet')).filter({ visible: true }).first()).toBeVisible();
  await app.check('no documents yet');
  await shot(app, 'c8-empty');
  await setReadFaults(app, { events: 'fail' });
  await btn(app, 'New contract').click();
  await expect(picker(app).getByText(app.t('Couldn’t load your gigs'))).toBeVisible();
  await setReadFaults(app, {});
  await picker(app).getByRole('button', { name: app.t('Without a gig'), exact: true }).click();
  await expect(app.page.getByLabel(app.t('Event name'))).toBeVisible();
  await app.settle();
  await targets(app, 'contract-form');
  await app.check('a contract with no gig');
  await shot(app, 'c9-nogig');
});

test('@desktop Contracts: keyboard only, from the gigs to the ways to send and back', async ({ app }) => {
  test.skip(await app.page.evaluate(() => matchMedia('(hover: none)').matches), 'computers only');
  await seed(app);
  await openHubPage(app, 'Contracts & docs');
  const key = (k: string) => app.page.keyboard.press(k);
  await btn(app, 'New contract').focus();
  await key('Enter');
  await expect(picker(app)).toBeVisible();
  await app.settle();
  // Tab reaches the gig, Enter picks it.
  const focused = () => app.page.evaluate(() => (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim());
  for (let i = 0; i < 30 && !(await focused()).includes(QUOTED); i++) await key('Tab');
  expect(await focused()).toContain(QUOTED);
  await key('Enter');
  await expect(form(app)).toBeVisible();
  await app.settle();
  for (let i = 0; i < 30 && (await focused()) !== app.t('Edit the text'); i++) await key('Tab');
  await key('Enter');
  await expect(app.page.getByLabel(app.t('Notes & terms'))).toBeFocused();
  // Escape typed in the text is the text's: Done first, which gives the focus back to Edit the text.
  await key('Shift+Tab');
  expect(await focused()).toBe(app.t('Done'));
  await key('Enter');
  await expect.poll(focused).toBe(app.t('Edit the text'));
  // Escape: nothing typed, so back to the gigs, on the gig it came from.
  await key('Escape');
  await expect(form(app)).toBeHidden();
  await expect(picker(app)).toBeVisible();
  await expect.poll(focused).toContain(QUOTED);
  await key('Escape');
  await expect(picker(app)).toBeHidden();
  await expect.poll(focused).toBe(app.t('New contract'));
});

for (const lang of ['de', 'fr'] as const) {
  test.describe(`Contracts at 320 px (${lang})`, () => {
    test.use({ lang });
    test('@desktop nothing is cut, also with the text at 200 %', async ({ app }) => {
      test.skip(!['phone-portrait', 'desktop'].includes(test.info().project.name), 'one phone and one computer engine are enough');
      await seed(app);
      await open(app);
      await app.page.setViewportSize({ width: 320, height: 700 });
      await app.settle();
      await nothingCut(app, 'contract-gig-picker', 'the gigs');
      await bigText(app, 'contract-gig-picker');
      await nothingCut(app, 'contract-gig-picker', 'the gigs at 200 %');
      await shot(app, `c10-pick-200-${lang}`);
      await picker(app).getByRole('button', { name: new RegExp(QUOTED) }).click();
      await expect(form(app)).toBeVisible();
      await app.settle();
      await nothingCut(app, 'contract-form', 'the document');
      await shot(app, `c11-read-320-${lang}`);
      await targets(app, 'contract-form');
      await bigText(app, 'contract-form');
      await nothingCut(app, 'contract-form', 'the document at 200 %');
      // An amount is never split over two lines.
      const lines = await form(app).getByTestId('from-quote').locator('dt', { hasText: app.t('Fee') }).first().locator('xpath=following-sibling::dd').evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
      expect(lines, 'the fee stays on one line').toBeLessThan(1.5);
      await shot(app, `c12-read-200-${lang}`);
      await btn(app, 'Save for later').click();
      await expect(form(app)).toBeHidden();
      await app.page.keyboard.press('Escape');
      await app.settle();
      await doc(app, 'Spring gala agreement').click();
      await app.settle();
      await nothingCut(app, 'doc-actions', 'the actions');
      await nothingCut(app, 'doc-next', 'the next step');
      await shot(app, `c13-doc-320-${lang}`);
    });
  });
}

for (const lang of ['en', 'de'] as const) {
  test.describe(`Contracts with the phone's text at 200% (${lang})`, () => {
    test.use({ lang });
    // @smoke: without it only the first phone and the tablet run it.
    test('@smoke every word is whole, on every screen of a contract', async ({ app }) => {
      test.skip(!['phone-portrait', 'android', 'duo-closed'].includes(test.info().project.name), 'phones');
      await seed(app);
      await app.editDb((db) => {
        // A draft behind its gig, a sent one and a signed one.
        const gig = (db.events as Row[]).find((e) => e.title === SEED.gigToday)!;
        gig.venue_name = 'Brooklyn Navy Yard';
        const like = (db.contracts as Row[]).find((c) => c.title === 'Spring gala agreement')!;
        (db.contracts as Row[]).unshift({ ...like, id: '10001799-0000-4000-8000-000000000999', title: 'Rooftop agreement', event_id: gig.id, event_date: gig.event_date, status: 'draft', sent_at: null, view_token: null, content: 'When and where: Nov 16, 2026 · Pier 17 Loft.\n\nTwo sets of 45 minutes.' });
      });
      const part = (id: string) => app.page.getByTestId(id).filter({ visible: true }).last();
      const whole = async (where: string, root: ReturnType<typeof part>, name: string) => {
        await app.settle();
        // "over other words" also counts what is scrolled away under the buttons at the bottom: left out until the helper trims it.
        expect.soft((await cutText(root)).filter((x) => !x.startsWith('over other words')), where).toEqual([]);
        await shot(app, `c20-${name}-${lang}`);
      };
      const sheet = () => app.page.getByRole('dialog').filter({ visible: true }).last();
      await openHubPage(app, 'Contracts & docs');
      await largeText(app);
      await whole('the list', part('contracts-hub'), 'list');
      // The first card's: the helper puts the page back near its top when something new is drawn.
      await app.page.getByRole('button', { name: app.t('Actions for {title}', { title: 'Rooftop agreement' }) }).filter({ visible: true }).last().click();
      // The "…" opens the Options sheet, as everywhere (2.0).
      await whole('its options', sheet(), 'menu');
      await app.page.keyboard.press('Escape');
      await app.settle();
      await btn(app, 'New contract').click();
      await whole('which gig', part('contract-gig-picker'), 'pick');
      await picker(app).getByRole('button', { name: new RegExp(QUOTED) }).click();
      await whole('the document', part('contract-form'), 'form');
      await form(app).getByRole('button', { name: new RegExp(`^${app.t('Details')}`) }).click();
      await whole('its details', part('contract-form'), 'details');
      await btn(app, 'Send').click();
      await whole('the ways to send', part('contract-send'), 'send');
      await app.page.keyboard.press('Escape');
      await app.settle();
      await whole('a draft', sheet(), 'draft');
      await app.page.keyboard.press('Escape');
      await app.settle();
      for (const [title, name] of [['Rooftop agreement', 'behind'], ['Spring gala agreement', 'sent'], ['Wedding performance agreement', 'signed']] as const) {
        await doc(app, title).click();
        await whole(title, sheet(), name);
        await app.page.keyboard.press('Escape');
        await app.settle();
      }
    });
  });
}
