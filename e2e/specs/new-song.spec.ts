import path from 'node:path';
import { test, expect, type App } from '../fixtures';
import { DUO_CLOSED_P, DUO_OPEN, type DuoRegions } from '../support/devices';
import { systemBack } from '../support/flows';
import { signUpSolo } from '../support/solo';

// The pictures in the dark theme too, on request.
if (process.env.E2E_DARK) test.use({ colorScheme: 'dark' });

/** The owner's drawing of Dec 30: "New song" in the + menu and on Home, the same Add song as Repertoire. */
async function shot(app: App, name: string) {
  await app.settle();
  const info = test.info();
  await app.page.screenshot({ path: path.join(process.env.E2E_SHOTS || path.join(info.project.outputDir, 'shots'), `${name}-${info.project.name}${process.env.E2E_DARK ? '-dark' : ''}.png`) });
}

const title = (app: App) => app.page.getByRole('textbox', { name: new RegExp(`^(${app.t('Title')}|${app.t('Song title')})`) }).filter({ visible: true }).first();
const line = (app: App, words: string) => app.page.getByRole('button', { name: new RegExp(`^${app.t(words)}`) }).filter({ visible: true }).last();
const calendar = (app: App) => app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first();

async function fromPlus(app: App, words = 'New song') {
  await app.tab('Create');
  await line(app, words).click();
  await app.settle();
  await expect(title(app)).toBeVisible();
}

/** Every way out returns to the page the person was on. */
async function closes(app: App, how: 'back' | 'button') {
  if (how === 'back') await systemBack(app);
  else await app.page.getByRole('button', { name: new RegExp(`^(${app.t('Back')}|${app.t('Close')}|${app.t('Close the editor')})$`) }).filter({ visible: true }).last().click();
  await app.settle();
  await expect(title(app)).toBeHidden();
}

/** The device turns (a Duo folds or unfolds) and back again. */
async function turnAndBack(app: App, between: () => Promise<void>) {
  const size = app.page.viewportSize()!;
  const duo = test.info().project.name.startsWith('duo');
  const to = async (w: number, h: number, regions?: DuoRegions) => {
    await app.page.setViewportSize({ width: w, height: h });
    if (regions) {
      await app.page.evaluate(
        ([r, vw, vh]) => (window as unknown as { __bwApplyRegions: (x: unknown) => void }).__bwApplyRegions({ ...(r as object), viewport: { w: vw, h: vh } }),
        [regions, w, h] as const,
      );
    }
    await app.settle();
  };
  const open = size.width === 669;
  // Back to the pose it was in (a laptop stays a laptop), not to any pose of that size.
  const was = duo ? await app.page.evaluate(() => (window as unknown as { __bwRegions: DuoRegions }).__bwRegions) : undefined;
  if (duo) await to(open ? 466 : 669, open ? 678 : 951, open ? DUO_CLOSED_P : DUO_OPEN);
  else await to(size.height, size.width);
  await between();
  if (duo) await to(size.width, size.height, was);
  else await to(size.width, size.height);
}

test('@smoke @desktop New song from + and from Home: opens, keeps what was typed, saves, and returns', async ({ app }) => {
  test.slow();
  const page = app.page;
  await app.tab('Create');
  await expect(line(app, 'New song')).toContainText(app.t('Into the band’s repertoire'));
  await shot(app, 'plus');
  await page.keyboard.press('Escape');
  await app.settle();

  const tools = page.getByTestId('band-tools').filter({ visible: true });
  if (await tools.count()) {
    const button = tools.getByRole('button', { name: app.t('New song'), exact: true });
    await button.scrollIntoViewIfNeeded();
    await shot(app, 'home-tools');
    await button.click();
    await app.settle();
    await expect(title(app)).toBeVisible();
    await shot(app, 'new-song-from-home');
    await closes(app, 'button');
    await expect(tools.first()).toBeVisible();
  }

  // From another tab: cancelled, the person is still there, with nothing added.
  await app.tab('Calendar');
  const songs = (await app.readDb()).songs.length;
  for (const how of ['back', 'button'] as const) {
    await fromPlus(app);
    await closes(app, how);
    await expect(calendar(app)).toBeVisible();
  }
  expect((await app.readDb()).songs.length).toBe(songs);

  await fromPlus(app);
  await title(app).fill('Lantern Night');
  await turnAndBack(app, async () => {
    await expect(title(app)).toHaveValue('Lantern Night');
    await shot(app, 'new-song-turned');
  });
  await expect(title(app)).toHaveValue('Lantern Night');
  await shot(app, 'new-song-typed');
  await page.getByRole('button', { name: new RegExp(`^(${app.t('Save')}|${app.t('Add to repertoire')}|${app.t('Add song')})$`) }).filter({ visible: true }).last().click();
  await app.settle();
  await expect.poll(async () => (await app.readDb()).songs.filter((s) => s.title === 'Lantern Night').length).toBe(1);
  await expect(title(app)).toBeHidden();
  await expect(calendar(app)).toBeVisible();
});

test.describe('member', () => {
  test.use({ role: 'member' });
  test('@smoke @desktop a member, who cannot add, suggests a song', async ({ app }) => {
    await app.tab('Create');
    await expect(line(app, 'Suggest a song')).toContainText(app.t('The band’s admins decide'));
    await expect(app.page.getByRole('button', { name: new RegExp(`^${app.t('New song')}`) }).filter({ visible: true })).toHaveCount(0);
    await shot(app, 'plus-member');
    await line(app, 'Suggest a song').click();
    await app.settle();
    await title(app).fill('Member Idea');
    await shot(app, 'suggest');
    await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: new RegExp(`${app.t('Suggest')}|${app.t('Send')}|${app.t('Add')}|${app.t('Save')}`) }).last().click();
    await app.settle();
    await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === 'Member Idea')?.status).toBe('suggested');
    await expect(app.page.getByText(app.t('“{title}” was sent to the band’s admins.', { title: 'Member Idea' })).first()).toBeVisible();
  });
});

test.describe('with no band', () => {
  test('@smoke @desktop New song goes into My songs', async ({ app }) => {
    await signUpSolo(app);
    await app.tab('Create');
    await expect(line(app, 'New song')).toContainText(app.t('Into My songs'));
    await shot(app, 'plus-solo');
    await line(app, 'New song').click();
    await app.settle();
    await title(app).fill('Own Tune');
    await app.page.getByRole('button', { name: new RegExp(`^(${app.t('Save')}|${app.t('Add song')})$`) }).filter({ visible: true }).last().click();
    await app.settle();
    await expect.poll(async () => (await app.readDb()).songs.filter((s) => s.title === 'Own Tune').length).toBe(1);
    await expect(title(app)).toBeHidden();
  });
});
