import { test, expect } from '../fixtures';
import { openRepertoire, openSong, openSongOptions, songPage } from '../support/songs';
import { openSetlist } from '../support/practice';

/** The walk "bring my songs in" (made-up songs): a list pasted from a chat, and next week's set from this one. */
test.describe('walk: bringing songs in', () => {
  test.use({ role: 'admin' });

  test('@smoke a list of songs is pasted, read and imported', async ({ app }) => {
    await openRepertoire(app);
    await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).first().click();
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Paste a list')}`) }).click();
    await app.settle();
    const paste = app.page.getByRole('dialog', { name: app.t('Paste a list') });
    await paste.getByRole('textbox').fill('[12/27/26, 9:14 PM] Marco: 1) Lantern Pier - The Ferrymen\n- Signal Hill - The Ferrymen');
    await app.check('Paste a list: the text');
    await paste.getByRole('button', { name: app.t('See songs') }).click();
    await expect(app.page.getByText(app.t('Chat dates, names and marks were removed.'))).toBeVisible();
    await app.check('Paste a list: what will be added');
    await app.page.getByRole('button', { name: app.t('Add {count} songs', { count: 2 }), exact: true }).click();
    await expect(app.page.getByTestId('rep-song-row').filter({ hasText: 'Lantern Pier', visible: true }).first()).toBeVisible();
  });

  test('@smoke a setlist is duplicated, and the copy is the one open', async ({ app }) => {
    const panel = await openSetlist(app, 'Rooftop set');
    // The open setlist's own "…": on the Duo it is in the rail, outside the page.
    const rail = app.page.getByRole('toolbar', { name: app.t('Screen actions, search and profile') }).getByRole('button', { name: app.t('Options'), exact: true });
    const own = panel.getByRole('button', { name: app.t('Options'), exact: true });
    await own.or(rail).filter({ visible: true }).first().click();
    await app.page.getByRole('button', { name: app.t('Duplicate setlist') }).click();
    await expect(app.page.getByText(app.t('{name} (copy)', { name: 'Rooftop set' })).filter({ visible: true }).first()).toBeVisible();
    await app.check('Duplicate setlist: the copy');
  });

  // Second walk, 2-D5: sideways the message lay on the key question's "Use it".
  test('@smoke pasted chords: the message covers no button', async ({ app }) => {
    await openRepertoire(app);
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Add song')}`) }).filter({ visible: true }).first().click();
    await app.settle();
    const add = app.page.getByTestId('song-add-page');
    await add.getByRole('textbox', { name: app.t('Title'), exact: true }).fill('Lantern Pier');
    await add.locator('[data-editor-tabs] [data-tab="words"]').filter({ visible: true }).click();
    await add.getByRole('button', { name: new RegExp(`^${app.t('Paste lyrics')}`) }).filter({ visible: true }).click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Paste lyrics') }).filter({ visible: true }).last();
    await sheet.getByRole('textbox').first().fill('Am    F\nPaper lanterns drifting low\nC     G\nOver the sleepy harbour');
    await sheet.getByRole('button', { name: app.t('Preview') }).click();
    await sheet.getByRole('button', { name: app.t('Use these lyrics') }).click();
    const toast = app.page.locator('.bw-toast').filter({ visible: true });
    await expect(toast).toBeVisible();
    await app.page.waitForTimeout(700);
    const box = (await toast.boundingBox())!;
    const covered = await app.page.locator('[data-testid="song-editor"] button').evaluateAll(
      (buttons, t) =>
        buttons
          .filter((b) => {
            const r = b.getBoundingClientRect();
            const hit = r.width > 0 && r.bottom > t.y && r.top < t.y + t.height && r.right > t.x && r.left < t.x + t.width;
            // Words and chords of the song scroll under it; the buttons to tap must not.
            return hit && !b.closest('[data-editor-words], [data-line]') && !b.hasAttribute('data-chord') && !b.hasAttribute('data-word');
          })
          .map((b) => b.textContent),
      box,
    );
    await app.page.screenshot({ path: `e2e/.results/walk-d5-${test.info().project.name}.png` });
    expect(covered).toEqual([]);
  });

  test('@smoke a link saved broken says so', async ({ app }) => {
    await app.editDb((db) => {
      (db.songs as { title: string; youtube_url?: string }[]).find((x) => x.title === 'Paper Boats')!.youtube_url = 'look at this one https://youtu.be/abc123def45';
    });
    await openRepertoire(app);
    await openSong(app, 'Paper Boats');
    await expect(songPage(app)).toBeVisible();
    await openSongOptions(app);
    await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: new RegExp(`^${app.t('Files')}`) }).click();
    await app.settle();
    await expect(app.page.getByText(app.t('Broken link'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Fix the link') }).filter({ visible: true }).first()).toBeVisible();
    await app.page.screenshot({ path: `e2e/.results/walk-broken-${test.info().project.name}.png` });
  });
});

test.describe('walk: the paste sheet in German on a small phone', () => {
  test.use({ role: 'admin', lang: 'de' });

  test('@smoke Liste einfügen', async ({ app }) => {
    // A Duo keeps its own panes at any window size the test gives it, so there it runs at its own size.
    if (!test.info().project.name.startsWith('duo-')) await app.page.setViewportSize({ width: 360, height: 740 });
    await openRepertoire(app);
    await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).first().click();
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Paste a list')}`) }).click();
    await app.settle();
    await app.check('Paste a list, German, 360');
    await app.page.screenshot({ path: `e2e/.results/walk-de-paste-${test.info().project.name}.png` });
    const paste = app.page.getByRole('dialog', { name: app.t('Paste a list') });
    await paste.getByRole('textbox').fill('Sunday Ferry, Ada Brook, F#m, 112\nWindow Seat Waltz, Ivy Lane, Eb, 3:45');
    await paste.getByRole('button', { name: app.t('See songs') }).click();
    await app.page.getByRole('button', { name: app.t('Edit {title}', { title: 'Sunday Ferry' }) }).click();
    await app.check('Paste a list: a line corrected, German, 360');
    await app.page.screenshot({ path: `e2e/.results/walk-de-edit-${test.info().project.name}.png` });
  });
});

// Fourth walk, W5: on a Duo folded like a laptop the preview showed half a song.
test.describe('walk: the pasted list’s preview on a folded Duo', () => {
  test.use({ role: 'admin' });

  test('@smoke four songs or more are seen at once', async ({ app }) => {
    test.skip(test.info().project.name !== 'duo-laptop', 'the folded-laptop posture only');
    await openRepertoire(app);
    await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).first().click();
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Paste a list')}`) }).click();
    await app.settle();
    const paste = app.page.getByRole('dialog', { name: app.t('Paste a list') });
    await paste.getByRole('textbox').fill(['Lantern Pier', 'Copper Sky', 'Harbor Kite', 'Night Ferry', 'Salt Static', 'Paper Moon'].join('\n'));
    await paste.getByRole('button', { name: app.t('See songs') }).click();
    await app.settle();
    const sheet = app.page.getByRole('dialog').filter({ visible: true }).last();
    await app.page.waitForTimeout(600);
    const seen = await sheet.locator('li').evaluateAll((rows) =>
      rows.filter((row) => {
        const r = row.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + 20, r.top + r.height / 2);
        const low = document.elementFromPoint(r.left + 20, r.bottom - 4);
        return !!at && row.contains(at) && !!low && row.contains(low);
      }).length,
    );
    await app.page.screenshot({ path: `e2e/.results/walk-w5-${test.info().project.name}.png` });
    await app.check('the pasted list’s preview, folded Duo');
    expect(seen).toBeGreaterThanOrEqual(4);
  });
});
