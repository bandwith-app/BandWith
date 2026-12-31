import { test, expect, type App } from '../fixtures';
import { openHub } from '../support/hub';
import { textZoom } from '../support/textZoom';

/**
 * The phone's text at its largest, measured on screen: the bar's names apart from each other and whole, the unread
 * count round and beside its icon, the little stacks of faces with their letters inside, a long band name whole.
 */
async function largest(app: App) {
  await textZoom(app.page, 2);
  await app.page.reload();
  await expect(app.page.locator('body')).toHaveClass(/bw-large-text/);
  await app.settle();
}

/** What is wrong with the bar or rail on screen; empty when all is well. */
const barTroubles = (app: App) =>
  app.page.evaluate(() => {
    const out: string[] = [];
    const shown = (e: Element) => e.checkVisibility() && e.getBoundingClientRect().width > 0;
    const words = (e: Element) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      return r.getBoundingClientRect();
    };
    const labels = [...document.querySelectorAll<HTMLElement>('[data-nav-label]')].filter(shown);
    labels.forEach((l, i) => {
      const r = words(l);
      const box = l.closest('button')!.getBoundingClientRect();
      if (l.scrollWidth > l.clientWidth + 1) out.push(`cut: ${l.textContent}`);
      if (r.left < -0.5 || r.right > innerWidth + 0.5) out.push(`off the screen: ${l.textContent}`);
      for (const other of labels.slice(i + 1)) {
        const o = words(other);
        if (Math.abs(o.top - r.top) < r.height && o.left - r.right < 4 && r.left - o.right < 4) out.push(`touching: ${l.textContent} / ${other.textContent} (${Math.round(Math.max(o.left - r.right, r.left - o.right))}px)`);
      }
      if (box.width < 40) out.push(`no room to tap: ${l.textContent}`);
    });
    const badges = [...document.querySelectorAll<HTMLElement>('nav span.bg-destructive-solid, .bw-nav-bar span.bg-destructive-solid, .bw-duo-rail span.bg-destructive-solid, [data-nav-tab] span.bg-destructive-solid, [data-nav-tile] span.bg-destructive-solid')].filter(shown);
    // Never a pass with nothing looked at: the seed has unread chats.
    if (!badges.length) out.push('no unread count found');
    for (const badge of badges) {
      const b = badge.getBoundingClientRect();
      const icon = badge.parentElement!.querySelector('svg')!.getBoundingClientRect();
      if (b.height > 20 || b.width > b.height * 1.2) out.push(`badge not round and small: ${Math.round(b.width)}x${Math.round(b.height)}`);
      if (b.left < icon.left + icon.width / 2 - 1) out.push(`badge over its icon: starts ${Math.round(b.left - icon.left)}px into ${Math.round(icon.width)}`);
      if (badge.scrollWidth > badge.clientWidth + 1 || words(badge).height > b.height + 4) out.push(`badge's number spills: ${badge.textContent}`);
    }
    return out;
  });

/** Faces in a stack: each one's letters inside its circle, none under the next. */
const faceTroubles = (app: App) =>
  app.page.evaluate(() => {
    const out: string[] = [];
    for (const stack of document.querySelectorAll('[data-testid="row-faces"], [data-faces]')) {
      if (!stack.checkVisibility()) continue;
      const clip = stack.getBoundingClientRect();
      const faces = [...stack.querySelectorAll<HTMLElement>('.rounded-full, img')].filter((f) => {
        const r = f.getBoundingClientRect();
        // What wrapped under the row's edge is not drawn.
        return r.width > 0 && r.top < clip.bottom - 1;
      });
      faces.forEach((f, i) => {
        const b = f.getBoundingClientRect();
        if (f.textContent) {
          const range = document.createRange();
          range.selectNodeContents(f);
          const t = range.getBoundingClientRect();
          if (t.left < b.left - 0.5 || t.right > b.right + 0.5) out.push(`letters out of their circle: ${f.textContent} ${Math.round(t.width)} in ${Math.round(b.width)}`);
          const next = faces[i + 1]?.getBoundingClientRect();
          if (next && Math.abs(next.top - b.top) < 4 && t.right > next.left + 0.5) out.push(`letters under the next face: ${f.textContent}`);
        }
      });
    }
    return out;
  });

/** The band's name at the top of the Band page: all of it on screen. */
const nameTroubles = (app: App) =>
  app.page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.bw-pane-hub h1[data-head-name]')]
      .filter((h) => h.checkVisibility() && h.getBoundingClientRect().width > 0)
      .flatMap((h) => {
        const head = h.closest('[data-home-head]')?.getBoundingClientRect() ?? h.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(h);
        const t = range.getBoundingClientRect();
        return h.scrollWidth > h.clientWidth + 1 || h.scrollHeight > h.clientHeight + 4 || t.right > innerWidth + 0.5 || t.bottom > head.bottom + 4
          ? [`cut: ${h.textContent} (${h.scrollWidth}/${h.clientWidth} x ${h.scrollHeight}/${h.clientHeight}, words end ${Math.round(t.bottom)}, header ${Math.round(head.bottom)})`]
          : [];
      }),
  );

const LONG = 'The Extraordinarily Long Riverside Orchestra';

for (const lang of ['en', 'de', 'it'] as const)
  test.describe(`in ${lang}`, () => {
    test.use({ lang });
    test('@smoke @desktop largest text: the bar\'s names apart and whole, the count round beside its icon', async ({ app }, info) => {
      await largest(app);
      const size = app.page.viewportSize()!;
      // The narrowest phones too.
      const widths = info.project.name === 'phone-portrait' || info.project.name === 'android' ? [size.width, 360, 320] : [size.width];
      const troubles: string[] = [];
      for (const width of widths) {
        await app.page.setViewportSize({ width, height: size.height });
        await app.settle();
        troubles.push(...(await barTroubles(app)).map((x) => `${width}: ${x}`));
      }
      expect(troubles).toEqual([]);
    });
  });

test('@smoke @desktop largest text: the faces keep their letters, on Home and on the Band page', async ({ app }) => {
  await largest(app);
  expect(await faceTroubles(app), 'Home').toEqual([]);
  await openHub(app);
  await app.settle();
  expect(await faceTroubles(app), 'Band').toEqual([]);
});

for (const zoom of [1, 2])
  test(`@smoke @desktop a very long band name is whole on the Band page, text at ${zoom * 100}%`, async ({ app }, info) => {
    await app.editDb((db) => {
      for (const b of db.bands) b.name = LONG;
    });
    if (zoom > 1) await largest(app);
    else {
      await app.page.reload();
      await app.settle();
    }
    await openHub(app);
    const size = app.page.viewportSize()!;
    const widths = info.project.name === 'phone-portrait' || info.project.name === 'android' ? [size.width, 360, 320] : [size.width];
    for (const width of widths) {
      await app.page.setViewportSize({ width, height: size.height });
      await app.settle();
      await expect.poll(() => nameTroubles(app), `${width}`).toEqual([]);
    }
  });
