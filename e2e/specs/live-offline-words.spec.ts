import { test, expect } from '../fixtures';
import { SEED } from '../support/flows';
import { largeText } from '../support/largeText';
import { liveTransport } from '../support/live';
import { openLiveOn } from '../support/liveBand';
import it_ from '../../src/lib/i18n/locales/it';
import es from '../../src/lib/i18n/locales/es';
import fr from '../../src/lib/i18n/locales/fr';
import de from '../../src/lib/i18n/locales/de';
import pt from '../../src/lib/i18n/locales/pt';

/** Live's top line with no signal is read whole in every language, also with larger text (it was cut: "… FROM 10:00 …"). */
test.use({ role: 'admin', autoOpen: false });

test('larger text: the offline words of the top line are whole in six languages @smoke', async ({ app }) => {
  await openLiveOn(app, SEED.gigToday);
  const { page } = app;
  await largeText(app, 1.6);
  await expect(liveTransport(page)).toBeVisible();
  const status = page.locator('[data-v2-status]').filter({ visible: true }).first();
  const say = (words: string) =>
    status.evaluate((el, text) => {
      const span = [...el.querySelectorAll('span')].find((s) => !s.childElementCount && s.textContent?.trim())!;
      span.textContent = text;

      return span.scrollWidth - span.clientWidth;
    }, words);
  const cut: string[] = [];
  for (const dict of [null, it_, es, fr, de, pt]) {
    for (const key of ['Offline · {time}', 'Offline · alone', 'Offline · Bluetooth']) {
      // The longest time it says: an hour of two figures.
      const words = (dict?.[key] as string | undefined ?? key).replace('{time}', '10:00 PM');
      if ((await say(words)) > 1) cut.push(words);
    }
  }
  expect(cut).toEqual([]);
});
