import { test, expect, type App } from '../fixtures';

/**
 * Welcome (signed out): every button fits on the screen, on every device.
 *
 * Owner report 12-17: on the closed iPhone Duo (cover display, 466×678 with
 * the home indicator's 34 below) the Welcome screen was taller than the
 * screen, so "Join my band (invite or email)" sat cut off at the bottom edge.
 * The page scrolled, but nothing said so: it looked broken. The same happened
 * on a 375×667 phone, on every phone held sideways and on the Duo as a book.
 *
 * On a short screen the headline shrinks with the height, the gaps tighten,
 * the dots and then the feature pills step aside, and a phone held sideways
 * puts the buttons in a column of their own beside the text
 * (src/app/components/onboarding/welcome-short.css). Normal phones and
 * tablets keep the full screen as it was.
 */

test.use({ autoOpen: false });

/** Signed out: the app opens on Welcome. */
async function openWelcome(app: App) {
  await app.page.addInitScript(() => {
    try {
      localStorage.removeItem('bw-demo-session');
    } catch {
      /* storage blocked */
    }
  });
  await app.page.goto('/');
  await expect(app.page.getByRole('button', { name: app.t('Join my band (invite or email)'), exact: true })).toBeVisible();
  await app.settle();
}

/** Every button of Welcome, and whether anything on the way to it would have to scroll. */
async function measure(app: App) {
  return app.page.evaluate(() => {
    const root = document.querySelector('.bw-welcome') as HTMLElement;
    const css = getComputedStyle(document.documentElement);
    // The home indicator (iOS): the buttons stay above it.
    const safeBottom = parseFloat(css.getPropertyValue('--safe-bottom')) || 0;
    const buttons = [...root.querySelectorAll<HTMLElement>('.bw-welcome-cta button')].map((b) => {
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1));
      return {
        name: (b.getAttribute('aria-label') || b.textContent || '').trim(),
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        onTop: !!hit && b.contains(hit),
        // The label and its icon stay inside the pill.
        spills: [...b.querySelectorAll('*')].some((c) => {
          const k = c.getBoundingClientRect();
          return k.width > 0 && (k.left < r.left - 1 || k.right > r.right + 1 || k.top < r.top - 1 || k.bottom > r.bottom + 1);
        }),
      };
    });
    // The screen and every box around it fit without scrolling.
    const scrolls: string[] = [];
    for (let el: HTMLElement | null = root; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))
        scrolls.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${el.scrollHeight}/${el.clientHeight}`);
    }
    const doc = document.scrollingElement!;
    if (doc.scrollHeight > innerHeight + 1) scrolls.push(`document ${doc.scrollHeight}/${innerHeight}`);
    const title = root.querySelector('h1') as HTMLElement;
    const text = title.parentElement!.getBoundingClientRect();
    const cta = (root.querySelector('.bw-welcome-cta') as HTMLElement).getBoundingClientRect();
    const shown = (sel: string) => {
      const el = root.querySelector(sel) as HTMLElement | null;
      return !!el && el.getBoundingClientRect().height > 0;
    };
    return {
      vw: innerWidth,
      vh: innerHeight,
      safeBottom,
      buttons,
      scrolls,
      titleSize: getComputedStyle(title).fontSize,
      // A word of the headline wider than its column runs out of it.
      titleOverflow: title.scrollWidth - title.clientWidth,
      textOverCta:
        Math.min(text.right, cta.right) - Math.max(text.left, cta.left) > 1 &&
        Math.min(text.bottom, cta.bottom) - Math.max(text.top, cta.top) > 1,
      dots: shown('.bw-welcome-dots'),
      features: shown('.bw-welcome-features'),
    };
  });
}

async function expectAllButtonsFit(app: App, where: string) {
  const m = await measure(app);
  expect(m.buttons.length, `${where}: Get started, Sign in, Join my band (and Enter demo here)`).toBeGreaterThanOrEqual(3);
  for (const b of m.buttons) {
    expect(b.top, `${where}: "${b.name}" starts on the screen`).toBeGreaterThanOrEqual(0);
    expect(b.bottom, `${where}: "${b.name}" ends above the bottom edge (${m.vh} − ${m.safeBottom})`).toBeLessThanOrEqual(
      m.vh - m.safeBottom + 0.5,
    );
    expect(b.left, `${where}: "${b.name}" inside the width`).toBeGreaterThanOrEqual(0);
    expect(b.right, `${where}: "${b.name}" inside the width`).toBeLessThanOrEqual(m.vw + 0.5);
    expect(b.onTop, `${where}: "${b.name}" is what a tap there reaches`).toBe(true);
    expect(b.spills, `${where}: "${b.name}" keeps its label inside`).toBe(false);
  }
  expect(m.scrolls, `${where}: nothing has to scroll to reach the buttons`).toEqual([]);
  expect(m.titleOverflow, `${where}: the headline stays in its column`).toBeLessThanOrEqual(1);
  expect(m.textOverCta, `${where}: the text and the buttons don't overlap`).toBe(false);
  await app.check(where);
  return m;
}

test('@smoke Welcome: every button is on the screen without scrolling', async ({ app }) => {
  await openWelcome(app);
  await expectAllButtonsFit(app, `Welcome on ${test.info().project.name}`);
});

test.describe('in German (the longest labels)', () => {
  test.use({ lang: 'de' });
  test('@smoke Welcome: every button is on the screen without scrolling', async ({ app }) => {
    await openWelcome(app);
    await expectAllButtonsFit(app, `Welcome in German on ${test.info().project.name}`);
  });
});

/** Sizes of devices without a profile of their own (the phone-portrait project runs them). */
const MORE = [
  { name: 'a 375×667 phone (iPhone SE)', width: 375, height: 667 },
  { name: 'a 375×667 phone held sideways', width: 667, height: 375 },
  { name: 'a 430×932 phone', width: 430, height: 932 },
] as const;

for (const size of MORE) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height }, screen: { width: size.width, height: size.height } });
    test('@smoke Welcome: every button is on the screen without scrolling', async ({ app }) => {
      test.skip(test.info().project.name !== 'phone-portrait', 'one profile is enough for an extra size');
      await openWelcome(app);
      await expectAllButtonsFit(app, `Welcome on ${size.name}`);
    });
  });
}

/** Where there is room, Welcome is the full screen it always was. */
const ROOMY = ['phone-portrait', 'android', 'ipad-landscape', 'ipad-portrait', 'duo-laptop', 'duo-open'];

test('@smoke Welcome: normal phones and tablets keep the full screen', async ({ app }) => {
  test.skip(!ROOMY.includes(test.info().project.name), 'a screen with room for everything');
  await openWelcome(app);
  const m = await measure(app);
  expect(m.titleSize, 'the headline at its full 56').toBe('56px');
  expect(m.dots, 'the dots above the headline').toBe(true);
  expect(m.features, 'the feature pills').toBe(true);
});
