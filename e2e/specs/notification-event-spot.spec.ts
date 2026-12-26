import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { escapeRe, eventDetail, SEED } from '../support/flows';

/**
 * A notification about one thing on a gig or a rehearsal opens the page on it:
 * in view and not under a bar, focused, with its action working at once.
 */

const push = (app: App, detail: Record<string, unknown>) =>
  app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);

type Rows = Record<string, Array<Record<string, any>>>;
const eventId = async (app: App, title: string) => ((await app.readDb()) as Rows).events.find((e) => e.title === title)!.id as string;
const userId = async (app: App, name: string) =>
  ((await app.readDb()) as Rows).profiles.find((p) => [p.full_name, p.display_name, p.name].some((n) => typeof n === 'string' && n.startsWith(name.split(' ')[0])))!.id as string;

/** `kind`, `kind:id` or `kind/part`, as src/lib/spotlight.ts marks them. */
const spot = (app: App, name: string) => {
  const [, kind, id, part] = /^(\w+)(?::([^/]+))?(?:\/(.+))?$/.exec(name)!;
  return app.page
    .locator(`[data-spot="${kind}"]${id ? `[data-spot-id="${id}"]` : ':not([data-spot-id])'}${part ? `[data-spot-part="${part}"]` : ':not([data-spot-part])'}`)
    .filter({ visible: true })
    .last();
};

/** What keeps a tap from the element: nothing for the part of it on screen. */
const covered = (l: Locator) =>
  l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight - 24) return [`off screen: top ${Math.round(r.top)} of ${innerHeight}`];
    const bottom = Math.min(r.bottom, r.top + Math.min(r.height, 160));
    const out: string[] = [];
    for (const fx of [0.1, 0.5, 0.9])
      for (const fy of [0.15, 0.5, 0.85]) {
        const [x, y] = [r.left + r.width * fx, r.top + (bottom - r.top) * fy];
        const top = document.elementFromPoint(x, y);
        if (!top || !(el === top || el.contains(top) || top.contains(el))) out.push(`${Math.round(x)},${Math.round(y)}: ${top?.closest('[aria-label]')?.getAttribute('aria-label') ?? top?.className ?? 'off screen'}`);
      }
    return out;
  });

/** Opens the notification and checks its spot; `at`: what it shows there. */
async function opensOn(app: App, title: string, focus: { kind: string; id?: string; parts?: string[] }, name: string, at: RegExp | string) {
  await push(app, { screen: 'event', eventId: await eventId(app, title), focus });
  const el = spot(app, name);
  await expect(el, `${focus.kind} on ${title}`).toBeVisible({ timeout: 15_000 });
  await expect(el).toHaveAttribute('data-spotlight', /./, { timeout: 15_000 });
  // The outline is there, not the tint alone (another rule may win over it).
  expect(await el.evaluate((e) => (e.hasAttribute('data-spotlight') ? getComputedStyle(e).outlineStyle : 'solid')), `${focus.kind} on ${title}: outlined`).toBe('solid');
  // Taken while it is lit.
  if (process.env.SHOTS_DIR) await app.page.screenshot({ path: `${process.env.SHOTS_DIR}/${test.info().project.name}-${name.replace(/[^a-z]+.*/i, '')}-${title.slice(0, 6).trim()}.png` });
  // Its words, and what is drawn in dots (a date's number) by the name it is read out with.
  await expect.poll(() => el.evaluate((e) => [e.textContent, ...[e, ...Array.from(e.querySelectorAll('[aria-label]'))].map((x) => x.getAttribute('aria-label'))].join(' ')), { message: `${focus.kind}: what it shows` }).toMatch(typeof at === 'string' ? new RegExp(escapeRe(at)) : at);
  await expect.poll(() => covered(el), { message: `${focus.kind} on ${title}: in view, nothing over it` }).toEqual([]);
  // The focus is on it, on its action, or on the button it is a row of (the lineup).
  await expect.poll(() => el.evaluate((e) => e.contains(document.activeElement) || !!e.closest('button,a[href]')?.matches(':focus')), { message: `${focus.kind}: focused` }).toBe(true);
  // One frame: the light. The list a lit row is in has the focus, without the browser's own around it.
  expect(await el.evaluate((e) => { const b = e.closest('button,a[href]'); return b && b !== e && b.matches(':focus') ? getComputedStyle(b).outlineStyle : 'none'; }), `${focus.kind}: no second frame`).toBe('none');
  await app.settle();
  expect(await covered(el), `${focus.kind} on ${title}: still in view once settled`).toEqual([]);
  return el;
}

test('@smoke to-do, answer, payout and sections: the page opens on each', async ({ app }) => {
  test.slow();
  const lena = await userId(app, 'Lena');
  const sam = await userId(app, 'Sam');
  const task = ((await app.readDb()) as Rows).rehearsal_tasks.find((x) => x.title === 'Bring the new in-ear mixer')!.id;

  const todo = await opensOn(app, SEED.rehearsalTomorrow, { kind: 'todo', id: task }, `todo:${task}`, 'Bring the new in-ear mixer');
  await todo.getByRole('checkbox').click();
  await expect(todo.getByRole('checkbox')).toBeChecked();

  await opensOn(app, SEED.rehearsalTomorrow, { kind: 'sessionNotes' }, 'sessionNotes', /note/i);
  await opensOn(app, SEED.rehearsalTomorrow, { kind: 'setlist' }, 'setlist', app.t('SONGS FOR TOMORROW'));
  await opensOn(app, SEED.wedding, { kind: 'lineup', id: lena }, `lineup:${lena}`, 'Lena');
  await opensOn(app, SEED.wedding, { kind: 'setlist' }, 'setlist', new RegExp(escapeRe(app.t('SETLIST')), 'i'));
  await opensOn(app, SEED.wedding, { kind: 'readiness' }, 'readiness', app.t('Lyrics & charts'));
  await opensOn(app, SEED.wedding, { kind: 'details', parts: ['venue'] }, 'details/venue', 'Glenwood Manor');
  await opensOn(app, SEED.wedding, { kind: 'fee' }, 'fee', app.t('Band fund'));
  await opensOn(app, 'Summer Fest Opening', { kind: 'payout', id: sam }, `payout:${sam}`, 'Sam');
  await app.check('Payout from a notification');
});

test('@smoke gone since: the page opens as usual, one line says it', async ({ app }) => {
  await push(app, { screen: 'event', eventId: await eventId(app, SEED.rehearsalTomorrow), focus: { kind: 'todo', id: '00000000-0000-4000-8000-000000000000' } });
  await expect(eventDetail(app)).toContainText(SEED.rehearsalTomorrow, { timeout: 15_000 });
  await expect(app.page.getByText(app.t('This to-do is no longer there.')).first()).toBeVisible();
  await app.check('Gone since');
});

test.describe('as a member', () => {
  test.use({ role: 'member' });

  test('@smoke my answer still to give: its buttons, and the yes is saved', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const wedding = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
      for (const m of db.event_members) if (m.event_id === wedding.id && m.user_id === me) Object.assign(m, { status: 'pending', responded_at: null });
    });
    const bar = await opensOn(app, SEED.wedding, { kind: 'answer' }, 'answer', app.t("I'm in"));
    // The bar is always there: the page behind it stays at its top, on which gig it is.
    await expect(eventDetail(app).getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
    await bar.getByRole('button', { name: app.t("I'm in") }).click();
    await expect(app.page.getByTestId('ed-gig-answered').filter({ visible: true })).toBeVisible();
  });

  test('@smoke my payout sent: Received is there', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const fest = db.events.find((e) => e.title === 'Summer Fest Opening')!;
      for (const m of db.event_members) if (m.event_id === fest.id && m.user_id === me) Object.assign(m, { paid_at: new Date().toISOString(), paid_method: 'zelle', received_at: null });
    });
    const me = (await userId(app, 'Leo'));
    const row = await opensOn(app, 'Summer Fest Opening', { kind: 'fee' }, `payout:${me}`, app.t('Received'));
    await row.getByRole('button', { name: app.t('Received') }).click();
    await expect.poll(async () => ((await app.readDb()) as Rows).event_members.some((m) => m.user_id === me && m.paid_method === 'zelle' && m.received_at)).toBe(true);
    // The page is open, and the old invitation is tapped: nothing left to answer, the date is lit.
    await opensOn(app, 'Summer Fest Opening', { kind: 'answer' }, 'details/date', /10/);
    await expect(app.page.getByText(app.t('What this notification was about is no longer there.'))).toHaveCount(0);
  });
});
