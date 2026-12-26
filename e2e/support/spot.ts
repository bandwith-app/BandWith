import type { Locator } from '@playwright/test';
import { expect, test, type App } from '../fixtures';
import type { ProfileOptions } from './devices';
import { pushTarget, notificationBandId } from '../../src/lib/notificationRouting';
import { escapeRe } from './flows';

/** A notification as the server writes it: its type and its data. */
export interface Notice { type: string; data: Record<string, unknown>; title?: string }

export const NOTICE_ID = '10000001-0000-4000-8000-0000000005b0';
const TITLE = 'Matrix notice';

/**
 * The only notification waiting: this one, unread. An invitation or a poll left
 * by the seed would open its pop-up over any page, once after each start.
 */
export const seedNotice = (app: App, n: Notice) =>
  app.editDb((db, { me }) => {
    db.notifications = [
      {
        id: NOTICE_ID, user_id: me, band_id: n.data.band_id ?? null, type: n.type, title: n.title ?? TITLE, body: '', data: n.data,
        read: false, priority: 'normal', reference_id: null, reference_type: null, archived: false, read_at: null,
        created_at: new Date(Date.now() - 60_000).toISOString(),
      },
    ];
  });

export const noticeRead = async (app: App): Promise<boolean | undefined> =>
  ((await app.readDb()).notifications as Array<{ id: string; read: boolean }>).find((n) => n.id === NOTICE_ID)?.read;

/** A tap on the push: the same routing the phone app runs (usePushNotifications), then the same event. */
export async function tapPush(app: App, n: Notice) {
  const target = pushTarget(n.type, n.data);
  const bandId = notificationBandId({ data: n.data });
  await app.page.evaluate((detail) => window.dispatchEvent(new CustomEvent('push-navigate', { detail })), {
    ...(target ?? { screen: 'home' }),
    ...(target && bandId ? { bandId } : {}),
    notificationId: NOTICE_ID,
  });
}

/** From the Inbox: the bell, then its row. A quote accepted pops up as it arrives: Later first. */
export async function tapInbox(app: App, n: Notice) {
  const later = app.page.getByRole('button', { name: app.t('Later'), exact: true }).filter({ visible: true });
  // It comes once Home has settled: on the big layouts that is after more than 2 seconds.
  const popsUp = n.type === 'quote_accepted';
  if (await later.waitFor({ timeout: popsUp ? 8000 : 2000 }).then(() => true, () => false)) await later.click();
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Notifications'))}(,|$)`) }).filter({ visible: true }).first().click();
  await app.settle();
  // A question's row says the gig or the dates it is about, not the notice's title (2.0): it is the only row there.
  const asks = n.type === 'event_invite' || n.type === 'rehearsal_poll' || n.type === 'rehearsal_proposal';
  const row = asks ? app.page.locator('[data-inbox-row] [data-card-primary]').filter({ visible: true }) : app.page.getByRole('button').filter({ hasText: n.title ?? TITLE, visible: true });
  await row.first().click();
}

/** What the person meets once the page has landed, read in one go: all of it must hold at the same moment. */
export interface SpotState { inView: boolean; covered: string | null; lit: boolean; outlined: boolean; focused: boolean; onFold: boolean }

export const spotState = (app: App, spot: Locator): Promise<SpotState | null> =>
  spot
    .evaluate((el, fold) => {
      const r = el.getBoundingClientRect();
      // A spot taller than the screen (a whole lineup): its top part counts.
      const top = r.top, bottom = Math.min(r.bottom, r.top + Math.min(r.height, innerHeight * 0.2));
      const inView = r.width > 0 && r.height > 0 && top >= -1 && bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
      let covered: string | null = null;
      for (const fx of [0.1, 0.5, 0.9])
        for (const fy of [0.15, 0.5, 0.85]) {
          const hit = document.elementFromPoint(r.left + r.width * fx, top + (bottom - top) * fy);
          if (hit && !el.contains(hit) && !hit.contains(el)) covered ??= `${hit.tagName.toLowerCase()}.${String((hit as HTMLElement).className).split(' ')[0]}`;
        }
      const active = document.activeElement;
      const lit = el.closest('[data-spotlight]') ?? el.querySelector('[data-spotlight]');
      return {
        inView, covered,
        lit: !!lit,
        // Its outline is drawn, not the tint alone: another rule may win over it.
        outlined: !!lit && getComputedStyle(lit).outlineStyle === 'solid' && parseFloat(getComputedStyle(lit).outlineWidth) >= 3,
        focused: !!active && active !== document.body && (el.contains(active) || active.contains(el)),
        // A whole card may lie across the fold (its buttons may not: app.check).
        onFold: !!fold && r.height < 200 && top < fold.bottom - 1 && bottom > fold.top + 1,
      };
    }, (test.info().project.use as Partial<ProfileOptions>).duo?.foldBand ?? null, { timeout: 700 })
    .catch(() => null);

/**
 * In view, under nothing, lit, outlined, focused, off the fold, all at one moment. The light lasts ~2 s: read
 * many times while it is on, and a miss says the best it saw ("never lit" when it wasn't there at all).
 */
export async function expectSpot(app: App, spot: Locator, what: string) {
  const want: SpotState = { inView: true, covered: null, lit: true, outlined: true, focused: true, onFold: false };
  const right = (s: SpotState) => (Object.keys(want) as Array<keyof SpotState>).filter((k) => s[k] === want[k]).length;
  let best: SpotState | null = null;
  const until = Date.now() + 8000;
  while (Date.now() < until) {
    const now = await spotState(app, spot);
    if (now && (!best || right(now) > right(best))) best = now;
    if (best && right(best) === Object.keys(want).length) return;
    await app.page.waitForTimeout(80);
  }
  expect(best ?? 'never lit', what).toEqual(want);
}
