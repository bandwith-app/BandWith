import { test, expect, type App } from '../fixtures';
import { openEvent } from '../support/flows';
import { openRepertoire } from '../support/songs';
import { textZoom } from '../support/textZoom';

/** What the fourth walk and its review found (Dec 30). */
const shot = async (app: App, name: string) => {
  if (process.env.POINT_SHOTS) await app.page.screenshot({ path: `${process.env.POINT_SHOTS}/${name}-${test.info().project.name}.png` });
};
const larger = async (app: App, by: number) => {
  await textZoom(app.page, by);
  await app.page.reload();
  await app.settle();
};

for (const [lang, by] of [['de', 1], ['fr', 1], ['en', 1.5], ['en', 2]] as const)
  test.describe(`${lang} ${by * 100}%`, () => {
    test.use({ lang });
    test('@smoke the Repertoire: every "whose songs" name is whole', async ({ app }) => {
      if (by > 1) await larger(app, by);
      await openRepertoire(app);
      await app.settle();
      await shot(app, `whose-${lang}-${by * 100}`);
      const row = app.page.getByRole('tablist', { name: app.t('Whose songs') }).filter({ visible: true });
      if (!(await row.count())) return;
      const cut = await row.first().evaluate((r) => {
        const b = r.getBoundingClientRect();
        return [...r.children].filter((c) => c.getBoundingClientRect().left < Math.max(0, b.left) - 1 || c.getBoundingClientRect().right > Math.min(innerWidth, b.right) + 1).map((c) => c.textContent);
      });
      expect(cut).toEqual([]);
    });
  });

for (const lang of ['de', 'it'] as const)
  test.describe(`${lang} 200%`, () => {
    test.use({ lang });
    test('@smoke a possible gig: its page keeps its width and the initials their circles', async ({ app }) => {
      await larger(app, 2);
      await openEvent(app, 'Jazz Club Night');
      await app.settle();
      await shot(app, `gig-${lang}`);
      const wide = await app.page.evaluate(() =>
        [...document.querySelectorAll('.bw-label-sm')].filter((e) => (e as HTMLElement).checkVisibility() && e.getBoundingClientRect().width > 0 && !e.closest('.overflow-x-auto') && e.getBoundingClientRect().left < innerWidth && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.textContent),
      );
      expect(wide).toEqual([]);
      const faces = await app.page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.rounded-full.w-11.h-11, .rounded-full.w-8.h-8')]
          .filter((e) => e.checkVisibility() && /^\p{L}{1,2}$/u.test(e.textContent!.trim()))
          .map((e) => ({ who: e.textContent, w: Math.round(e.offsetWidth), h: Math.round(e.offsetHeight), over: e.scrollWidth > e.clientWidth + 1 }))
          .filter((x) => x.w !== x.h || x.over),
      );
      expect(faces).toEqual([]);
    });
  });

test('@smoke @desktop Home: the date open beside is lit in Coming up', async ({ app }) => {
  const list = app.page.getByTestId('coming-up').filter({ visible: true });
  const row = list.getByRole('button').filter({ hasText: 'Hudson Valley Wedding' }).first();
  await row.click();
  await app.settle();
  await shot(app, 'home-lit');
  test.skip(!(await row.isVisible()) || !(await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'))), 'one page at a time');
  await expect(row).toHaveAttribute('aria-current', 'true');
  await expect(list.locator('[aria-current]')).toHaveCount(1);
});
