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
import { withSetMarks } from '@/lib/setMarks';
import { supabase, isDemoMode } from './supabase';
import { sessionOver } from './usePlan';
import { forgetPackStatus, reportPackStatus } from './livePackStatus';
import { isFlagOn } from './appFlags';
import { getCacheKey, getOfflineItem, listOfflineKeys, removeOfflineItem, setOfflineItem, getOfflineItemStrict } from './offline/storage';
import { isNoAnswer, isOfflineError } from './offline/networkErrors';
import { getIsNetworkOnline } from './offline/networkState';
import {
  BASE_SONG_COLUMNS,
  bandChartFile,
  packFileList,
  EXTRA_SONG_COLUMNS,
  isOwnFile,
  isPackExpired,
  isTonight,
  legacyPacksFrom,
  packAutoFor,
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
import { anyPackAllowed, packAllowed, readChoice, waitsForWifi } from './livePackConsent';
import { downloadPackFile, listPackFiles, packFileCut, packFilePath, packFileState, packFilesAvailable, removePackFiles, removeUserPackFiles } from './livePackFiles';
import { fetchOccurrenceNotes, fetchOpenBandNotes } from './services/rehearsalNotes';
import type { RehearsalNote } from './rehearsalNotes';
import { fetchStageKey, forgetStageKeys, stageBleAvailable } from './stageBleNative';
import { forgetSignedMemory } from './stageSignedMemory';
import { onDeviceAccountChange } from './deviceAccount';
import { hasStaff, keepEngraver } from './score/engraver';
import { askScores, dropScores, keepScores, lineStalls, scoresMissing } from './score/store';
import { fetchBandFlags, knownFlags, resolveFlag } from './flags';
import { musicNow } from './bandPlays';
import { keepPages, loadPapers, pagesMissing, resetScoreTries, resetSlowScores } from './pages/store';
import { noteRoomMade } from './deviceRoom';
import { retryWait } from './retryWait';
import { withMyKeys } from './songPage/setKeyOutbox';

export const LIVE_PACK_CHANGED = 'bw:live-pack-changed';
const PACK = 'live_pack:';

export const packKey = (userId: string, bandId: string, eventId: string) => getCacheKey(userId, bandId, `${PACK}${eventId}`);
export const isPackKey = (k: string) => k.includes(`:${PACK}`);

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
 * earlier build left it incomplete: a file marked too big and not on the
 * device (up to 1.1.0, over 5 MB), a chart of its songs with no file on the
 * phone, or one kept at a path that isn't its own (an unversioned copy may
 * hold another chart's bytes, H13).
 */
const loaded = (p: LivePack): LivePack => {
  if (p.partial) return p;
  const leftOut =
    packFileList(p).some((f) => f.big && !f.local) ||
    (packFilesAvailable() && p.songs.some((s) => !!s.songId && !!s.chartRef && !p.bandCharts?.[s.songId]?.local));
  const chartElsewhere = Object.entries(p.bandCharts ?? {}).some(
    ([songId, f]) => !!f.local && f.local.path !== packFilePath(p.userId, bandChartFile(songId, f.ref)),
  );
  return leftOut || chartElsewhere ? { ...p, partial: true } : p;
};

const scoresOf = (songs: readonly LiveSong[]) => songs.flatMap((s) => (s.songId ? [{ songId: s.songId, chart: s.score }] : []));

const songIdsOf = (songs: readonly LiveSong[]) => [...new Set(songs.map((s) => s.songId).filter((x): x is string => !!x))];

/** What a pack holds of these songs, mine and the band's charts: a song in the new setlist too keeps its own. */
const heldOf = (p: LivePack | null, songs: readonly LiveSong[]) => {
  const ids = new Set(songIdsOf(songs));
  const of = <V,>(all: Record<string, V> | undefined) => Object.fromEntries(Object.entries(all ?? {}).filter(([id]) => ids.has(id)));
  return { personal: of(p?.personal), bandCharts: of(p?.bandCharts) };
};

/** A score of these songs, on paper or digital, that should be on the device and isn't. */
const missesScores = async (userId: string, bandId: string, songs: readonly LiveSong[]): Promise<boolean> =>
  (await pagesMissing(userId, scoresOf(songs))).length > 0 || (await scoresMissing(userId, bandId, songIdsOf(songs)));

/** `loaded`, and partial too when a score of its songs isn't on the device now, whatever was true when it was saved. */
const checked = async (stored: LivePack): Promise<LivePack> => {
  const p = loaded(stored);
  return !p.partial && (await missesScores(p.userId, p.bandId, p.songs)) ? { ...p, partial: true } : p;
};

/** person:event → when its scores were last asked about, or read whole. */
const scoresAskedAt = new Map<string, number>();
const askKey = (userId: string, eventId: string) => `${userId}:${eventId}`;

/** Are the scores of this pack still the band's? Adding or correcting one sends no push: it is asked. null: no answer. */
async function scoresAreCurrent(p: LivePack, may: () => boolean = () => !waitsForWifi(p.userId)): Promise<boolean | null> {
  scoresAskedAt.set(askKey(p.userId, p.eventId), Date.now());
  const charts = p.songs.flatMap((s) => (s.score && isOwnFile(s.score) ? [s.score] : []));
  const [digital, paper] = await Promise.all([
    resolveFlag('digital_scores', knownFlags(p.bandId) ?? (await fetchBandFlags(p.bandId))) ? askScores(p.userId, p.bandId, songIdsOf(p.songs), may) : true,
    loadPapers(p.userId, charts),
  ]);
  if (digital === null || !paper) return null;
  return digital && !(await missesScores(p.userId, p.bandId, p.songs));
}

/** Every pack of this user on the device (expired ones are removed on the way). */
export async function listPacks(userId: string | null | undefined, now: Date = new Date()): Promise<LivePack[]> {
  if (!userId) return [];
  const keys = (await listOfflineKeys(`bw:${userId}:`)).filter(isPackKey);
  const out: LivePack[] = [];
  for (const k of keys) {
    const p = await getOfflineItem<LivePack>(k);
    if (!valid(p) || p.userId !== userId) continue;
    if (isPackExpired(p, now)) {
      await dropPack(k, { userId, eventId: p.eventId }, { expired: p });
      continue;
    }
    out.push(loaded(p));
  }
  return out;
}

export function readPack(userId: string | null | undefined, bandId: string | null | undefined, eventId: string | null | undefined): Promise<LivePack | null> {
  return readPackWith(getOfflineItem, userId, bandId, eventId);
}

/** readPack that throws when the store can't be read (never "no pack" on a failed read). */
const readPackStrict = (userId: string, bandId: string, eventId: string) => readPackWith(getOfflineItemStrict, userId, bandId, eventId);

async function readPackWith(
  read: <T>(key: string) => Promise<T | null>,
  userId: string | null | undefined,
  bandId: string | null | undefined,
  eventId: string | null | undefined,
): Promise<LivePack | null> {
  if (!userId || !bandId || !eventId) return null;
  const k = packKey(userId, bandId, eventId);
  const p = await read<LivePack>(k);
  if (!valid(p) || p.userId !== userId) return null;
  if (isPackExpired(p)) {
    await dropPack(k, { userId, eventId }, { expired: p });
    return null;
  }
  return checked(p);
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

/** What this device sent after a pack's notes were read (`at`; not known: all it sent), put into them. */
type WithSent = (rows: RehearsalNote[], at: string | undefined) => RehearsalNote[];

/** A rehearsal occurrence's notes, from its pack (offline). */
export async function occurrenceNotesFromPack(userId: string | null | undefined, eventId: string, date: string, withSent: WithSent = (rows) => rows): Promise<RehearsalNote[] | null> {
  const p = (await listPacks(userId)).find((x) => x.eventId === eventId && x.bandNotes?.date === date);
  return p?.bandNotes ? withSent(p.bandNotes.occurrence, p.bandNotes.at) : null;
}

/** The band's open notes kept in its packs (offline), one copy per note. */
export async function openBandNotesFromPacks(userId: string | null | undefined, bandId: string, withSent: WithSent = (rows) => rows): Promise<RehearsalNote[] | null> {
  const packs = (await listPacks(userId)).filter((p) => p.bandId === bandId && p.bandNotes);
  if (!packs.length) return null;
  const byId = new Map<string, RehearsalNote>();
  packs.sort((a, b) => a.savedAt.localeCompare(b.savedAt)).forEach((p, i) => {
    const had = new Set(p.bandNotes!.open.map((n) => n.id));
    // A note of mine an older pack never had: only the newest one says whether it is still there.
    for (const n of withSent(p.bandNotes!.open, p.bandNotes!.at)) if (had.has(n.id) || i === packs.length - 1) byId.set(n.id, n);
  });
  return [...byId.values()];
}

// ── writing and removing ──────────────────────────────────────────────────

/**
 * My files on the device sit at one path per file (livePackFiles), so two
 * gigs with the same song share one. Who may touch them, per user:
 * - Refreshes use them (shared): they check, reuse and download files. A
 *   refresh queue holds its share from its first run to its last, so a run
 *   that lost hands its downloads to the next one.
 * - Removing them is exclusive: the tidy-up below waits until no refresh uses
 *   the files and holds new ones back meanwhile. "Delete all" doesn't wait
 *   (the person sees everything go at once): it holds new refreshes back, and
 *   those still running belong to the old generation (they download nothing
 *   more, save nothing, and what they downloaded is left over).
 * A file a pack no longer needs (replaced, the pack removed, a download no
 * pack took) becomes a leftover; leftovers go once nothing uses the files, if
 * no stored pack points to them then. When the stored packs can't be read,
 * nothing goes (better a file too many than one missing at the gig).
 */
interface FileAccess {
  users: number;
  /** Native transfers under way (counted from the moment one starts: "Delete all" waits for them). */
  transfers: number;
  removing: boolean;
  removersWaiting: number;
  wake: Array<() => void>;
  leftovers: Map<string, NonNullable<LivePackFile['local']>>;
}
const fileAccess = new Map<string, FileAccess>();
const accessOf = (userId: string): FileAccess => {
  let a = fileAccess.get(userId);
  if (!a) fileAccess.set(userId, (a = { users: 0, transfers: 0, removing: false, removersWaiting: 0, wake: [], leftovers: new Map() }));
  return a;
};
const waitTurn = (a: FileAccess) => new Promise<void>((resolve) => a.wake.push(resolve));
const wakeAll = (a: FileAccess) => a.wake.splice(0).forEach((w) => w());

/** Starts using the files (waits while they are being removed). */
async function takeFiles(userId: string): Promise<void> {
  const a = accessOf(userId);
  while (a.removing || a.removersWaiting) await waitTurn(a);
  a.users++;
}
function doneWithFiles(userId: string) {
  const a = accessOf(userId);
  a.users--;
  wakeAll(a);
  if (!a.users) void removeLeftovers(userId);
}

/** A refresh's run starts once no removal is under way (a queue made before "Delete all"). */
async function filesSettled(userId: string): Promise<void> {
  const a = accessOf(userId);
  while (a.removing) await waitTurn(a);
}

/** `job` alone with the files: no refresh uses them meanwhile (`waitForUsers` false: "Delete all", see above). */
async function removingFiles<T>(userId: string, job: () => Promise<T>, waitForUsers = true): Promise<T> {
  const a = accessOf(userId);
  a.removersWaiting++;
  try {
    while (a.removing || (waitForUsers && a.users)) await waitTurn(a);
  } finally {
    a.removersWaiting--;
  }
  a.removing = true;
  try {
    return await job();
  } finally {
    a.removing = false;
    wakeAll(a);
  }
}

/** Files that may no longer be needed: they go once nothing uses the files and no stored pack points to them. */
function leaveFiles(userId: string, files: Array<LivePackFile | NonNullable<LivePackFile['local']>>) {
  const a = accessOf(userId);
  for (const f of files) {
    const local = 'path' in f ? f : f.local;
    if (local) a.leftovers.set(local.path, local);
  }
}

/** The leftovers no stored pack points to go (now if nothing uses the files, else when the last refresh ends). */
async function removeLeftovers(userId: string): Promise<void> {
  const a = accessOf(userId);
  if (!a.leftovers.size || a.users || a.removing || a.removersWaiting) return;
  if (!packFilesAvailable()) {
    a.leftovers.clear();
    return;
  }
  await removingFiles(userId, () =>
    withUserLock(userId, async () => {
      const used = await pathsPacksUse(userId);
      if (!used) return; // can't tell: nothing goes (they are tried again next time)
      const gone = [...a.leftovers.values()].filter((l) => !used.has(l.path));
      a.leftovers.clear();
      if (!gone.length) return;
      await removePackFiles(gone.map((local) => ({ local }) as LivePackFile));
      noteRoomMade();
    }),
  );
}

/** Paths every stored pack of mine points to; null when the packs can't all be read. */
async function pathsPacksUse(userId: string): Promise<Set<string> | null> {
  const used = new Set<string>();
  try {
    for (const k of (await listOfflineKeys(`bw:${userId}:`, { strict: true })).filter(isPackKey)) {
      // Read as stored: an expired pack still holds its files until it is dropped.
      const p = await getOfflineItemStrict<LivePack>(k);
      if (p == null) continue; // removed since it was listed
      if (valid(p)) for (const f of packFileList(p)) if (f.local) used.add(f.local.path);
    }
  } catch {
    return null;
  }
  return used;
}

/**
 * App open: every file in my folder no stored pack points to (a run ended
 * by the app closing) is a leftover too. A folder that can't be read: none.
 */
async function tidyFolder(userId: string): Promise<void> {
  if (!packFilesAvailable()) return;
  const files = await listPackFiles(userId).catch(() => null);
  if (!files?.length) return;
  leaveFiles(userId, files);
  await removeLeftovers(userId);
}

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
/**
 * `job` with the songs of every gig kept here, while none is saved or removed. One that can't be read: an error, and
 * no job (it could take away what that gig needs). One that reads but is no setlist needs nothing, as one that is over.
 */
export const withPackSongs = <T>(userId: string, job: (songs: LiveSong[]) => Promise<T>): Promise<T> =>
  withUserLock(userId, async () => {
    const songs: LiveSong[] = [];
    for (const k of (await listOfflineKeys(`bw:${userId}:`, { strict: true })).filter(isPackKey)) {
      const p = await getOfflineItemStrict<LivePack>(k);
      if (valid(p) && !isPackExpired(p)) songs.push(...p.songs);
    }
    return job(songs);
  });
const userOfKey = (key: string) => key.split(':')[1] ?? '';

/** Right before saving: a file of mine no longer on the device loses its place (false: one went). */
async function filesStillThere(personal: Record<string, LivePackPersonal>, bandCharts?: Record<string, LivePackFile>): Promise<boolean> {
  if (!packFilesAvailable()) return true;
  let all = true;
  for (const f of packFileList({ personal, bandCharts })) {
    if (!f.local) continue;
    const state = await packFileState(f.local);
    if (state === 'there') continue;
    all = false;
    // Only a file surely gone is forgotten: one that couldn't be checked keeps its place (and so
    // stays on the device), the pack just isn't claimed ready this time (round 8 #5).
    if (state === 'gone') delete f.local;
  }
  return all;
}

/**
 * "Delete all" moves the person's generation on: a refresh or a save that
 * started before it saves nothing afterwards (it would bring a pack back).
 */
const generations = new Map<string, number>();
const generationOf = (userId: string) => generations.get(userId) ?? 0;
// Signed out: the same. A download under way saves nothing, and its file goes when it lands (leftDevice.ts has the rest).
onDeviceAccountChange((_, before) => {
  if (before) generations.set(before, generationOf(before) + 1);
});

/**
 * Order of an event's pack writes (one rule, checked in the user's lock right
 * before each write). Every request gets a ticket when it is made; a write
 * commits only if no newer request has written or announced newer songs, and
 * "Delete all" hasn't run since.
 * - savePackSongs and a refresh with the songs given announce them (newer
 *   content): an older refresh still running saves nothing, then reads the
 *   setlist again itself (its caller gets that).
 * - A refresh that reads the setlist announces nothing (what it reads is new).
 * - A removal (the person, a privacy or band sweep) is newer than every
 *   request made before it. Expiry is not: it removes only that pack.
 */
interface Ticket {
  userId: string;
  eventId: string;
  seq: number;
  generation: number;
}
let seqs = 0;
const orderKey = (userId: string, eventId: string) => `${userId}:${eventId}`;
interface Order {
  wrote: number;
  announced: number;
  removed: boolean;
  /** The request that announced last: what a run that lost to it completes. */
  latest?: Announced;
  /** The last full refresh saved ready: its place, and whether it brought my files. */
  ready?: { seq: number; files: boolean };
}
/** `songs` undefined: the editor's rows, read back from the server. */
interface Announced {
  event: Record<string, unknown>;
  occurrenceDate?: string;
  songs?: LiveSong[];
  partial?: boolean;
}
const order = new Map<string, Order>();
const orderOf = (userId: string, eventId: string): Order => order.get(orderKey(userId, eventId)) ?? { wrote: 0, announced: 0, removed: false };
const ticketFor = (userId: string, eventId: string): Ticket => ({ userId, eventId, seq: ++seqs, generation: generationOf(userId) });
const canWrite = (t: Ticket) => {
  const o = orderOf(t.userId, t.eventId);
  return t.generation === generationOf(t.userId) && t.seq >= o.wrote && t.seq >= o.announced;
};
const announce = (t: Ticket, latest: Announced) => {
  const o = orderOf(t.userId, t.eventId);
  if (t.seq >= o.announced && t.seq >= o.wrote) order.set(orderKey(t.userId, t.eventId), { ...o, announced: t.seq, latest });
};
/**
 * In the user's lock, after a write by `t` (a save, or the removal of an
 * emptied setlist): `content` is what it wrote (songs undefined: read from
 * the server), what a run that lost to it completes.
 */
const wrote = (t: Ticket, removed: boolean, content?: Announced) => {
  const o = orderOf(t.userId, t.eventId);
  const newest = t.seq >= o.wrote && t.seq >= o.announced;
  order.set(orderKey(t.userId, t.eventId), { ...o, wrote: Math.max(o.wrote, t.seq), removed, latest: newest && content ? content : o.latest });
};
/** The newest place in the order: a run that lost completes there (it takes no newer one). */
const winnerTicket = (t: Ticket): Ticket => {
  const o = orderOf(t.userId, t.eventId);
  return { ...t, seq: Math.max(o.wrote, o.announced) };
};
/** In the user's lock: removed by the person or a sweep, newer than every request so far. */
const markRemoved = (userId: string, eventId: string) => {
  const seq = ++seqs;
  order.set(orderKey(userId, eventId), { wrote: seq, announced: seq, removed: true });
};

/** Saves the pack; false when "Delete all" ran since `generation` was read, or the device would not store it. */
export function savePack(pack: LivePack, generation?: number): Promise<boolean> {
  return withUserLock(pack.userId, () => writePack(pack, () => generation === undefined || generation === generationOf(pack.userId)));
}

/** savePack inside the user's lock: only while `ok()`. */
async function writePack(pack: LivePack, ok: () => boolean): Promise<boolean> {
  if (!ok()) return false;
  // Not stored (storage full): not reported as held (Codex review 12-13 A2).
  // Asked again right before each storage write (the localStorage fallback too: round 7 #5).
  if (!(await setOfflineItem(packKey(pack.userId, pack.bandId, pack.eventId), pack, ok))) return false;
  changed(pack.eventId);
  return true;
}

/**
 * Removes a pack and its files no other pack uses, in the user's lock, as it
 * is stored then:
 * - `expired`: only if the stored pack is still that expired one; no new
 *   order, so the next occurrence's refresh still saves.
 * - `ticket` (a refresh found the setlist empty): only if it may still write.
 * - Neither (the person, a privacy or band sweep): newer than every request
 *   made so far, so a refresh still running never brings it back.
 */
async function dropPack(
  key: string,
  who: { userId: string; eventId: string },
  opts: { expired?: LivePack; ticket?: Ticket } = {},
): Promise<boolean> {
  const dropped = await withUserLock(who.userId, async () => {
    if (opts.ticket && !canWrite(opts.ticket)) return null;
    // Unreadable: a conditional removal doesn't happen; the person's (or a sweep's) still does.
    const now = await getOfflineItemStrict<LivePack>(key).catch(() => undefined);
    if (now === undefined && (opts.ticket || opts.expired)) return null;
    const stored = valid(now) && now.userId === who.userId ? now : null;
    // The very pack seen expired (each save has its own savedAt and expiresAt).
    if (opts.expired && (!stored || stored.savedAt !== opts.expired.savedAt || stored.expiresAt !== opts.expired.expiresAt)) return null;
    // Checked again right before removing: newer songs may have come during the read.
    if (opts.ticket && !canWrite(opts.ticket)) return null;
    if (opts.ticket) wrote(opts.ticket, true);
    else if (!opts.expired) markRemoved(who.userId, who.eventId);
    if (now === null) return null;
    await removeOfflineItem(key);
    // Its scores are nobody's now: they may go for another gig's (pages/store.ts makeRoom).
    noteRoomMade();
    if (stored) leaveFiles(who.userId, packFileList(stored));
    return stored;
  });
  if (dropped) forgetDropped(dropped);
  await removeLeftovers(who.userId);
  return !!dropped;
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

export async function deletePack(userId: string, bandId: string, eventId: string) {
  await dropPack(packKey(userId, bandId, eventId), { userId, eventId });
}

/**
 * Every pack of this user ("Delete all", Settings → Offline & live) and every
 * file of theirs on the device: the packs' files, then the user's whole folder
 * (a download no pack points to too). The packs go at once, in the user's
 * lock: a save waiting for it sees the new generation and saves nothing. A
 * refresh still running stops before its next download and saves nothing; a
 * file it was downloading right then is left over (removed when it ends, or
 * at the next app start: tidyFolder). A new refresh waits until it is over.
 * Rejects when a pack or the folder could not be removed (nothing is
 * reported as gone that isn't): what stays is removed by the next try.
 */
export async function deleteAllPacks(userId: string) {
  const a = accessOf(userId);
  try {
    // New refreshes wait from the start (none reuses a file about to go); those already running
    // belong to the old generation once it moves on below.
    await removingFiles(
      userId,
      async () => {
        const { gone, forget, stays, unknown, left } = await withUserLock(userId, async () => {
          // Every pack, surely listed: a store that can't be listed stops it here, before anything goes.
          const keys = (await listOfflineKeys(`bw:${userId}:`, { strict: true })).filter(isPackKey);
          generations.set(userId, generationOf(userId) + 1);
          const out = { gone: [] as LivePack[], forget: [] as LivePack[], stays: [] as LivePack[], unknown: false, left: 0 };
          for (const k of keys) {
            const p = await getOfflineItemStrict<LivePack>(k).catch(() => null);
            const mine = valid(p) && p.userId === userId ? p : null;
            await removeOfflineItem(k);
            const after = await getOfflineItemStrict<LivePack>(k).catch(() => undefined);
            if (after === null) {
              if (mine) out.gone.push(mine);
              continue;
            }
            out.left++;
            // Still there, or can't tell: its files stay (round 7 #1); what the phone remembers of
            // the gig goes all the same (#9: a retry no longer finds the key to say which gig).
            const held = valid(after) ? after : mine;
            if (held) out.stays.push(held);
            else out.unknown = true; // which files it holds: unknown
            if (mine && after === undefined) out.forget.push(mine);
          }
          // The old copies of setlists (before packs, PR #93): they would move back in (#7).
          out.left += removeLegacyCopies();
          return out;
        });
        [...gone, ...forget].forEach(forgetDropped);
        a.leftovers.clear();
        await dropScores(userId);
        // The removed packs' files, but none a pack that stays still points to.
        const kept = new Set(stays.flatMap((p) => packFileList(p).flatMap((f) => (f.local ? [f.local.path] : []))));
        if (!unknown) await removePackFiles(gone.flatMap((p) => packFileList(p)).filter((f) => !f.local || !kept.has(f.local.path)));
        if (left) throw new Error(`${left} offline setlists could not be removed`);
        // A transfer already under way lands its file in the folder: the folder goes after it (#2).
        await transfersEnded(a, TRANSFER_WAIT_MS);
        await removeUserPackFiles(userId);
        noteRoomMade();
      },
      false,
    );
  } finally {
    // A file a run downloaded meanwhile (a transfer that outlasted the wait): it goes once nothing uses the files.
    void removeLeftovers(userId);
  }
}

/** The old copies, all of them; how many could not be removed. */
function removeLegacyCopies(): number {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(LEGACY_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
    return keys.filter((k) => localStorage.getItem(k) !== null).length;
  } catch {
    return 1;
  }
}

/** How long "Delete all" waits for a transfer under way (then its file goes when its run ends). */
const TRANSFER_WAIT_MS = 20_000;
async function transfersEnded(a: FileAccess, ms: number) {
  const until = Date.now() + ms;
  while (a.transfers && Date.now() < until) {
    await Promise.race([waitTurn(a), new Promise((r) => setTimeout(r, Math.max(0, until - Date.now())))]);
  }
}

/**
 * Packs that must go: expired (24 h after the event). Role changes are handled by syncCachedRoles;
 * those of a band the person is no longer in by offline/leftBands.ts, which asks the server first.
 */
export async function sweepPacks(userId: string, now: Date = new Date()): Promise<number> {
  let removed = 0;
  for (const k of (await listOfflineKeys(`bw:${userId}:`)).filter(isPackKey)) {
    const p = await getOfflineItem<LivePack>(k);
    if (p == null) continue; // gone meanwhile (maybe saved again under the lock: left alone)
    if (!valid(p) || p.userId !== userId) {
      if (await dropInvalid(userId, k)) removed++;
    } else if (isPackExpired(p, now)) {
      if (await dropPack(k, { userId, eventId: p.eventId }, { expired: p })) removed++;
    }
  }
  return removed;
}

/** The packs of these bands (left), with their files. */
export async function dropPacksOf(userId: string, bands: readonly string[]): Promise<void> {
  for (const k of (await listOfflineKeys(`bw:${userId}:`)).filter(isPackKey)) {
    const p = await getOfflineItem<LivePack>(k);
    if (valid(p) && p.userId === userId && bands.includes(p.bandId)) await dropPack(k, { userId, eventId: p.eventId });
  }
}

/** A stored entry that isn't a pack of this user: removed only if it still isn't one. */
function dropInvalid(userId: string, key: string): Promise<boolean> {
  return withUserLock(userId, async () => {
    const now = await getOfflineItem<LivePack>(key);
    if (now == null || (valid(now) && now.userId === userId)) return false;
    await removeOfflineItem(key);
    return true;
  });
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
  /** The setlist editor's rows (see packOpenedEvent): the server's are read back to complete it. */
  optimistic?: boolean;
  /** A refresh is bringing the rest: it says how it ended, not this. */
  underWay?: boolean;
};

export function savePackSongs(args: SaveSongsArgs): Promise<LivePack | null> {
  return saveSongs(args);
}

/**
 * savePackSongs. `given`: the ticket of the request it is part of
 * (packOpenedEvent). `ifAbsent` (the old copies moving in): only when no pack
 * is held, and never newer than anything (a download asked for meanwhile
 * still saves over it).
 */
async function saveSongs(args: SaveSongsArgs, given?: Ticket, ifAbsent = false, request?: Announced): Promise<LivePack | null> {
  const event = occurrenceEvent(packEventFrom(args.event), args.occurrenceDate);
  if (!event.id || !event.band_id || !event.setlist_id || !event.event_date) return null;
  const ticket = given ?? ticketFor(args.userId, event.id);
  // These songs are the newest: a refresh still running for older ones saves nothing (H14).
  // What this request brings (`request`: packOpenedEvent's, with the switch as it is; `partial`
  // here may only mean "not complete yet").
  const content: Announced = request ?? { event: args.event, occurrenceDate: args.occurrenceDate, partial: args.partial, songs: args.optimistic ? undefined : args.songs };
  if (!ifAbsent) announce(ticket, content);
  const key = packKey(args.userId, event.band_id, event.id);
  const pack = await withUserLock(args.userId, async () => {
    if (ticket.generation !== generationOf(args.userId)) return null;
    if (!ifAbsent && !canWrite(ticket)) return null;
    // The old copies: never into a place anything was asked for or removed this session.
    const o = orderOf(args.userId, event.id);
    if (ifAbsent && (o.wrote || o.announced)) return null;
    // As stored now (inside the lock: nothing saves in between). Unreadable: nothing saved
    // (the pack held would lose my notes and files).
    const raw = await getOfflineItemStrict<LivePack>(key).catch(() => undefined);
    if (raw === undefined) return null;
    const held = valid(raw) && raw.userId === args.userId ? raw : null;
    const expired = !!held && isPackExpired(held);
    // The old copies: only where no pack is, or only an expired one (it would be dropped anyway: #6).
    if (ifAbsent && raw !== null && !expired) return null;
    const prev = expired ? null : held;
    // What is on the device already stays until the full refresh looks again. Another setlist: of the songs in both, or
    // their notes and files would go with the app closed before it (tidyFolder).
    const { personal, bandCharts } = prev && prev.setlistId === event.setlist_id ? prev : heldOf(prev, args.songs);
    // A song this pack didn't hold (added to the setlist, or another setlist):
    // its notes and files aren't fetched yet, so no "ready" until the full
    // refresh. Reordered or removed songs need nothing new.
    const heldSongs = new Set(prev && prev.setlistId === event.setlist_id ? prev.songs.map((s) => s.songId ?? s.id) : []);
    const songAdded = !!prev && args.songs.some((s) => !heldSongs.has(s.songId ?? s.id));
    // A band chart replaced since the pack was completed: the copy held is another file (H13).
    const chartReplaced = !!prev && args.songs.some((s) => !!s.songId && !!s.chartRef && prev.bandCharts?.[s.songId]?.ref !== s.chartRef);
    // A file of mine removed meanwhile (another pack's tidy-up): not ready without it.
    const filesThere = await filesStillThere(personal, bandCharts);
    const wasPartial = !!prev && !!(await checked(prev)).partial;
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
      ...(args.partial || wasPartial || songAdded || chartReplaced || !filesThere ? { partial: true } : {}),
    };
    // Right before writing: still the newest (newer songs may have come during the reads above).
    const ok = () => {
      const now = orderOf(args.userId, event.id);
      return ticket.generation === generationOf(args.userId) && (ifAbsent ? !(now.wrote || now.announced) : canWrite(ticket));
    };
    if (!(await writePack(next, ok))) return null;
    if (!ifAbsent) wrote(ticket, false, content);
    // The expired pack it replaced: its files no other pack uses go.
    if (expired && held) leaveFiles(args.userId, packFileList(held));
    return next;
  });
  if (!pack) return null;
  await removeLeftovers(args.userId);
  if (pack.partial && !args.underWay) reportPartial(pack);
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
  const asked = Date.now();
  for (;;) {
    const extras = EXTRA_COLUMNS.filter((c) => !missingExtras.has(c));
    const { data, error } = await ask(extras.length ? `${BASE_SONG_COLUMNS}, ${extras.join(', ')}` : BASE_SONG_COLUMNS);
    if (!error) return { rows: withMyKeys((data ?? []) as unknown as { id: string }[], asked), error: null };
    // No signal says nothing about the columns: the next pack asks for all of them.
    if (isOfflineError(error) || isNoAnswer(error) || !extras.length) return { rows: null, error };
    const named = missingColumn(error);
    if (named && extras.includes(named)) missingExtras.add(named);
    else for (const c of extras) missingExtras.add(c);
    extrasMissingAt = Date.now();
  }
}

/** Tests: ask for the extra columns again. */
/** Tests: what this module remembers between calls (write order, "Delete all" generations, file use). */
export function resetLivePackMemory() {
  order.clear();
  generations.clear();
  fileAccess.clear();
  refreshQueues.clear();
  locks.clear();
  scoresAskedAt.clear();
}

export const resetExtrasProbe = () => {
  missingExtras.clear();
  extrasMissingAt = null;
};

export async function fetchPersonal(userId: string, songIds: string[]): Promise<Record<string, LivePackPersonal> | null> {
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
 * files, switch and songs, or a read of the setlist) waits or runs, and may
 * still write, joins it: the consent sheet and the prefetch ask together.
 * `reread` (a push said the setlist changed) never joins. A run that may no
 * longer write (newer songs came) reads the setlist again; its callers get
 * that. Removed meanwhile, or "Delete all": nothing.
 */
interface RefreshRun {
  key: string;
  ticket: Ticket;
  withFiles: boolean;
  /** Nobody asked by hand: it may leave files out for want of Wi-Fi. */
  byItself: boolean;
  /** It reads the setlist from the server (no songs given): when that read fails, it brings nothing new. */
  reads: boolean;
  done: Promise<LivePack | null>;
}
const refreshQueues = new Map<string, { pending: number; tail: Promise<unknown>; last: RefreshRun | null }>();
const READ_SETLIST = 'read';
/** refreshOnce: a newer request came, this run saved nothing. */
const LOST = Symbol('lost');
/** Files asked for by hand are never left to a run that waits for Wi-Fi. */
const filesFor = (args: { withFiles?: boolean; byItself?: boolean }, run: RefreshRun) => !args.withFiles || !!args.byItself || !run.byItself;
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
  /** Nobody asked for it by hand: with "Wi-Fi only" no file starts once the Wi-Fi goes. */
  byItself?: boolean;
  /** Nothing starts coming down while the band plays (askTonight). */
  quiet?: boolean;
  /** Set when asked (enqueueRefresh): the download yes on record then (see refreshOnce). */
  yesAtAsk?: boolean;
}): Promise<LivePack | null> {
  return enqueueRefresh(args);
}

type RefreshArgs = Parameters<typeof refreshPack>[0];

/** refreshPack; `given`: the ticket of the request it is part of (packOpenedEvent). */
function enqueueRefresh(asked: RefreshArgs, given?: Ticket, recovery = false): Promise<LivePack | null> {
  const id = String(asked.event.id ?? '');
  // The yes as it is when asked (round 7 #13): a request made with one stops when it goes, however
  // long it waits for its turn.
  const args: RefreshArgs = asked.yesAtAsk === undefined ? { ...asked, yesAtAsk: packAllowed(readChoice(asked.userId), id) } : asked;
  const qk = orderKey(args.userId, id);
  const key = refreshKey(args);
  let q = refreshQueues.get(qk);
  // A new queue uses my files until its last run ends (see FileAccess).
  if (!q) refreshQueues.set(qk, (q = { pending: 0, tail: takeFiles(args.userId), last: null }));
  const queue = q;
  const last = queue.last;
  if (!given && !args.reread && last && last.key === key && filesFor(args, last) && canWrite(last.ticket)) return last.done;
  // A completion at the same place doing the same: joined.
  if (recovery && given && last && last.key === key && filesFor(args, last) && last.ticket.seq === given.seq && canWrite(last.ticket)) return last.done;
  const ticket = given ?? ticketFor(args.userId, id);
  // Songs given: newer content, announced now (an older run still going saves nothing). A
  // completion announces nothing: it is no newer request.
  if (args.songs && !recovery) announce(ticket, { event: args.event, occurrenceDate: args.occurrenceDate, songs: args.songs, partial: args.partial });
  const run: RefreshRun = { key, ticket, withFiles: !!args.withFiles, byItself: !!args.byItself, reads: !args.songs, done: Promise.resolve(null) };
  queue.pending++;
  // Already too old when its turn comes: it doesn't run at all.
  const own = queue.tail
    .then(() => (canWrite(ticket) ? refreshOnce(args, ticket) : LOST))
    // Ended: nothing joins it any more (before its callers hear back).
    .finally(() => {
      if (queue.last === run) queue.last = null;
    });
  // The queue waits for each run itself (never for what a caller is handed below).
  queue.tail = own.catch(() => undefined);
  // Lost: the next run is queued here, before this one counts as ended (handlers run in order).
  run.done = own.then((r) => (r === LOST ? afterLost(args, ticket, run) : r));
  void own
    .catch(() => undefined)
    .then(() => {
      queue.pending--;
      if (queue.pending) return;
      if (refreshQueues.get(qk) === queue) refreshQueues.delete(qk);
      doneWithFiles(args.userId);
    });
  queue.last = run;
  return run.done;
}

/**
 * A run that may no longer write. "Delete all" or a removal: nothing. Newer
 * content: what this run was bringing (my notes and files, band notes) still
 * comes, on what the newest request brought (its event and songs; the
 * editor's rows or a server read: read from the server), at that request's
 * place in the order: it takes no newer place, so a request made after it
 * still wins. A newer refresh doing it all already is joined. My files only
 * while still allowed now (the person may have taken the yes back).
 */
function afterLost(args: RefreshArgs, ticket: Ticket, run?: RefreshRun): Promise<LivePack | null> | null {
  if (ticket.generation !== generationOf(args.userId)) return null;
  const o = orderOf(ticket.userId, ticket.eventId);
  if (o.removed && o.wrote > ticket.seq) return null;
  const withFiles = !!args.withFiles && isFlagOn('live_pack') && packAllowed(readChoice(args.userId), ticket.eventId);
  const l = o.latest;
  // The newest request already saved it ready, doing all this run was doing: that pack (#10).
  const w = winnerTicket(ticket);
  if (o.ready && o.ready.seq >= w.seq && (o.ready.files || !withFiles)) {
    return readPack(args.userId, String(l?.event.band_id ?? args.event.band_id ?? ''), ticket.eventId);
  }
  // A newer refresh doing it all is joined; not one reading the setlist when songs were given
  // (its read failing would bring nothing new: #11).
  const newer = refreshQueues.get(orderKey(args.userId, ticket.eventId))?.last;
  if (newer && newer !== run && canWrite(newer.ticket) && (newer.withFiles || !withFiles) && filesFor(args, newer) && !(newer.reads && l?.songs)) return newer.done;
  const next: RefreshArgs = { ...args, ...(l ? { event: l.event, occurrenceDate: l.occurrenceDate, partial: l.partial } : {}), songs: l?.songs, reread: false, withFiles: withFiles && !l?.partial };
  return enqueueRefresh(next, w, true);
}

/**
 * A file of mine that failed to download while online waits before the next
 * automatic try: 2 min, then 4, 8… up to an hour. Never given up for good. A
 * reconnect and every refresh (app open, resume, a push: runLivePackPrefetch)
 * try again at once.
 */
/** user:file:link → when it may be tried again (in memory: an app start is a refresh anyway). */
const fileRetryAt = new Map<string, number>();
const retryKey = (userId: string, f: LivePackFile) => `${userId}:${f.id}:${f.ref}`;
/** Try every failed file again at once. */
export const resetFileRetries = () => fileRetryAt.clear();
try {
  window.addEventListener('online', resetFileRetries);
} catch {
  /* no window */
}

async function refreshOnce(args: RefreshArgs, ticket: Ticket): Promise<LivePack | null | typeof LOST> {
  // The yes as it was when this was asked for: taken back meanwhile, nothing more comes down.
  const yesAtStart = args.yesAtAsk ?? packAllowed(readChoice(args.userId), String(args.event.id ?? ''));
  await filesSettled(args.userId);
  // Asked for by hand: what failed before is tried at once, also by a run this one waited behind.
  if (args.withFiles && !args.byItself) {
    resetFileRetries();
    resetScoreTries();
  }
  const event = occurrenceEvent(packEventFrom(args.event), args.occurrenceDate);
  if (!event.id || !event.band_id || !event.setlist_id || !event.event_date) return null;
  // Read surely (round 7 #4): a failed read taken for "no pack" would save over my notes and files.
  let prev: LivePack | null;
  try {
    prev = await readPackStrict(args.userId, event.band_id, event.id);
  } catch {
    return canWrite(ticket) ? null : LOST;
  }
  const key = packKey(args.userId, event.band_id, event.id);
  let songs = args.songs;
  const rowsAt = new Date().toISOString();
  if (!songs) {
    const { rows } = await fetchSetlistRows(event.setlist_id);
    if (!rows) return canWrite(ticket) ? prev : LOST;
    songs = withSetMarks(rows.map((r) => songFromRow(r, args.unknownTitle ?? 'Unknown Song')));
  }
  if (!songs.length) {
    // Only while it may still write: an empty answer read before newer songs were saved removes nothing.
    if (await dropPack(key, { userId: args.userId, eventId: event.id }, { ticket })) return null;
    return canWrite(ticket) ? null : LOST;
  }
  const list = songs;
  const songIds = songIdsOf(songs);
  const heldPersonal = prev?.setlistId === event.setlist_id ? prev.personal : heldOf(prev, list).personal;
  // New songs, or new words: kept first. The files can take minutes, and the signal can go meanwhile.
  if (!args.partial && (prev?.setlistId !== event.setlist_id || prev.version !== packVersion(list, heldPersonal))) {
    const brings: Announced = { event: args.event, occurrenceDate: args.occurrenceDate, partial: args.partial, songs: args.songs };
    await saveSongs({ userId: args.userId, event: args.event, occurrenceDate: args.occurrenceDate, songs: list, partial: true, underWay: true }, ticket, false, brings);
  }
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
  // Asked right before each transfer starts: still this run's turn, and the yes not taken back
  // meanwhile (a run asked for with a yes on record stops when it goes).
  const mayDownload = () => canWrite(ticket) && isFlagOn('live_pack') && !(args.byItself && waitsForWifi(args.userId)) && !(args.quiet && musicNow()) && (!yesAtStart || packAllowed(readChoice(args.userId), event.id));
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
      // A copy that couldn't be checked is kept too (the check before saving decides on ready).
      if (same && atItsPath && before?.local && (!packFilesAvailable() || (await packFileState(before.local)) !== 'gone')) f.local = before.local;
      // One 1.1.0 kept though it had broken off: it comes down again, and stays until the new one is here.
      const cut = filesWanted && mayDownload() && f.local && (await packFileCut(f)) ? f.local : null;
      if (cut) delete f.local;
      // Round 7's "given up" is gone: such a file is tried again.
      delete f.unavailable;
      const tries = same ? (before!.tries ?? 0) : 0;
      if (tries) f.tries = tries;
      const rk = retryKey(args.userId, f);
      // A newer request or "Delete all" meanwhile: nothing more comes down for this run.
      if (!f.local && filesWanted && mayDownload() && !((fileRetryAt.get(rk) ?? 0) > now)) {
        const access = accessOf(args.userId);
        let started = false;
        let calledOff = false;
        try {
          f.local =
            (await downloadPackFile(args.userId, f, () => {
              // Counted from the moment the transfer starts ("Delete all" waits for it).
              started = mayDownload();
              calledOff = !started;
              if (started) access.transfers++;
              return started;
            })) ?? undefined;
        } finally {
          if (started) {
            access.transfers--;
            wakeAll(access);
          }
        }
        if (f.local) {
          added.push(f);
          delete f.tries;
          fileRetryAt.delete(rk);
        } else if (counting && !calledOff) {
          // One called off right before its transfer (a newer request: round 7 #12) is no failed
          // try: it leaves no wait for the run that took over.
          f.tries = tries + 1;
          fileRetryAt.set(rk, Date.now() + retryWait(f.tries));
        }
      }
      if (!f.local && cut) {
        f.local = cut;
        fileMissing = true;
      }
      if (f.local) kept.add(f.id);
      // On a phone, a file of mine not here (no download yes yet, it failed,
      // or it waits for its next try) means not complete: never "Offline
      // ready" without it.
      else if (packFilesAvailable()) fileMissing = true;
    }
  }

  scoresAskedAt.set(askKey(args.userId, event.id), Date.now());
  // The digital scores (320): my part opens with no signal. Off for the band: nothing asked. On a
  // phone their files come down like mine, with the same yes; in a browser with the songs.
  if (!args.partial && event.band_id && canWrite(ticket)) {
    const stalls = lineStalls();
    const mayScores = () => mayDownload() && (filesWanted || !packFilesAvailable()) && lineStalls() === stalls;
    if (!(await keepScores(args.userId, event.band_id, songIds, mayScores).catch(() => false))) complete = false;
    // The scores on paper (336): the pages added to them, and in a browser their first file. Large ones with the yes only.
    if (!(await keepPages(args.userId, scoresOf(list), mayScores, !!args.withFiles).catch(() => false))) complete = false;
  }

  // A phrase is in the chart, kept with the song: in a browser, what draws it too.
  if (canWrite(ticket) && hasStaff(list.map((s) => s.chart)) && !(await keepEngraver())) complete = false;

  // A newer request or "Delete all" meanwhile: nothing more is fetched; what came down is left over.
  if (!canWrite(ticket)) {
    leaveFiles(args.userId, added);
    return LOST;
  }

  let bandNotes = prev?.bandNotes;
  // A rehearsal's band notes: fetched only when on, or to keep held ones current.
  if (event.event_type === 'rehearsal' && (!args.partial || prev?.bandNotes)) {
    const at = new Date().toISOString();
    const [occurrence, open] = await Promise.all([
      fetchOccurrenceNotes(event.id, event.event_date).catch(() => null),
      fetchOpenBandNotes(event.band_id).catch(() => null),
    ]);
    const ids = new Set(songIds);
    if (!occurrence || !open) complete = false;
    if (occurrence && open) {
      const fresh = { at, date: event.event_date, occurrence, open: open.filter((n) => !n.songId || ids.has(n.songId)) };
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

  // Saving: one at a time for this user (withUserLock), only while this run may still write.
  const pack = await withUserLock(args.userId, async (): Promise<LivePack | null | typeof LOST> => {
    if (!canWrite(ticket)) {
      // A newer request (or "Delete all"): nothing saved, and what this run downloaded stays for
      // the next run (same stored file, same path) or goes once nothing uses it.
      leaveFiles(args.userId, added);
      return LOST;
    }
    // Right before saving: one removed meanwhile is missing.
    if (!(await filesStillThere(personal, bandCharts))) fileMissing = true;
    if (await missesScores(args.userId, event.band_id, list)) complete = false;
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
      rowsAt,
      expiresAt: packExpiresAt(event),
      // Partial while switched off, when a part (my notes, band notes) didn't
      // load this time, and while one of my files isn't on the device.
      ...(args.partial || fileMissing || !complete ? { partial: true } : {}),
    };
    // What is stored now (maybe not what was read at the start): its files this pack doesn't keep
    // go, but only once it is saved. Not saved (storage full): the stored pack keeps all of its.
    const raw = await getOfflineItemStrict<LivePack>(key).catch(() => undefined);
    // Unreadable: not saved over (its files would be lost track of); a newer request: lost.
    if (raw === undefined || !(await writePack(next, () => canWrite(ticket)))) {
      leaveFiles(args.userId, added);
      return canWrite(ticket) ? null : LOST;
    }
    const stored = valid(raw) && raw.userId === args.userId ? raw : null;
    wrote(ticket, false, { event: args.event, occurrenceDate: args.occurrenceDate, partial: args.partial, songs: args.songs });
    const o = orderOf(ticket.userId, ticket.eventId);
    order.set(orderKey(ticket.userId, ticket.eventId), { ...o, ready: next.partial ? undefined : { seq: ticket.seq, files: !!args.withFiles } });
    const keep = new Set(packFileList(next).flatMap((f) => (f.local ? [f.local.path] : [])));
    leaveFiles(args.userId, [...packFileList(stored), ...prevFiles.values()].filter((f) => f.local && !keep.has(f.local.path)));
    return next;
  });
  if (pack === LOST) return LOST;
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
  // One ticket for this whole request (save, then completion): if a newer request comes
  // meanwhile, this one stops. A refresh still running loses to these songs and reads the
  // setlist again itself (afterLost): what it was bringing still comes.
  const ticket = ticketFor(userId, basics.id);
  // The download yes as it is now, with the ticket (round 8 #8): taken back while this open reads
  // and saves, its completion (or recovery) downloads nothing.
  const yesAtAsk = packAllowed(readChoice(userId), basics.id);
  // Announced before anything is read: a refresh still running stops before its next download.
  const request: Announced = { event, occurrenceDate, partial, songs: optimistic ? undefined : songs };
  announce(ticket, request);
  const prev = basics.band_id ? await readPack(userId, basics.band_id, basics.id) : null;
  const held = !!prev && prev.setlistId === basics.setlist_id && songsKey(prev.songs) === songsKey(songs);
  const saved = await saveSongs({ userId, event, occurrenceDate, songs, partial: partial || !held || !!optimistic, optimistic }, ticket, false, request);
  // My files: only with the yes given now, and not on mobile data with "Wi-Fi only": opening a gig
  // asks for its words, not for its files.
  const withFiles = livePackOn && args.allowFiles && !waitsForWifi(userId);
  const completion: RefreshArgs = { userId, event, occurrenceDate, songs: optimistic ? undefined : songs, withFiles, byItself: true, partial, yesAtAsk };
  if (!canWrite(ticket)) {
    // A newer request came meanwhile. A full refresh this open owed still happens, at that
    // request's place and on what it brought (afterLost), never at a newer one.
    if (args.fullDue || !held || optimistic) await afterLost(completion, ticket);
    return;
  }
  // Switched on and partial (songs not held yet, or left partial before): completed now, not at
  // the next full refresh in 5 minutes. A setlist edited while the pack was held (Mirage, 12-16)
  // left it partial for good: the member's row never counted as ready after the reminder.
  const due = args.fullDue || (livePackOn && !!saved?.partial);
  if (due) await enqueueRefresh(completion, ticket);
}

// ── ahead of time ─────────────────────────────────────────────────────────

const LEGACY_PREFIX = 'bw-setlist-songs:';

/** The old copies (localStorage, PR #93) move into packs once, then go. */
export async function migrateLegacySetlists(
  userId: string,
  events: LivePackCandidate[],
  eventRows: Map<string, Record<string, unknown>>,
  livePackOn: boolean = isFlagOn('live_pack'),
  /** The "Delete all" generation the caller started in: after one, nothing moves in (they just go). */
  generation: number = generationOf(userId),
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
    // Only into an empty place, surely read as empty in the user's lock, and never where anything
    // was asked for or removed this session (a download asked for meanwhile still saves over it).
    const ticket: Ticket = { userId, eventId: m.eventId, seq: 0, generation };
    if (await saveSongs({ userId, event: row, occurrenceDate: date, songs: m.songs, partial: !livePackOn }, ticket, true)) continue;
    // Not moved in. The old copy may go only when that is settled: a pack is held, the person
    // removed it, or "Delete all" ran. Otherwise (a save that failed, a store that can't be read)
    // it stays for the next try.
    if (generation !== generationOf(userId) || orderOf(userId, m.eventId).removed) continue;
    // Only a current pack of this very setlist replaces the old copy (not an expired one, nor
    // another setlist's).
    const held = await getOfflineItemStrict<LivePack>(packKey(userId, m.bandId, m.eventId)).catch(() => undefined);
    if (!valid(held) || held.userId !== userId || isPackExpired(held) || held.setlistId !== m.setlistId) refused = true;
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
    // Signed out meanwhile (or another account in): the server would refuse, and nothing of theirs is asked.
    if (isDemoMode || sessionOver(userId)) return removed;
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
  /** "Wi-Fi only", and the Wi-Fi is back: a run already going may have left things out, another follows it. */
  wifiBack?: boolean;
}): Promise<number> {
  // "Delete all" after this was asked (while another run goes): it brings nothing back.
  return prefetchQueued(args, generationOf(args.userId));
}

function prefetchQueued(args: Parameters<typeof runLivePackPrefetch>[0], generation: number): Promise<number> {
  if (running) return running.then(() => ((args.force?.length || args.wifiBack) && generation === generationOf(args.userId) ? prefetchQueued(args, generation) : 0));
  running = prefetchOnce(args, generation).finally(() => {
    running = null;
  });
  return running;
}

async function prefetchOnce({
  userId,
  bandIds,
  events,
  online,
  unknownTitle,
  now = new Date(),
  force = [],
  downloads = true,
  keepGoing = () => true,
  ahead = true,
}: Parameters<typeof runLivePackPrefetch>[0], generation: number): Promise<number> {
  const rows = new Map(events.map((e) => [e.eventId, e.row]));
  // "Delete all" meanwhile ends this run: it brings back nothing.
  if (generation !== generationOf(userId)) return 0;
  const go = () => generation === generationOf(userId) && keepGoing();
  // The rows this run holds are as they were when it started: an event asked for (opened, saved,
  // removed) since then is that request's, never refreshed here from an older row (round 8 #1).
  const startedAt = seqs;
  /**
   * The event row to refresh `e` from: its own when nothing was asked for since this run started;
   * null to skip it (that request does its own refresh). A setlist a push said changed is still
   * read again, on the newest request's event, when that request kept the same setlist (round 8
   * #9: an open answered with older songs never cancels the reread).
   */
  const rowFor = (e: { eventId: string; row: Record<string, unknown> }): { row: Record<string, unknown>; date?: string } | null => {
    const o = orderOf(userId, e.eventId);
    if (Math.max(o.wrote, o.announced) <= startedAt) return { row: e.row };
    const l = o.latest;
    if (!force.includes(e.eventId) || o.removed || !l || String(l.event.setlist_id ?? '') !== String(e.row.setlist_id ?? '')) return null;
    return { row: l.event, date: l.occurrenceDate };
  };
  // Every refresh tries my failed files again at once (see fileRetryAt).
  resetFileRetries();
  resetSlowScores();
  await tidyFolder(userId);
  await migrateLegacySetlists(userId, events, rows, isFlagOn('live_pack'), generation);
  if (bandIds) await sweepPacks(userId, now);
  const choice = readChoice(userId);
  // What this run would download, asked about in the same sweep.
  const wanted =
    ahead && downloads && online && anyPackAllowed(choice) && !waitsForWifi(userId)
      ? prefetchCandidates(events, now).filter((e) => packAllowed(choice, e.eventId))
      : [];
  // Privacy, switch on or off: a cancelled or deleted event, one I declined
  // or whose lineup I left loses its pack now, and is not downloaded again
  // while it stays so. The same answer gives each held event's date on the
  // server now: a gig that moved is refreshed on its new date, switch on or
  // off. No answer (offline, an error): the date held, or the app's list.
  const serverDates = new Map<string, string>();
  const removed = online ? await sweepGonePacks(userId, serverDates, wanted) : [];
  if (sessionOver(userId)) return 0;
  const skip = new Set([...removed, ...goneFor(userId).keys()]);
  if (!downloads || !go()) {
    // Switched off: the packs already on this device are still brought up to
    // date (tidy, partial, no files: a note deleted elsewhere goes), on app
    // open / resume when not fresh (the server sends no silent refresh while
    // off). It never creates one. "Wi-Fi only" holds here too.
    let tidied = 0;
    if (online && !waitsForWifi(userId)) {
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
        if (generation !== generationOf(userId) || waitsForWifi(userId)) break;
        const r = rowFor(e);
        if (!r) continue;
        await refreshPack({
          userId,
          event: r.row,
          occurrenceDate: r.date ?? serverDates.get(e.eventId) ?? prev.event.event_date,
          withFiles: false,
          byItself: true,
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
    if (!go()) break;
    const prev = await readPack(userId, e.bandId, e.eventId);
    const date = serverDates.get(e.eventId) ?? e.date;
    const fresh = prev && !prev.partial && prev.event.event_date === date && now.getTime() - new Date(prev.savedAt).getTime() < FRESH_MS;
    if (fresh && !force.includes(e.eventId) && (await scoresAreCurrent(prev))) continue;
    if (!go() || waitsForWifi(userId)) break;
    // The yes asked again right before (taken back while the lineup was asked about: #13).
    const r = rowFor(e);
    if (!packAllowed(readChoice(userId), e.eventId) || !r) continue;
    const pack = await refreshPack({ userId, event: r.row, occurrenceDate: r.date ?? date, withFiles: true, byItself: true, unknownTitle, reread: force.includes(e.eventId) });
    if (pack) done++;
  }
  return done;
}

// ── the night itself ──────────────────────────────────────────────────────

const NIGHT_EVERY_MS = 10 * 60 * 1000;
let askingTonight = false;

/**
 * The app open in front all evening: a score added or corrected after "ready" sends no push, so the gig or rehearsal
 * kept here that starts within 6 hours, or is on, has its scores asked about every 10 minutes (scoresAreCurrent: two
 * small reads). One at a time, and never while the band plays. No answer: nothing changes, "ready" least of all.
 * Something new: the gig is said not to be ready, and comes down with the rules an open has.
 * Called often (useLivePackPrefetch): it is over at once when nothing is due.
 */
export async function askTonight(args: { userId: string; events: readonly PrefetchEvent[]; unknownTitle?: string; now?: Date }): Promise<void> {
  const { userId, events, unknownTitle, now = new Date() } = args;
  if (askingTonight || running || isDemoMode || !getIsNetworkOnline() || musicNow()) return;
  const due = events.filter((e) => {
    const { event_date, start_time, end_time } = packEventFrom(e.row);
    const asked = scoresAskedAt.get(askKey(userId, e.eventId)) ?? 0;
    return now.getTime() - asked >= NIGHT_EVERY_MS && packAutoFor(e) && isTonight({ event_date: e.date || event_date, start_time, end_time }, now);
  });
  if (!due.length) return;
  askingTonight = true;
  try {
    for (const e of due) {
      const pack = await readPack(userId, e.bandId, e.eventId);
      // Not kept here: looked at again in 10 minutes, or as soon as it is (refreshOnce).
      if (!pack) {
        scoresAskedAt.set(askKey(userId, e.eventId), now.getTime());
        continue;
      }
      await askAbout(userId, e, pack, unknownTitle);
      return;
    }
  } finally {
    askingTonight = false;
  }
}

async function askAbout(userId: string, e: PrefetchEvent, pack: LivePack, unknownTitle?: string): Promise<void> {
  const yes = () => packAllowed(readChoice(userId), e.eventId);
  // As an open: a phone asks for the yes first, a browser keeps what isn't large (keepPages).
  const may = () => (yes() || !packFilesAvailable()) && !waitsForWifi(userId);
  const current = await scoresAreCurrent(pack, () => may() && !musicNow());
  if (current === null || (current && !pack.partial)) return;
  if (!pack.partial) changed(e.eventId);
  // Not ready before either, and it waits for a yes or for Wi-Fi: asking again brings nothing.
  else if (!may()) return;
  const next = await refreshPack({ userId, event: e.row, occurrenceDate: e.date || pack.event.event_date, withFiles: yes() && !waitsForWifi(userId), byItself: true, quiet: true, unknownTitle }).catch(() => null);
  // The band started meanwhile: the rest comes at the next pause, not in 10 minutes.
  if (next?.partial && musicNow()) scoresAskedAt.delete(askKey(userId, e.eventId));
}
