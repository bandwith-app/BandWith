import { test, expect } from '../fixtures';
import { SEED, escapeRe, eventOption, openEvent } from '../support/flows';

/**
 * Share this gig (Options of a confirmed gig, 226): the card, its settings
 * and its buttons on every device. The card is whole, each button is a
 * 44 px tap with its label in full and readable on the dark sheet in the
 * light theme too, nothing leaves the sheet, and where the sheet is short
 * and wide (a phone or a closed Duo on its side) the buttons share one row
 * and the settings sit beside the card. With Public gig on, the link and
 * Copy link join without pushing anything out.
 *
 * The card is seen whole when the sheet opens: nothing lies over it and no
 * edge cuts it (12-06, Duo in Laptop pose: on the Deck its lower part sat
 * under the buttons). In Laptop pose the card stands on the Display, and the
 * Deck holds every setting and button at once, with nothing to scroll for.
 */
test('@smoke Share this gig: the card, its settings and its buttons fit', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await eventOption(app, 'Share this gig');
  const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Share this gig')), 'i') }).last();
  await expect(sheet).toBeVisible();
  const laptop = test.info().project.name === 'duo-laptop';
  // In Laptop pose the card is on the Display, outside the sheet's own box.
  const card = app.page.getByRole('img', { name: new RegExp(escapeRe(SEED.gigToday)) });
  await expect(card).toBeVisible();
  await app.settle();

  /** Every edge of the card and its middle show: nothing over it, no edge of its scroller cutting it. */
  const cardSeen = () =>
    card.evaluate((c) => {
      const r = c.getBoundingClientRect();
      // Its four edges (at their middles: the corners are rounded) and its middle.
      const at = [
        [r.left + r.width / 2, r.top + 2],
        [r.left + r.width / 2, r.bottom - 2],
        [r.left + 2, r.top + r.height / 2],
        [r.right - 2, r.top + r.height / 2],
        [r.left + r.width / 2, r.top + r.height / 2],
      ];
      return at.every(([x, y]) => document.elementFromPoint(x, y) === c);
    });
  await expect.poll(cardSeen, { message: 'the card is whole when the sheet opens' }).toBe(true);

  const fit = () =>
    sheet.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const inside = (r: DOMRect) => r.left >= box.left - 1 && r.right <= box.right + 1;
      // A switch is tapped by its whole row (its label), measured below.
      const buttons = [...el.querySelectorAll<HTMLElement>('button:not([role="switch"])')].filter((b) => b.getBoundingClientRect().width > 0);
      const rows = [...el.querySelectorAll<HTMLElement>('[role="switch"]')].map((s) => s.closest('label'));
      const canvas = document.querySelector('canvas[role="img"][data-format]')!.getBoundingClientRect();
      return {
        sheetInScreen: box.left >= -1 && box.right <= window.innerWidth + 1 && box.top >= -1 && box.bottom <= window.innerHeight + 1,
        cardWhole: inside(canvas) && canvas.height >= 150,
        buttonsOut: buttons.filter((b) => !inside(b.getBoundingClientRect())).map((b) => b.textContent),
        // A label that runs out of its button (an icon button's wider tap area is not one).
        buttonsCut: buttons.filter((b) => b.textContent!.trim() && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent),
        smallTaps: buttons
          .filter((b) => {
            const r = b.getBoundingClientRect();
            const after = getComputedStyle(b, '::after');
            const reach = after.content !== 'none' ? -(parseFloat(after.top) || 0) - (parseFloat(after.bottom) || 0) : 0;
            return r.height + reach < 43.5;
          })
          .map((b) => b.textContent || b.getAttribute('aria-label')),
        // Every label is read on what is behind it (the sheet is dark in both themes).
        faint: buttons
          .filter((b) => b.textContent!.trim())
          .filter((b) => {
            const rgba = (c: string) => {
              const x = document.createElement('canvas').getContext('2d')!;
              x.fillStyle = c;
              x.fillRect(0, 0, 1, 1);
              return [...x.getImageData(0, 0, 1, 1).data];
            };
            const lum = ([r, g, bl]: number[]) => {
              const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
              return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
            };
            const own = rgba(getComputedStyle(b).backgroundColor);
            const behind = own[3] > 128 ? own : rgba(getComputedStyle(el).backgroundColor);
            const [hi, lo] = [lum(rgba(getComputedStyle(b).color)), lum(behind)].sort((p, q) => q - p);
            return (hi + 0.05) / (lo + 0.05) < 4.5;
          })
          .map((b) => b.textContent),
        smallRows: rows.filter((r) => !r || r.getBoundingClientRect().height < 43.5 || !inside(r.getBoundingClientRect())).length,
      };
    });
  const whole = { sheetInScreen: true, cardWhole: true, buttonsOut: [], buttonsCut: [], smallTaps: [], faint: [], smallRows: 0 };
  await expect.poll(fit).toEqual(whole);

  // Public gig on: the link and Copy link join.
  const publicGig = sheet.getByRole('switch', { name: app.t('Public gig'), exact: true });
  await publicGig.scrollIntoViewIfNeeded();
  await publicGig.click();
  const link = sheet.getByTestId('public-gig-link');
  await expect(link).toBeVisible();
  // Turned on: the sheet brings the new link into view by itself, with the switch just used
  // (Copy link joined the buttons, and on a phone the switch went under them, 12-06).
  const clipped = (el: Element) => {
    let body = el.parentElement;
    while (body && getComputedStyle(body).overflowY !== 'auto') body = body.parentElement;
    if (!body) return 'no scroller';
    const box = body.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return r.top < box.top - 1 || r.bottom > box.bottom + 1 ? 'cut' : 'whole';
  };
  await expect.poll(() => link.evaluate(clipped), { message: 'the link line after Public gig is turned on' }).toBe('whole');
  await expect.poll(() => publicGig.evaluate(clipped), { message: 'the Public gig switch after it is turned on' }).toBe('whole');
  await expect(sheet.getByRole('button', { name: app.t('Copy link'), exact: true })).toBeVisible();
  await expect.poll(fit).toEqual(whole);

  // The last line of the settings can be read above the buttons.
  await link.scrollIntoViewIfNeeded();
  const share = sheet.getByRole('button', { name: app.t('Share'), exact: true });
  expect((await link.boundingBox())!.y + (await link.boundingBox())!.height).toBeLessThanOrEqual((await share.boundingBox())!.y + 1);

  // The controls of the sheet's scrolling part that are not whole in it before any scroll.
  const needScroll = (controls: string) =>
    sheet.evaluate((el, sel) => {
      const body = [...el.querySelectorAll<HTMLElement>('div')].find((d) => getComputedStyle(d).overflowY === 'auto')!;
      body.scrollTop = 0;
      const box = body.getBoundingClientRect();
      return [...body.querySelectorAll<HTMLElement>(sel)]
        .filter((c2) => {
          const r = c2.getBoundingClientRect();
          return r.height > 0 && (r.top < box.top - 1 || r.bottom > box.bottom + 1);
        })
        .map((c2) => c2.getAttribute('aria-label') || c2.textContent || c2.tagName);
    }, controls);

  const { width, height } = app.page.viewportSize()!;
  const copy = sheet.getByRole('button', { name: app.t('Copy link'), exact: true });
  if (laptop) {
    // Laptop pose: the card stands on the Display, whole and large; the Deck
    // holds every setting and both buttons at once, nothing to scroll for.
    expect(Math.abs((await share.boundingBox())!.y - (await copy.boundingBox())!.y)).toBeLessThan(8);
    const c = (await card.boundingBox())!;
    expect(c.y + c.height, 'the card ends above the sheet').toBeLessThanOrEqual((await sheet.boundingBox())!.y + 1);
    expect(c.height, 'the card is large on the Display').toBeGreaterThanOrEqual(280);
    expect(await cardSeen()).toBe(true);
    expect(await needScroll('input, button, [role="switch"], [data-testid="public-gig-link"]'), 'settings that need a scroll to be reached').toEqual([]);
  } else if (height <= 520 && width >= 600) {
    // Short and wide (a phone or a closed Duo on its side): Share and the
    // other buttons on one row, the settings beside the card, which stays whole.
    expect(Math.abs((await share.boundingBox())!.y - (await copy.boundingBox())!.y)).toBeLessThan(8);
    const title = sheet.getByLabel(app.t('Public title'));
    await title.scrollIntoViewIfNeeded();
    expect((await title.boundingBox())!.x).toBeGreaterThan((await card.boundingBox())!.x + (await card.boundingBox())!.width);
    expect(await cardSeen()).toBe(true);
    // The format, the title and both switches are there at once: only the link's own line may wait below.
    expect(await needScroll('input, button, [role="switch"]'), 'settings that need a scroll to be reached').toEqual([]);
  }

  await app.check('Share this gig, public');
});
