import { test, expect, type App } from '../fixtures';
import { caseShot, inMenus } from '../support/practice';
import { drawnScore, openWithScores } from '../support/scores';
import { openRepertoire, openSong, openSongOptions } from '../support/songs';
import { play, rest, tabFile } from '../../src/lib/score/__tests__/tabFile';

/** Two things a guitarist found: a tab nobody can hold once the key goes down, and section names in stairs over the rests. */
const FMAJ7 = 'x x 3 2 1 0', LOW_E = '0 x x x x x';
const SECTIONS = ['Verse 1', 'Pre-Chorus 1', 'Chorus 1', 'Verse 2', 'Pre-Chorus 2', 'Chorus 2', 'Bridge', 'Solo', 'Chorus 3', 'Outro'];
const SCORE = tabFile([play(FMAJ7, LOW_E), ...SECTIONS.flatMap((name, i) => rest(i % 3 === 1 ? 4 : 8, name)), play(FMAJ7)]);

/** The invented part, shared on "Superstition" the way an admin does it. */
async function shareTab(app: App, score = SCORE) {
  await openWithScores(app);
  await openRepertoire(app);
  await openSong(app, 'Superstition');
  const options = await openSongOptions(app);
  await options.getByRole('button', { name: new RegExp(`^${app.t('Files')}`) }).click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Add a digital score') }).filter({ visible: true }).click();
  const sheet = app.page.getByRole('dialog').filter({ has: app.page.getByTestId('score-parts') });
  await sheet.getByTestId('score-file').setInputFiles({ name: 'porch-light.musicxml', mimeType: 'application/xml', buffer: Buffer.from(score) });
  await sheet.getByRole('button', { name: app.t('Share the parts'), exact: true }).click();
  await expect(sheet).toBeHidden();
  return drawnScore(app, 'P1');
}

/** The keys' own buttons, open. */
async function myKey(app: App) {
  const transpose = app.page.getByRole('group', { name: app.t('Transpose') }).filter({ visible: true });
  await inMenus(app, async (p) => {
    if (await transpose.isVisible()) return;
    const quick = p.locator('[data-q="key"]');
    if (await quick.isVisible()) await quick.click({ timeout: 3_000 });
    else await p.getByRole('button', { name: app.t('My setup'), exact: true }).click({ timeout: 3_000 });
    await expect(transpose).toBeVisible({ timeout: 3_000 });
  });
  return transpose;
}

test('@smoke @desktop a lower key keeps every tab chord in one hand, and section names stay over their rests', async ({ app }, info) => {
  const pane = await shareTab(app);
  // Only the frets that show: the engraver leaves an empty text where a note is left out.
  const frets = async () => (await pane.locator('.vf-tabnote text').allTextContents()).filter(Boolean).join(' ');
  await expect.poll(frets).toBe('3 2 1 0 0 3 2 1 0');
  await expect(pane.locator('[data-tab-says]')).toHaveCount(0);

  // Each name on its line, next to the others: none higher than its neighbor, none over it.
  const names = pane.locator('[data-bar-mark="a"]');
  await expect(names).toHaveCount(SECTIONS.length);
  const boxes = await names.evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { name: e.textContent, left: r.left, right: r.right, top: r.top }; }));
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1).filter((x) => Math.abs(x.top - a.top) < 70)) {
      expect(Math.abs(a.top - b.top), `${a.name} and ${b.name} stand at the same height`).toBeLessThan(16);
      expect(a.right <= b.left || b.right <= a.left, `${a.name} and ${b.name} don’t overlap`).toBe(true);
    }
  await caseShot(app, info.project.name, 'score-sections');

  const transpose = await myKey(app);
  const down = transpose.getByRole('button', { name: app.t('Transpose down a semitone') });
  await down.click();
  await down.click();
  await expect(transpose).toContainText('−2');
  // E♭maj7 as a hand holds it; the low D isn't on the strings, and the page says so.
  await expect.poll(frets).toBe('6 5 3 3 ? 6 5 3 3');
  await expect(pane.locator('[data-tab-says]')).toHaveText(app.t('The ? in the tab marks what these strings can’t play in this key: read the notes.'));
  await drawnScore(app, 'P1');
  await caseShot(app, info.project.name, 'score-tab-lower');
  await app.check('the tab in a lower key');
});

test('@smoke @desktop a bass part that is only a tab, one note too low: the tab stays, with its notes over it', async ({ app }) => {
  const pane = await shareTab(app, tabFile([play('3 x x x', 'x 0 x x'), play('0 x x x'), play('x 2 x x')], { on: 'bass', tabOnly: true }));
  const frets = async () => (await pane.locator('.vf-tabnote text').allTextContents()).filter(Boolean).join(' ');
  await expect.poll(frets).toBe('3 0 0 2');
  await expect(pane.locator('.vf-notehead')).toHaveCount(0);
  const transpose = await myKey(app);
  await transpose.getByRole('button', { name: app.t('Transpose down a semitone') }).click();
  await expect.poll(frets).toBe('2 4 ? 1');
  await expect(pane.locator('.vf-notehead')).toHaveCount(4);
  await expect(pane.locator('[data-tab-says]')).toHaveText(app.t('The ? in the tab marks what these strings can’t play in this key: read the notes.'));
  await transpose.getByRole('button', { name: app.t('Transpose up a semitone') }).click();
  await expect.poll(frets).toBe('3 0 0 2');
  await expect(pane.locator('.vf-notehead')).toHaveCount(0);
});
