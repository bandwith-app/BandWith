/**
 * A band I'm no longer in (I left, was taken out, or it was deleted): what this device kept of it goes, its
 * recordings, files, scores, setlists and repertoire, the next time the app reads my bands online.
 *
 * - Two steps, both needed. My bands as just read say which one is missing; only then the server is asked
 *   again, my own profile beside my memberships: an answer without me in it (no session, an error, nothing)
 *   is no answer, and nothing goes. What isn't sure waits for the next time.
 * - Only bands this device knows I was in: what is kept of a gig I sit in on, for a band never mine, stays.
 * - Two tabs of the web app may both do it: the same things go twice, and nothing else.
 * - A recording goes on its own only when it is in the left band's own folder. A link to somewhere else can be
 *   another band's too, or mine, without this device knowing: it goes only if the songs of all my places, read
 *   from the server now, don't have it. In doubt a file stays: one too many is a small thing, one missing on
 *   stage is not.
 * - Never while something is played or read (Live, a recording, a song's page) or another recording comes down:
 *   it is done when that ends. A download only for the band left stops.
 * - A recording a band replaced after lending it to a song of mine stays until the new one is here too.
 * - Someone taken out of a band and booked by it as a sub is no exception: the server gives a sub the gig's
 *   titles, artists, keys, BPM and sets, on their own page (kept, below), never the words, files or recordings.
 * - This is the only place that takes a band left off the device: packs, scores and pages' copies too.
 * - What I changed and hasn't been sent isn't here (syncQueue.ts, liveOutbox.ts): it is still sent, and what
 *   the server turns down is said in the not-saved list, as always.
 */
import { supabase, isDemoMode } from '../supabase';
import { sessionUserId } from '../sessionUser';
import { getMySpace, type SongLink } from '../services/mySongs';
import { filesOf } from '../songAudio';
import { hasTwoFiles } from '../services/songs';
import { awakeEnds, isKeptAwake } from '../keepAwake';
import { audioBandsNow, audioEnds, audioHere, cachedAudio, removeSavedAudio, stopAudioOf } from '../regiaAudio';
import { changeAudioBands, changeReplacedAudio, folderOf, noteAudioBands, replacedAudio, savedAudioBands } from '../savedAudioBands';
import { SAVED_AUDIO_CHANGED } from '../savedAudioEvent';
import { dropPacksOf, isPackKey } from '../livePackStore';
import { dropScoresOf } from '../score/store';
import { AUDIO_NOTED_KEY, type BandRoles, cachedRolesKey, getCacheKey, getOfflineItemStrict, LEFT_BANDS_KEY, listOfflineKeys, MY_SPACE_KEY, removeOfflineItem, removeOfflineItemsWhere, setOfflineItem } from './storage';

const pendingKey = (userId: string) => getCacheKey(userId, 'global', LEFT_BANDS_KEY);
const notedKey = (userId: string) => getCacheKey(userId, 'global', AUDIO_NOTED_KEY);
/** `bw:<me>:<band, or bands>:<what>`: the bands; none in the copies that hold several. */
const SHARED = ['global', 'all'];
const scopeOf = (key: string): string[] => (key.split(':')[2] ?? '').split(',').filter((b) => b && !SHARED.includes(b));

/** Every recording in a kept copy, with the band of the row it is on (a link of My songs names the band that lends it). */
function recordingsIn(value: unknown, band: string | null, out: Map<string, Set<string>>, depth = 0): void {
  if (!value || typeof value !== 'object' || depth > 8) return;
  if (Array.isArray(value)) return value.forEach((v) => recordingsIn(v, band, out, depth + 1));
  const row = value as Record<string, unknown>;
  const own = [row.band_id, row.bandId].find((b): b is string => typeof b === 'string') ?? band;
  for (const [k, v] of Object.entries(row)) {
    if ((k === 'audio_url' || k === 'other_audio_url' || k === 'audio') && typeof v === 'string' && v) {
      if (own) out.set(v, (out.get(v) ?? new Set<string>()).add(own));
    } else recordingsIn(v, own, out, depth + 1);
  }
}

/** The same in all that is kept here for this account. */
async function recordingsKept(keys: readonly string[]): Promise<Map<string, Set<string>>> {
  const found = new Map<string, Set<string>>();
  for (const k of keys.filter((x) => !x.includes(':score_file:'))) {
    const scope = scopeOf(k);
    recordingsIn(await getOfflineItemStrict<unknown>(k), scope.length === 1 ? scope[0] : null, found);
  }
  return found;
}

/**
 * The bands to ask about: mine once, by what this device kept, and not among those just read. Nothing leaves
 * the device here. Run before a role change clears the kept copies (syncCachedRoles): they say which band
 * each saved recording is of.
 */
export async function bandsMissing(userId: string, current: readonly string[]): Promise<string[]> {
  if (isDemoMode) return [];
  audioBandsNow(current);
  const [roles, pending, mine, keys, noted] = await Promise.all([
    getOfflineItemStrict<BandRoles>(cachedRolesKey(userId)),
    getOfflineItemStrict<string[]>(pendingKey(userId)),
    getOfflineItemStrict<string>(getCacheKey(userId, 'global', MY_SPACE_KEY)),
    listOfflineKeys(`bw:${userId}:`, { strict: true }),
    getOfflineItemStrict<boolean>(notedKey(userId)),
  ]);
  // Only members keep a band's whole repertoire, its gigs' songs and its scores: they tell the bands left before this was here.
  const repertoires = keys.filter((k) => k.endsWith(':repertoire') || isPackKey(k) || k.includes(':score')).flatMap(scopeOf);
  const missing = [...new Set([...Object.keys(roles ?? {}), ...(pending ?? []), ...repertoires])].filter((b) => b !== mine && !current.includes(b));
  // Also once for all: what an app before this one saved is noted while the copies that say whose it is are here.
  if (missing.length || !noted) {
    const found = await recordingsKept(keys);
    const saved = await audioHere([...found.keys()]);
    await noteAudioBands(userId, [...saved].flatMap((ref) => [...found.get(ref)!].map((b) => [ref, b] as const)));
    if (!noted) await setOfflineItem(notedKey(userId), true);
  }
  if (missing.length || pending?.length) await setOfflineItem(pendingKey(userId), missing);
  return missing;
}

/**
 * My songs' links just read again, against those kept here: whose each recording saved here is, noted before the
 * old links are written over; and the ones a band replaced while it still lends the song, with the new one. True when it replaced any.
 */
export async function noteLent(userId: string, before: readonly SongLink[], now: readonly SongLink[]): Promise<boolean> {
  if (isDemoMode) return false;
  const refsOf = (l: SongLink | undefined): string[] => [l?.files?.audio_url, l?.files?.other_audio_url].filter((r): r is string => !!r);
  const lent = [...before, ...now].flatMap((l) => refsOf(l).map((ref): [string, string] => [ref, l.band_id]));
  if (!lent.length) return false;
  const saved = await audioHere(lent.map(([ref]) => ref));
  await noteAudioBands(userId, lent.filter(([ref]) => saved.has(ref)));
  // The recording against the recording, the track against the track: a track added, or the two changing
  // place (335), replaces nothing.
  const swaps = before.flatMap((l) => {
    const link = now.find((n) => n.id === l.id);
    if (!link) return [];
    return (['recording', 'track'] as const).flatMap((kind) => {
      const was = filesOf(l.files ?? {})[kind];
      const is = filesOf(link.files ?? {})[kind];
      return was && is && is !== was && !refsOf(link).includes(was) ? [{ link, was, is, key: kind === 'track' ? `${link.id}:track` : link.id }] : [];
    });
  });
  if (!swaps.length) return false;
  await changeReplacedAudio(userId, (all) => {
    for (const { link, was, is, key } of swaps) {
      // Kept by link, and only what no other song has now: another song's file, attached here by mistake, is no
      // previous recording of this one. Two songs that do share a file go without.
      const others = new Set(now.flatMap((n) => (n.id !== link.id ? refsOf(n) : [])));
      const olds = new Set([was, ...(all[key]?.was ?? [])].filter((ref) => !others.has(ref)));
      olds.delete(is); // back to one it had: that one is the recording again
      if (olds.size) all[key] = { songs: [link.song_id, link.source_song_id].filter((s): s is string => !!s), was: [...olds], is };
      else delete all[key];
    }
  });
  return true;
}

/** The bands I'm in now, and my own place; null when the server didn't answer for me. */
async function placesNow(userId: string): Promise<Set<string> | null> {
  if ((await sessionUserId()) !== userId) return null;
  const [members, me, space] = await Promise.all([
    supabase.from('band_members').select('band_id').eq('user_id', userId).eq('is_active', true),
    supabase.from('profiles').select('id').eq('id', userId).maybeSingle(),
    getMySpace(false),
  ]);
  if (members.error || !Array.isArray(members.data) || me.error || (me.data as { id?: string } | null)?.id !== userId || space.error) return null;
  if ((await sessionUserId()) !== userId) return null;
  return new Set([...(members.data as { band_id: string }[]).map((m) => m.band_id), ...(space.data ? [space.data.id] : [])]);
}

const PAGE = 500;
/** Every recording the songs of my places have now, with who has it; null unless all of them were read. */
async function recordingsNow(places: ReadonlySet<string>): Promise<Map<string, string[]> | null> {
  const out = new Map<string, string[]>();
  if (!places.size) return out;
  // From the last id on, not by position: a song deleted between two pages would hide the one after it.
  for (let after = ''; ; ) {
    let page = supabase.from('songs').select(hasTwoFiles() ? 'id, band_id, audio_url, other_audio_url' : 'id, band_id, audio_url', { count: 'exact' }).in('band_id', [...places]).not('audio_url', 'is', null);
    if (after) page = page.gt('id', after);
    const { data, error, count } = await page.order('id').limit(PAGE);
    if (error || !Array.isArray(data) || typeof count !== 'number') return null;
    if (!data.length) return count ? null : out; // none, and it says there are: not an answer
    for (const s of data as unknown as { id: string; band_id: string; audio_url: string; other_audio_url?: string | null }[]) {
      after = s.id;
      for (const ref of [s.audio_url, s.other_audio_url]) if (ref) out.set(ref, [...new Set([...(out.get(ref) ?? []), s.band_id])]);
    }
  }
}

/** What I changed here and the server doesn't have yet, or turned down (`bw:<list>:<me>`), as text: a link in it is one I use. */
async function notSentYet(userId: string): Promise<string> {
  const mine = (await listOfflineKeys('bw:', { strict: true })).filter((k) => k.endsWith(`:${userId}`));
  return (await Promise.all(mine.map((k) => getOfflineItemStrict<unknown>(k).then((v) => JSON.stringify(v) ?? '', () => localStorage.getItem(k) ?? Promise.reject(new Error('Not read')))))).join('\n');
}

const bandOf = (row: Record<string, unknown>): string | null => [row.band_id, row.bandId].find((b): b is string => typeof b === 'string') ?? null;

/** Without the rows of these bands; undefined: all of it was theirs. `ids`: what those rows are called. */
function without(value: unknown, goes: ReadonlySet<string>, ids: Set<string>, depth = 0): unknown {
  if (!value || typeof value !== 'object' || depth > 8) return value;
  if (Array.isArray(value)) return value.map((v) => without(v, goes, ids, depth + 1)).filter((v, i) => v !== undefined || value[i] === undefined);
  const row = value as Record<string, unknown>;
  const band = bandOf(row);
  if (band && goes.has(band)) {
    if (typeof row.id === 'string') ids.add(row.id);
    return undefined;
  }
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, without(v, goes, ids, depth + 1)]));
}
const saysWhose = (value: unknown, depth = 0): boolean =>
  !!value && typeof value === 'object' && depth <= 8 && ((!Array.isArray(value) && !!bandOf(value as Record<string, unknown>)) || Object.values(value).some((v) => saysWhose(v, depth + 1)));

/** What belongs to no band here: who I am, my place, the bands' own lists (just read), these lists. */
const NOT_ROWS = /^(user_profile|selected_band_id|my_space|cache_roles|bands_context|bands_list|saved_audio_bands|left_bands|replaced_audio|audio_bands_noted|chat_can_text:.*|kept:sub-gigs|kept:blocked)$/;

/** The copies that aren't kept by band: the left one's rows go from them. False: it had to stop. */
async function clearShared(userId: string, goes: ReadonlySet<string>, still: () => Promise<boolean>): Promise<boolean> {
  const prefix = getCacheKey(userId, 'global', '');
  const all = await listOfflineKeys(`bw:${userId}:`);
  const ids = new Set<string>();
  for (const k of all.filter((x) => scopeOf(x).some((b) => goes.has(b)))) without(await getOfflineItemStrict<unknown>(k), goes, ids);
  const members = `${prefix}event_members_map`;
  // A chat's messages don't say whose they are: the list of chats does. What it gives to another band stays, and
  // a direct chat of no band that the server, asked now, still gives me.
  const chats = (await getOfflineItemStrict<{ id: string; type?: string; band_id?: string | null }[]>(`${prefix}chats_list`)) ?? [];
  const keptChat = (id: string) => `${prefix}kept:chat:${id}`;
  const direct = chats.filter((c) => c.type === 'direct' && !c.band_id && all.includes(keptChat(c.id))).map((c) => c.id);
  const mine = direct.length ? await supabase.from('chats').select('id').in('id', direct) : null;
  if (mine && (mine.error || !Array.isArray(mine.data))) return false;
  const elsewhere = new Set([...chats.filter((c) => c.band_id && !goes.has(c.band_id)), ...((mine?.data ?? []) as { id: string }[])].map((c) => keptChat(c.id)));
  const shared = SHARED.map((scope) => getCacheKey(userId, scope, ''));
  for (const k of all.filter((x) => x !== members && shared.some((p) => x.startsWith(p) && !NOT_ROWS.test(x.slice(p.length))))) {
    if (elsewhere.has(k)) continue;
    const value = await getOfflineItemStrict<unknown>(k);
    const rest = without(value, goes, ids);
    // What a page kept without saying whose band it is may be the left one's: it goes whole, and the next read keeps it again.
    const goesToo = rest === undefined || k.startsWith(`${prefix}kept:chat:`) || (k.startsWith(`${prefix}kept:`) && ((rest as { v?: unknown }).v === undefined || !saysWhose(value)));
    if (!goesToo && JSON.stringify(rest) === JSON.stringify(value)) continue;
    if (!(await still())) return false;
    if (goesToo) await removeOfflineItem(k);
    else await setOfflineItem(k, rest);
  }
  const lineups = await getOfflineItemStrict<Record<string, unknown>>(members);
  if (lineups && Object.keys(lineups).some((id) => ids.has(id))) {
    if (!(await still())) return false;
    await setOfflineItem(members, Object.fromEntries(Object.entries(lineups).filter(([id]) => !ids.has(id))));
  }
  return true;
}

/** Put off because something is played, read or coming down: done a moment after that has ended. One wait for each account. */
const QUIET_MS = 1000;
const later = new Map<string, Promise<void>>();
function whenQuiet(userId: string): void {
  if (later.has(userId)) return;
  const wait = async () => {
    do {
      await awakeEnds();
      await audioEnds();
      await new Promise((r) => setTimeout(r, QUIET_MS));
    } while (isKeptAwake() || (await audioEnds()));
  };
  later.set(userId, wait().then(() => void later.delete(userId)).then(() => void clearLeftBands(userId, []).catch(() => undefined)).catch(() => void later.delete(userId)));
}

/** New recordings an old one waits for: when one of them is saved, the old one can go. */
let awaited: { userId: string; refs: string[] } | null = null;
if (typeof window !== 'undefined')
  window.addEventListener(SAVED_AUDIO_CHANGED, () => {
    const now = awaited;
    if (now) void cachedAudio(now.refs).then((here) => here.size && whenQuiet(now.userId)).catch(() => undefined);
  });

/** Of the recordings replaced, those that can go: the new one is here, or no song kept here plays either. `forget`: the ones gone that nothing kept asks for. */
async function replacedReady(userId: string): Promise<{ olds: Set<string>; ready: Set<string>; forget: (gone?: string) => Promise<void> }> {
  const all = Object.values(await replacedAudio(userId));
  const olds = new Set(all.flatMap((r) => r.was));
  const ready = new Set<string>();
  if (!all.length) return { olds, ready, forget: async () => undefined };
  const here = await audioHere([...olds]);
  // A new one that is cut doesn't take the old one's place yet.
  const whole = await cachedAudio(all.map((r) => r.is));
  const keys = await listOfflineKeys(`bw:${userId}:`, { strict: true });
  // My songs' links not kept here: nothing says the song is gone.
  const played = keys.some((k) => k.endsWith(':song_links')) ? await recordingsKept(keys) : null;
  const done = (old: string, is: string) => whole.has(is) || (!!played && !played.has(old) && !played.has(is));
  // On more than one link: every one of them is done with it.
  for (const old of olds) if (here.has(old) && all.every((r) => r.is !== old && (!r.was.includes(old) || done(old, r.is)))) ready.add(old);
  awaited = { userId, refs: all.filter((r) => !whole.has(r.is) && r.was.some((old) => here.has(old))).map((r) => r.is) };
  const forget = (gone?: string) => {
    if (gone) here.delete(gone);
    return changeReplacedAudio(userId, (now) => {
      for (const [id, r] of Object.entries(now)) {
        // Read again since: one not looked at here stays.
        const was = r.was.filter((old) => !olds.has(old) || here.has(old) || !played || played.has(old));
        if (was.length) now[id] = { ...r, was };
        else delete now[id];
      }
    });
  };
  return { olds, ready, forget };
}

let last: Promise<unknown> = Promise.resolve();
/**
 * Off this device: what it kept of those of `missing` the server says I'm not in, and the recordings a band
 * replaced that nothing of mine uses. The bands cleared; what couldn't be done now waits. `missing`: beside those already waiting.
 */
export function clearLeftBands(userId: string, missing: readonly string[]): Promise<string[]> {
  const run = last.then(() => clear(userId, missing));
  last = run.catch(() => undefined);
  return run;
}

async function clear(userId: string, missing: readonly string[]): Promise<string[]> {
  if (isDemoMode) return [];
  const waiting = (await getOfflineItemStrict<string[]>(pendingKey(userId))) ?? [];
  const wanted = [...new Set([...waiting, ...missing])];
  const { olds, ready, forget } = await replacedReady(userId);
  await forget();
  if (!wanted.length && !ready.size) return [];
  if (wanted.length > waiting.length) await setOfflineItem(pendingKey(userId), wanted);
  const still = async () => {
    if ((await sessionUserId()) !== userId) return false;
    if (isKeptAwake()) whenQuiet(userId);
    return !isKeptAwake();
  };
  if (!(await still())) return [];
  const places = await placesNow(userId);
  if (!places) return [];
  const goes = new Set(wanted.filter((b) => !places.has(b)));
  const listed = await savedAudioBands(userId);
  const refs = Object.keys(listed).filter((ref) => ready.has(ref) || listed[ref].some((b) => goes.has(b)));
  const now = refs.length ? await recordingsNow(places) : new Map<string, string[]>();
  if (!now) return [];
  const notSent = refs.length ? await notSentYet(userId) : '';
  // Another recording is coming down now: after it. One only for a band left stops.
  if (!stopAudioOf(goes)) {
    whenQuiet(userId);
    return [];
  }
  if (!(await still())) return [];
  /** Bands with a file that wouldn't go: tried again next time. */
  const stuck = new Set<string>();
  for (const ref of refs) {
    const users = now.get(ref) ?? [];
    const folder = folderOf(ref);
    // Nobody of mine has it, and it isn't of someone this doesn't know about (a gig I sit in on).
    const nobody = !users.length && !notSent.includes(ref) && listed[ref].every((b) => goes.has(b) || places.has(b));
    // Replaced, and the new one isn't here yet: it is what plays offline, unless only the band left had it.
    const plays = olds.has(ref) && !ready.has(ref) && listed[ref].some((b) => !goes.has(b));
    const may = nobody && !plays && (!folder || goes.has(folder) || ready.has(ref));
    if (may && !(await still())) return [];
    if (may && !(await removeSavedAudio(ref))) {
      listed[ref].filter((b) => goes.has(b)).forEach((b) => stuck.add(b));
      continue;
    }
    if (may && olds.has(ref)) await forget(ref);
    await changeAudioBands(userId, (all) => {
      const stay = [...new Set([...(all[ref] ?? []).filter((b) => !goes.has(b)), ...users, ...(folder && !goes.has(folder) ? [folder] : [])])];
      if (may || !stay.length) delete all[ref];
      else all[ref] = stay;
    });
  }
  const left = [...goes];
  if (left.length) {
    for (const drop of [() => dropPacksOf(userId, left), () => dropScoresOf(userId, left)]) {
      if (!(await still())) return [];
      await drop();
    }
    if (!(await clearShared(userId, goes, still)) || !(await still())) return [];
    await removeOfflineItemsWhere((k) => k.startsWith(`bw:${userId}:`) && scopeOf(k).some((b) => goes.has(b)));
  }
  // Only what was asked and answered now waits no longer, a band I'm in after all included; one added meanwhile stays.
  const rest = ((await getOfflineItemStrict<string[]>(pendingKey(userId))) ?? []).filter((b) => stuck.has(b) || !wanted.includes(b));
  if (rest.length) await setOfflineItem(pendingKey(userId), rest);
  else await removeOfflineItem(pendingKey(userId));
  return left;
}
