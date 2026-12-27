import { test, expect, type App } from '../fixtures';
import { openPollBuilder } from '../support/flows';
import { openRepertoire, openSongEditor } from '../support/songs';

/**
 * The first event of the on-screen keyboard comes half a second before the
 * web view shrinks. What stands at the foot of a page (the tab bar of a
 * tablet, Publish, the song editor's three parts) and the room kept for it go
 * with the view, not at that event: the page grew, one scrolled to its end was
 * pushed down, and the field being typed in dropped before it rose (emulator,
 * iPad upright, "Ask the band": 845 > 935 > 615).
 */
const twoFrames = (app: App) =>
  app.page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/** Every scroller at its end and the last text field in sight focused; where its top is. */
const focusLastField = (app: App) =>
  app.page.evaluate(async () => {
    for (const s of document.querySelectorAll<HTMLElement>('*')) {
      if (s.scrollHeight > s.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(s).overflowY)) s.scrollTop = s.scrollHeight;
    }
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const inSight = (e: HTMLElement) => {
      const r = e.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!at && (at === e || e.contains(at));
    };
    const fields = [...document.querySelectorAll<HTMLElement>('input[type="text"], input:not([type]), textarea')].filter(inSight);
    const field = fields[fields.length - 1];
    if (!field) return null;
    field.focus({ preventScroll: true });
    await new Promise<void>((done) => setTimeout(done, 100));
    return field.getBoundingClientRect().top;
  });
const fieldTop = (app: App) => app.page.evaluate(() => document.activeElement!.getBoundingClientRect().top);

const PAGES: [string, (app: App) => Promise<unknown>][] = [
  ['Ask the band', openPollBuilder],
  ['a song’s details', async (app) => {
    await openRepertoire(app);
    await openSongEditor(app, 'Paper Boats');
  }],
];

for (const [name, open] of PAGES) {
  test(`@smoke ${name}: the field stays where it is until the keys take their room`, async ({ app }) => {
    const project = test.info().project.name;
    test.skip(project === 'android', 'there the view has shrunk before the first event');
    test.skip(!['phone-portrait', 'ipad-portrait', 'duo-open'].includes(project), 'three upright screens say it');
    await open(app);
    await app.settle();
    const before = await focusLastField(app);
    expect(before, 'a text field at the end of the page').not.toBeNull();

    await app.page.evaluate(() => window.dispatchEvent(new Event('keyboardWillShow')));
    await twoFrames(app);
    expect(Math.abs((await fieldTop(app)) - before!), 'nothing has moved yet').toBeLessThanOrEqual(1);

    const view = app.page.viewportSize()!;
    await app.page.setViewportSize({ width: view.width, height: view.height - 340 });
    await twoFrames(app);
    expect(await fieldTop(app), 'it only rises').toBeLessThanOrEqual(before! + 1);
    await expect(app.page.locator('.bw-nav-bar').filter({ visible: true }), 'no bar over the keys').toHaveCount(0);
  });

  test(`@smoke ${name}: the keys announced before the view shrinks, the field does not drop first`, async ({ app }) => {
    const project = test.info().project.name;
    test.skip(!['phone-portrait', 'ipad-portrait', 'duo-open'].includes(project), 'three upright screens say it');
    await open(app);
    await app.settle();
    const before = await focusLastField(app);
    expect(before, 'a text field at the end of the page').not.toBeNull();

    await app.page.evaluate(() => window.dispatchEvent(new Event('keyboardWillShow')));
    await twoFrames(app);
    // As on a busy iPad: 100vh goes to the keyboard first, the view some frames later.
    const marked = await app.page.evaluate(async () => {
      const box = [...document.body.children].find((e) => (e as HTMLElement).style.height === '100vh') as HTMLElement;
      box.style.height = `${window.innerHeight - 340}px`;
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      return document.documentElement.hasAttribute('data-keyboard-covers');
    });
    expect(marked, 'the bars at the foot are told').toBe(true);
    expect(Math.abs((await fieldTop(app)) - before!), 'it stays where it is').toBeLessThanOrEqual(1);

    const view = app.page.viewportSize()!;
    await app.page.setViewportSize({ width: view.width, height: view.height - 340 });
    await twoFrames(app);
    expect(await fieldTop(app), 'then it only rises').toBeLessThanOrEqual(before! + 1);
  });
}
