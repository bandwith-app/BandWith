/**
 * Live packs on the device (plan §3.1–3.2): kept in the offline store
 * (offline/storage.ts, IndexedDB) under `bw:<user>:<band>:live_pack:<event>`,
 * so sign-out (clearOfflineCache) and a role change (syncCachedRoles) drop
 * them with the rest. Also removed 24 h after the event and when the person
 * is no longer in the band (sweepPacks), and at once when the event is
 * cancelled, hidden, declined or I'm out of its lineup (sweepGonePacks).
 *
 * - savePackSongs: the event was opened online → its songs are kept (what the
 *   old localStorage copy did, for Stage and Bluetooth on stage).
 * - refreshPack: the whole pack (my notes and files, a rehearsal's band notes,
 *   the stage key), on open and ahead of time (runLivePackPrefetch).
 * - readPack / readPackBySetlist: Stage and the event screen with no signal.
 */
import { supabase, isDemoMode } from './supabase';
import { forgetPackStatus, reportPackStatus } from './livePackStatus';
import { isFlagOn } from './appFlags';
import { getCacheKey, getOfflineItem, listOfflineKeys, removeOfflineItem, setOfflineItem } from './offline/storage';
import { isOfflineError } from './offline/networkErrors';
import {
  BASE_SONG_COLUMNS,
  bandChartFile,
  packFileList,
  EXTRA_SONG_COLUMNS,
  isPackExpired,
  legacyPacksFrom,
  packEventFrom,
  packExpiresAt,
  packVersion,
  prefetchCandidates,
  songFromRow,
  type LivePack,
  type LivePackCandidate,
  type LivePackEvent,
  type LivePackFile,
  type LivePackPersonal,
  type LiveSong,
} from './livePack';
import { anyPackAllowed, packAllowed, readChoice } from './livePackConsent';
import { downloadPackFile, hasPackFile, listPackFiles, packFilePath, packFilesAvailable, packFileTooBig, removePackFiles } from './livePackFiles';
import { fetchOccurrenceNotes, fetchOpenBandNotes } from './services/rehearsalNotes';
import type { RehearsalNote } from './rehearsalNotes';
import { fetchStageKey, forgetStageKeys, stageBleAvailable } from './stageBleNative';
import { forgetSignedMemory } from './stageSignedMemory';

export const LIVE_PACK_CHANGED = 'bw:live-pack-changed';
const PACK = 'live_pack:';

export const packKey = (userId: string, bandId: string, eventId: string) => getCacheKey(userId, bandId, `${PACK}${eventId}`);
const isPackKey = (k: string) => k.includes(`:${PACK}`);

const changed = (eventId: string) => {
  try {
    window.dispatchEvent(new CustomEvent(LIVE_PACK_CHANGED, { detail: { eventId } }));
  } catch {
    /* no window (tests) */
  }
};

// ── reading ───────────────────────────────────────────────────────────────

const valid = (p: unknown): p is LivePack =>
  !!p && typeof p === 'object' && (p as LivePack).v === 1 && Array.isArray((p as LivePack).songs) && typeof (p as LivePack).eventId === 'string';

/**
 * As read, left partial (not "ready", so the prefetch completes it) when an
 * earlier build left it incomplete: a file of mine marked too big and not on
 * the device (my own charts over 5 MB were skipped, M7), or a band chart kept
 * at a path that isn't its own (an unversioned copy may hold another chart's
 * bytes, H13). A band chart over 5 MB with no copy stays fine (online only).
 */
const loaded = (p: LivePack): LivePack => {
  if (p.partial) return p;
  const bigMine = Object.values(p.personal ?? {}).some((x) => x.files.some((f) => f.big && !f.local));
  const chartElsewhere = Object.entries(p.bandCharts ?? {}).some(
    ([songId, f]) => !!f.local && f.local.path !== packFilePath(p.userId, bandChartFile(songId, f.ref)),
  );
  return bigMine || chartElsewhere ? { ...p, partial: true } : p;
};

/** Every pack of this user on the device (expired ones are removed on the way). */
export async function listPacks(userId: string | null | undefined, now: Date = new Date()): Promise<LivePack[]> {
  if (!userId) return [];
  const keys = (await listOfflineKeys(`bw:${userId}:`)).filter(isPackKey);
  const out: LivePack[] = [];
  for (const k of keys) {
    const p = await getOfflineItem<LivePack>(k);
    if (!valid(p) || p.userId !== userId) continue;
    if (isPackExpired(p, now)) {
      await dropPack(k, p, { expired: true });
      continue;
    }
    out.push(loaded(p));
  }
  return out;
}

export async function readPack(userId: string | null | undefined, bandId: string | null | undefined, eventId: string | null | undefined): Promise<LivePack | null> {
  if (!userId || !bandId || !eventId) return null;
  const k = packKey(userId, bandId, eventId);
  const p = await getOfflineItem<LivePack>(k);
  if (!valid(p) || p.userId !== userId) return null;
  if (isPackExpired(p)) {
    await dropPack(k, p, { expired: true });
    return null;
  }
  return loaded(p);
}

/** A pack for this event in any of my bands (Home's "Go live" knows only the event). */
export async function findPack(userId: string | null | undefined, eventId: string): Promise<LivePack | null> {
  return (await listPacks(userId)).find((p) => p.eventId === eventId) ?? null;
}

/** The songs kept for a setlist (any event using it), newest first. */
export async function readPackBySetlist(userId: string | null | undefined, setlistId: string): Promise<LivePack | null> {
  const packs = (await listPacks(userId)).filter((p) => p.setlistId === setlistId);
  packs.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return packs[0] ?? null;
}

/** My notes and files for a song, from the newest pack that has them (offline). */
export async function personalFromPacks(userId: string | null | undefined, songId: string): Promise<LivePackPersonal | null> {
  const packs = (await listPacks(userId)).filter((p) => p.personal?.[songId]);
  packs.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return packs[0]?.personal[songId] ?? null;
}

/**
 * The band's chart of a song kept on this device, from the newest pack that
 * holds it (offline "Open chart", D-21). Only a copy really on the device,
 * and only of the stored file asked for (`ref`, songs.chart_url): a chart
 * replaced since is another file (Codex delta 12-17 H13).
 */
export async function bandChartFromPacks(userId: string | null | undefined, songId: string, ref: string | null | undefined): Promise<LivePackFile | null> {
  if (!ref || !userId) return null;
  // At this chart's own path: a copy at an older, unversioned path may hold another chart's bytes.
  const at = packFilePath(userId, bandChartFile(songId, ref));
  const packs = (await listPacks(userId)).filter((p) => p.bandCharts?.[songId]?.ref === ref && p.bandCharts[songId].local?.path === at);
  packs.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return packs[0]?.bandCharts?.[songId] ?? null;
}

/** A rehearsal occurrence's notes, from its pack (offline). */
export async function occurrenceNotesFromPack(userId: string | null | undefined, eventId: string, date: string): Promise<RehearsalNote[] | null> {
  const p = (await listPacks(userId)).find((x) => x.eventId === eventId && x.bandNotes?.date === date);
  return p?.bandNotes?.occurrence ?? null;
}

/** The band's open notes kept in its packs (offline), one copy per note. */
export async function openBandNotesFromPacks(userId: string | null | undefined, bandId: string): Promise<RehearsalNote[] | null> {
  const packs = (await listPacks(userId)).filter((p) => p.bandId === bandId && p.bandNotes);
  if (!packs.length) return null;
  const byId = new Map<string, RehearsalNote>();
  packs.sort((a, b) => a.savedAt.localeCompare(b.savedAt)).forEach((p) => p.bandNotes!.open.forEach((n) => byId.set(n.id, n)));
  return [...byId.values()];
}

// ── writing and removing ──────────────────────────────────────────────────

/**
 * My files on the device sit at one path per file (livePackFiles), so two gigs
 * with the same song share it: of `files`, the ones no other pack of mine
 * (besides the one at `key`) still points to. Those can go.
 */
async function filesNoOtherPackUses(userId: string, key: string, files: LivePackFile[]): Promise<LivePackFile[]> {
  const local = files.filter((f) => f.local);
  if (!local.length) return [];
  const used = new Set<string>();
  for (const k of (await listOfflineKeys(`bw:${userId}:`)).filter(isPackKey)) {
    if (k === key) continue;
    // Read as stored: an expired pack still holds its files until it is dropped.
    const p = await getOfflineItem<LivePack>(k);
    if (!valid(p) || p.userId !== userId) continue;
    for (const f of packFileList(p)) if (f.local) used.add(localPath(f.local));
  }
  return local.filter((f) => !used.has(localPath(f.local!)));
}
const localPath = (l: NonNullable<LivePackFile['local']>) => `${l.directory}:${l.path}`;
const removeOwnFiles = async (userId: string, key: string, files: LivePackFile[]) =>
  removePackFiles(await filesNoOtherPackUses(userId, key, files));

/**
 * One at a time per user: removing my files (which checks that no other pack
 * points to them) and saving a pack. Otherwise a pack saved meanwhile could
 * point to a file just removed. Never nested (not re-entrant).
 */
const locks = new Map<string, Promise<unknown>>();
function withUserLock<T>(userId: string, job: () => Promise<T>): Promise<T> {
  const run = (locks.get(userId) ?? Promise.resolve()).then(job, job);
  const tail = run.catch(() => undefined);
  locks.set(userId, tail);
  void tail.finally(() => {
    if (locks.get(userId) === tail) locks.delete(userId);
  });
  return run;
}
const userOfKey = (key: string) => key.split(':')[1] ?? '';

/** Right before saving: a file of mine no longer on the device loses its place (false: one went). */
async function filesStillThere(personal: Record<string, LivePackPersonal>, bandCharts?: Record<string, LivePackFile>): Promise<boolean> {
  if (!packFilesAvailable()) return true;
  let all = true;
  for (const f of packFileList({ personal, bandCharts })) {
    if (f.local && !(await hasPackFile(f.local))) {
      delete f.local;
      all = false;
    }
  }
  return all;
}

/**
 * Removes a pack and its files no other pack uses.
 * - `claim` (a refresh that found the setlist empty): only while that claim is
 *   still the latest.
 * - `expired`: only that expired pack, if it is still the one stored; no new
 *   version, so a refresh of the next occurrence still saves (round 4).
 * - Neither (the person or a sweep removes it): a newer request itself, so a
 *   refresh still running for this event never brings the pack back.
 */
async function dropPack(key: string, pack: LivePack | null, opts: { claim?: Claim; expired?: boolean } = {}): Promise<boolean> {
  const { claim, expired } = opts;
  if (pack && !claim && !expired) nextVersion(pack.userId, pack.eventId);
  const removed = await withUserLock(pack?.userId ?? userOfKey(key), async () => {
    if (claim && !isCurrent(claim)) return false;
    if (expired && pack) {
      const now = await getOfflineItem<LivePack>(key);
      if (!valid(now) || now.savedAt !== pack.savedAt || now.expiresAt !== pack.expiresAt) return false;
    }
    await removeOfflineItem(key);
    if (pack) await removeOwnFiles(pack.userId, key, packFileList(pack));
    return true;
  });
  if (removed && pack) forgetDropped(pack);
  return removed;
}

/** What goes with a removed pack besides its files. */
function forgetDropped(pack: LivePack) {
  // The gig's kept keys: the band key, the public key and an admin's private signing key (Codex on #288).
  forgetStageKeys(pack.eventId);
  // And what this phone remembers of the gig's signed leaders (useStageBle).
  forgetSignedMemory(pack.userId, pack.eventId);
  // Admins' "N of M ready" no longer counts this device.
  void forgetPackStatus(pack.userId, [pack.eventId]);
  changed(pack.eventId);
}

/**
 * "Delete all" moves the person's generation on: a refresh or a save that
 * started before it saves nothing afterwards (it would bring a pack back).
 */
const generations = new Map<string, number>();
const generationOf = (userId: string) => generations.get(userId) ?? 0;

/**
 * One version per event and user, taken by every request that saves its pack
 * (savePackSongs, a refresh, a removal). A write commits only while its claim
 * is still the latest and "Delete all" hasn't run since (compare-and-set in
 * the user's lock), so an older request never saves over a newer one. One
 * that lost writes and removes nothing: its downloads stay where the next
 * run finds them (a file's path follows its stored file).
 */
interface Claim {
  userId: string;
  eventId: string;
  version: number;
  generation: number;
}
const versions = new Map<string, number>();
const versionKey = (userId: string, eventId: string) => `${userId}:${eventId}`;
const versionOf = (userId: string, eventId: string) => versions.get(versionKey(userId, eventId)) ?? 0;
function nextVersion(userId: string, eventId: string): number {
  const v = versionOf(userId, eventId) + 1;
  versions.set(versionKey(userId, eventId), v);
  return v;
}
const claimPack = (userId: string, eventId: string): Claim => ({ userId, eventId, version: nextVersion(userId, eventId), generation: generationOf(userId) });
const isCurrent = (c: Claim) => c.version === versionOf(c.userId, c.eventId) && c.generation === generationOf(c.userId);

/** Saves the pack; false when "Delete all" ran since `generation` was read, or the device would not store it. */
export function savePack(pack: LivePack, generation?: number): Promise<boolean> {
  return withUserLock(pack.userId, () => writePack(pack, () => generation === undefined || generation === generationOf(pack.userId)));
}

/** savePack inside the user's lock: only while `ok()` (the claim is still the latest). */
async function writePack(pack: LivePack, ok: () => boolean): Promise<boolean> {
  if (!ok()) return false;
  // Not stored (storage full): not reported as held (Codex review 12-13 A2).
  if (!(await setOfflineItem(packKey(pack.userId, pack.bandId, pack.eventId), pack))) return false;
  changed(pack.eventId);
  return true;
}

export async function deletePack(userId: string, bandId: string, eventId: string) {
  const k = packKey(userId, bandId, eventId);
  await dropPack(k, await getOfflineItem<LivePack>(k));
}

/**
 * Every pack of this user ("Delete all", Settings → Offline & live), and every
 * file in the user's folder. In the user's lock: a save waiting for it sees
 * the new generation and saves nothing; one that saved before is removed here.
 */
export async function deleteAllPacks(userId: string) {
  const dropped = await withUserLock(userId, async () => {
    generations.set(userId, generationOf(userId) + 1); // a refresh or save still running ends without saving
    const out: LivePack[] = [];
    for (const k of (await listOfflineKeys(`bw:${userId}:`)).filter(isPackKey)) {
      const p = await getOfflineItem<LivePack>(k);
      await removeOfflineItem(k);
      if (valid(p) && p.userId === userId) out.push(p);
    }
    return out;
  });
  dropped.forEach(forgetDropped);
  await sweepFiles(userId);
}

/**
 * The user's folder holds only files a stored pack points to, or that a
 * refresh of this generation is still working with (see RefreshQueue.reserved).
 * Anything else goes: a download a newer run no longer needed, one that landed
 * after "Delete all". Run when an event's refreshes settle and on "Delete all".
 */
async function sweepFiles(userId: string): Promise<void> {
  if (!packFilesAvailable()) return;
  await withUserLock(userId, async () => {
    const keep = new Set<string>();
    for (const k of (await listOfflineKeys(`bw:${userId}:`)).filter(isPackKey)) {
      const p = await getOfflineItem<LivePack>(k);
      if (valid(p)) for (const f of packFileList(p)) if (f.local) keep.add(f.local.path);
    }
    const gen = generationOf(userId);
    for (const [qk, q] of refreshQueues) {
      if (!qk.startsWith(`${userId}:`)) continue;
      for (const [path, g] of q.reserved) if (g === gen) keep.add(path);
    }
    const gone = (await listPackFiles(userId).catch(() => [])).filter((l) => !keep.has(l.path));
    if (gone.length) await removePackFiles(gone.map((local) => ({ local }) as LivePackFile));
  });
}

/**
 * Packs that must go: expired (24 h after the event) and those of bands the
 * person is no longer in. Role changes are handled by syncCachedRoles.
 */
export async function sweepPacks(userId: string, bandIds: string[], now: Date = new Date()): Promise<number> {
  const keep = new Set(bandIds);
  let removed = 0;
  for (const k of (await listOfflineKeys(`bw:${userId}:`)).filter(isPackKey)) {
    const p = await getOfflineItem<LivePack>(k);
    if (!valid(p) || isPackExpired(p, now) || !keep.has(p.bandId)) {
      // Expired only: just that pack goes. Out of the band: a refresh still running never brings it back.
      await dropPack(k, valid(p) ? p : null, valid(p) && keep.has(p.bandId) ? { expired: true } : {});
      removed++;
    }
  }
  return removed;
}

const occurrenceEvent = (event: LivePackEvent, date?: string): LivePackEvent => (date ? { ...event, event_date: date } : event);

/**
 * The event was opened online: keep its songs (and keep what the pack
 * already had: my notes and files, band notes, the key). Version follows.
 */
type SaveSongsArgs = {
  userId: string;
  event: Record<string, unknown>;
  occurrenceDate?: string;
  songs: LiveSong[];
  /** live_pack off: the pack stays partial (see LivePack.partial). */
  partial?: boolean;
};

export function savePackSongs(args: SaveSongsArgs): Promise<LivePack | null> {
  return saveSongs(args);
}

/** savePackSongs as part of a request that already claimed its version (packOpenedEvent). */
async function saveSongs(args: SaveSongsArgs, given?: Claim): Promise<LivePack | null> {
  const event = occurrenceEvent(packEventFrom(args.event), args.occurrenceDate);
  if (!event.id || !event.band_id || !event.setlist_id || !event.event_date) return null;
  // These songs are the newest: a refresh still running for older ones never saves over them (H14).
  const claim = given ?? claimPack(args.userId, event.id);
  const prev = await readPack(args.userId, event.band_id, event.id);
  const personal = prev && prev.setlistId === event.setlist_id ? prev.personal : {};
  // The band's charts already on the device stay until the full refresh looks again.
  const bandCharts = prev && prev.setlistId === event.setlist_id ? prev.bandCharts : undefined;
  // A song this pack didn't hold (added to the setlist, or another setlist):
  // its notes and files aren't fetched yet, so no "ready" until the full
  // refresh. Reordered or removed songs need nothing new.
  const heldSongs = new Set(prev && prev.setlistId === event.setlist_id ? prev.songs.map((s) => s.songId ?? s.id) : []);
  const songAdded = !!prev && args.songs.some((s) => !heldSongs.has(s.songId ?? s.id));
  // A band chart replaced since the pack was completed: the copy held is another file (H13).
  const chartReplaced = !!prev && args.songs.some((s) => !!s.songId && !!s.chartRef && prev.bandCharts?.[s.songId]?.ref !== s.chartRef);
  const pack = await withUserLock(args.userId, async () => {
    // A file of mine removed meanwhile (another pack's tidy-up): not ready without it.
    const filesThere = await filesStillThere(personal, bandCharts);
    const next: LivePack = {
      v: 1,
      eventId: event.id,
      bandId: event.band_id,
      userId: args.userId,
      setlistId: event.setlist_id,
      event,
      songs: args.songs,
      personal,
      ...(bandCharts && Object.keys(bandCharts).length ? { bandCharts } : {}),
      bandNotes: prev?.bandNotes,
      version: packVersion(args.songs, personal),
      savedAt: new Date().toISOString(),
      expiresAt: packExpiresAt(event),
      // Partial until a full refresh with the switch on completes it.
      ...(args.partial || prev?.partial || songAdded || chartReplaced || !filesThere ? { partial: true } : {}),
    };
    return (await writePack(next, () => isCurrent(claim))) ? next : null;
  });
  if (!pack) return null;
  if (pack.partial) reportPartial(pack);
  return pack;
}

/**
 * A partial pack keeps its status row, marked partial: the admins' "N of M
 * ready" doesn't count it, and the server can still reach it (170's refresh
 * targets are the holders while live_pack is off), so an emptied setlist
 * still removes it from the phone.
 */
function reportPartial(pack: LivePack) {
  void reportPackStatus({ ...pack, partial: true });
}

/**
 * Switched off: only what the pack already holds stays, kept current (an
 * edited note is updated, a deleted one goes), never anything new.
 */
function onlyHeld(fresh: Record<string, LivePackPersonal>, held: Record<string, LivePackPersonal> | undefined): Record<string, LivePackPersonal> {
  const notes = new Set(Object.values(held ?? {}).flatMap((p) => p.notes.map((n) => n.id)));
  const files = new Set(Object.values(held ?? {}).flatMap((p) => p.files.map((f) => f.id)));
  const out: Record<string, LivePackPersonal> = {};
  for (const [songId, p] of Object.entries(fresh)) {
    const kept = { notes: p.notes.filter((n) => notes.has(n.id)), files: p.files.filter((f) => files.has(f.id)) };
    if (kept.notes.length || kept.files.length) out[songId] = kept;
  }
  return out;
}

// ── downloading ───────────────────────────────────────────────────────────

/**
 * The other parts' columns this database doesn't have yet (each part's
 * migration lands on its own), asked for again after a while.
 */
const EXTRA_COLUMNS = EXTRA_SONG_COLUMNS.split(',').map((c) => c.trim());
const missingExtras = new Set<string>();
let extrasMissingAt: number | null = null;
const EXTRAS_RETRY_MS = 10 * 60 * 1000;

/** "column songs.time_signature does not exist" → time_signature. */
const missingColumn = (error: unknown): string | undefined =>
  /column\s+(?:"?\w+"?\.)?"?(\w+)"?\s+does not exist/i.exec(String((error as { message?: unknown })?.message ?? ''))?.[1];

/**
 * The setlist's rows with their songs. Asks for the live fields of the other
 * parts too; when the database lacks one, only that column is dropped (voice
 * parts stay when the tempo columns aren't there yet, and the other way round).
 */
export async function fetchSetlistRows(setlistId: string): Promise<{ rows: any[] | null; error: unknown }> {
  const ask = (cols: string) =>
    supabase
      .from('setlist_songs')
      .select(`*, song:songs(${cols})`)
      .eq('setlist_id', setlistId)
      .order('set_number', { ascending: true })
      .order('position', { ascending: true });
  if (extrasMissingAt !== null && Date.now() - extrasMissingAt > EXTRAS_RETRY_MS) resetExtrasProbe();
  for (;;) {
    const extras = EXTRA_COLUMNS.filter((c) => !missingExtras.has(c));
    const { data, error } = await ask(extras.length ? `${BASE_SONG_COLUMNS}, ${extras.join(', ')}` : BASE_SONG_COLUMNS);
    if (!error) return { rows: data ?? [], error: null };
    if (isOfflineError(error) || !extras.length) return { rows: null, error };
    const named = missingColumn(error);
    if (named && extras.includes(named)) missingExtras.add(named);
    else for (const c of extras) missingExtras.add(c);
    extrasMissingAt = Date.now();
  }
}

/** Tests: ask for the extra columns again. */
export const resetExtrasProbe = () => {
  missingExtras.clear();
  extrasMissingAt = null;
};

async function fetchPersonal(userId: string, songIds: string[]): Promise<Record<string, LivePackPersonal> | null> {
  if (!songIds.length) return {};
  const [n, f] = await Promise.all([
    supabase.from('song_personal_notes').select('id, song_id, anchor, body, created_at, updated_at').eq('user_id', userId).in('song_id', songIds),
    supabase.from('song_personal_files').select('id, song_id, name, kind, ref, size, created_at').eq('user_id', userId).in('song_id', songIds),
  ]);
  if (n.error || f.error) return null;
  const out: Record<string, LivePackPersonal> = {};
  const slot = (id: string) => (out[id] ??= { notes: [], files: [] });
  for (const note of (n.data as any[] | null) ?? []) if (note?.anchor && note.song_id) slot(note.song_id).notes.push(note);
  for (const file of (f.data as any[] | null) ?? []) if (file?.song_id) slot(file.song_id).files.push(file as LivePackFile);
  return out;
}

/**
 * Refreshes of one event run one after the other (two never write the same
 * file at once). A refresh asked for while the same one (same event, date,
 * files, switch and songs, or a read of the setlist) waits or runs, and is
 * still the latest, joins it: the consent sheet and the prefetch ask together.
 * Anything else claims a newer version (see Claim): the older run saves
 * nothing, and its callers get the newer result. `reread` (a push said the
 * setlist changed) never joins.
 */
interface RefreshRun {
  key: string;
  claim: Claim;
  withFiles: boolean;
  done: Promise<LivePack | null>;
}
interface RefreshQueue {
  pending: number;
  tail: Promise<unknown>;
  last: RefreshRun | null;
  /**
   * Paths this event's runs download to (path → generation), noted before the
   * download starts and kept until the queue settles: a newer run reuses them,
   * and sweepFiles leaves them alone meanwhile (not after "Delete all").
   */
  reserved: Map<string, number>;
}
const refreshQueues = new Map<string, RefreshQueue>();
/** The refresh still the latest for this event, waiting or running (it is displaced by a newer save). */
const latestRun = (userId: string, eventId: string): RefreshRun | null => {
  const last = refreshQueues.get(versionKey(userId, eventId))?.last;
  return last && isCurrent(last.claim) ? last : null;
};
const READ_SETLIST = 'read';
let unkeyed = 0;
const refreshKey = (args: RefreshArgs) => {
  try {
    const e = packEventFrom(args.event);
    return JSON.stringify([e.band_id, e.setlist_id, args.occurrenceDate ?? e.event_date, !!args.withFiles, !!args.partial, args.songs ?? READ_SETLIST]);
  } catch {
    return `unkeyed:${++unkeyed}`; // never joined
  }
};

/**
 * Download (or bring up to date) the whole pack of one event: songs, my
 * notes, my files (native, when `withFiles`), a rehearsal's band notes, the
 * stage key. Keeps what was there when a part can't be fetched now.
 * `songs`: the setlist's rows as read from the server (fetchSetlistRows);
 * left out, they are read here.
 */
export function refreshPack(args: {
  userId: string;
  event: Record<string, unknown>;
  occurrenceDate?: string;
  songs?: LiveSong[];
  withFiles?: boolean;
  unknownTitle?: string;
  /** live_pack off: tidy and keep, but partial (see LivePack.partial). */
  partial?: boolean;
  /** The setlist changed on the server (a push): read it again, never join a run already going. */
  reread?: boolean;
}): Promise<LivePack | null> {
  return enqueueRefresh(args);
}

type RefreshArgs = Parameters<typeof refreshPack>[0];

/** refreshPack; `given`: the claim of the request it is part of (packOpenedEvent), never a new one. */
function enqueueRefresh(args: RefreshArgs, given?: Claim): Promise<LivePack | null> {
  const id = String(args.event.id ?? '');
  const qk = versionKey(args.userId, id);
  const key = refreshKey(args);
  let queue = refreshQueues.get(qk);
  if (!queue) refreshQueues.set(qk, (queue = { pending: 0, tail: Promise.resolve(), last: null, reserved: new Map() }));
  const q = queue;
  const last = q.last;
  if (!given && !args.reread && last && last.key === key && isCurrent(last.claim)) return last.done;
  const claim = given ?? claimPack(args.userId, id);
  const run: RefreshRun = { key, claim, withFiles: !!args.withFiles, done: Promise.resolve(null) };
  const reserve = (path: string) => q.reserved.set(path, claim.generation);
  q.pending++;
  const own = q.tail
    // Already older when its turn comes: it doesn't run at all.
    .then(() => (isCurrent(claim) ? refreshOnce(args, claim, reserve) : null))
    .finally(() => {
      q.pending--;
      if (q.last === run) q.last = null;
      if (q.pending) return;
      // Settled: what no stored pack points to goes (a download a newer run didn't need).
      q.reserved.clear();
      if (refreshQueues.get(qk) === q) refreshQueues.delete(qk);
      void sweepFiles(args.userId).catch(() => undefined);
    });
  // The queue waits for each run itself (never for what a caller is handed below).
  q.tail = own.catch(() => undefined);
  // Lost to a newer request: the caller gets the newer run's pack, or what is saved now
  // (a "Download" tap isn't told it failed). "Delete all": nothing.
  run.done = own.then((pack) => {
    if (isCurrent(claim) || claim.generation !== generationOf(args.userId)) return pack;
    const newer = q.last && q.last !== run && isCurrent(q.last.claim) ? q.last : null;
    if (newer) return newer.done;
    const e = packEventFrom(args.event);
    return e.band_id ? readPack(args.userId, e.band_id, id) : null;
  });
  q.last = run;
  return run.done;
}

/**
 * A file of mine that failed to download while online waits before the next
 * automatic try: 2 min, then 4, 8… up to an hour. Never given up for good. A
 * reconnect and every refresh (app open, resume, a push: runLivePackPrefetch)
 * try again at once.
 */
const FILE_RETRY_MS = 2 * 60 * 1000;
const FILE_RETRY_MAX_MS = 60 * 60 * 1000;
/** user:file:link → when it may be tried again (in memory: an app start is a refresh anyway). */
const fileRetryAt = new Map<string, number>();
const retryKey = (userId: string, f: LivePackFile) => `${userId}:${f.id}:${f.ref}`;
const retryWait = (tries: number) => Math.min(FILE_RETRY_MS * 2 ** Math.max(0, tries - 1), FILE_RETRY_MAX_MS);
/** Try every failed file again at once. */
export const resetFileRetries = () => fileRetryAt.clear();
try {
  window.addEventListener('online', resetFileRetries);
} catch {
  /* no window */
}

async function refreshOnce(args: RefreshArgs, claim: Claim, reserve: (path: string) => void): Promise<LivePack | null> {
  const event = occurrenceEvent(packEventFrom(args.event), args.occurrenceDate);
  if (!event.id || !event.band_id || !event.setlist_id || !event.event_date) return null;
  const prev = await readPack(args.userId, event.band_id, event.id);
  const key = packKey(args.userId, event.band_id, event.id);
  let songs = args.songs;
  if (!songs) {
    const { rows } = await fetchSetlistRows(event.setlist_id);
    if (!rows) return prev;
    songs = rows.map((r) => songFromRow(r, args.unknownTitle ?? 'Unknown Song'));
  }
  if (!songs.length) {
    // Only while still the latest: an empty answer read before newer songs were saved removes nothing.
    if (prev) await dropPack(key, prev, { claim });
    return null;
  }
  const list = songs;
  const songIds = [...new Set(songs.map((s) => s.songId).filter((x): x is string => !!x))];
  const heldPersonal = prev?.setlistId === event.setlist_id ? prev.personal : {};
  // Switched off: only the songs whose notes or files are already held are asked
  // about (an event not held yet: nothing is asked, songs only).
  const askIds = args.partial ? songIds.filter((id) => heldPersonal[id]) : songIds;
  const fetched = await fetchPersonal(args.userId, askIds).catch(() => null);
  // Every part loaded? If not, the pack is partial (whatever it was before).
  let complete = fetched !== null;
  // Switched off: kept current, nothing new.
  const personal = fetched ? (args.partial ? onlyHeld(fetched, heldPersonal) : fetched) : heldPersonal;
  // My files: the copies already on the device stay; new ones come down (native).
  const prevFiles = new Map(packFileList(prev).map((f) => [f.id, f]));
  const kept = new Set<string>();
  const filesWanted = !!args.withFiles && !args.partial && packFilesAvailable();
  // A file that should be on the device and isn't: the pack is not complete.
  let fileMissing = false;
  // Online (my files were listed just now): a failed download counts as a try.
  const counting = fetched !== null;
  const added: LivePackFile[] = [];
  const now = Date.now();
  // The band's chart PDF of each song (D-21): kept like my files, with the same yes.
  // Switched off: only charts already held stay (nothing new comes down).
  const bandCharts: Record<string, LivePackFile> = {};
  // The pack's copy of this very chart (same stored file), whatever id an older app gave it (H13).
  const heldChart = (f: LivePackFile) => {
    const b = prev?.bandCharts?.[f.song_id];
    return b && b.ref === f.ref ? b : undefined;
  };
  for (const s of list) {
    if (!s.songId || !s.chartRef || bandCharts[s.songId]) continue;
    const f = bandChartFile(s.songId, s.chartRef);
    if (args.partial && !heldChart(f)) continue;
    bandCharts[s.songId] = f;
  }
  const toKeep: Array<[LivePackFile[], boolean]> = [
    [Object.values(personal).flatMap((p) => p.files), false],
    [Object.values(bandCharts), true],
  ];
  for (const [files, bandChart] of toKeep) {
    for (const f of files) {
      const before = bandChart ? heldChart(f) : prevFiles.get(f.id);
      const same = !!before && before.ref === f.ref;
      // Saved earlier, but is it still there? (The OS can clear it, or the
      // person cleared the app's data.) Not there: downloaded again. Only a
      // copy of the same stored file (H13).
      // A band chart only at its own path: an older build kept the new ref with the old bytes at
      // an unversioned one (re-review 12-17). That copy is downloaded again, and goes.
      const atItsPath = !bandChart || before?.local?.path === packFilePath(args.userId, f);
      if (same && atItsPath && before?.local && (!packFilesAvailable() || (await hasPackFile(before.local)))) f.local = before.local;
      // Round 7's "given up" is gone: such a file is tried again.
      delete f.unavailable;
      const tries = same ? (before!.tries ?? 0) : 0;
      if (tries) f.tries = tries;
      const rk = retryKey(args.userId, f);
      // A band chart over 5 MB stays online only (egress, hub 12-15): checked
      // once per stored file, then remembered; "Open chart" still opens it.
      // My own files (charts too, up to 20 MB) always come down (M7).
      if (!f.local && bandChart && filesWanted) {
        if ((same && before?.big) || (await packFileTooBig(f))) {
          f.big = true;
          continue;
        }
      }
      if (!f.local && filesWanted && !((fileRetryAt.get(rk) ?? 0) > now)) {
        // Noted before it lands: whatever happens to this run, the file can be found and removed.
        reserve(packFilePath(args.userId, f));
        f.local = (await downloadPackFile(args.userId, f)) ?? undefined;
        if (f.local) {
          added.push(f);
          delete f.tries;
          fileRetryAt.delete(rk);
        } else if (counting) {
          f.tries = tries + 1;
          fileRetryAt.set(rk, Date.now() + retryWait(f.tries));
        }
      }
      if (f.local) kept.add(f.id);
      // On a phone, a file of mine not here (no download yes yet, it failed,
      // or it waits for its next try) means not complete: never "Offline
      // ready" without it.
      else if (packFilesAvailable()) fileMissing = true;
    }
  }

  let bandNotes = prev?.bandNotes;
  // A rehearsal's band notes: fetched only when on, or to keep held ones current.
  if (event.event_type === 'rehearsal' && (!args.partial || prev?.bandNotes)) {
    const [occurrence, open] = await Promise.all([
      fetchOccurrenceNotes(event.id, event.event_date).catch(() => null),
      fetchOpenBandNotes(event.band_id).catch(() => null),
    ]);
    const ids = new Set(songIds);
    if (!occurrence || !open) complete = false;
    if (occurrence && open) {
      const fresh = { date: event.event_date, occurrence, open: open.filter((n) => !n.songId || ids.has(n.songId)) };
      if (!args.partial) bandNotes = fresh;
      else if (prev?.bandNotes) {
        // Switched off: the notes already held, kept current; none added.
        const held = new Set([...prev.bandNotes.occurrence, ...prev.bandNotes.open].map((n) => n.id));
        bandNotes = { ...fresh, occurrence: fresh.occurrence.filter((n) => held.has(n.id)), open: fresh.open.filter((n) => held.has(n.id)) };
      }
    }
  }

  // Switched off: no Bluetooth key asked for either.
  if (!args.partial) {
    try {
      // Asked again each time: the key changes when someone may no longer see the gig (191). The
      // phone's kept copy is stageBleNative's (a no drops it there); the pack keeps none (nobody
      // read it; Claude round 8 on #283). Inside the try: a partial client mock (tests) has no isDemoMode.
      if (!isDemoMode && stageBleAvailable()) await fetchStageKey(event.id);
    } catch {
      /* no key: Bluetooth just needs internet the first time */
    }
  }

  // Removing files and saving: one at a time for this user (withUserLock).
  const pack = await withUserLock(args.userId, async (): Promise<LivePack | null> => {
    if (claim.generation !== generationOf(args.userId)) {
      // "Delete all" ran meanwhile: what this run downloaded goes too (unless a pack saved since uses it).
      await removePackFiles(await filesNoOtherPackUses(args.userId, '', added));
      return null;
    }
    // A newer request was made meanwhile: what is saved stays as it is, and this run's downloads
    // stay on the device for the newer run (same stored file, same path).
    if (!isCurrent(claim)) return null;
    // Files this pack no longer uses: only those no other pack still points to.
    await removeOwnFiles(args.userId, key, [...prevFiles.values()].filter((f) => !kept.has(f.id)));
    // Right before saving: one removed meanwhile (another pack's tidy-up) is missing.
    if (!(await filesStillThere(personal, bandCharts))) fileMissing = true;
    const next: LivePack = {
      v: 1,
      eventId: event.id,
      bandId: event.band_id,
      userId: args.userId,
      setlistId: event.setlist_id,
      event,
      songs: list,
      personal,
      ...(Object.keys(bandCharts).length ? { bandCharts } : {}),
      bandNotes,
      version: packVersion(list, personal),
      savedAt: new Date().toISOString(),
      expiresAt: packExpiresAt(event),
      // Partial while switched off, when a part (my notes, band notes) didn't
      // load this time, and while one of my files isn't on the device.
      ...(args.partial || fileMissing || !complete ? { partial: true } : {}),
    };
    // Decided above, inside this lock: a request made after that check saves after this one.
    // The version was decided above, inside this lock (a request made after that saves after this
    // one); the generation can only move inside the lock ("Delete all"): checked again right here.
    if (!(await writePack(next, () => claim.generation === generationOf(args.userId)))) {
      await removeOwnFiles(args.userId, key, added);
      return null;
    }
    return next;
  });
  if (!pack) return null;
  // The full pack is on this device: tell the band's admins (native only).
  if (pack.partial) reportPartial(pack);
  else void reportPackStatus(pack);
  return pack;
}

/**
 * The event was opened online (EventDetail): keep its songs at once, then,
 * every few minutes (`fullDue`), bring the whole pack up to date. With
 * live_pack switched off the tidy-up still runs (deleted notes, files and
 * band notes go, an empty setlist drops the pack) but nothing new is
 * downloaded and the pack stays partial.
 */
/** Which songs, in which order: a pack for other songs is not this one. */
const songsKey = (songs: LiveSong[]) => songs.map((s) => s.songId ?? s.id).join(',');

export async function packOpenedEvent(args: {
  userId: string;
  event: Record<string, unknown>;
  occurrenceDate?: string;
  songs: LiveSong[];
  livePackOn: boolean;
  fullDue: boolean;
  /** My files may come down (the person said yes for this event). */
  allowFiles: boolean;
  /**
   * The setlist editor's rows, shown at once after a save (titles only, no
   * lyrics, key or chart): kept partial, and the pack is completed from the
   * setlist read back from the server, never from these (H14).
   */
  optimistic?: boolean;
}): Promise<void> {
  const { userId, event, occurrenceDate, songs, livePackOn, optimistic } = args;
  const partial = !livePackOn;
  if (!songs.length) {
    await refreshPack({ userId, event, occurrenceDate, songs, partial });
    return;
  }
  // Not held yet, or held for other songs (the setlist replaced or changed):
  // these songs alone are partial until the full pack loads (notes, files,
  // band notes), so no "ready" is claimed for them.
  const basics = packEventFrom(event);
  if (!basics.id) return;
  // One claim for this whole request (save, then completion): if a newer request comes meanwhile,
  // this one stops, and never takes a newer version for itself (round 4).
  const displaced = latestRun(userId, basics.id);
  const claim = claimPack(userId, basics.id);
  const prev = basics.band_id ? await readPack(userId, basics.band_id, basics.id) : null;
  const held = !!prev && prev.setlistId === basics.setlist_id && songsKey(prev.songs) === songsKey(songs);
  const saved = await saveSongs({ userId, event, occurrenceDate, songs, partial: partial || !held || !!optimistic }, claim);
  if (!isCurrent(claim)) return;
  // Switched on and partial (songs not held yet, or left partial before): completed now, not at
  // the next full refresh in 5 minutes. A setlist edited while the pack was held (Mirage, 12-16)
  // left it partial for good: the member's row never counted as ready after the reminder.
  // A refresh this save displaced (it saves nothing now) is done again on these songs: what it
  // was bringing (my new files, notes) still comes (round 4).
  const due = args.fullDue || (livePackOn && !!saved?.partial) || !!displaced;
  const withFiles = livePackOn && (args.allowFiles || !!displaced?.withFiles);
  if (due) await enqueueRefresh({ userId, event, occurrenceDate, songs: optimistic ? undefined : songs, withFiles, partial }, claim);
}

// ── ahead of time ─────────────────────────────────────────────────────────

const LEGACY_PREFIX = 'bw-setlist-songs:';

/** The old copies (localStorage, PR #93) move into packs once, then go. */
export async function migrateLegacySetlists(
  userId: string,
  events: LivePackCandidate[],
  eventRows: Map<string, Record<string, unknown>>,
  livePackOn: boolean = isFlagOn('live_pack'),
) {
  const legacy: Record<string, LiveSong[]> = {};
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(LEGACY_PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      const v = JSON.parse(localStorage.getItem(k) || 'null');
      if (Array.isArray(v)) legacy[k.slice(LEGACY_PREFIX.length)] = v;
    }
  } catch {
    return;
  }
  if (!keys.length) return;
  let refused = false;
  for (const m of legacyPacksFrom(legacy, events)) {
    const row = eventRows.get(m.eventId);
    if (!row) continue;
    const date = events.find((e) => e.eventId === m.eventId)?.date;
    // On: the copy keeps the status it had before the switch existed. Off: partial.
    if (!(await readPack(userId, m.bandId, m.eventId))) {
      if (!(await savePackSongs({ userId, event: row, occurrenceDate: date, songs: m.songs, partial: !livePackOn }))) refused = true;
    }
  }
  // A pack not stored (device full): the old copies stay for the next try (A2).
  if (refused) return;
  try {
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* storage blocked */
  }
}

/**
 * Events found gone for me (cancelled, deleted or hidden, declined, out of the
 * lineup), per user, with their type: never downloaded while they stay so.
 * Asked about again on every sweep; one with a clear answer that it's back
 * leaves the list.
 */
const goneEvents = new Map<string, Map<string, string | undefined>>();
const goneFor = (userId: string) => {
  let m = goneEvents.get(userId);
  if (!m) goneEvents.set(userId, (m = new Map()));
  return m;
};

// Every band event but a quote: the wizard saves the kind of gig (wedding,
// club…) as its type, and the server's rule (198) holds for all of them.
const inLineupRule = (type: string | undefined) => !!type && type !== 'quote';
const isMissingRpc = (e: { code?: unknown; message?: unknown } | null | undefined) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(String(e.message ?? '')));

/**
 * Of these gigs and rehearsals, the ones I may still keep a pack for (198:
 * still in the lineup or a participant, the event on and readable).
 * 'missing': not on this database yet (the rule before 198). null: no answer
 * (an error): nothing is removed on it.
 */
async function keptInLineup(ids: string[]): Promise<Set<string> | 'missing' | null> {
  // The server answers NULL above 500 ids: ask in batches; one batch without
  // an answer means no answer for all of them.
  const kept = new Set<string>();
  try {
    for (let i = 0; i < ids.length; i += KEEP_BATCH) {
      const { data, error } = await supabase.rpc('bw_live_pack_keep', { p_event_ids: ids.slice(i, i + KEEP_BATCH) });
      if (error) return isMissingRpc(error) ? 'missing' : null;
      if (!Array.isArray(data)) return null;
      for (const id of data) kept.add(String(id));
    }
    return kept;
  } catch {
    return null;
  }
}
const KEEP_BATCH = 200;
/** Read as the server reads it (198): lower(btrim(status)). */
const isCancelled = (status: unknown) => ['cancelled', 'canceled'].includes(String(status ?? '').trim().toLowerCase());

/**
 * Packs of events that are cancelled, deleted (or no longer visible to me),
 * that I declined, or (gigs and rehearsals) whose lineup I'm no longer in go
 * at once, not 24 h after the event. Only on a clear answer from the server:
 * offline or an error removes nothing. `also`: events not held yet that are
 * about to be downloaded (checked the same way, so a gone one is skipped).
 * Returns the events whose pack it deleted.
 */
export async function sweepGonePacks(
  userId: string,
  dates?: Map<string, string>,
  also: Array<{ eventId: string; eventType?: string }> = [],
): Promise<string[]> {
  const packs = await listPacks(userId);
  const known = goneFor(userId);
  const types = new Map<string, string | undefined>();
  for (const p of packs) types.set(p.eventId, p.event.event_type);
  for (const e of also) if (!types.has(e.eventId)) types.set(e.eventId, e.eventType);
  for (const [id, type] of known) if (!types.has(id)) types.set(id, type);
  const ids = [...types.keys()];
  const removed: string[] = [];
  if (!ids.length) return removed;
  try {
    if (isDemoMode) return removed;
    const lineup = ids.filter((id) => inLineupRule(types.get(id)));
    const [ev, mine, keep] = await Promise.all([
      supabase.from('events').select('id, status, event_date, date, is_recurring').in('id', ids),
      supabase.from('event_members').select('event_id, status').eq('user_id', userId).in('event_id', ids),
      lineup.length ? keptInLineup(lineup) : Promise.resolve('missing' as const),
    ]);
    const gone = new Set<string>();
    // A clear "it's fine" from every answer: the event leaves the gone list.
    let allClear = true;
    if (ev && !ev.error && Array.isArray(ev.data)) {
      type Row = { id: string; status?: string; event_date?: string | null; date?: string | null; is_recurring?: boolean | null };
      const found = new Map((ev.data as Row[]).map((r) => [r.id, r]));
      for (const id of ids) if (!found.has(id) || isCancelled(found.get(id)!.status)) gone.add(id);
      // The date on the server now (a gig that moved), read as the server does:
      // coalesce(event_date, date). A recurring event's row has the series'
      // first date: its occurrence stays the app's.
      for (const r of found.values()) {
        const day = r.event_date || r.date;
        if (dates && day && !r.is_recurring) dates.set(r.id, String(day).slice(0, 10));
      }
    } else allClear = false;
    if (mine && !mine.error && Array.isArray(mine.data)) {
      for (const m of mine.data as Array<{ event_id: string; status?: string }>) if (m.status === 'declined') gone.add(m.event_id);
    } else allClear = false;
    if (keep instanceof Set) for (const id of lineup) if (!keep.has(id)) gone.add(id);
    if (keep === null) allClear = false;
    for (const id of ids) {
      if (gone.has(id)) known.set(id, types.get(id));
      else if (allClear) known.delete(id);
    }
    for (const p of packs) {
      if (!gone.has(p.eventId)) continue;
      await deletePack(userId, p.bandId, p.eventId);
      if (!removed.includes(p.eventId)) removed.push(p.eventId);
    }
  } catch {
    /* no answer: nothing removed on a guess */
  }
  return removed;
}

/** Fresh enough: not downloaded again within this time unless something changed. */
const FRESH_MS = 30 * 60 * 1000;

export interface PrefetchEvent extends LivePackCandidate {
  /** The event's row (only the basics are kept: packEventFrom). */
  row: Record<string, unknown>;
}

let running: Promise<number> | null = null;

/**
 * App open / resume: tidy up, then download the packs of the next 7 days
 * the person agreed to (livePackConsent). Returns how many were refreshed.
 */
export function runLivePackPrefetch(args: {
  userId: string;
  /** The bands I'm in; null while the list is still loading (nothing is swept then). */
  bandIds: string[] | null;
  events: PrefetchEvent[];
  online: boolean;
  /** On Wi-Fi now (or unknown): the "Wi-Fi only" setting. */
  onWifi?: boolean;
  unknownTitle?: string;
  now?: Date;
  /** Refresh these events even if their pack is fresh (silent push: something changed). */
  force?: string[];
  /**
   * false: tidy up only (old copies moved in, expired packs and bands left
   * removed), no downloads. The kill switch live_pack (docs/flags.md) stops
   * downloads, never the tidy-up.
   */
  downloads?: boolean;
  /** Asked before each download: false stops the run (switched off meanwhile). */
  keepGoing?: () => boolean;
  /** false: no downloads ahead of time (the web), the rest as usual. */
  ahead?: boolean;
}): Promise<number> {
  if (running) return running.then(() => (args.force?.length ? runLivePackPrefetch(args) : 0));
  running = prefetchOnce(args).finally(() => {
    running = null;
  });
  return running;
}

async function prefetchOnce({
  userId,
  bandIds,
  events,
  online,
  onWifi = true,
  unknownTitle,
  now = new Date(),
  force = [],
  downloads = true,
  keepGoing = () => true,
  ahead = true,
}: Parameters<typeof runLivePackPrefetch>[0]): Promise<number> {
  const rows = new Map(events.map((e) => [e.eventId, e.row]));
  // Every refresh tries my failed files again at once (see FILE_RETRY_MS).
  resetFileRetries();
  await migrateLegacySetlists(userId, events, rows);
  if (bandIds) await sweepPacks(userId, bandIds, now);
  const choice = readChoice(userId);
  // What this run would download, asked about in the same sweep.
  const wanted =
    ahead && downloads && online && anyPackAllowed(choice) && !(choice.wifiOnly && !onWifi)
      ? prefetchCandidates(events, now).filter((e) => packAllowed(choice, e.eventId))
      : [];
  // Privacy, switch on or off: a cancelled or deleted event, one I declined
  // or whose lineup I left loses its pack now, and is not downloaded again
  // while it stays so. The same answer gives each held event's date on the
  // server now: a gig that moved is refreshed on its new date, switch on or
  // off. No answer (offline, an error): the date held, or the app's list.
  const serverDates = new Map<string, string>();
  const removed = online ? await sweepGonePacks(userId, serverDates, wanted) : [];
  const skip = new Set([...removed, ...goneFor(userId).keys()]);
  if (!downloads || !keepGoing()) {
    // Switched off: the packs already on this device are still brought up to
    // date (tidy, partial, no files: a note deleted elsewhere goes), on app
    // open / resume when not fresh (the server sends no silent refresh while
    // off). It never creates one. "Wi-Fi only" holds here too.
    let tidied = 0;
    if (online && !(choice.wifiOnly && !onWifi)) {
      // Once per event, on the date the pack holds: the list has every
      // occurrence of a series (its first one maybe last week), and a sweep
      // must never move an upcoming pack to a past date (it would expire).
      const done = new Set<string>();
      for (const e of events) {
        if (done.has(e.eventId)) continue;
        done.add(e.eventId);
        const prev = await readPack(userId, e.bandId, e.eventId);
        if (!prev) continue;
        const fresh = now.getTime() - new Date(prev.savedAt).getTime() < FRESH_MS;
        if (fresh && !force.includes(e.eventId)) continue;
        await refreshPack({
          userId,
          event: e.row,
          occurrenceDate: serverDates.get(e.eventId) ?? prev.event.event_date,
          withFiles: false,
          unknownTitle,
          partial: true,
          reread: force.includes(e.eventId),
        });
        tidied++;
      }
    }
    return tidied;
  }
  // Events I said no to, cancelled, hidden, or out of their lineup: no pack.
  const candidates = wanted.filter((e) => !skip.has(e.eventId));
  if (!candidates.length) return 0;
  let done = 0;
  for (const e of candidates) {
    if (!keepGoing()) break;
    const prev = await readPack(userId, e.bandId, e.eventId);
    const date = serverDates.get(e.eventId) ?? e.date;
    const fresh = prev && !prev.partial && prev.event.event_date === date && now.getTime() - new Date(prev.savedAt).getTime() < FRESH_MS;
    if (fresh && !force.includes(e.eventId)) continue;
    const pack = await refreshPack({ userId, event: e.row, occurrenceDate: date, withFiles: true, unknownTitle, reread: force.includes(e.eventId) });
    if (pack) done++;
  }
  return done;
}
