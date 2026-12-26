/**
 * A band I'm no longer in (I left, was taken out, or it was deleted): what this device kept of it goes, its
 * recordings, files, scores, setlists and repertoire, the next time the app reads my bands online.
 *
 * - Two steps, both needed. My bands as just read say which one is missing; only then the server is asked
 *   again, my own profile beside my memberships: an answer without me in it (no session, an error, nothing)
 *   is no answer, and nothing goes. What isn't sure waits for the next time.
 * - Only bands this device knows I was in: what is kept of a gig I sit in on, for a band never mine, stays.
 * - A recording goes on its own only when it is in the left band's own folder. A link to somewhere else can be
 *   another band's too, or mine, without this device knowing: it goes only if the songs of all my places, read
 *   from the server now, don't have it. In doubt a file stays: one too many is a small thing, one missing on
 *   stage is not.
 * - Never while something is played or read (Live, a recording, a song's page) or another recording comes down:
 *   it waits for the next time. A download only for the band left stops.
 * - This is the only place that takes a band left off the device: packs, scores and pages' copies too.
 * - What I changed and hasn't been sent isn't here (syncQueue.ts, liveOutbox.ts): it is still sent, and what
 *   the server turns down is said in the not-saved list, as always.
 */
import { supabase, isDemoMode } from '../supabase';
import { sessionUserId } from '../sessionUser';
import { getMySpace, type SongLink } from '../services/mySongs';
import { isKeptAwake } from '../keepAwake';
import { audioBandsNow, cachedAudio, removeSavedAudio, stopAudioOf } from '../regiaAudio';
import { changeAudioBands, folderOf, noteAudioBands, savedAudioBands } from '../savedAudioBands';
import { dropPacksOf, isPackKey } from '../livePackStore';
import { dropScoresOf } from '../score/store';
import { type BandRoles, cachedRolesKey, getCacheKey, getOfflineItemStrict, LEFT_BANDS_KEY, listOfflineKeys, MY_SPACE_KEY, removeOfflineItem, REPLACED_AUDIO_KEY, removeOfflineItemsWhere, setOfflineItem } from './storage';

const pendingKey = (userId: string) => getCacheKey(userId, 'global', LEFT_BANDS_KEY);
const replacedKey = (userId: string) => getCacheKey(userId, 'global', REPLACED_AUDIO_KEY);
/** `bw:<me>:<band, or bands>:<what>`: the bands. */
const scopeOf = (key: string): string[] => (key.split(':')[2] ?? '').split(',');

/** Every recording in a kept copy, with the band of the row it is on (a link of My songs names the band that lends it). */
function recordingsIn(value: unknown, band: string | null, out: Map<string, Set<string>>, depth = 0): void {
  if (!value || typeof value !== 'object' || depth > 8) return;
  if (Array.isArray(value)) return value.forEach((v) => recordingsIn(v, band, out, depth + 1));
  const row = value as Record<string, unknown>;
  const own = [row.band_id, row.bandId].find((b): b is string => typeof b === 'string') ?? band;
  for (const [k, v] of Object.entries(row)) {
    if ((k === 'audio_url' || k === 'audio') && typeof v === 'string' && v) {
      if (own) out.set(v, (out.get(v) ?? new Set<string>()).add(own));
    } else recordingsIn(v, own, out, depth + 1);
  }
}

/**
 * The bands to ask about: mine once, by what this device kept, and not among those just read. Nothing leaves
 * the device here. Run before a role change clears the kept copies (syncCachedRoles): they say which band
 * each saved recording is of.
 */
export async function bandsMissing(userId: string, current: readonly string[]): Promise<string[]> {
  if (isDemoMode) return [];
  audioBandsNow(current);
  const [roles, pending, mine, keys] = await Promise.all([
    getOfflineItemStrict<BandRoles>(cachedRolesKey(userId)),
    getOfflineItemStrict<string[]>(pendingKey(userId)),
    getOfflineItemStrict<string>(getCacheKey(userId, 'global', MY_SPACE_KEY)),
    listOfflineKeys(`bw:${userId}:`, { strict: true }),
  ]);
  // Only members keep a band's whole repertoire, its gigs' songs and its scores: they tell the bands left before this was here.
  const repertoires = keys.filter((k) => k.endsWith(':repertoire') || isPackKey(k) || k.includes(':score')).flatMap(scopeOf);
  const missing = [...new Set([...Object.keys(roles ?? {}), ...(pending ?? []), ...repertoires])].filter((b) => b !== 'global' && b !== mine && !current.includes(b));
  if (missing.length) {
    const found = new Map<string, Set<string>>();
    for (const k of keys.filter((x) => !x.includes(':score_file:'))) {
      const scope = scopeOf(k);
      recordingsIn(await getOfflineItemStrict<unknown>(k), scope.length === 1 && scope[0] !== 'global' ? scope[0] : null, found);
    }
    const saved = await cachedAudio([...found.keys()]);
    await changeAudioBands(userId, (all) => {
      for (const ref of saved) all[ref] = [...new Set([...(all[ref] ?? []), ...found.get(ref)!])];
    });
  }
  if (missing.length || pending?.length) await setOfflineItem(pendingKey(userId), missing);
  return missing;
}

/**
 * My songs' links just read again, against those kept here: whose each recording saved here is, noted before the
 * old links are written over; and the ones a band replaced while it still lends the song. True when there are any.
 */
export async function noteLent(userId: string, before: readonly SongLink[], now: readonly SongLink[]): Promise<boolean> {
  if (isDemoMode) return false;
  const lent = [...before, ...now].flatMap((l): [string, string][] => (l.files?.audio_url ? [[l.files.audio_url, l.band_id]] : []));
  if (!lent.length) return false;
  const saved = await cachedAudio(lent.map(([ref]) => ref));
  await noteAudioBands(userId, lent.filter(([ref]) => saved.has(ref)));
  const gone = before.flatMap((l) => {
    const was = l.files?.audio_url;
    const is = now.find((n) => n.id === l.id)?.files?.audio_url;
    return was && is && is !== was && saved.has(was) ? [was] : [];
  });
  if (!gone.length) return false;
  await setOfflineItem(replacedKey(userId), [...new Set([...((await getOfflineItemStrict<string[]>(replacedKey(userId))) ?? []), ...gone])]);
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
  const seen = new Set<string>();
  for (;;) {
    const { data, error, count } = await supabase
      .from('songs')
      .select('id, band_id, audio_url', { count: 'exact' })
      .in('band_id', [...places])
      .not('audio_url', 'is', null)
      .order('id')
      .range(seen.size, seen.size + PAGE - 1);
    if (error || !Array.isArray(data) || typeof count !== 'number') return null;
    const before = seen.size;
    for (const s of data as { id: string; band_id: string; audio_url: string }[]) {
      seen.add(s.id);
      out.set(s.audio_url, [...new Set([...(out.get(s.audio_url) ?? []), s.band_id])]);
    }
    if (seen.size >= count) return out;
    if (seen.size === before) return null; // fewer than it says there are
  }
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
const NOT_ROWS = /^(user_profile|selected_band_id|my_space|cache_roles|bands_context|bands_list|saved_audio_bands|left_bands|replaced_audio|chat_can_text:.*|kept:sub-gigs)$/;

/** The copies that aren't kept by band: the left one's rows go from them. False: it had to stop. */
async function clearShared(userId: string, goes: ReadonlySet<string>, still: () => Promise<boolean>): Promise<boolean> {
  const prefix = getCacheKey(userId, 'global', '');
  const ids = new Set<string>();
  for (const k of (await listOfflineKeys(`bw:${userId}:`)).filter((x) => !x.startsWith(prefix) && scopeOf(x).some((b) => goes.has(b)))) without(await getOfflineItemStrict<unknown>(k), goes, ids);
  const members = `${prefix}event_members_map`;
  for (const k of (await listOfflineKeys(prefix)).filter((x) => x !== members && !NOT_ROWS.test(x.slice(prefix.length)))) {
    const value = await getOfflineItemStrict<unknown>(k);
    const rest = without(value, goes, ids);
    // What a page kept without saying whose band it is may be the left one's: the next read keeps it again.
    const goesToo = rest === undefined || (k.startsWith(`${prefix}kept:`) && ((rest as { v?: unknown }).v === undefined || !saysWhose(value)));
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

let last: Promise<unknown> = Promise.resolve();
/**
 * Off this device: what it kept of those of `missing` the server says I'm not in, and the recordings a band
 * replaced that nothing of mine uses. The bands cleared; what couldn't be done now waits.
 */
export function clearLeftBands(userId: string, missing: readonly string[]): Promise<string[]> {
  const run = last.then(() => clear(userId, missing));
  last = run.catch(() => undefined);
  return run;
}

async function clear(userId: string, missing: readonly string[]): Promise<string[]> {
  if (isDemoMode) return [];
  const replaced = new Set((await getOfflineItemStrict<string[]>(replacedKey(userId))) ?? []);
  if (!missing.length && !replaced.size) return [];
  const still = async () => !isKeptAwake() && (await sessionUserId()) === userId;
  if (!(await still())) return [];
  const places = await placesNow(userId);
  if (!places) return [];
  const goes = new Set(missing.filter((b) => !places.has(b)));
  const listed = await savedAudioBands(userId);
  const refs = Object.keys(listed).filter((ref) => replaced.has(ref) || listed[ref].some((b) => goes.has(b)));
  const now = refs.length ? await recordingsNow(places) : new Map<string, string[]>();
  if (!now) return [];
  // Another recording is coming down now: after it. One only for a band left stops.
  if (!stopAudioOf(goes) || !(await still())) return [];
  let stuck = false;
  for (const ref of refs) {
    const users = now.get(ref) ?? [];
    const folder = folderOf(ref);
    // Nobody of mine has it, and it isn't of someone this doesn't know about (a gig I sit in on).
    const nobody = !users.length && listed[ref].every((b) => goes.has(b) || places.has(b));
    const may = nobody && (!folder || goes.has(folder) || replaced.has(ref));
    if (may && !(await still())) return [];
    if (may && !(await removeSavedAudio(ref))) {
      stuck = true; // the file wouldn't go: still listed, tried again next time
      continue;
    }
    replaced.delete(ref);
    await changeAudioBands(userId, (all) => {
      const stay = [...new Set([...(all[ref] ?? []).filter((b) => !goes.has(b)), ...users, ...(folder && !goes.has(folder) ? [folder] : [])])];
      if (may || !stay.length) delete all[ref];
      else all[ref] = stay;
    });
  }
  const files = refs.filter((ref) => replaced.has(ref));
  if (files.length) await setOfflineItem(replacedKey(userId), files);
  else await removeOfflineItem(replacedKey(userId));
  const left = [...goes];
  if (left.length) {
    for (const drop of [() => dropPacksOf(userId, left), () => dropScoresOf(userId, left)]) {
      if (!(await still())) return [];
      await drop();
    }
    if (!(await clearShared(userId, goes, still)) || !(await still())) return [];
    await removeOfflineItemsWhere((k) => k.startsWith(`bw:${userId}:`) && scopeOf(k).some((b) => goes.has(b)));
  }
  // Asked and answered: a band I'm in after all waits no longer either.
  if (stuck && left.length) await setOfflineItem(pendingKey(userId), left);
  else await removeOfflineItem(pendingKey(userId));
  return left;
}
