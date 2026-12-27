import { test, expect } from '../fixtures';

/**
 * Part U (U1.7): the phone tab bar names every tab under its icon. On every
 * device profile, in English and in German (the longest words), each name
 * fits inside its tab (not cut, not spilling into the next tab) and every
 * tab is still a 44 px target. Where the bar has no names (iPad pill with
 * labels beside the icons, the Duo rail) the check has nothing to measure.
 */
for (const lang of ['en', 'de'] as const) {
  test.describe(`tab names (${lang})`, () => {
    test.use({ lang });

    test(`@smoke every phone tab shows its name and it fits (${lang})`, async ({ app }) => {
      const labels = app.page.locator('[data-tab-key] [data-nav-label]').filter({ visible: true });
      const n = await labels.count();
      test.skip(n === 0, 'no phone tab bar on this profile');
      expect(n).toBe(4);
      const boxes = await app.page.locator('[data-tab-key]').filter({ visible: true }).evaluateAll((tabs) =>
        tabs.map((tab) => {
          const label = tab.querySelector('[data-nav-label]') as HTMLElement;
          const t = tab.getBoundingClientRect();
          const l = label.getBoundingClientRect();
          return {
            key: tab.getAttribute('data-tab-key'),
            text: label.textContent,
            cut: label.scrollWidth > label.clientWidth + 1,
            inside: l.left >= t.left - 0.5 && l.right <= t.right + 0.5,
            w: t.width,
            h: t.height,
            font: parseFloat(getComputedStyle(label).fontSize),
          };
        }),
      );
      for (const b of boxes) {
        expect(b.text, `${b.key} has a name`).toBeTruthy();
        expect(b.cut, `${b.key} "${b.text}" is not cut`).toBe(false);
        expect(b.inside, `${b.key} "${b.text}" stays inside its tab`).toBe(true);
        expect(b.font, `${b.key} "${b.text}" is readable`).toBeGreaterThanOrEqual(12);
        expect(b.w, `${b.key} is 44 px wide at least`).toBeGreaterThanOrEqual(44);
        expect(b.h, `${b.key} is 44 px tall at least`).toBeGreaterThanOrEqual(44);
      }
      await app.check(`tab bar (${lang})`);
    });
  });
}
