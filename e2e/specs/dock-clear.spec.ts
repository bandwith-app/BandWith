import { test, expect, DB_KEY } from '../fixtures';
import type { Locator } from '@playwright/test';
import { SEED, escapeRe, openEvent, openEventOptions, openMonth } from '../support/flows';
import { openHub } from '../support/hub';
import { openSetlist } from '../support/practice';

/**
 * The floating dock (the tab bar; on the Duo the rail, laid flat along the
 * Deck's bottom edge in Laptop pose) never keeps a form's field or button
 * under it. Seen on 12-06 in the band details form: "Home base city" sat
 * under the dock in Laptop pose, and its two buttons under the tab bar
 * on a phone.
 *
 * A control brought into view (focus, Tab, a tap on a half-hidden row) rests
 * clear of the dock: in the band form, in the calendar's day panel, and in
 * the sheets of a gig (Options, Share this gig).
 */
const UNDER_DOCK = (el: Element) => {
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return 'no box';
  const xs = [r.left + 3, r.left + r.width / 2, r.right - 3];
  const ys = [r.top + 3, r.top + r.height / 2, r.bottom - 3];
  for (const y of ys)
    for (const x of xs) {
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return 'off screen';
      const hit = document.elementFromPoint(x, y);
      if (hit?.closest('.bw-nav-bar, .bw-duo-rail')) return 'under the dock';
    }
  return null;
};
const CONTROLS = 'input:not([type="file"]), textarea, button, [role="radio"], [role="switch"]';

/** Each control of `root`, brought into view the way focus does it: the ones that rest under the dock (or off screen). */
const covered = (root: Locator) =>
  root.evaluate(
    (el, [fn, controls]) => {
      const underDock = new Function(`return (${fn})`)() as (e: Element) => string | null;
      const out: string[] = [];
      for (const c of el.querySelectorAll<HTMLElement>(controls)) {
        if (c.getClientRects().length === 0) continue;
        c.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const why = underDock(c);
        if (why) out.push(`${c.getAttribute('aria-label') || c.textContent?.trim().slice(0, 24) || c.getAttribute('placeholder') || c.tagName}: ${why}`);
      }
      return out;
    },
    [UNDER_DOCK.toString(), CONTROLS] as const,
  );

/** The controls of `root` the dock lies over as the page stands, nothing scrolled. */
const underDockNow = (root: Locator) =>
  root.evaluate(
    (el, [fn, controls]) => {
      const underDock = new Function(`return (${fn})`)() as (e: Element) => string | null;
      return [...el.querySelectorAll<HTMLElement>(controls)]
        .filter((c) => c.getClientRects().length > 0 && underDock(c) === 'under the dock')
        .map((c) => c.getAttribute('aria-label') || c.textContent?.trim().slice(0, 24) || c.getAttribute('placeholder') || c.tagName);
    },
    [UNDER_DOCK.toString(), CONTROLS] as const,
  );

/**
 * A panel that just opened, before anyone scrolls: its end rests above the
 * dock's clearance, or (taller than the room) it shows from its top, right
 * under the page's sticky header.
 */
const revealed = (panel: Locator) =>
  panel.evaluate((el) => {
    let scroller = el.parentElement;
    while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight + 1)) {
      scroller = scroller.parentElement;
    }
    if (!scroller) return 'no scroller';
    const box = scroller.getBoundingClientRect();
    const style = getComputedStyle(scroller);
    let top = box.top + (parseFloat(style.scrollPaddingTop) || 0);
    const head = scroller.firstElementChild;
    if (head && !head.contains(el) && /sticky|fixed/.test(getComputedStyle(head).position)) top = Math.max(top, head.getBoundingClientRect().bottom);
    const bottom = Math.min(box.bottom, window.innerHeight) - (parseFloat(style.scrollPaddingBottom) || 0);
    const r = el.getBoundingClientRect();
    if (r.bottom <= bottom + 2) return 'whole';
    if (r.top <= top + 12 && r.top >= top - 2) return 'from its top';
    return `ends ${Math.round(r.bottom - bottom)} px under the clearance, ${Math.round(r.top - top)} px of room above it`;
  });

test('@smoke Band details: no field or button rests under the dock', async ({ app }) => {
  await openHub(app);
  const band = app.page.getByRole('region', { name: app.t('Current band') });
  await band.getByRole('button', { name: app.t('Edit band details'), exact: true }).click();
  const form = app.page.getByRole('dialog', { name: app.t('Edit band details') });
  await expect(form.getByRole('button', { name: app.t('Save changes') })).toBeVisible();
  await app.page.evaluate(() => document.fonts.ready);
  // The page has finished opening.
  await expect.poll(() => form.evaluate((f) => f.getAnimations({ subtree: true }).length)).toBe(0);

  // As it stands, and wherever it is scrolled to: the dock is over none of its fields: it
  // steps away while the page is open (as it does while typing).
  expect(await underDockNow(form), 'fields under the dock as the form opens').toEqual([]);
  await form.locator('#hub-band-bio').evaluate((f) => f.scrollIntoView({ block: 'end' }));
  expect(await underDockNow(form), 'fields under the dock, form scrolled to its end').toEqual([]);
  expect(await covered(form), 'controls of the band form after being brought into view').toEqual([]);
  await app.check('Edit band details, Save in view');

  // Closed: the dock is back where the device has one.
  const dock = app.page.locator('.bw-nav-bar, .bw-duo-rail').first();
  const had = await dock.count();
  // (On the Duo Back is in the rail, outside the page.)
  await app.page.getByRole('button', { name: app.t('Go back'), exact: true }).filter({ visible: true }).last().click();
  await expect(form).toBeHidden();
  if (had) await expect(dock).toBeVisible();
});

test('@smoke Calendar day: no event of the day rests under the dock', async ({ app }) => {
  // Laptop pose has the Planner (month on the Display, agenda on the Deck): no day panel there.
  test.skip(test.info().project.name === 'duo-laptop', 'the Planner has no day panel');
  // A day with several events opens its panel under the month (one event
  // opens the gig itself): two more rehearsals join today's gig.
  await app.page.evaluate(
    ({ k, gig }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const today = (d.events as { title: string; event_date: string }[]).find((e) => e.title === gig)!.event_date;
      for (const e of d.events as { event_type: string; event_date: string; title: string }[]) {
        if (e.event_type === 'rehearsal' && e.title !== gig) e.event_date = today;
      }
      localStorage.setItem(k, JSON.stringify(d));
    },
    { k: DB_KEY, gig: SEED.gigToday },
  );
  await app.page.reload();
  await app.tab('Calendar');
  await app.settle();
  await openMonth(app);
  const several = new RegExp(`, ${escapeRe(app.t('{count} events')).replace(escapeRe('{count}'), '\\d+')}`);
  const day = app.page.getByRole('button', { name: several }).filter({ visible: true }).first();
  await day.scrollIntoViewIfNeeded();
  await day.click();
  const panel = app.page.getByTestId('day-picker').filter({ visible: true }).first();
  await expect(panel).toBeVisible();
  await expect.poll(() => panel.evaluate((f) => f.getAnimations({ subtree: true }).length)).toBe(0);
  // Opened: it has come into view by itself.
  await expect.poll(() => revealed(panel), { message: 'the day panel when it opens' }).toMatch(/^(whole|from its top)$/);
  expect(await covered(panel), 'rows of the day panel after being brought into view').toEqual([]);
  await app.check('Calendar, day panel open');
});

test('@smoke Gig Options and Share this gig: every button is clear of the dock', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  const options = await openEventOptions(app);
  await app.settle();
  expect(await covered(options), 'rows of Options').toEqual([]);
  await options.getByRole('button', { name: app.t('Share this gig'), exact: true }).click();
  await expect(options).toBeHidden();
  const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Share this gig')), 'i') }).last();
  await expect(sheet).toBeVisible();
  await app.settle();
  await sheet.getByRole('switch', { name: app.t('Public gig'), exact: true }).click();
  await expect(sheet.getByRole('button', { name: app.t('Copy link'), exact: true })).toBeVisible();
  expect(await covered(sheet), 'controls of Share this gig').toEqual([]);
});

test('@smoke a sheet over a setlist dims it whole: its buttons at the foot take no tap', async ({ app }) => {
  const panel = await openSetlist(app, 'Rooftop set');
  const play = panel.getByRole('button', { name: app.t('Play setlist'), exact: true });
  await expect(play).toBeVisible();
  // On the Duo a page's Options are on the rail, not in its head.
  await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).last().click();
  await expect(app.page.getByRole('dialog', { name: app.t('Options') })).toBeVisible();
  await app.settle();
  const onTop = await play.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  });
  expect(onTop, 'Play setlist can be pressed under the open sheet').toBe(false);
});
