import { test, expect } from '../fixtures';
import { openEvent, SEED } from '../support/flows';

/** Last walk, Y6: a link in an event's notes was plain text; it is tappable, as in the chat. */
type Row = Record<string, any>;

test('a link in the notes of a gig and of a rehearsal can be tapped; nothing else becomes one @smoke @ipad-portrait', async ({ app }) => {
  await app.editDb((db) => {
    for (const e of db.events as Row[]) {
      if (e.title === SEED.wedding || e.title === SEED.rehearsalTomorrow) e.notes = 'Stage plot: www.example.com/plot and javascript:alert(1)';
    }
  });
  for (const title of [SEED.wedding, SEED.rehearsalTomorrow]) {
    await app.page.reload();
    await app.settle();
    await openEvent(app, title);
    const link = app.page.getByRole('link', { name: 'www.example.com/plot' }).filter({ visible: true }).first();
    await link.scrollIntoViewIfNeeded();
    await expect(link).toHaveAttribute('href', 'https://www.example.com/plot');
    await expect(app.page.getByRole('link', { name: /javascript/ })).toHaveCount(0);
    await app.page.screenshot({ path: `e2e/.results/shots/y6-${title === SEED.wedding ? 'gig' : 'rehearsal'}-${test.info().project.name}.png` });
  }
});
