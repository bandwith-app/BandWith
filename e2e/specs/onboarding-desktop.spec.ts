import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { howToStart, makeBand, toYourBand } from '../support/arrival';

/**
 * The onboarding in a computer's browser window (a tablet-sized window driven
 * by a mouse: src/app/components/onboarding/onboarding-desktop.css).
 *
 * - The screen fills its page on every step, whatever the window's height:
 *   a short step used to end with its content and the window's own colour
 *   showed below it (most of the lower half on "Check your email").
 * - The brand page's named steps and the header's "STEP 2 OF 2" are one
 *   count, on the band path and on the solo path, and nobody is told to set
 *   up a band before choosing one.
 * - "Check your email" reads field → Verify → two quiet ways out.
 *
 * Touch devices keep their own layout (the other specs run on them).
 */

const CODE = '482913';
const EMAIL = 'alex.rivera@example.com';

const WINDOWS = [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1180 },
] as const;

/** A new person on this device: signed out, no band yet, email confirmation on. */
async function asNewPerson(app: App) {
  // Not while the app runs: it would see its band go, and keep "their own Home" for this account.
  await app.page.goto('/favicon.svg');
  await app.page.evaluate(
    ({ k, me }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
      // Nothing of their own either (songs, dates), or they land on their own Home.
      d.bands = (d.bands || []).filter((b: { personal_owner?: string }) => b.personal_owner !== me);
      d.events = (d.events || []).filter((e: { band_id?: string | null }) => e.band_id);
      d.demo_deputy_gigs = [];
      d.band_deputies = (d.band_deputies || []).filter((x: { user_id?: string }) => x.user_id !== me);
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
      localStorage.removeItem('bw-demo-session');
      localStorage.setItem('bw-demo-confirm-email', '1');
    },
    { k: DB_KEY, me: DEMO_USER_ID },
  );
}

const heading = (app: App, source: string) => app.page.getByRole('heading', { name: new RegExp(app.t(source), 'i') }).first();
const button = (app: App, source: string) => app.page.getByRole('button', { name: app.t(source), exact: true });
const codeField = (app: App) => app.page.getByLabel(app.t('Confirmation code'), { exact: true });

/** The header's "STEP {step} OF {total}", or null on a screen without one (the finish). */
async function headerCount(app: App): Promise<{ step: number; total: number } | null> {
  const pattern = new RegExp(`^${app.t('Step {step} of {total}', { step: '(\\d+)', total: '(\\d+)' })}$`, 'i');
  const label = app.page.getByText(pattern).filter({ visible: true });
  if ((await label.count()) === 0) return null;
  const [, step, total] = ((await label.first().textContent()) ?? '').trim().match(pattern) ?? [];
  return { step: Number(step), total: Number(total) };
}

/**
 * The brand page beside the screen: its headline and its rows. A row is
 * "3 Name your band", "3–6 Your setup", or a name alone (the finish). The lit
 * row is the one at full strength (done rows and those to come are dimmed).
 * The page is decoration for screen readers (`aria-hidden`: the header says
 * the step), so it has no role to find it by.
 */
async function brandPage(app: App) {
  return app.page.locator('aside').filter({ hasText: 'BandWith' }).first().evaluate((aside) => {
    const rows = [...aside.querySelectorAll('ol > li')].map((li) => {
      const [, from = '', to = '', name = ''] = (li.textContent ?? '').trim().match(/^(?:(\d+)(?:\s*–\s*(\d+))?\s+)?(.*)$/) ?? [];
      return { from: from ? Number(from) : null, to: to ? Number(to) : from ? Number(from) : null, name, lit: getComputedStyle(li).opacity === '1' };
    });
    const list = aside.querySelector('ol');
    const headline = (list?.previousElementSibling as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? '';
    return { headline, rows, box: aside.getBoundingClientRect().toJSON() as { right: number; bottom: number } };
  });
}

/** The header and the brand page say the same step of the same total. */
async function expectOneCount(app: App, where: string, opts: { band: boolean }) {
  const header = await headerCount(app);
  const brand = await brandPage(app);
  const numbered = brand.rows.filter((row) => row.from !== null);
  const lit = brand.rows.filter((row) => row.lit);
  expect(lit, `${where}: one row of the list is lit`).toHaveLength(1);
  // The numbers run 1…total with no gap.
  expect(numbered[0]?.from, `${where}: the list starts at 1`).toBe(1);
  numbered.slice(1).forEach((row, i) => expect(row.from, `${where}: "${row.name}" follows on`).toBe(numbered[i].to! + 1));
  const last = brand.rows[brand.rows.length - 1];
  expect(last.from, `${where}: the finish ("${last.name}") is not a numbered step`).toBeNull();
  if (header) {
    expect(numbered[numbered.length - 1].to, `${where}: the list ends on the header's total`).toBe(header.total);
    expect(lit[0].from, `${where}: the lit row is the header's step`).toBeLessThanOrEqual(header.step);
    expect(lit[0].to, `${where}: the lit row is the header's step`).toBeGreaterThanOrEqual(header.step);
  } else {
    expect(lit[0], `${where}: on the finish, the finish is lit`).toEqual(last);
  }
  const said = `${brand.headline} ${brand.rows.map((row) => row.name).join(' ')}`;
  if (!opts.band) expect(said, `${where}: no band before (or without) choosing one`).not.toMatch(/\bband/i);
}

/** The screen's own surface reaches the bottom of the window, right of the brand page. */
async function expectPageFilled(app: App, where: string) {
  await app.settle();
  const title = app.page.getByRole('heading', { level: 1 }).filter({ visible: true }).first();
  const page = await title.evaluate((el) => {
    // The surface the title is drawn on: the nearest ancestor with a colour of its own.
    let surface: HTMLElement | null = el as HTMLElement;
    while (surface && /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(getComputedStyle(surface).backgroundColor)) surface = surface.parentElement;
    const box = (surface ?? document.body).getBoundingClientRect();
    const at = (x: number, y: number) => !!surface && surface.contains(document.elementFromPoint(x, y));
    const mid = box.left + box.width / 2;
    return {
      isBody: !surface || surface === document.body,
      left: box.left,
      right: box.right,
      top: box.top,
      bottom: box.bottom,
      w: innerWidth,
      h: innerHeight,
      // Just above the window's bottom edge, in the middle and near both sides.
      underneath: [at(mid, innerHeight - 3), at(box.left + 8, innerHeight - 3), at(box.right - 8, innerHeight - 3)],
      overflowX: document.documentElement.scrollWidth - innerWidth,
    };
  });
  const brand = await brandPage(app).catch(() => null);
  expect(page.isBody, `${where}: the screen has a surface of its own`).toBe(false);
  expect(page.top, `${where}: starts at the top of the window`).toBeLessThanOrEqual(0.5);
  expect(page.bottom, `${where}: reaches the bottom of the window (${page.h})`).toBeGreaterThanOrEqual(page.h - 0.5);
  expect(page.right, `${where}: reaches the right edge`).toBeGreaterThanOrEqual(page.w - 0.5);
  if (brand) {
    expect(Math.abs(page.left - brand.box.right), `${where}: starts where the brand page ends`).toBeLessThanOrEqual(1.5);
    expect(brand.box.bottom, `${where}: the brand page is as tall as the window`).toBeGreaterThanOrEqual(page.h - 0.5);
  }
  expect(page.underneath, `${where}: nothing else shows above the window's bottom edge`).toEqual([true, true, true]);
  expect(page.overflowX, `${where}: nothing wider than the window`).toBeLessThanOrEqual(0);
}

/** A step is right when its page is filled, its counts agree and the usual health rules hold. */
async function expectStep(app: App, where: string, opts: { band: boolean }) {
  await expectPageFilled(app, where);
  // The choice of how to start is no step: nothing to count, no list beside it.
  if (where !== 'How do you start?') await expectOneCount(app, where, opts);
  await app.check(where);
}

/** Welcome → Create account → Check your email → the code → How do you start? → "Your band". */
async function toChoice(app: App, each: (where: string) => Promise<void>) {
  await asNewPerson(app);
  await app.page.goto('/?start=signup');
  await expect(heading(app, 'Create account')).toBeVisible();
  await each('Create account');
  await app.page.getByPlaceholder(app.t('Your name'), { exact: true }).fill('Alex Rivera');
  await app.page.getByPlaceholder('you@email.com', { exact: true }).fill(EMAIL);
  await app.page.getByPlaceholder(app.t('Password'), { exact: true }).fill('correct horse battery');
  await button(app, 'Continue').click();
  await expect(heading(app, 'Check your email')).toBeVisible();
  await each('Check your email');
  await codeField(app).fill(CODE);
  await expect(howToStart(app)).toBeVisible();
  await each('How do you start?');
  await toYourBand(app);
  await each('Your band');
}

for (const size of WINDOWS) {
  test.describe(`a ${size.width}×${size.height} window on a computer`, () => {
    // A mouse, no touch: what tells a computer from a tablet of the same size.
    test.use({ viewport: size, screen: size, hasTouch: false, isMobile: false, deviceScaleFactor: 1 });
    test.beforeEach(async ({ app }) => {
      test.skip(test.info().project.name !== 'ipad-landscape', 'a computer-window check: one profile is enough');
      expect(app.page.viewportSize()).toEqual(size);
      expect(await app.page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches), 'a mouse, not a finger').toBe(true);
    });

    test('every step fills the window and the two step counts agree', async ({ app }) => {
      await toChoice(app, (where) => expectStep(app, where, { band: where === 'Your band' }));
      expect(await headerCount(app), 'the account and the band').toEqual({ step: 2, total: 2 });
      // The name typed on Create account is not asked again (UX review 12-13, #5).
      await expect(app.page.getByLabel(app.t('Your name'), { exact: true })).toHaveCount(0);
      // The way on is in the window without scrolling.
      const box = (await button(app, 'Create the band').boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      await makeBand(app, 'Night Owls');
    });
  });
}

test.describe('a 1440×900 window on a computer: the controls', () => {
  const size = WINDOWS[0];
  test.use({ viewport: size, screen: size, hasTouch: false, isMobile: false, deviceScaleFactor: 1 });
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'ipad-landscape', 'a computer-window check: one profile is enough');
  });

  test('Check your email: the field, then Verify, then two quiet links, on one measure', async ({ app }) => {
    await asNewPerson(app);
    await app.page.goto('/?start=signup');
    await expect(heading(app, 'Create account')).toBeVisible();
    await app.page.getByPlaceholder(app.t('Your name'), { exact: true }).fill('Alex Rivera');
    await app.page.getByPlaceholder('you@email.com', { exact: true }).fill(EMAIL);
    await app.page.getByPlaceholder(app.t('Password'), { exact: true }).fill('correct horse battery');
    await button(app, 'Continue').click();
    await expect(heading(app, 'Check your email')).toBeVisible();
    await app.settle();

    const field = codeField(app);
    const verify = button(app, 'Verify');
    // Resting the minute after the sign-up's email: "Send a new code (60 s)".
    const resend = app.page.getByRole('button', { name: new RegExp(`^${app.t('Send a new code')}`) });
    const usedLink = button(app, 'I’ve confirmed it: sign in');
    const box = async (l: typeof field) => (await l.boundingBox())!;
    const [f, v, r, u] = [await box(field), await box(verify), await box(resend), await box(usedLink)];

    // Top to bottom: field, Verify, the two links (side by side or stacked, never above Verify).
    expect(v.y).toBeGreaterThan(f.y + f.height);
    expect(Math.min(r.y, u.y)).toBeGreaterThanOrEqual(v.y + v.height);
    // One measure: Verify is no wider than a code field needs, and the links stay inside it.
    expect(v.width, 'Verify is not a window-wide bar').toBeLessThanOrEqual(420);
    for (const b of [r, u]) {
      expect(b.x).toBeGreaterThanOrEqual(v.x - 1);
      expect(b.x + b.width).toBeLessThanOrEqual(v.x + v.width + 1);
    }
    // Quiet: smaller and lighter than the main button, and not as tall.
    const type = (l: typeof field) =>
      l.evaluate((el) => {
        const s = getComputedStyle(el);
        return { size: parseFloat(s.fontSize), color: s.color };
      });
    const [main, quiet, other] = [await type(verify), await type(resend), await type(usedLink)];
    expect(quiet.size).toBeLessThan(main.size);
    expect(other.size).toBe(quiet.size);
    expect(r.height).toBeLessThan(v.height);
    // The digits are the largest thing in the form.
    expect((await type(field)).size).toBeGreaterThanOrEqual(24);
    // A refused code keeps the order.
    await field.fill('000000');
    await expect(app.page.getByRole('alert').first()).toBeVisible();
    expect((await box(verify)).y).toBeGreaterThan((await box(field)).y);
    await expectPageFilled(app, 'Check your email, wrong code');
    await app.check('Check your email, wrong code');
  });
});
