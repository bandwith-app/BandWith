import { test, expect, type App } from '../fixtures';
import { eventDetail, gigTitle, openCreate, openEvent, pickGigDate, SEED } from '../support/flows';
import { exitLive, liveTransport } from '../support/live';
import { DUO_LAPTOP } from '../support/devices';
import { openHub, openHubPage } from '../support/hub';

/**
 * Hand check of the release on the Duo, Dec 22: what the bottom bar covered or
 * showed in Laptop pose, and the clock's color over Home's poster.
 */

/** Points of a control that something else would take the tap from. */
const coveredPoints = (l: import('@playwright/test').Locator) =>
  l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const out: string[] = [];
    // A round button has no corners to press: only the points inside its shape.
    const round = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, r.width / 2, r.height / 2);
    const inside = (x: number, y: number) => {
      const dx = Math.max(r.left + round - x, x - (r.right - round), 0);
      const dy = Math.max(r.top + round - y, y - (r.bottom - round), 0);
      return Math.hypot(dx, dy) <= round;
    };
    for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9])
      for (const fy of [0.15, 0.5, 0.85]) {
        if (!inside(r.left + r.width * fx, r.top + r.height * fy)) continue;
        const x = r.left + r.width * fx;
        const y = r.top + r.height * fy;
        const top = document.elementFromPoint(x, y);
        if (!top || !(el === top || el.contains(top))) out.push(`${Math.round(x)},${Math.round(y)}: ${top?.closest('[aria-label]')?.getAttribute('aria-label') ?? top?.className ?? 'off screen'}`);
      }
    return out;
  });

const shot = (app: App, name: string) =>
  app.page.screenshot({ path: `${process.env.SHOTS_DIR || 'e2e/.results/shots'}/${name}-${test.info().project.name}.png` });

test('@smoke Sub gigs: the answers are never under the bottom bar', async ({ app }) => {
  await openHubPage(app, 'Sub gigs');
  const answers = app.page.locator('[data-deputy-answers]').filter({ visible: true }).first();
  await expect(answers).toBeVisible();
  await shot(app, 'sub-gigs');
  // As the page opens, where the card already shows its answers pinned to the bottom.
  const buttons = answers.getByRole('button');
  await expect(buttons).toHaveCount(3);
  const pinned = await answers.evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight);
  if (pinned) for (const b of await buttons.all()) expect(await coveredPoints(b), 'as the page opens').toEqual([]);
  // Brought into view, and at the end of the page.
  for (const b of await buttons.all()) {
    await b.scrollIntoViewIfNeeded();
    expect(await coveredPoints(b), 'scrolled to').toEqual([]);
  }
  await app.check('Sub gigs, answers in reach');
});

const barButtons = (app: App) =>
  app.page.locator('.bw-duo-rail').getByRole('button').filter({ visible: true }).evaluateAll((l) => l.map((b) => b.getAttribute('aria-label') ?? ''));

/** The system bars go (full screen, on the phone) and come back: the clock's block with them, and the app's bar. */
async function clockGoesAndComes(app: App) {
  for (const status of [null, DUO_LAPTOP.status]) {
    await app.page.evaluate(
      (r) => (window as unknown as { __bwApplyRegions: (x: unknown) => void }).__bwApplyRegions({ ...r, viewport: { w: innerWidth, h: innerHeight } }),
      { ...DUO_LAPTOP, status },
    );
    await app.settle();
  }
}

test('@laptop Live after full screen: nothing of the gig\'s beside it, one Options, and its own way out', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await expect.poll(() => barButtons(app)).toContain('Options');
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
  await clockGoesAndComes(app);
  await shot(app, 'live-bar');
  // Live has the whole screen: the app's bar is gone, with the gig's Options and Open Live in it.
  expect(await barButtons(app), 'nothing of the gig over Live').toEqual([]);
  // One Options that can be pressed, on the flat half: Live's, with Live's own way out in it.
  const options = app.button('Options', { exact: true });
  const pressable: boolean[] = [];
  for (const b of await options.all()) pressable.push((await coveredPoints(b)).length === 0);
  expect(pressable.filter(Boolean), "Live's Options, not the gig's beside it").toHaveLength(1);
  await expect(liveTransport(app.page)).toBeInViewport({ ratio: 1 });
  await exitLive(app);
  await expect(app.page.locator('[data-bw-stage]')).toHaveCount(0);
  // Out of Live the gig has its own again.
  await expect.poll(() => barButtons(app)).toContain('Options');
});

test('@laptop Home: the clock is dark on the lime poster, light again under another page', async ({ app }) => {
  // theme-color follows the same tone as the phone's clock and Wi-Fi (src/lib/systemBars.ts).
  const tone = () => app.page.locator('meta[name="theme-color"]').first().getAttribute('content');
  await app.page.emulateMedia({ colorScheme: 'dark' });
  await app.open();
  await app.settle();
  await expect(app.page.locator('.bw-fold-display .bw-fold-hero')).toBeVisible();
  await shot(app, 'home');
  await expect.poll(tone, { message: 'a fresh start on the lime poster' }).toBe('#E5E3E0');
  await openHub(app);
  await expect.poll(tone, { message: 'the profile over Home' }).toBe('#313131');
  await app.tab('Home');
  await expect.poll(tone, { message: 'the profile closed' }).toBe('#E5E3E0');
  await openHubPage(app, 'Sub gigs');
  await expect.poll(tone, { message: 'a dark page over Home' }).toBe('#313131');
  // The page's Back is in the bar here.
  await app.page.locator('.bw-duo-rail').getByRole('button', { name: app.t('Back'), exact: true }).click();
  await app.tab('Home');
  await expect.poll(tone, { message: 'back on the poster' }).toBe('#E5E3E0');
  await app.tab('Chat');
  await expect.poll(tone, { message: 'another tab' }).toBe('#313131');
});

test('@duo-book New gig: the live preview stays on the other page', async ({ app }) => {
  await openCreate(app, 'New gig');
  const preview = app.page.locator('.bw-leading-companion');
  await expect(preview).toBeVisible();
  await gigTitle(app).fill('Hoboken Pier Night');
  await expect(preview).toContainText('Hoboken Pier Night');
  await pickGigDate(app);
  await expect(preview).toBeVisible();
  await shot(app, 'new-gig');
  // The gig stands beside: no second card of it in the form.
  await expect(app.page.getByRole('heading', { name: 'Hoboken Pier Night' }).filter({ visible: true })).toHaveCount(1);
  await app.check('New gig beside its preview');
});

test.describe('a gig answered yes, as a member', () => {
  test.use({ role: 'member' });

  // 2.0: the yes is said by the gig's name; the page starts with the next step and the way there.
  test("the answer is by the gig's name, the next step comes first, and no card touches the next", async ({ app }) => {
    const tablet = test.info().project.name.startsWith('ipad');
    for (const width of tablet ? [null, 1440] : [null]) {
      if (width) await app.page.setViewportSize({ width, height: 900 });
      await openEvent(app, SEED.gigToday);
      const answer = eventDetail(app).getByTestId('ed-gig-answered');
      await expect(answer).toBeVisible();
      const day = eventDetail(app).getByTestId('gig-day-card').filter({ visible: true }).first();
      await expect(day).toBeVisible();
      await app.settle();
      const { touching, first, columns } = await day.evaluate((el) => {
        // Not its first child: with large text the line about the button has its place before it, empty otherwise.
        const page = [...el.closest('.bw-ed-sheet')!.children].find((c) => c.contains(el))!;
        // The rows above the tabs share one block on tablets and computers.
        // Every card of the sections is in a box of its own (BoardCards), which holds the gap under it.
        const cards = [...page.children].flatMap((c) => (c.hasAttribute('data-board-card') || (c.contains(el) && c !== el) ? [...c.children] : [c])).filter((c) => (c as HTMLElement).offsetHeight > 0);
        // Each piece as drawn: in two columns WebKit adds pieces with no height, and the box around them all
        // starts under the first card for every card (3 px at 1440, while the cards are 24 px apart).
        const at = cards.flatMap((c) => [...c.getClientRects()].filter((r) => r.height > 1).map((r) => ({ r, what: (c.textContent || '').trim().slice(0, 30) })));
        const touching: string[] = [];
        // The tiles sit 8 px under the card they belong to; anything closer touches.
        for (const a of at)
          for (const b of at)
            if (a !== b && b.r.top >= a.r.top && b.r.left < a.r.right && a.r.left < b.r.right && b.r.top - a.r.bottom < 8 && b.r.top - a.r.bottom > -4)
              touching.push(`${a.what} | ${b.what}: ${Math.round(b.r.top - a.r.bottom)}px`);
        // Two columns (a wide window): where each one starts.
        const boxes = [...page.querySelectorAll('[data-board-card]')].flatMap((c) => [...c.getClientRects()].filter((r) => r.height > 1));
        const columns = [...new Set(boxes.map((r) => Math.round(r.left)))].map((x) => Math.round(Math.min(...boxes.filter((r) => Math.round(r.left) === x).map((r) => r.top))));
        return { touching, first: cards[0] === el || cards[0].contains(el), columns };
      });
      await shot(app, `gig-member-${width ?? 'own'}`);
      expect(touching, `cards that touch (${width ?? 'device'} width)`).toEqual([]);
      expect(first, 'the next step is the first card').toBe(true);
      if (width) {
        expect(columns, 'two columns at 1440').toHaveLength(2);
        expect(columns[1], 'the second column starts level with the first').toBe(columns[0]);
        // A window taller than the page: the button stays at its bottom.
        await app.page.setViewportSize({ width, height: 1300 });
        await expect.poll(async () => { const b = await eventDetail(app).getByTestId('ed-primary-bar').boundingBox(); return b && Math.round(b.y + b.height); }).toBe(1300);
        await app.page.setViewportSize({ width, height: 900 });
      }
      const chat = eventDetail(app).getByRole('button', { name: /event chat/i }).last();
      await chat.scrollIntoViewIfNeeded();
      await shot(app, `gig-member-end-${width ?? 'own'}`);
      if (width === null && tablet) await app.open();
    }
  });
});
