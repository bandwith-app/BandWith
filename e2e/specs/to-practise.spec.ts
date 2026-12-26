import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, openCreate, isWide } from '../support/flows';
import { FOCUS, WEEKLY, isLaptop, liveDialog, openLive, openWithFocusSongs, savedNotes, sheet, type SeedNote } from '../support/live';
import { leaveSong, openToPractise } from '../support/practice';
import { songPage } from '../support/songs';

/**
 * "To practice" (plan A3): open rehearsal notes on Home, on the song page
 * (tempo / key → the song, 108), on the next rehearsal (each under its song, 2.0; +
 * Live mode badges) and as focus songs for the next rehearsal (097).
 */

const fromLastTime = (app: App) => eventDetail(app).getByTestId('rehearsal-songs').filter({ visible: true }).first();

/** Notes from the rehearsal a week before "Weekly rehearsal". */
const LAST_WEEK: SeedNote[] = [
  { id: '20000000-0000-4000-8000-000000000a01', song: FOCUS[0], preset: 'ending', daysBefore: 7 },
  { id: '20000000-0000-4000-8000-000000000a02', song: FOCUS[1], preset: 'tempo', body: 'Tempo: 96', forMe: true, byOther: true, daysBefore: 7 },
];

for (const role of ['admin', 'member'] as const) {
  test.describe(`To practice as ${role}`, () => {
    test.use({ role, autoOpen: false });

    test(`@smoke ${role}: Home card → the song page → the tempo goes to the song`, async ({ app }) => {
      await openWithFocusSongs(app, undefined, LAST_WEEK);
      if (isLaptop()) {
        // Duo Laptop: Home is the Band desk, with Home's Your turn list (UX audit 12-15 A-2).
        const desk = app.page.getByRole('region', { name: app.t('Band desk') }).getByTestId('your-turn');
        const deskMore = desk.getByRole('button', { name: /^\d+ / }).filter({ hasText: /\d/ }).last();
        if (await deskMore.isVisible()) await deskMore.click();
        await expect(desk.locator('[data-turn="practise"]', { hasText: FOCUS[0] })).toBeVisible();
        await desk.getByRole('button', { name: `${app.t('Open')}: ${FOCUS[1]}, ${app.t('To practice')}` }).click();
        await app.settle();
        await expect(app.page.getByRole('group', { name: app.t('From rehearsals') })).toBeVisible();
        await app.check('Band desk → song page, From rehearsals');
        return;
      }
      // Part U: Home's "Your turn" has one row per song to practise; Open goes
      // to the song page, where Practised is ticked.
      const turn = app.page.getByTestId('your-turn');
      const more = turn.getByRole('button', { name: /^\d+ / }).filter({ hasText: /\d/ }).last();
      if (await turn.locator('[data-turn]').count() >= 5 && (await more.isVisible())) await more.click();
      await expect(turn.locator('[data-turn="practise"]', { hasText: FOCUS[1] })).toBeVisible();
      await expect(turn.locator('[data-turn="practise"]', { hasText: FOCUS[0] })).toBeVisible();
      await app.check('Home, Your turn, To practice');

      await turn.getByRole('button', { name: `${app.t('Open')}: ${FOCUS[1]}, ${app.t('To practice')}` }).click();
      await app.settle();
      const strip = app.page.getByRole('group', { name: app.t('From rehearsals') });
      await expect(strip).toBeVisible();
      // Practised: mine to tick on the song page.
      const practised = strip.getByRole('button', { name: app.t('Practiced') }).first();
      await practised.click();
      await expect(practised).toHaveAttribute('aria-pressed', 'true');
      const what = app.t('{bpm} BPM', { bpm: 96 });
      if (role === 'admin') {
        await strip.getByRole('button', { name: app.t('Set on the song: {what}', { what }) }).click();
        await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === FOCUS[1])?.bpm).toBe(96);
      } else {
        await strip.getByRole('button', { name: app.t('Suggest to the band: {what}', { what }) }).click();
        await expect(app.page.getByRole('dialog').last()).toContainText(what);
      }
      await app.check('song page, From rehearsals');
    });

    test(`${role}: a song opened from Home, Back, and opened again: its page both times, not the Repertoire's list`, async ({ app }) => {
      test.skip(isLaptop(), 'Duo Laptop: Home is the Band desk');
      await openWithFocusSongs(app, undefined, LAST_WEEK);
      for (const time of ['the first time', 'the second time']) {
        await openToPractise(app, FOCUS[1]);
        await expect(songPage(app).getByRole('heading', { level: 1 }), time).toHaveText(FOCUS[1]);
        await leaveSong(app);
        await expect(app.page.getByTestId('your-turn')).toBeVisible();
      }
    });

    test(`${role}: Home → See all → the To practice page; a song hidden from Home leaves Your turn and comes back`, async ({ app }) => {
      test.skip(isLaptop(), 'Duo Laptop: Home is the Band desk');
      await openWithFocusSongs(app, undefined, LAST_WEEK);
      const turn = app.page.getByTestId('your-turn');
      const row = () => turn.locator('[data-turn="practise"]', { hasText: FOCUS[1] });
      const more = turn.getByRole('button', { name: /^\d+ / }).filter({ hasText: /\d/ }).last();
      if ((await turn.locator('[data-turn]').count()) >= 5 && (await more.isVisible())) await more.click();
      await expect(row()).toBeVisible();

      // Live v2 Q4: "See all" under Your turn opens every song to practise.
      await app.page.getByRole('button', { name: `${app.t('See all')}: ${app.t('To practice')}` }).click();
      await app.settle();
      const page = app.page.getByRole('dialog', { name: app.t('To practice') });
      const card = page.getByRole('region', { name: app.t('To practice · {title}', { title: FOCUS[1] }) });
      await expect(card).toBeVisible();
      await app.check('To practice page');
      await card.getByRole('button', { name: app.t('Hide {title} from Home', { title: FOCUS[1] }) }).click();
      await expect(card).toHaveCount(0);
      await page.getByRole('button', { name: app.t('Hidden') }).click();
      await expect(card).toBeVisible();
      await page.getByRole('button', { name: app.t('Back') }).first().click();
      await app.settle();
      await expect(page).toHaveCount(0);
      // Hidden is not Practised: off Your turn, still on the page.
      if ((await turn.locator('[data-turn]').count()) >= 5 && (await more.isVisible())) await more.click();
      await expect(row()).toHaveCount(0);
      await expect(turn.locator('[data-turn="practise"]', { hasText: FOCUS[0] })).toBeVisible();

      await app.page.getByRole('button', { name: `${app.t('See all')}: ${app.t('To practice')}` }).click();
      await app.settle();
      await page.getByRole('button', { name: app.t('Hidden') }).click();
      await card.getByRole('button', { name: app.t('Show {title} on Home', { title: FOCUS[1] }) }).click();
      await page.getByRole('button', { name: app.t('Back') }).first().click();
      await app.settle();
      if ((await turn.locator('[data-turn]').count()) >= 5 && (await more.isVisible())) await more.click();
      await expect(row()).toBeVisible();
    });

    test(`${role}: the next rehearsal shows "From last time"; Live mode badges open them`, async ({ app }) => {
      await openWithFocusSongs(app, undefined, LAST_WEEK);
      await openEvent(app, WEEKLY);
      const group = fromLastTime(app);
      await expect(group).toContainText(FOCUS[0]);
      await expect(group).toContainText(FOCUS[1]);
      const okButtons = group.getByRole('button', { name: app.t('Done: closes this note for the whole band') });
      // Admins confirm any note; a member only their own (none here).
      await expect(okButtons).toHaveCount(role === 'admin' ? 2 : 0);
      if (role === 'admin') {
        await okButtons.first().click();
        await expect.poll(async () => (await savedNotes(app)).find((n) => n.id === LAST_WEEK[0].id)?.status).toBe('ok');
        // Still there, to take it back.
        await expect(group.getByRole('button', { name: app.t('Undo'), exact: true })).toBeVisible();
      }
      await app.check('rehearsal page, From last time');

      if (isLaptop()) return; // the floor wedge has no song list
      await openLive(app);
      const badge = liveDialog(app).getByRole('button', { name: app.t('From last time · {title}: {count}', { title: FOCUS[1], count: 1 }) });
      await badge.click();
      await expect(sheet(app, FOCUS[1])).toContainText(app.t('Tempo'));
      await app.check('Live mode, notes from last time');
    });
  });
}

test.describe('Focus songs from open notes (097)', () => {
  test.use({ role: 'admin', autoOpen: false });

  test('a new rehearsal offers the songs with open notes, one tap adds one', async ({ app }) => {
    await openWithFocusSongs(app, undefined, LAST_WEEK);
    await openCreate(app, 'New rehearsal');
    if (!(await isWide(app))) {
      // Phone: the songs are on the last step (Check and create), in the Setlist card.
      await app.button('Next', { exact: true }).last().click();
      await app.page.getByPlaceholder(app.t('Search venue or studio…')).filter({ visible: true }).first().fill('Blackbox');
      await app.page.keyboard.press('Escape');
      await app.button('Next', { exact: true }).last().click();
      await app.settle();
      // Who and fees, then on.
      await app.button('Next', { exact: true }).last().click();
      await app.settle();
      await app.page.getByRole('button', { name: new RegExp(`^${app.t('Setlist')}`) }).first().click();
    }
    const offer = app.page.getByRole('group', { name: app.t('From open rehearsal notes') }).last();
    await expect(offer).toBeVisible();
    await offer.getByRole('button', { name: app.t('Add focus song: {title}', { title: FOCUS[1] }) }).click();
    await expect(offer.getByRole('button', { name: app.t('Add focus song: {title}', { title: FOCUS[1] }) })).toHaveCount(0);
    await expect(offer.getByRole('button', { name: app.t('Add focus song: {title}', { title: FOCUS[0] }) })).toBeVisible();
    await app.check('rehearsal wizard, focus songs from notes');
  });
});
