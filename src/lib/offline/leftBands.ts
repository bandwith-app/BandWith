/**
 * A band I'm no longer in (I left, was taken out, or it was deleted): what this device kept of it goes, its
 * recordings, files, scores, setlists and repertoire, the next time the app reads my bands online.
 *
 * - Two steps, both needed. My bands as just read say which one is missing; only then the server is asked
 *   again, my own profile beside my memberships: an answer without me in it (no session, an error, nothing)
 *   is no answer, and nothing goes. What isn't sure waits for the next time.
 * - Only bands this device knows I was in: what is kept of a gig I sit in on, for a band never mine, stays.
 * - Not mine, not another band's: the place of My songs is never a band left, and a recording that a band I'm
 *   still in, or a song of mine, uses too stays.
 * - What I changed and hasn't been sent isn't here (syncQueue.ts, liveOutbox.ts): it is still sent, and what
 *   the server turns down is said in the not-saved list, as always.
 */
import { supabase, isDemoMode } from '../supabase';
import { sessionUserId } from '../sessionUser';
import { getMySpace } from '../services/mySongs';
import { cachedAudio, removeSavedAudio } from '../regiaAudio';
import { changeAudioBands, savedAudioBands } from '../savedAudioBands';
import { dropPacksOf } from '../livePackStore';
import { dropScoresOf } from '../score/store';
import { type BandRoles, cachedRolesKey, getCacheKey, getOfflineItemStrict, LEFT_BANDS_KEY, listOfflineKeys, MY_SPACE_KEY, removeOfflineItem, removeOfflineItemsWhere, setOfflineItem } from './storage';

const pendingKey = (userId: string) => getCacheKey(userId, 'global', LEFT_BANDS_KEY);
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
  const [roles, pending, mine, keys] = await Promise.all([
    getOfflineItemStrict<BandRoles>(cachedRolesKey(userId)),
    getOfflineItemStrict<string[]>(pendingKey(userId)),
    getOfflineItemStrict<string>(getCacheKey(userId, 'global', MY_SPACE_KEY)),
    listOfflineKeys(`bw:${userId}:`, { strict: true }),
  ]);
  // Only members keep a band's whole repertoire: it tells the bands left before this was here.
  const repertoires = keys.filter((k) => k.endsWith(':repertoire')).flatMap(scopeOf);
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

/** Off this device: what it kept of those of `missing` the server says I'm not in. The bands cleared. */
export async function clearLeftBands(userId: string, missing: readonly string[]): Promise<string[]> {
  if (!missing.length) return [];
  const places = await placesNow(userId);
  if (!places) return [];
  const goes = new Set(missing.filter((b) => !places.has(b)));
  const left = [...goes];
  let stuck = false;
  if (left.length) {
    for (const [ref, bands] of Object.entries(await savedAudioBands(userId))) {
      if (!bands.some((b) => goes.has(b))) continue;
      const rest = bands.filter((b) => !goes.has(b));
      if (!rest.length && !(await removeSavedAudio(ref))) {
        stuck = true; // the file wouldn't go: still listed, tried again next time
        continue;
      }
      await changeAudioBands(userId, (all) => {
        if (rest.length) all[ref] = rest;
        else delete all[ref];
      });
    }
    await dropPacksOf(userId, left);
    await dropScoresOf(userId, left);
    for (const k of await listOfflineKeys(getCacheKey(userId, 'global', 'setlist_'))) {
      const band = (await getOfflineItemStrict<{ band_id?: string }>(k))?.band_id;
      if (band && goes.has(band)) await removeOfflineItem(k);
    }
    await removeOfflineItemsWhere((k) => k.startsWith(`bw:${userId}:`) && scopeOf(k).some((b) => goes.has(b)));
  }
  // Asked and answered: a band I'm in after all waits no longer either.
  if (stuck) await setOfflineItem(pendingKey(userId), left);
  else await removeOfflineItem(pendingKey(userId));
  return left;
}
