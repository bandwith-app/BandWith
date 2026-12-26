import { test, expect, type App } from '../fixtures';
import { hubRow, openHub } from '../support/hub';
import { escapeRe, isWide } from '../support/flows';

/**
 * A hub's title never breaks inside a word (seen on iPad landscape, 11-29):
 * the hub shell's rail is ~210 px wide, and "REPERTOIRE" / "CONTRACTS & DOCS"
 * set at 36 px broke into "REPERTOIR / E" and "CONTRACT / S & DOCS". The title
 * steps down in size until its longest word fits on a line, in every language
 * and on every device (iPad rail and top tabs, the Duo's book and laptop poses).
 */

// The row of the Band page ("Repertoire: 17 songs…", "Members (5)") and the
// page's title: the hub shell's on a tablet or the Duo, the screen header's on a phone.
const HUBS = [
  { name: 'Band members', row: 'Members', title: 'Band members' },
  { name: 'Gear', row: 'Gear', title: 'Gear' },
  { name: 'Repertoire', row: 'Repertoire', title: 'Repertoire' },
  { name: 'Contracts', row: 'Contracts & docs', title: 'Contracts & docs' },
] as const;

async function openHubTitle(app: App, hub: (typeof HUBS)[number]) {
  await openHub(app);
  // Inside the hub: Home's Band tools carry the same names, under it.
  await hubRow(app, hub.row).click();
  await app.settle();
}

/** Words of the heading drawn on more than one line, and whether it runs out of its box. */
const measure = (h: HTMLElement) => {
  const split: string[] = [];
  const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    for (const m of n.data.matchAll(/\S+/g)) {
      const r = document.createRange();
      r.setStart(n, m.index!);
      r.setEnd(n, m.index! + m[0].length);
      const tops = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
      if (tops.size > 1) split.push(m[0]);
    }
  }
  return { split, overflow: h.scrollWidth > h.clientWidth + 1 };
};

for (const lang of ['en', 'de', 'it', 'pt'] as const) {
  test.describe(`hub titles in ${lang}`, () => {
    test.use({ lang });

    for (const hub of HUBS) {
      test(`@smoke ${hub.name}: no word of the title breaks across lines`, async ({ app }) => {
        await openHubTitle(app, hub);
        const names = escapeRe(app.t(hub.title));
        // The phone's "Band<br>members" has no space in its name.
        const title = app.page
          .getByRole('heading', { level: 1, name: new RegExp(`^(${names.replace(/ /g, ' ?')})$`, 'i') })
          .filter({ visible: true })
          .last();
        await expect(title).toBeVisible();
        // Fonts in: a measure before them would be of the fallback face.
        await app.page.evaluate(() => document.fonts.ready);
        await expect.poll(() => title.evaluate(measure)).toEqual({ split: [], overflow: false });

        // Smaller iPads in landscape (iPad Air 1180, mini 1133, the oldest 1024):
        // the rail is narrower still (21vw, at least 240 px).
        const { width, height } = app.page.viewportSize()!;
        if ((await isWide(app)) && width > height) {
          for (const [w, h] of [[1180, 820], [1133, 744], [1024, 768]] as const) {
            await app.page.setViewportSize({ width: w, height: h });
            await expect.poll(() => title.evaluate(measure), { message: `${w}×${h}` }).toEqual({ split: [], overflow: false });
          }
        }
      });
    }
  });
}
