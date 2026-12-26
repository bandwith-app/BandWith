import { test, expect, type App } from '../fixtures';
import { openEvent } from '../support/flows';
import { hubRow, openHub } from '../support/hub';
import { isLaptop, liveDialog, openLive, openWithFocusSongs, WEEKLY } from '../support/live';
import { expectHelp } from '../support/academy';
import { editSongSection, saveSongSection } from '../support/songs';

/**
 * Voice parts (plan "live offline & tempo" §5): lines marked in the lyrics
 * for the second voice, backing vocals, everyone or spoken words are drawn
 * each in its own style, with a small legend; "My part" keeps the
 * singer's own part bright and dims the others. Made-up lyrics.
 */
const LYRICS = [
  '# Chorus',
  '[C]Paper boats on the [G]river',
  '{bv}(ooh, [Am]yeah){/bv}',
  '{v2}Hudson lights are calling{/v2}',
  '{all}All the way home{/all}',
  '{sp}Count it, Brooklyn{/sp}',
].join('\n');

/** Where the song is drawn: Live mode, or the floor wedge's Display in Laptop pose. */
const songArea = (app: App) =>
  isLaptop() ? app.page.getByRole('region', { name: app.t('Now playing') }) : liveDialog(app, WEEKLY);

test.describe('voice parts in Live mode', () => {
  test.use({ autoOpen: false });

  test('@smoke each part has its own look, a legend, and my part stays bright', async ({ app }) => {
    await openWithFocusSongs(app);
    await app.editDb((db, { me }) => {
      const rows = db as unknown as Record<string, Record<string, unknown>[]>;
      rows.songs.find((s) => s.title === 'Paper Boats')!.lyrics = LYRICS;
      // Leo sings the backing vocals.
      for (const m of rows.band_members.filter((m) => m.user_id === me)) m.instrument = 'Guitar / Backing vocals';
    });
    await app.page.evaluate(() => localStorage.setItem('bw-song-view', 'chords'));
    await openEvent(app, WEEKLY);
    await openLive(app);
    if (isLaptop()) {
      await app.page.getByRole('region', { name: app.t('Song controls') }).getByRole('button', { name: app.t('Lyrics'), exact: true }).click();
    } else {
      await liveDialog(app, WEEKLY).getByRole('tablist', { name: app.t('Setlist') }).getByRole('tab').nth(1).click();
    }
    await app.settle();

    const area = songArea(app);
    await expect(area).toContainText('Paper boats on the');
    // The markers never show.
    await expect(area).not.toContainText(/\{\/?(bv|v2|all|sp)\}/);
    const legend = area.getByRole('group', { name: app.t('Voice parts') });
    await expect(legend).toBeVisible();
    for (const [key, ctx] of [['Lead', 'voice'], ['2nd voice'], ['Backing', 'voice'], ['All', 'voice'], ['Spoken']] as const)
      await expect(legend).toContainText(app.t(key, ctx ? { context: ctx } : undefined));

    // Shape, not only colour.
    const line = (v: string) => area.locator(`p[data-voice="${v}"]`).filter({ visible: true }).first();
    await expect(line('bv')).toContainText('ooh');
    expect(await line('bv').evaluate((el) => [getComputedStyle(el).fontStyle, parseFloat(getComputedStyle(el).borderLeftWidth) > 0])).toEqual(['italic', true]);
    expect(await line('v2').evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain('underline');
    expect(Number(await line('all').evaluate((el) => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(700);
    expect(await line('sp').evaluate((el) => getComputedStyle(el).fontVariantCaps)).toBe('all-small-caps');

    // My part (backing, from my instrument) bright; lead, 2nd and spoken dimmed; "all" is everyone's.
    // Everyone / My part (case 54): My part is on for someone with a part.
    const toggle = legend.getByRole('button', { name: app.t('My part'), exact: true });
    const everyone = legend.getByRole('button', { name: app.t('Everyone'), exact: true });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    // The legend says which part is mine, and the first time why lines are dimmed.
    await expect(legend).toContainText(`· ${app.t('you')}`);
    const hint = legend.getByRole('note');
    await expect(hint).toContainText(app.t('Lines you don’t sing are dimmed. Tap Everyone to see them all.'));
    await expect(line('bv')).not.toHaveAttribute('data-voice-dim', 'true');
    await expect(line('all')).not.toHaveAttribute('data-voice-dim', 'true');
    await expect(line('v2')).toHaveAttribute('data-voice-dim', 'true');
    await expect(line('sp')).toHaveAttribute('data-voice-dim', 'true');
    // The "?" beside the chips explains them (Academy).
    await expectHelp(app, legend, 'highlight-my-part', true);
    await app.check('live mode, voice parts');
    await hint.getByRole('button', { name: app.t('Got it') }).click();
    await expect(hint).toHaveCount(0);

    await everyone.click();
    await expect(everyone).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(area.locator('[data-voice-dim="true"]')).toHaveCount(0);
  });

  test('@smoke an admin sets who sings what; my part follows the assignment', async ({ app }) => {
    await openWithFocusSongs(app);
    await app.editDb((db, { me }) => {
      const rows = db as unknown as Record<string, Record<string, unknown>[]>;
      rows.songs.find((s) => s.title === 'Paper Boats')!.lyrics = LYRICS;
      for (const m of rows.band_members.filter((m) => m.user_id === me)) m.instrument = 'Lead vocals';
    });
    await app.page.evaluate(() => localStorage.setItem('bw-song-view', 'chords'));
    await openEvent(app, WEEKLY);
    await openLive(app);
    if (isLaptop()) {
      await app.page.getByRole('region', { name: app.t('Song controls') }).getByRole('button', { name: app.t('Lyrics'), exact: true }).click();
    } else {
      await liveDialog(app, WEEKLY).getByRole('tablist', { name: app.t('Setlist') }).getByRole('tab').nth(1).click();
    }
    await app.settle();
    const area = songArea(app);
    const line = (v: string) => area.locator(`p[data-voice="${v}"]`).filter({ visible: true }).first();
    // Lead vocals by instrument: the backing line dims.
    await expect(line('bv')).toHaveAttribute('data-voice-dim', 'true');

    await area.getByRole('group', { name: app.t('Voice parts') }).getByRole('button', { name: app.t('Who sings what') }).click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Who sings what') });
    await expect(sheet).toBeVisible();
    await expectHelp(app, sheet, 'who-sings-what');
    await app.check('who sings what');
    // Nothing set yet: it starts from the instruments (Leo plays lead vocals) and says so.
    await expect(sheet).toContainText(app.t('Filled in from each member’s instrument. Change it and save.'));
    // Case 53: a name per singer (their part beside it); tap the name, then their parts.
    const singerLeo = sheet.getByRole('group', { name: app.t('Singers') }).getByRole('button', { name: /^Leo M\./ });
    await expect(singerLeo).toContainText(app.t('Lead', { context: 'voice' }));
    await singerLeo.click();
    const partsOfLeo = sheet.getByRole('group', { name: app.t('Part') });
    await expect(partsOfLeo.getByRole('button', { name: app.t('Lead', { context: 'voice' }) })).toHaveAttribute('aria-pressed', 'true');
    // Leo moves to the backing.
    await partsOfLeo.getByRole('button', { name: app.t('Lead', { context: 'voice' }) }).click();
    await partsOfLeo.getByRole('button', { name: app.t('Backing', { context: 'voice' }) }).click();
    await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect(sheet).toHaveCount(0);

    // Assigned to the backing now: it is bright, the lead line dims, the legend says it is me.
    await expect(line('bv')).not.toHaveAttribute('data-voice-dim', 'true');
    await expect(area.locator('p[data-voice-dim="true"]').filter({ hasText: 'Paper boats' }).first()).toBeVisible();
    await expect(area.getByRole('group', { name: app.t('Voice parts') })).toContainText(`· ${app.t('you')}`);
    const db = await app.readDb();
    const song = (db as unknown as Record<string, Record<string, unknown>[]>).songs.find((s) => s.title === 'Paper Boats')!;
    expect(Object.keys((song.vocal_parts as Record<string, string[]>) ?? {})).toEqual(['bv', 'singers']);
  });

  test('@smoke the song editor shows the words without markers, and the parts stay on their lines', async ({ app }) => {
    await app.open();
    await app.editDb((db) => {
      const rows = db as unknown as Record<string, Record<string, unknown>[]>;
      rows.songs.find((s) => s.title === 'Paper Boats')!.lyrics = LYRICS;
    });
    await openHub(app);
    await hubRow(app, 'Repertoire').click();
    await app.settle();
    // Block 3: the words are edited in the song page's Editor (Expert › Words).
    const form = await editSongSection(app, 'Paper Boats', 'lyrics');
    const box = form.getByRole('textbox', { name: app.t('Lyrics'), exact: true });
    await expect(box).toBeVisible();
    await expect(box).toHaveValue(/All the way home/);
    expect(await box.inputValue()).not.toMatch(/\{\/?(bv|v2|all|sp)\}/);
    // 2.0: the old editor said it in words ("4 lines have a voice part…"). Now every voice is seen on its own
    // line while writing, with the legend over the words.
    const drawn = (v: string) => form.locator(`.bw-words-drawn [data-voice="${v}"]`).filter({ visible: true });
    const legend = form.getByRole('group', { name: app.t('Voice parts') });
    for (const [key, ctx] of [['2nd voice'], ['Backing', 'voice'], ['All', 'voice'], ['Spoken']] as const)
      await expect(legend).toContainText(app.t(key, ctx ? { context: ctx } : undefined));
    await expect(drawn('bv')).toHaveText(['(ooh, yeah)']);
    await expect(drawn('v2')).toHaveText(['Hudson lights are calling']);
    await expect(drawn('all')).toHaveText(['All the way home']);
    await expect(drawn('sp')).toHaveText(['Count it, Brooklyn']);
    await app.check('Song editor Words, voice parts kept');

    // Fix a word in the line everyone sings: it stays "all".
    await box.fill((await box.inputValue()).replace('All the way home', 'All the way back home'));
    // Said at once, before it is saved: the voices are still on their lines.
    await expect(drawn('all')).toHaveText(['All the way back home']);
    await expect(drawn('bv')).toHaveText(['(ooh, yeah)']);
    await expect(drawn('sp')).toHaveText(['Count it, Brooklyn']);
    await saveSongSection(app);
    await expect.poll(async () => String((await app.readDb()).songs.find((s) => s.title === 'Paper Boats')!.lyrics)).toContain('All the way back home');
    const db = await app.readDb();
    const lyrics = String((db as unknown as Record<string, Record<string, unknown>[]>).songs.find((s) => s.title === 'Paper Boats')!.lyrics);
    expect(lyrics).toContain('{all}All the way back home{/all}');
    expect(lyrics).toContain('{bv}(ooh, [Am]yeah){/bv}');
    expect(lyrics).toContain('{sp}Count it, Brooklyn{/sp}');
  });
});
