import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { leaveBand } from '../support/flows';
import { openHubPage } from '../support/hub';

/**
 * First-run guided tour (GuidedTour): on every device profile, each step's
 * card sits next to the control it names, fully on screen, never on the
 * Duo fold and never over that control; Next walks through, the last step
 * offers the first real action.
 *
 * The fixture closes tours as soon as a locator touches the page, so this
 * file drives the tour with page.evaluate only.
 *
 * TOUR_SHOTS=<dir> also saves a screenshot of every step (for review).
 */

type Role = 'admin' | 'member' | 'deputy' | 'solo';

async function startTour(app: App, role: Role) {
  const { page } = app;
  if (role === 'deputy') await leaveBand(app, true);
  else if (role === 'solo') {
    await page.evaluate(
      ({ k, me }) => {
        const d = JSON.parse(localStorage.getItem(k) || '{}');
        d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
        d.demo_deputy_gigs = [];
        // Nothing of the band left behind asks first: by itself the tour waits its turn (walk L1),
        // and 353 closes a left band's notices.
        d.notifications = [];
        d.rehearsal_polls = [];
        d.band_deputies = [];
        for (const p of d.profiles || []) if (p.id === me) p.user_mode = 'solo';
        localStorage.setItem(k, JSON.stringify(d));
        // No other tour seen on this device. By itself the solo one is only for somebody new, never
        // after leaving a band (walk H12), which is how this account lost its band: so it was begun
        // here already, and comes back where it was left.
        for (const r of ['solo', 'admin', 'member']) localStorage.removeItem(`bw-role-tour-seen:${r}`);
        localStorage.setItem('bw-guided-tour:solo', '{}');
      },
      { k: DB_KEY, me: DEMO_USER_ID },
    );
    await page.reload();
  } else {
    if (role === 'member') await app.setRole('member');
    await page.evaluate((r) => localStorage.removeItem(`bw-role-tour-seen:${r}`), role);
    await page.reload();
  }
  await page.waitForFunction(() => !!document.querySelector('[data-guided-tour] [role="dialog"] h2'), null, { timeout: 30_000 });
}

interface StepState {
  title: string;
  counter: string;
  side: string;
  card: { x: number; y: number; w: number; h: number };
  anchor: { x: number; y: number; w: number; h: number } | null;
  vw: number;
  vh: number;
  buttons: string[];
}

const readStep = (app: App) =>
  app.page.evaluate((): StepState => {
    const card = document.querySelector<HTMLElement>('[data-guided-tour] [role="dialog"]')!;
    const ring = document.querySelector<HTMLElement>('[data-guided-tour] > [aria-hidden]');
    const r = card.getBoundingClientRect();
    const a = ring?.getBoundingClientRect();
    return {
      title: card.querySelector('h2')!.textContent ?? '',
      counter: card.querySelector('h2')!.previousElementSibling?.textContent ?? '',
      side: card.dataset.tourSide ?? '',
      card: { x: r.left, y: r.top, w: r.width, h: r.height },
      anchor: a ? { x: a.left + 6, y: a.top + 6, w: a.width - 12, h: a.height - 12 } : null,
      vw: window.innerWidth,
      vh: window.innerHeight,
      buttons: [...card.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || b.textContent?.trim() || ''),
    };
  });

const press = (app: App, label: string) =>
  app.page.evaluate((label) => {
    const b = [...document.querySelectorAll<HTMLButtonElement>('[data-guided-tour] button')].find(
      (x) => (x.getAttribute('aria-label') || x.textContent?.trim()) === label,
    );
    if (!b) throw new Error(`no "${label}" in the tour card`);
    b.click();
  }, label);

const overlaps = (a: StepState['card'], b: StepState['card']) =>
  a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;

const LAST_ACTION: Record<Role, string> = {
  admin: 'Create your first gig',
  member: 'See my gigs',
  deputy: 'Go to my requests',
  solo: 'Add your first gig',
};

for (const role of ['admin', 'member', 'deputy', 'solo'] as const) {
  test(`@smoke the ${role} guided tour points at real controls, step by step`, async ({ app, duo }, testInfo) => {
    await startTour(app, role);
    const shots = process.env.TOUR_SHOTS;
    let total = 0;
    for (let i = 0; ; i++) {
      await app.settle();
      const s = await readStep(app);
      total = Number(s.counter.match(/(\d+)\D+(\d+)/)?.[2] ?? 0);
      expect(s.counter, `${role} step ${i + 1}`).toContain(`${i + 1}`);
      // Fully on screen.
      expect(s.card.x).toBeGreaterThanOrEqual(0);
      expect(s.card.y).toBeGreaterThanOrEqual(0);
      expect(s.card.x + s.card.w).toBeLessThanOrEqual(s.vw + 0.5);
      expect(s.card.y + s.card.h).toBeLessThanOrEqual(s.vh + 0.5);
      // Next to its control, not over it (deputy steps may scroll out of view).
      if (role !== 'deputy') expect(s.anchor, `${role} "${s.title}" has its control on screen`).not.toBeNull();
      if (s.anchor) expect(overlaps(s.card, s.anchor), `${role} "${s.title}" covers its control`).toBe(false);
      // Never on the Duo fold.
      const fold = duo?.foldBand;
      if (fold) expect(s.card.y >= fold.bottom || s.card.y + s.card.h <= fold.top, `${role} "${s.title}" on the fold`).toBe(true);
      const book = duo?.regions.division;
      if (book && book.h > book.w) expect(s.card.x >= book.x + book.w || s.card.x + s.card.w <= book.x, `${role} "${s.title}" on the fold`).toBe(true);
      if (shots) await app.page.screenshot({ path: `${shots}/${testInfo.project.name}-${role}-${i + 1}.png` });
      if (i === total - 1) {
        expect(s.buttons).toContain(LAST_ACTION[role]);
        break;
      }
      expect(s.buttons).toContain('Later');
      expect(s.buttons).toContain('Close tour');
      if (i > 0) expect(s.buttons).toContain('Back');
      await press(app, 'Next');
    }
    expect(total).toBeGreaterThanOrEqual(3);
    expect(total).toBeLessThanOrEqual(5);
    await app.check(`${role} guided tour, last step`);
    await press(app, 'Close tour');
    await app.page.waitForFunction(() => !document.querySelector('[data-guided-tour]'));
  });
}

// The card asks for its ringed control to be tapped: doing so goes on, it never takes the tour away
// (the tour that waits for Home lost its turn on the Calendar step, and the session had no second one).
for (const role of ['admin', 'member'] as const) {
  test(`@smoke the ${role} tour goes on when each ringed control is tapped`, async ({ app }) => {
    const { page } = app;
    await startTour(app, role);
    const card = () => page.waitForFunction(() => !!document.querySelector('[data-guided-tour] [role="dialog"] h2'), null, { timeout: 8000 });
    for (let i = 0; ; i++) {
      await card();
      await app.settle();
      const s = await readStep(app);
      expect(s.counter, `${role} step ${i + 1}`).toContain(`${i + 1}`);
      if (i === Number(s.counter.match(/(\d+)\D+(\d+)/)?.[2]) - 1) break;
      await page.mouse.click(s.anchor!.x + s.anchor!.w / 2, s.anchor!.y + s.anchor!.h / 2);
      // What the tap opened hides the card while it is there (the create menu; the band's page on a wide
      // screen): closed, or left for Home, the card is back at the next step.
      await page.waitForTimeout(1200);
      const shown = () => page.evaluate(() => !!document.querySelector('[data-guided-tour] [role="dialog"]'));
      if (!(await shown())) await page.keyboard.press('Escape');
      await page.waitForTimeout(800);
      if (!(await shown())) await page.evaluate((home) => [...document.querySelectorAll<HTMLElement>('button')].filter((b) => b.getClientRects().length).find((b) => b.getAttribute('aria-label') === home || b.textContent?.trim() === home)!.click(), app.t('Home'));
    }
    await press(app, 'Close tour');
    await page.waitForFunction(() => !document.querySelector('[data-guided-tour]'));
  });
}

test('@smoke Back steps the tour back, then closes it; it comes back at the next launch', async ({ app }) => {
  await startTour(app, 'admin');
  await press(app, 'Next');
  await app.settle();
  expect((await readStep(app)).counter).toContain('2');
  await app.page.keyboard.press('Escape');
  await app.settle();
  expect((await readStep(app)).counter).toContain('1');
  await app.page.keyboard.press('Escape');
  await app.page.waitForFunction(() => !document.querySelector('[data-guided-tour]'));
  await app.page.reload();
  await app.page.waitForFunction(() => !!document.querySelector('[data-guided-tour] h2'), null, { timeout: 30_000 });
  expect((await readStep(app)).counter).toContain('1');
});

test('@smoke Later keeps the place; seen to the end, the tour no longer shows by itself', async ({ app }) => {
  await startTour(app, 'admin');
  await press(app, 'Next');
  await press(app, 'Later');
  await app.page.waitForFunction(() => !document.querySelector('[data-guided-tour]'));
  await app.page.reload();
  await app.page.waitForFunction(() => !!document.querySelector('[data-guided-tour] h2'), null, { timeout: 30_000 });
  expect((await readStep(app)).counter).toContain('2');
  for (let i = 0; i < 3; i++) await press(app, 'Next');
  await app.settle();
  expect((await readStep(app)).counter).toContain('5');
  await press(app, 'Close tour');
  await app.page.reload();
  await app.page.waitForTimeout(2000);
  expect(await app.page.evaluate(() => !!document.querySelector('[data-guided-tour]'))).toBe(false);
});

test('@smoke the tour resumes at the step it was left on', async ({ app }) => {
  await startTour(app, 'admin');
  await press(app, 'Next');
  await press(app, 'Next');
  await app.page.reload();
  await app.page.waitForFunction(() => !!document.querySelector('[data-guided-tour] h2'), null, { timeout: 30_000 });
  expect((await readStep(app)).counter).toContain('3');
});

test('@smoke Settings › Show the tour again closes Settings and starts over on the main screen', async ({ app }) => {
  await openHubPage(app, 'Help & support');
  await app.button('Show the tour again').first().click();
  await app.page.waitForFunction(() => !!document.querySelector('[data-guided-tour] [role="dialog"] h2'), null, { timeout: 10_000 });
  await app.settle();
  const s = await readStep(app);
  expect(s.counter).toContain('1');
  // On the main screen, with its control ringed: no Settings layer left on top.
  expect(s.anchor).not.toBeNull();
  expect(await app.page.evaluate(() => [...document.querySelectorAll('[aria-modal="true"], .bw-pane-hub')].filter((e) => e.getClientRects().length).length)).toBe(0);
});

test('the tour never lies over what somebody opened or was sent to', async ({ app }) => {
  const { page } = app;
  const card = () => page.evaluate(() => !!document.querySelector('[data-guided-tour] [role="dialog"]'));
  // A7: an invite link opened by somebody who hasn't finished the tour.
  await page.evaluate(() => localStorage.removeItem('bw-role-tour-seen:admin'));
  await page.goto('/?invite=e2e00000-0000-4000-8000-00000000dead');
  await page.waitForFunction(() => !!document.querySelector('[aria-labelledby="invite-link-title"]'), null, { timeout: 30_000 });
  await app.settle();
  expect(await card()).toBe(false);
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('[aria-labelledby="invite-link-title"] button')!.click());
  await page.waitForFunction(() => !!document.querySelector('[data-guided-tour] [role="dialog"]'), null, { timeout: 30_000 });
  // A12: a page opened while it is up.
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-tour="create"]')!.click());
  await page.waitForFunction(() => !document.querySelector('[data-guided-tour] [role="dialog"]'), null, { timeout: 10_000 });
});

test('no beginners’ tour for somebody who was in a band', async ({ app }) => {
  const { page } = app;
  // The band is gone, its tour was seen here (the fixture's), the one for people with no band never was.
  await page.evaluate(
    ({ k, me }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
      d.demo_deputy_gigs = [];
      d.band_deputies = [];
      for (const p of d.profiles || []) if (p.id === me) p.user_mode = 'solo';
      localStorage.setItem(k, JSON.stringify(d));
      localStorage.removeItem('bw-role-tour-seen:solo');
    },
    { k: DB_KEY, me: DEMO_USER_ID },
  );
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector('[data-tour="home"]'), null, { timeout: 30_000 });
  await app.settle();
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => !!document.querySelector('[data-guided-tour]'))).toBe(false);
});

/** Walk 3-S3: the tour opened over Plan, Notifications and Privacy, on their buttons. */
for (const when of ['before it came', 'once it is up'] as const) {
  test(`@smoke a page opened ${when} is never covered by the tour, which comes back on Home`, async ({ app }) => {
    const { page } = app;
    const tap = (selector: string) =>
      page.evaluate((s) => [...document.querySelectorAll<HTMLElement>(s)].filter((el) => el.getClientRects().length).pop()!.click(), selector);
    const card = () => page.evaluate(() => document.querySelector('[data-guided-tour] [role="dialog"] h2')?.previousElementSibling?.textContent ?? null);
    await startTour(app, 'admin');
    if (when === 'once it is up') await press(app, 'Next');
    else {
      await page.evaluate(() => localStorage.removeItem('bw-guided-tour:admin'));
      await page.reload();
      await page.waitForFunction(() => !!document.querySelector('[data-tour="settings"]'));
    }
    const step = await card();
    await tap('[data-tour="settings"]');
    await page.waitForFunction(() => !!document.querySelector('[data-testid="plan-card"]'));
    await tap('[data-testid="plan-card"]');
    await page.waitForTimeout(6000);
    expect(await card(), 'over the page').toBeNull();
    // The way home: the Home tab, after Back where the rail has only that on a page (Duo).
    const home = () => page.evaluate(() => {
      const el = [...document.querySelectorAll<HTMLElement>('[data-tour="home"]')].find((x) => x.getClientRects().length);
      el?.click();
      return !!el;
    });
    for (let i = 0; i < 3 && !(await home()); i++) {
      await tap(`button[aria-label="${app.t('Back')}"], button[aria-label="${app.t('Go back')}"]`);
      await page.waitForTimeout(1000);
      if (await card()) break;
    }
    await page.waitForFunction(() => !!document.querySelector('[data-guided-tour] [role="dialog"] h2'), null, { timeout: 15_000 });
    if (when === 'once it is up') expect(await card()).toBe(step);
    else expect(await card()).toContain('1');
  });
}
