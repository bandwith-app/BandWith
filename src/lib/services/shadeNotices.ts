import { Capacitor, registerPlugin } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { openedAt } from '@/lib/appResume';
import type { ShadeNotice } from '@/lib/shade';

/**
 * The notifications of ours still on this phone, one by one.
 * - Android: through the push plugin. Those BwMessagingService posts carry their ids (PushShade.java);
 *   the ones the app posts itself while in front don't, so their ids are kept here (notePosted).
 * - iPhone: BwNotices (BandWithBridgeViewController.swift). The push plugin's own list answers only
 *   once Apple has answered, so never with no signal.
 */
interface Listed {
  id: string | number;
  tag?: string;
  groupSummary?: boolean;
  data?: Record<string, unknown>;
}
interface NoticesPlugin {
  list: () => Promise<{ notifications: Listed[] }>;
  remove: (o: { ids: string[] }) => Promise<void>;
}
const iphone = registerPlugin<NoticesPlugin>('BwNotices');
const onIphone = () => Capacitor.getPlatform() === 'ios';

const KEY = 'bw.postedNotices';
const CAP = 60;
interface Posted { notice?: string; chat?: string; at: number }

const text = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function posted(): Record<string, Posted> {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Posted>) || {};
  } catch {
    return {};
  }
}
function keep(all: Record<string, Posted>): void {
  try {
    const last = Object.entries(all).sort((a, b) => a[1].at - b[1].at).slice(-CAP);
    if (last.length) localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(last)));
    else localStorage.removeItem(KEY);
  } catch {
    /* full or blocked: it goes with the others when nothing is new */
  }
}

/** The app posted this one itself, for a push that came while it was in front. */
export function notePosted(id: number, data: Record<string, unknown> | undefined): void {
  keep({ ...posted(), [id]: { notice: text(data?.notification_id), chat: text(data?.chat_id) ?? text(data?.chatId), at: Date.now() } });
}

/** By when each one was here: those found on opening came before it. */
const here = new Map<string, number>();
let lookedAt = 0;
const keyOf = (n: Listed) => `${n.tag ?? ''}|${n.id}`;

export async function shadeNotices(): Promise<ShadeNotice[]> {
  const opened = openedAt();
  const asked = Date.now();
  const { notifications } = onIphone() ? await iphone.list() : await PushNotifications.getDeliveredNotifications() as unknown as { notifications: Listed[] };
  const mine = posted();
  // Android's own heading over a pile: it leaves with the pile.
  const list = notifications.filter((n) => !n.groupSummary);
  const by = lookedAt < opened ? opened : asked;
  lookedAt = Math.max(lookedAt, asked);
  const keys = new Set(list.map(keyOf));
  for (const k of [...here.keys()]) if (!keys.has(k)) here.delete(k);
  const out = list.map((n): ShadeNotice => {
    const own = n.tag ? undefined : mine[String(n.id)];
    const k = keyOf(n);
    if (!here.has(k)) here.set(k, own?.at ?? by);
    const d = n.data ?? {};
    return {
      id: n.id,
      tag: n.tag,
      notice: own?.notice ?? text(d.bw_notification_id) ?? text(d.notification_id),
      chat: own?.chat ?? text(d.bw_chat_id) ?? text(d.chat_id) ?? text(d.chatId),
      since: here.get(k)!,
    };
  });
  // Swiped away or opened: forgotten. One posted while the phone was answering isn't in the list yet.
  const left = Object.entries(mine).filter(([id, p]) => keys.has(`|${id}`) || p.at >= asked - 2000);
  if (left.length < Object.keys(mine).length) keep(Object.fromEntries(left));
  return out;
}

export async function takeDown(gone: readonly ShadeNotice[]): Promise<void> {
  if (!gone.length) return;
  if (onIphone()) return iphone.remove({ ids: gone.map((n) => String(n.id)) });
  await PushNotifications.removeDeliveredNotifications({
    notifications: gone.map((n) => ({ id: n.id, ...(n.tag ? { tag: n.tag } : {}) })) as never,
  });
}
