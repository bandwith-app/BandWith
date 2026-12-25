import { expect } from '../fixtures';
import type { App } from '../fixtures';
import { escapeRe, eventDetail, eventOption, eventOptionRows, openEvent, quoteMenu, quoteMore, quotePage, SEED } from '../support/flows';
import { quote } from './quote.model.ts';
import { stepsFor, type Ctx } from './steps.ts';

const QUOTE_ID = '10000384-0000-4000-8000-000000000900';
const EVENT = SEED.quoteDraft; // "40th birthday party"
const JAZZ = SEED.tentativeGig;

const btn = (app: App, name: string, exact = true) =>
  app.page.getByRole('button', { name: app.t(name), exact }).filter({ visible: true });

async function dbQuote(app: App) {
  const db = await app.readDb();
  return db.quotes.find((q) => q.id === QUOTE_ID)!;
}
async function dbEvent(app: App, title: string) {
  const db = await app.readDb();
  return db.events.find((e) => e.title === title);
}

/** The quote's row in the Quotes list. */
const quoteRow = (app: App) => app.page.getByRole('button', { name: new RegExp(`${escapeRe(EVENT)}.*Rachel Kim`) }).filter({ visible: true }).first();

/** Marking it as sent closes the quote, back on the list: open it again, as a user would. */
async function reopenQuote(app: App) {
  await app.settle();
  if (await quoteRow(app).isVisible()) {
    await quoteRow(app).click();
    await app.settle();
  }
}

const answerButtons = (app: App) => [btn(app, 'Declined'), btn(app, 'Accepted')];

/** The event's title for this run: the converted quote or Jazz Club Night. */
const current = (c: Ctx) => String(c.data.title ?? EVENT);

export const quoteSteps = stepsFor(quote, {
  states: {
    home: async ({ app }) => {
      await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible();
    },
    draft: async ({ app }) => {
      await expect(app.page.getByText('Q-2026-0012').first()).toBeVisible();
      await expect((await quoteMenu(app)).getByRole('menuitem', { name: new RegExp(`^${app.t('Mark as sent')}`) })).toBeVisible();
      await app.page.keyboard.press('Escape');
      for (const b of answerButtons(app)) await expect(b).toHaveCount(0);
      await app.check('quote draft');
    },
    sent: async ({ app }) => {
      await expect(app.page.getByText(app.t('Client answered by phone or in person?'))).toBeVisible();
      for (const b of answerButtons(app)) await expect(b).toBeVisible();
      await expect(app.page.getByTestId('quote-state').filter({ visible: true }).last()).not.toHaveText(app.t('Not sent yet'));
      expect((await dbQuote(app)).status).toBe('sent');
      await app.check('quote sent');
    },
    declined: async ({ app }) => {
      await expect(app.page.getByText(app.t('Declined')).first()).toBeVisible();
      for (const b of answerButtons(app)) await expect(b).toHaveCount(0);
      expect((await dbQuote(app)).status).toBe('declined');
      await app.check('quote declined');
    },
    accepted: async ({ app }) => {
      // The gig first, as in the list; the deposit is marked from its row.
      await expect(btn(app, 'Mark deposit received')).toBeVisible();
      await expect(btn(app, 'Create gig from quote')).toBeVisible();
      await expect(btn(app, 'Prepare contract')).toBeVisible();
      expect((await dbQuote(app)).status).toBe('accepted');
      await app.check('quote accepted');
    },
    contractForm: async ({ app }) => {
      await expect(app.page.getByText(app.t('Read it, then send it')).first()).toBeVisible();
      await expect(app.page.getByTestId('contract-paper')).toContainText(`Performance agreement · ${EVENT}`);
      await app.check('new contract');
    },
    contract: async ({ app }) => {
      await expect(app.page.getByText(`Performance agreement · ${EVENT}`).first()).toBeVisible();
      const db = await app.readDb();
      expect(db.contracts.some((k) => String(k.title).includes(EVENT))).toBe(true);
      await app.check('contract created');
    },
    gig: async (c) => {
      const { app } = c;
      await expect(eventDetail(app)).toBeVisible();
      await expect(eventDetail(app).getByRole('heading', { name: new RegExp(escapeRe(EVENT), 'i') }).first()).toBeVisible();
      expect(await eventOptionRows(app), 'Options has Revert to quote').toContain('revert');
      const ev = await dbEvent(app, EVENT);
      expect(ev?.status).toBe('confirmed');
      expect((await dbQuote(app)).converted_to_event_id).toBe(ev?.id);
      await app.check('gig from quote');
    },
    rider: async ({ app }) => {
      await expect(app.page.getByRole('button', { name: app.t('CREATE RIDER') }).filter({ visible: true }).first()).toBeVisible();
      await app.check('rider & stage of the new gig');
    },
    revertPrompt: async ({ app }) => {
      const g = app.page.getByRole('dialog', { name: app.t('Revert to quote?') });
      await expect(g).toBeVisible();
      await expect(g.getByRole('button', { name: app.t('Revert to quote'), exact: true })).toBeVisible();
      // The sheet's X and its Cancel both say Keep the gig.
      await expect(g.getByRole('button', { name: app.t('Keep the gig'), exact: true }).last()).toBeVisible();
    },
    quoteAgain: async (c) => {
      const { app } = c;
      await expect(eventDetail(app).getByRole('button', { name: app.t('CONFIRM AS GIG') })).toBeVisible();
      expect(await eventOptionRows(app), 'no Revert to quote').not.toContain('revert');
      await expect.poll(async () => (await dbEvent(app, EVENT))?.status).toBe('tentative');
      await expect.poll(async () => (await dbQuote(app)).status).toBe('sent');
      await app.check('back to a quote');
    },
    tentativeQuote: async (c) => {
      const { app } = c;
      c.data.title = JAZZ;
      await expect(eventDetail(app).getByRole('button', { name: app.t('CONFIRM AS GIG') })).toBeVisible();
      expect(await eventOptionRows(app), 'no Revert to quote').not.toContain('revert');
      await app.check('tentative gig (quote)');
    },
    confirmed: async (c) => {
      const { app } = c;
      await expect(app.page.getByText(app.t('Quote confirmed as Gig!'))).toBeVisible();
      await expect(btn(app, 'UNDO')).toBeVisible();
      await expect.poll(async () => (await dbEvent(app, current(c)))?.status).toBe('confirmed');
    },
    undone: async (c) => {
      await expect.poll(async () => (await dbEvent(c.app, current(c)))?.status).toBe('tentative');
    },
    noRevert: async ({ app }) => {
      await expect(eventDetail(app)).toBeVisible();
      expect(await eventOptionRows(app), 'no Revert to quote').not.toContain('revert');
      await app.check('no revert to quote');
    },
  },
  events: {
    OPEN_DRAFT_QUOTE: async ({ app }) => {
      await app.page.getByRole('button', { name: new RegExp(`${escapeRe(EVENT)}.*Q-2026-0012`) }).first().click();
      await app.settle();
      // Home's quote row opens the quote itself (UX audit 12-15 A-11); a list row still opens it from the list.
      const sent = quotePage(app);
      const row = app.page.getByRole('button', { name: new RegExp(`${escapeRe(EVENT)}.*Rachel Kim`) }).first();
      await expect(sent.or(row).first()).toBeVisible();
      if (!(await sent.isVisible())) {
        await row.click();
        await app.settle();
      }
    },
    MARK_SENT: async ({ app }) => {
      await quoteMore(app, 'Mark as sent');
      await app.settle();
    },
    CLIENT_DECLINES: async ({ app }) => {
      await btn(app, 'Declined').click();
      await expect(app.page.getByText(app.t('Marked as declined'), { exact: true })).toBeVisible();
      // The quote stays open, with the answer and its Undo (144).
      await app.settle();
    },
    CLIENT_ACCEPTS: async ({ app }) => {
      await btn(app, 'Accepted').click();
      // 12-20 #142: no gig yet, so none is said to be confirmed; the quote stays open on its answer.
      await expect(app.page.getByText(app.t('Quote accepted. Next: create the gig.'))).toBeVisible();
      // The quote stays open, with the answer and its Undo (144).
      await app.settle();
    },
    CREATE_GIG: async ({ app }) => {
      await btn(app, 'Create gig from quote').click();
      await expect(app.page.getByText(app.t('Gig created from the quote')).or(app.page.getByText(app.t('Gig confirmed'))).first()).toBeVisible();
      await app.settle();
    },
    PREPARE_CONTRACT: async ({ app }) => {
      await btn(app, 'Prepare contract').click();
      await app.settle();
    },
    CREATE_CONTRACT: async ({ app }) => {
      await app.page.getByRole('button', { name: app.t('Save for later'), exact: true }).filter({ visible: true }).last().click();
      await app.settle();
    },
    OPEN_RIDER: async ({ app }) => {
      const tab = eventDetail(app).getByRole('tab', { name: new RegExp(`^${escapeRe(app.t('Rider & stage'))}$`, 'i') });
      if (await tab.count()) await tab.click();
      else await eventDetail(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('OPEN'))}: ${escapeRe(app.t('RIDER & STAGE'))}`, 'i') }).click();
      await app.settle();
    },
    REVERT: ({ app }) => eventOption(app, 'Revert to quote'),
    KEEP_GIG: async ({ app }) => {
      const g = app.page.getByRole('dialog', { name: app.t('Revert to quote?') });
      await g.getByRole('button', { name: app.t('Keep the gig'), exact: true }).last().click();
      await expect(g).toBeHidden();
    },
    CONFIRM_REVERT: async ({ app }) => {
      await app.page.getByRole('dialog', { name: app.t('Revert to quote?') }).getByRole('button', { name: app.t('Revert to quote'), exact: true }).click();
      await app.settle();
    },
    CONFIRM_AS_GIG: async ({ app }) => {
      await eventDetail(app).getByRole('button', { name: app.t('CONFIRM AS GIG') }).click();
    },
    UNDO: async ({ app }) => {
      await btn(app, 'UNDO').click();
      await app.settle();
    },
    OPEN_TENTATIVE: ({ app }) => openEvent(app, JAZZ),
    OPEN_PAST_GIG: async ({ app }) => {
      await app.tab('Calendar');
      await app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
      await app.page.getByPlaceholder(app.t('Search title, venue, city, client…')).filter({ visible: true }).first().fill('Summer Fest');
      await app.settle();
      await app.page.getByRole('dialog', { name: app.t('Search events') }).last().getByRole('button', { name: /Summer Fest Opening/i }).first().click();
      await app.settle();
    },
    OPEN_REHEARSAL: ({ app }) => openEvent(app, SEED.rehearsalTomorrow),
  },
});

