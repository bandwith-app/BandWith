import { test, expect } from '../fixtures';
import { openHub } from '../support/hub';

/**
 * The fixture's locator handlers (e2e/fixtures.ts) against the race that
 * knocked PRs out of the merge queue (whats-new.spec.ts:100, merge_group
 * 47044515227 and others): the guided tour's card is up, its Close tour
 * handler starts clicking, and the urgent pop-up (an unanswered gig
 * invitation, "a moment after launch") comes up meanwhile. GuidedTour then
 * pauses under the other modal layer and takes its card away; the click waited
 * for a card that only comes back once the pop-up is closed, and the pop-up's
 * own handler can't run while the tour's is still running: both waited it out.
 *
 * A tiny page plays the two layers the way the app does, on a fixed schedule:
 * the card is still settling (so the click can't land at once), the pop-up
 * comes 300 ms after it, the card goes 250 ms later (GuidedTour's poll) and
 * comes back when the pop-up is dismissed.
 */

test.use({ autoOpen: false });

test('the tour card goes away under the urgent pop-up mid-click: the handlers close both and the test goes on', async ({ app }) => {
  const { page, t } = app;
  await page.setContent(`
    <style>
      @keyframes settle { from { transform: translateX(0) } to { transform: translateX(40px) } }
      .card { position: fixed; left: 20px; top: 120px; padding: 12px; background: #222; color: #fff; animation: settle 2s linear; }
      .popup { position: fixed; inset: 0; background: rgba(0,0,0,.6); }
    </style>
    <button id="target" style="position:fixed;left:20px;top:20px">Target</button>
    <div id="root"></div>
    <script>
      const root = document.getElementById('root');
      const showCard = () => {
        if (document.querySelector('.card')) return;
        root.insertAdjacentHTML('beforeend', '<div class="card" role="dialog" aria-modal="false"><button aria-label=${JSON.stringify(t('Close tour'))} onclick="this.closest(\\'.card\\').remove(); window.__tourClosed = true">×</button></div>');
      };
      showCard();
      setTimeout(() => {
        root.insertAdjacentHTML('beforeend', '<div class="popup" role="dialog" aria-modal="true"><button aria-label=${JSON.stringify(t('Dismiss alert'))} onclick="this.closest(\\'.popup\\').remove(); window.__showCardAgain()">Dismiss</button></div>');
        // GuidedTour's poll: paused under another modal layer, the card unmounts.
        setTimeout(() => document.querySelector('.card')?.remove(), 250);
      }, 300);
      // Back when the pop-up is gone (the tour un-pauses), unless it was closed.
      window.__showCardAgain = () => setTimeout(() => { if (!window.__tourClosed) showCard(); }, 250);
      document.getElementById('target').onclick = () => { window.__targetClicked = true; };
    </script>
  `);
  // Any action runs the handlers first: the card is up, Close tour is pressed.
  await page.getByRole('button', { name: 'Target', exact: true }).click({ timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { __targetClicked?: boolean }).__targetClicked)).toBe(true);
  await expect(page.getByRole('button', { name: t('Dismiss alert'), exact: true })).toHaveCount(0);
});

/** The same pop-up, between the mouse going down on the avatar and up again: the hub still opens. */
test('the urgent pop-up comes up during the tap on the avatar: the hub opens', async ({ app }) => {
  const { page, t } = app;
  await page.setContent(`
    <style>.popup { position: fixed; inset: 0; background: rgba(0,0,0,.6); }</style>
    <button id="avatar" aria-label="LM, ${t('Open Identity and Account Hub')}" style="position:fixed;left:20px;top:20px">LM</button>
    <div id="root"></div>
    <script>
      const root = document.getElementById('root');
      const avatar = document.getElementById('avatar');
      const popup = () => {
        if (window.__shown) return;
        window.__shown = true;
        root.insertAdjacentHTML('beforeend', '<div class="popup" role="dialog" aria-modal="true"><button aria-label=${JSON.stringify(t('Dismiss alert'))} onclick="this.closest(\\'.popup\\').remove()">Dismiss</button></div>');
      };
      avatar.addEventListener('mousedown', popup);
      avatar.addEventListener('click', () => { popup(); root.insertAdjacentHTML('beforeend', '<input type="search" aria-label="${t('Find a tool or a setting')}">'); });
    </script>
  `);
  await openHub(app);
});
