import { test, expect, type App } from '../fixtures';
import { escapeRe, gigTitle, leaveForm, openCreate, openForm, rehearsalTitle, systemBack } from '../support/flows';

/**
 * Create wizards (gig, quote, rehearsal): leaving one half-way with
 * something typed asks Save draft / Discard / Keep editing. Save draft puts
 * it under Drafts on Home; Discard leaves nothing behind. Leaving an
 * untouched wizard just closes it.
 */

interface Wizard {
  kind: 'gig' | 'quote' | 'rehearsal';
  item: string;
  title: string;
}

const WIZARDS: Wizard[] = [
  { kind: 'gig', item: 'New gig', title: 'Event title' },
  { kind: 'quote', item: 'New quote', title: 'Client full name' },
  { kind: 'rehearsal', item: 'New rehearsal', title: 'Name' },
];

const leaveSheet = (app: App, w: Wizard) =>
  app.page.getByRole('dialog').filter({ hasText: app.t(`Save this ${w.kind} as a draft?`) });

/** The wizard's first text field, by placeholder or label (the composer labels it). */
const titleField = (app: App, w: Wizard) =>
  w.kind === 'gig' ? gigTitle(app) :
  w.kind === 'rehearsal' ? rehearsalTitle(app) :
  app.page
    .getByPlaceholder(app.t(w.title))
    .or(app.page.getByRole('textbox', { name: app.t(w.title), exact: true }))
    .filter({ visible: true })
    .first();

async function startAndType(app: App, w: Wizard, text: string) {
  await openCreate(app, w.item);
  await titleField(app, w).fill(text);
}

const closeWizard = (app: App, w: Wizard) => leaveForm(app, w.kind);

for (const w of WIZARDS) {
  test.describe(`${w.kind} wizard`, () => {
    test(`✕ half-way asks; Keep editing returns; Save draft puts it under Drafts`, async ({ app }) => {
      const name = `Harbour ${w.kind} draft`;
      await startAndType(app, w, name);
      await closeWizard(app, w);
      await expect(leaveSheet(app, w)).toBeVisible();
      await app.check(`${w.kind}: save as draft?`);

      await leaveSheet(app, w).getByRole('button', { name: app.t('Keep editing'), exact: true }).last().click();
      await expect(leaveSheet(app, w)).toBeHidden();
      await expect(openForm(app, w.kind)).toBeVisible();

      // System Back never loses what was typed: one page, so it asks right away.
      await systemBack(app);
      await expect(leaveSheet(app, w), 'system Back asks too').toBeVisible();
      await leaveSheet(app, w).getByRole('button', { name: app.t('Save draft'), exact: true }).click();
      await expect(leaveSheet(app, w)).toBeHidden();
      await app.settle();
      await app.tab('Home');
      await expect(app.page.getByRole('button', { name: new RegExp(escapeRe(name), 'i') }).first()).toBeVisible();
      await app.check(`${w.kind}: draft on Home`);
    });

    test('Discard leaves nothing behind', async ({ app }) => {
      const name = `Discarded ${w.kind}`;
      await startAndType(app, w, name);
      await closeWizard(app, w);
      await leaveSheet(app, w).getByRole('button', { name: app.t('Discard'), exact: true }).click();
      await expect(leaveSheet(app, w)).toBeHidden();
      await expect(openForm(app, w.kind)).toHaveCount(0);
      await app.tab('Home');
      await expect(app.page.getByText(name)).toHaveCount(0);
    });

    test('an untouched wizard just closes', async ({ app }) => {
      await openCreate(app, w.item);
      await closeWizard(app, w);
      await expect(openForm(app, w.kind)).toHaveCount(0);
      await expect(leaveSheet(app, w)).toHaveCount(0);
    });
  });
}

// The Quotes card opens the wizard too (its own chunk, loaded on demand).
test.describe('quote wizard from the Quotes card', () => {
  test('@smoke New quote opens the wizard; closing it goes back to the list', async ({ app }, testInfo) => {
    // Laptop pose: Home has no Quotes card to tap (the fold layout).
    test.skip(testInfo.project.name === 'duo-laptop', 'no Quotes card on the laptop-pose Home');
    const w = WIZARDS.find((x) => x.kind === 'quote')!;
    await app.page.getByRole('button', { name: new RegExp(app.t('ACTIVE QUOTES'), 'i') }).first().click();
    await expect(app.page.getByRole('heading', { name: app.t('Quotes'), exact: true })).toBeVisible();
    await app.page.getByRole('button', { name: app.t('New quote'), exact: true }).filter({ visible: true }).first().click();
    await expect(titleField(app, w)).toBeVisible();
    await app.check('quote wizard from Quotes');
    await closeWizard(app, w);
    await expect(titleField(app, w)).toHaveCount(0);
    await expect(app.page.getByRole('heading', { name: app.t('Quotes'), exact: true })).toBeVisible();
  });
});
