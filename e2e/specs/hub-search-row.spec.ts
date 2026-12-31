import { test, expect } from '../fixtures';
import { openRepertoire } from '../support/songs';

/** Beside a long button ("Ajouter un morceau") the search was cut to "Recherch": it takes a line of its own. */
for (const lang of ['fr', 'de', 'en'] as const) {
  test.describe(`the search of the repertoire, ${lang}`, () => {
    test.use({ role: 'admin', autoOpen: false, lang });
    test('says whole what it is, and its button is on the screen @smoke', async ({ app }) => {
      test.skip(test.info().project.name !== 'duo-book', 'the search and the button share a row only there');
      await app.open();
      await openRepertoire(app);
      await app.settle();
      const row = app.page.locator('[data-hub-find]').filter({ visible: true }).first();
      await app.page.screenshot({ path: test.info().outputPath('row.png') });
      const seen = await row.evaluate((e) => {
        const field = e.querySelector('input')!;
        const pen = document.createElement('canvas').getContext('2d')!;
        const look = getComputedStyle(field);
        pen.font = `${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
        const button = e.querySelector('.bw-hub-book-primary button')!.getBoundingClientRect();
        return { hint: field.placeholder, short: Math.ceil(pen.measureText(field.placeholder).width) - field.clientWidth, past: Math.round(button.right - e.getBoundingClientRect().right) };
      });
      expect(seen.short, JSON.stringify(seen)).toBeLessThanOrEqual(0);
      expect(seen.past, JSON.stringify(seen)).toBeLessThanOrEqual(1);
    });
  });
}
