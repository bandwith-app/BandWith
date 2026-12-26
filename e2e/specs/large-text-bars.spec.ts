import { test, expect, type App } from '../fixtures';
import { openCreate } from '../support/flows';
import { cutText } from '../support/largeText';
import { textZoom } from '../support/textZoom';

/**
 * The phone's text at its largest in the forms (12-26): total, deposit and a sentence filled the screen over New
 * quote's button, one field was left; "Client full name" was tiny under a large "Client".
 */
test.beforeEach(async ({ app }) => {
  await textZoom(app.page, 2);
  await app.page.reload();
  await expect(app.page.locator('body')).toHaveClass(/bw-large-text/);
  await app.settle();
});

/** How much of the window's height the button's bar takes: what is under the end of the box that scrolls. */
const barShare = (app: App, form: string) =>
  app.page.locator(form).filter({ visible: true }).last().evaluate((el) => {
    const box = el.querySelector('[data-peeking-scroll]')!.getBoundingClientRect();
    return (window.innerHeight - box.bottom) / window.innerHeight;
  });
/** Examples and values drawn smaller than the label over them. */
const smallerThanLabel = (app: App, form: string) =>
  app.page.locator(form).filter({ visible: true }).last().evaluate((el) =>
    Array.from(el.querySelectorAll('label[for]')).flatMap((label) => {
      const field = document.getElementById((label as HTMLLabelElement).htmlFor);
      if (!(field instanceof HTMLInputElement) || !field.checkVisibility() || !label.checkVisibility()) return [];
      const hint = field.parentElement!.querySelector(':scope > [data-field-hint]');
      const px = (x: Element) => parseFloat(getComputedStyle(x).fontSize);
      return [field, ...(hint ? [hint] : [])].filter((x) => px(x) < px(label)).map((x) => `${label.textContent}: ${px(x)} under ${px(label)}`);
    }),
  );

for (const [item, form] of [['New quote', '[data-wizard-type=quote]'], ['New gig', '[data-wizard-type=gig]'], ['New rehearsal', '[data-wizard-type=rehearsal]']] as const) {
  test(`@smoke ${item}: the form has the screen, its button alone at the bottom, no example smaller than its label`, async ({ app }) => {
    await openCreate(app, item);
    const page = app.page.locator(form).filter({ visible: true }).last();
    await expect(page).toBeVisible();
    // Not the tablet's composer: its button is beside the preview.
    if (await page.locator('[data-peeking-scroll]').count()) await expect.poll(() => barShare(app, form)).toBeLessThan(0.34);
    expect(await smallerThanLabel(app, form)).toEqual([]);
    expect((await cutText(page)).filter((x) => x.startsWith('field too narrow'))).toEqual([]);
  });
}
