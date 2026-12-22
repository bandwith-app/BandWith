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

/** From the Inbox: the bell, then its row. */
export async function tapInbox(app: App, n: Notice) {
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Notifications'))}(,|$)`) }).filter({ visible: true }).first().click();
  await app.settle();
  await app.page.getByRole('button').filter({ hasText: n.title ?? TITLE, visible: true }).first().click();
}

/** What the person meets once the page has landed, read in one go: all of it must hold at the same moment. */
export interface SpotState { inView: boolean; covered: string | null; lit: boolean; focused: boolean; onFold: boolean }

export const spotState = (app: App, spot: Locator): Promise<SpotState | null> =>
  spot
    .evaluate((el, fold) => {
      const r = el.getBoundingClientRect();
      // A spot taller than the screen (a whole lineup): its top part counts.
      const top = r.top, bottom = Math.min(r.bottom, r.top + Math.min(r.height, innerHeight * 0.4));
      const inView = r.width > 0 && r.height > 0 && top >= -1 && bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
      let covered: string | null = null;
      for (const fx of [0.1, 0.5, 0.9])
        for (const fy of [0.15, 0.5, 0.85]) {
          const hit = document.elementFromPoint(r.left + r.width * fx, top + (bottom - top) * fy);
          if (hit && !el.contains(hit) && !hit.contains(el)) covered ??= `${hit.tagName.toLowerCase()}.${String((hit as HTMLElement).className).split(' ')[0]}`;
        }
      const active = document.activeElement;
      return {
        inView, covered,
        lit: !!el.closest('[data-spotlight]') || !!el.querySelector('[data-spotlight]'),
        focused: !!active && active !== document.body && (el.contains(active) || active.contains(el)),
        onFold: !!fold && top < fold.bottom - 1 && bottom > fold.top + 1,
      };
    }, (test.info().project.use as Partial<ProfileOptions>).duo?.foldBand ?? null, { timeout: 1500 })
    .catch(() => null);

/** In view, under nothing, lit, focused, off the fold. The light lasts ~2 s: caught while it is on. */
export const expectSpot = (app: App, spot: Locator, what: string) =>
  expect.poll(() => spotState(app, spot), { message: what, timeout: 8000, intervals: [100] })
    .toEqual({ inView: true, covered: null, lit: true, focused: true, onFold: false });
