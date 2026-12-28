import type { ChatItem } from '@/app/data/chats';
import { nextNight, type NightRow } from './nextNight';

type BandLike = { id: string; name?: string | null; logo_url?: string | null };
type ChatLike = { type?: string | null; band_id?: string | null };

/**
 * UX audit 12-15 · B-1: one row per band you are in whose band chat isn't in
 * your list yet (nobody opened it). The row has no chat id: tapping it opens
 * the band's chat, created on the way (createChat → bw_open_group_chat), so a
 * new band's Chat tab is never empty. One you removed from your list (`removed`)
 * stays off it until somebody writes there; New chat still opens it.
 */
export function bandChatRows(bands: BandLike[], chats: ChatLike[], t: (s: string) => string, removed: readonly string[] = []): (ChatItem & { openBandId: string })[] {
  const listed = new Set(
    chats.filter((c) => (c.type === 'band' || c.type === 'group') && c.band_id).map((c) => String(c.band_id)),
  );
  removed.forEach((id) => listed.add(String(id)));
  return bands
    .filter((b) => b.id && !listed.has(String(b.id)))
    .map((b, i) => {
      const name = b.name?.trim() || t('Band Chat');
      return {
        // Negative: never one of the list's real ids (uuidToNumericId is positive).
        id: -(i + 1),
        uuid: undefined,
        openBandId: String(b.id),
        type: 'band' as const,
        name,
        initials: name.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'B',
        avatarUrl: b.logo_url || undefined,
        lastMessage: t('Say hi to the band'),
        time: '',
        unread: 0,
        status: 'read' as const,
      };
    });
}

type EventLike = NightRow & { id: string; event_date: string };

/**
 * New chat → EVENT (UX audit 12-15 · B-4): each event once (it was listed
 * once per band), upcoming ones first with the soonest on top, then the past
 * ones, the latest first. One that repeats is on its next night.
 */
export function chatEventGroups<E extends EventLike>(events: E[], now: Date | string): { upcoming: E[]; past: E[] } {
  const seen = new Set<string>();
  const once = events.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
  const key = (e: E) => `${(e.event_date || '').slice(0, 10)} ${e.start_time ?? ''}`;
  const nights = new Map(once.map((e) => [e.id, nextNight(e, now)]));
  const upcoming = once.filter((e) => nights.get(e.id)).map((e) => ({ ...e, event_date: nights.get(e.id) as string })).sort((a, b) => key(a).localeCompare(key(b)));
  const past = once.filter((e) => !nights.get(e.id)).sort((a, b) => key(b).localeCompare(key(a)));
  return { upcoming, past };
}
