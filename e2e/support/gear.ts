import path from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import type { App } from '../fixtures';
import { escapeRe, eventDetail } from './flows';

/** Gear & inventory: the one-field Add, an item's page, and a gig's kit. */

export const seen = (l: Locator) => l.filter({ visible: true }).first();

/** Saves the screen: e2e/.results/shots/<name>--<profile>.png (CI uploads the folder). */
export async function shot(app: App, name: string) {
  await app.settle();
  const info = test.info();
  // The computer runs inside the phone project, at a computer's size.
  const where = (app.page.viewportSize()?.width ?? 0) >= 1400 ? 'computer' : info.project.name;
  await app.page.screenshot({ path: path.join(info.project.outputDir, 'shots', `${name}--${where}.png`) });
}

/** The Add gear sheet (phones, Duo) or pane (tablet, computer), from the list's button. */
export async function openAddGear(app: App, button = 'Add gear') {
  await seen(app.button(button, { exact: true })).click();
  const form = seen(app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t(button)), 'i') }));
  await expect(form).toBeVisible();
  const field = form.getByLabel(app.t('What is it?'));
  await expect(field).toBeVisible();
  await app.settle();
  return { form, field };
}

/** Name, Enter: added, and the field is empty and in focus for the next one. */
export async function addByEnter(app: App, form: Locator, line: string, name = line) {
  const field = form.getByLabel(app.t('What is it?'));
  await field.fill(line);
  await field.press('Enter');
  await expect(form.getByRole('status').filter({ hasText: app.t('{name} added. What’s next?', { name }) })).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
}

/** An item open to change: its page is named after it (beside the list on two columns, over it elsewhere). */
export const itemForm = (app: App, name: string) => {
  const named = { name: new RegExp(escapeRe(name)) };
  return app.page.getByRole('dialog', named).or(app.page.getByRole('region', named)).filter({ visible: true }).last();
};

/** The Details row of a form, opened. */
export async function openDetails(app: App, form: Locator) {
  const row = form.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Details'))}`) });
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
}

/** The gig's kit: on tablets in the Rider & stage tab, on phones behind its tile. */
export async function gigKit(app: App): Promise<Locator> {
  const names = ['Gear kit', 'You bring', 'The band brings'].map((k) => escapeRe(app.t(k))).join('|');
  await expect(eventDetail(app).getByTestId('detail-tiles').or(eventDetail(app).getByRole('tablist')).filter({ visible: true }).first()).toBeVisible();
  const tile = seen(eventDetail(app).getByTestId('tile-kit'));
  if (await seen(eventDetail(app).getByTestId('detail-tiles')).count()) {
    await expect(tile).not.toContainText('…');
    await tile.click();
    const sheet = seen(app.page.getByRole('dialog', { name: new RegExp(`^(${names})`) }));
    await expect(sheet).toBeVisible();
    await app.settle();
    return sheet;
  }
  const region = eventDetail(app).getByRole('region', { name: new RegExp(`^(${names})`) });
  if (!(await region.count())) {
    const label = new RegExp(app.t('RIDER & STAGE'), 'i');
    const tab = seen(eventDetail(app).getByRole('tab', { name: label }));
    if (await tab.count()) await tab.click();
  }
  await expect(region.first()).toBeAttached();
  await region.first().scrollIntoViewIfNeeded();
  return region.first();
}

/** What the band brings, opened: under what I bring it is one row until then. */
export async function bandGear(app: App, kit: Locator): Promise<Locator> {
  const group = kit.getByRole('group', { name: app.t('The band brings'), exact: true });
  await group.getByRole('button', { name: app.t('SEE {count} ITEMS', { count: 12 }), exact: true }).click();
  await expect(group.getByRole('checkbox')).toHaveCount(12);
  return group;
}
