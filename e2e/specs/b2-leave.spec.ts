import { test, expect } from '../fixtures';
import { discardChanges, expectQuestion, keepEditing, shot } from '../support/b2';
import { openCreate, escapeRe, isWide, pickGigDate, systemBack } from '../support/flows';
import { openChatTab, openHub, openHubPage } from '../support/hub';
import { isLaptop } from '../support/live';
import { pressItself } from '../support/tabs';
import { itemForm, openDetails } from '../support/gear';

/**
 * Dec 20 feedback, block 2 "Leaving a form": with something typed, every way
 * out asks first; Keep editing keeps the text, Discard goes.
 */

const visible = (loc: ReturnType<import('../fixtures').App['page']['locator']>) => loc.filter({ visible: true });

/** New gig, open on the client's field (phones: on the review step, folded under "Name, client & type"). */
async function newGigClient(app: import('../fixtures').App) {
  await openCreate(app, 'New gig');
  const client = app.page.getByPlaceholder(app.t('e.g. Sarah Miller or Brooklyn Bowl')).filter({ visible: true }).first();
  // Phone: the client sits on the review step, folded under "Name, client & type".
  if (!(await client.count())) {
    await pickGigDate(app);
    if (!(await isWide(app))) {
      await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('NEXT'))}$`, 'i') }).filter({ visible: true }).last().click();
      await app.settle();
    }
  }
  if (!(await client.count())) {
    const fold = app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('Name, client & type'))) }).filter({ visible: true }).first();
    await fold.click();
    await app.settle();
  }
  await expect(client).toBeVisible();
  return client;
}

test.describe('leaving a form asks', () => {
  test('@smoke 21: Edit profile, Back asks "Save your changes?"', async ({ app }) => {
    await openHub(app);
    await app.page.locator('.bw-pane-hub').getByRole('button', { name: app.t('Edit'), exact: true }).first().click();
    const name = app.page.getByLabel(app.t('Full name'));
    await expect(name).toBeVisible();
    await app.settle();
    await name.fill('Leo Marino');
    await app.page.getByRole('button', { name: app.t('Go back'), exact: true }).last().click();
    const q = await expectQuestion(app, 'Save your changes?', 'Save');
    await shot(app, '21-profile-question');
    await keepEditing(app, q);
    await expect(name).toHaveValue('Leo Marino');
    await systemBack(app);
    await discardChanges(app, await expectQuestion(app, 'Save your changes?', 'Save'));
    await expect(name).toHaveCount(0);
  });

  test('@smoke 21: the profile beside the hub (two panes): a hub page asks first; My money and pricing, over it, keep the text', async ({ app }) => {
    await openHub(app);
    // Exact: pricing's own "Signer full name" is still there while it slides out.
    const name = app.page.getByLabel(app.t('Full name'), { exact: true });
    await app.settle();
    test.skip(!(await name.count()), 'One pane: the profile covers the hub.');
    await app.settle();
    await name.fill('Leo Marino');
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('My money'))}`) }).filter({ visible: true }).first().click();
    const money = app.page.getByRole('dialog', { name: app.t('My money') });
    await expect(money).toBeVisible();
    await money.getByRole('button', { name: app.t('Close'), exact: true }).first().click();
    await expect(money).toHaveCount(0);
    await expect(name).toHaveValue('Leo Marino');
    // Rates and band settings open in front of the hub: the profile is there as typed after them.
    for (const entry of ['Pricing, fees & services', 'Band settings']) {
      await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(entry))}`) }).filter({ visible: true }).first().click();
      const close = app.page.getByRole('button', { name: app.t('Close pricing') });
      await expect(close).toBeVisible();
      await app.settle();
      await shot(app, `21-over-the-hub-${entry === 'Band settings' ? 'branding' : 'rates'}`);
      await close.click();
      await expect(close).toHaveCount(0);
      await expect(name).toHaveValue('Leo Marino');
    }
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
    const q = await expectQuestion(app, 'Save your changes?', 'Save');
    await keepEditing(app, q);
    await expect(name).toHaveValue('Leo Marino');
  });

  test('@smoke 22: personal gig, Cancel asks "Save as a draft?"', async ({ app }) => {
    await openCreate(app, 'Add personal gig');
    const title = app.page.getByPlaceholder(app.t('e.g. Solo acoustic set @ The Blue Room'), { exact: true });
    await title.fill('Hudson Yards solo set');
    await app.page.getByRole('button', { name: app.t('Cancel'), exact: true }).filter({ visible: true }).last().click();
    const q = await expectQuestion(app, 'Save as a draft?', 'Save draft');
    await shot(app, '22-personal-gig-question');
    await keepEditing(app, q);
    await expect(title).toHaveValue('Hudson Yards solo set');
    await systemBack(app);
    await discardChanges(app, await expectQuestion(app, 'Save as a draft?', 'Save draft'));
    await expect(title).toHaveCount(0);
  });

  test('@smoke 24/97: a typed new gig, the tab bar asks "Save this gig as a draft?"', async ({ app }) => {
    const client = await newGigClient(app);
    await client.fill('Dana Whitfield');
    const leave = async () => {
      const tab = app.page.getByRole('button', { name: app.t('Calendar'), exact: true }).filter({ visible: true }).first();
      // A tab bar under the composer (tablet landscape) can't be pressed: the X is the way out there.
      const pressable = (await tab.count()) > 0 && (await tab.click({ trial: true, timeout: 2000 }).then(() => true, () => false));
      if (pressable) await pressItself(tab);
      else await app.page.getByRole('button', { name: app.t('Close gig wizard'), exact: true }).filter({ visible: true }).first().click();
    };
    await leave();
    const q = await expectQuestion(app, 'Save this gig as a draft?', 'Save draft');
    await shot(app, '24-new-gig-question');
    await keepEditing(app, q);
    await expect(client).toHaveValue('Dana Whitfield');
    await leave();
    await discardChanges(app, await expectQuestion(app, 'Save this gig as a draft?', 'Save draft'));
    await expect(client).toHaveCount(0);
  });

  test('@smoke 24: a reload while typing a new gig loses nothing, the draft is on Home', async ({ app }) => {
    test.skip(isLaptop(), 'Laptop pose: Home is the next gig on the stand, without the drafts');
    const client = await newGigClient(app);
    await client.fill('Dana Whitfield');
    // Kept by itself a moment after typing (800 ms), with no question.
    await app.page.waitForTimeout(1500);
    await app.page.reload();
    await app.settle();
    await app.tab('Home');
    const draft = visible(app.page.getByRole('button', { name: new RegExp(`${escapeRe(app.t('Gig · Draft'))}.*Dana Whitfield`, 'i') })).first();
    await draft.scrollIntoViewIfNeeded();
    await expect(draft).toBeVisible();
    await shot(app, '24-draft-on-home');
  });

  test('@smoke 24: the device can’t store the draft: Save draft keeps the new gig open and says why', async ({ app }) => {
    const client = await newGigClient(app);
    await client.fill('Dana Whitfield');
    await app.page.evaluate(() => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === 'bw-event-drafts-v1') throw new DOMException('full', 'QuotaExceededError');
        real.call(this, key, value);
      };
    });
    await client.fill('Dana Whitfield and Sam');
    await app.page.getByRole('button', { name: app.t('Close gig wizard'), exact: true }).filter({ visible: true }).first().click();
    const q = await expectQuestion(app, 'Save this gig as a draft?', 'Save draft');
    await q.getByRole('button', { name: app.t('Save draft'), exact: true }).click();
    await expect(q.getByText(app.t('This device couldn’t keep the draft: it may be out of space. Keep this open, or copy your text.'))).toBeVisible();
    await shot(app, '24-draft-not-stored');
    await keepEditing(app, q);
    await expect(client).toHaveValue('Dana Whitfield and Sam');
  });

  test.describe('as a member', () => {
    test.use({ role: 'member' });

    test('@smoke 107: Propose rehearsal, Close and Back ask "Leave without saving?"', async ({ app }) => {
      await openCreate(app, 'Propose rehearsal');
      const topic = app.page.getByPlaceholder(app.t('e.g. Practice new setlist transitions'));
      await topic.fill('Tighten the horn section');
      await app.page.getByRole('button', { name: app.t('Close'), exact: true }).filter({ visible: true }).last().click();
      const q = await expectQuestion(app, 'Leave without saving?', null);
      await shot(app, '107-propose-question');
      await keepEditing(app, q);
      await expect(topic).toHaveValue('Tighten the horn section');
      await systemBack(app);
      await discardChanges(app, await expectQuestion(app, 'Leave without saving?', null));
      await expect(topic).toHaveCount(0);
    });
  });

  test('@smoke 164: new contract, Back asks "Save as a draft?" and Save draft is restored on reopening', async ({ app }) => {
    await openHubPage(app, 'Contracts & docs');
    await app.page.getByRole('button', { name: app.t('New contract'), exact: true }).filter({ visible: true }).first().click();
    const blank = () => app.page.getByRole('button', { name: app.t('Blank document'), exact: true }).filter({ visible: true }).last();
    await blank().click();
    const title = app.page.getByLabel(app.t('Document title *'));
    const client = app.page.getByLabel(app.t('Client / venue *'));
    await title.fill('Performance agreement');
    await client.fill('Emma Parker');
    await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
    const q = await expectQuestion(app, 'Save as a draft?', 'Save draft');
    await shot(app, '164-contract-question');
    await keepEditing(app, q);
    await expect(title).toHaveValue('Performance agreement');
    await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
    await (await expectQuestion(app, 'Save as a draft?', 'Save draft')).getByRole('button', { name: app.t('Save draft'), exact: true }).click();
    await expect(title).toHaveCount(0);
    // Back on the gigs, where what was left waits by name.
    await app.page.getByRole('region', { name: app.t('Not finished') }).getByRole('button', { name: /Performance agreement/ }).click();
    await expect(title).toHaveValue('Performance agreement');
    await expect(client).toHaveValue('Emma Parker');
  });

  test('@smoke 213: member detail, fee and Back ask "Save your changes?"', async ({ app }) => {
    await openHub(app);
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
    await app.settle();
    await app.page.getByRole('button', { name: 'Open Marta C.' }).click();
    await app.settle();
    const fee = app.page.getByLabel(app.t('Default fee'));
    await fee.fill('333');
    await systemBack(app);
    const q = await expectQuestion(app, 'Save your changes?', 'Save');
    await shot(app, '213-member-question');
    await keepEditing(app, q);
    await expect(fee).toHaveValue('333');
    await systemBack(app);
    await discardChanges(app, await expectQuestion(app, 'Save your changes?', 'Save'));
    await expect(fee).toHaveCount(0);
  });

  test('@smoke 226: half-typed chat text survives another chat, and "Draft:" shows on its row', async ({ app }) => {
    await openChatTab(app);
    const row = (name: string) => app.page.getByRole('button', { name: new RegExp(`^${escapeRe(name)}(,|$)`) }).first();
    const composer = app.page.getByRole('textbox', { name: app.t('Message') });
    await row('Velvet Static').click();
    await expect(composer).toBeVisible();
    await app.settle();
    await composer.fill('Yes, and maybe Thursday');
    await systemBack(app);
    await expect(composer).toHaveCount(0);
    await expect(row('Velvet Static')).toContainText(app.t('Draft: {text}', { text: 'Yes, and maybe Thursday' }));
    await shot(app, '226-chat-draft-row');
    await row('Rooftop Session').click();
    await expect(composer).toBeVisible();
    await expect(composer).toHaveValue('');
    await systemBack(app);
    await row('Velvet Static').click();
    await expect(composer).toHaveValue('Yes, and maybe Thursday');
  });

  test('@smoke 237: to-do list form, Back asks "Save this list?" and closes only the form', async ({ app }) => {
    await openHubPage(app, 'To-do lists');
    const add = app.page.getByRole('button', { name: app.t('New to-do list') }).filter({ visible: true }).first();
    await add.click();
    const name = app.page.getByLabel(app.t('List name'));
    await name.fill('Festival load-in');
    const todo = app.page.getByRole('textbox', { name: app.t('Add a to-do') }).filter({ visible: true });
    await todo.fill('Pack the truck');
    await todo.press('Enter');
    await systemBack(app);
    const q = await expectQuestion(app, 'Save this list?', 'Save');
    await shot(app, '237-todo-question');
    await keepEditing(app, q);
    await expect(name).toHaveValue('Festival load-in');
    await systemBack(app);
    await discardChanges(app, await expectQuestion(app, 'Save this list?', 'Save'));
    await expect(name).toHaveCount(0);
    // Only the form went: the To-do lists page is still there.
    await expect(visible(app.page.getByRole('button', { name: app.t('New to-do list') })).first()).toBeVisible();
  });

  test('@smoke 267: gear item form, leaving with a change asks "Save <item>?"', async ({ app }) => {
    await openHubPage(app, 'Gear & inventory');
    await app.page.getByRole('button', { name: app.t('Edit {name}', { name: 'Shure SM58' }) }).filter({ visible: true }).first().click();
    const form = itemForm(app, 'Shure SM58');
    await openDetails(app, form);
    const where = form.getByLabel(app.t('Location / who has it'));
    await expect(where).toBeVisible();
    await app.settle();
    await where.fill('Studio B, Brooklyn');
    const title = app.t('Save {name}?', { name: 'Shure SM58' });
    // The side form (wide): another row asks first. Elsewhere, or with the row
    // under the form, the form's own Back/Close: the system back asks the same.
    const other = app.page.getByRole('button', { name: app.t('Edit {name}', { name: 'DI boxes' }) }).filter({ visible: true }).first();
    const canPress = (l: typeof other) => l.click({ trial: true, timeout: 2000 }).then(() => true, () => false);
    if ((await isWide(app)) && (await other.count()) && (await canPress(other))) await other.click();
    else await systemBack(app);
    const q = await expectQuestion(app, title, 'Save');
    await shot(app, '267-gear-question');
    await keepEditing(app, q);
    await expect(where).toHaveValue('Studio B, Brooklyn');
    await systemBack(app);
    await discardChanges(app, await expectQuestion(app, title, 'Save'));
  });
});
