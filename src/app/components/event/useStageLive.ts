import { useOptionalAuth } from '@/lib/AuthContext';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { saveStageOrder } from '@/lib/services/songs';
import { lockGate } from '@/lib/liveLock';
import { keepOrderOffline, liveOutboxApi } from '@/lib/services/liveOutboxApi';
import { seenRows, waitingLiveOrder, withWaitingOrder } from '@/lib/offline/liveOrderKept';
import { deviceAccount } from '@/lib/deviceAccount';
import { SETLIST_ORDER_SAVED } from '@/lib/setlistOrderSaved';
import { dropLiveOrder, flushLiveOutbox, isSetlistConflict, keepRefused, LIVE_REFUSED_EVENT, queueLiveOp, readRefusedLiveOps, seenOf, type LiveOp, type OrderSeen } from '@/lib/liveOutbox';
import { showAppToast } from '@/lib/appToast';
import { t } from '@/lib/i18n';
import { sessionUserId } from '@/lib/sessionUser';
import { notifySetlistSaved } from '@/lib/services/setlistNotify';
import { diffSetlist } from '@/lib/setlistChanges';
import { useStageBle } from './useStageBle';
import {
  applyOrder,
  indexOf,
  isNewer,
  keepPlaces,
  moveItem,
  nextSeq,
  parseStageState,
  reorderRows,
  sameOrder,
  seqPlausible,
  SEQ_AHEAD_MAX,
  SEQ_AHEAD_MEASURED,
  stageClockTopic,
  stageTopic,
  marksBySlot,
  stepOver,
  usableOffset,
  type RemovedSong,
  type StageLiveState,
} from '@/lib/stageLive';
import {
  bestSample,
  CLICK_EVENT,
  clockSample,
  MAX_CLOCK_RTT_MS,
  nowMs,
  parseClickState,
  clickWire,
  pickClock,
  PING_EVENT,
  PONG_EVENT,
  CLOCK_PONG_EVENT,
  START_LEAD_MS,
  type ClickState,
  type ClockSample,
  type PeerClock,
} from '@/lib/stageClick';
import { REGIA_EVENT } from '@/lib/stageRegia';
import { RESUME_MS, findPlace, readPlace, writePlace, type ResumeRef, type StagePlace } from '@/lib/stageResume';
import { bleInReach, bleLinked as linkedOverBle } from '@/lib/stageBleNotice';
import { inPlace, parsePlayheadState, PLAYHEAD_EVENT, stopPlayhead, type PlayheadState } from '@/lib/playhead';
import type { LiveEvent, LiveEvents } from '@/lib/stageBleSync';
import { STAGE_KEY_EVENT } from '@/lib/stageBleNative';
import { useFlag } from '@/lib/appFlags';
import { useAppOffline } from '@/lib/offline/useAppOffline';
import { FOLLOWING, PEEK_MS, expirePeek, followAgain, hold, isFollowing, isHeld, peek, stayHere as stayHereState, touchPeek as touchPeekState, type FollowPeek } from '@/lib/followPeek';

/** The broadcast 191's bw_stage_new_band_key sends on the stage topic. */
const STAGE_KEY_BROADCAST = 'stage-key';
/** An admin changed who counts in: a hint only, each phone reads it itself. Older apps ignore it. */
const COUNTS_IN_EVENT = 'counts-in';
import { COUNTIN_EVENT, COUNTIN_LEAD_MS, countInBleWire, countInWindow, parseCountInBle, parseCountInState, stopCountIn, type CountInState } from '@/lib/countIn';

/** Round trips measured when a click starts; the fastest sets the offset. */
const PINGS = 6;
const PING_GAP_MS = 200;
/** A round of pings with no answer is tried again after this (doubling, up to the max), plus up to PING_JITTER_MS. */
/** A ping is matched to its answer for this long (a slow network), then forgotten. */
const PING_FORGET_MS = 5_000;
const PING_RETRY_MS = 1_500;
const PING_RETRY_MAX_MS = 15_000;
const PING_JITTER_MS = 500;
/** After this many rounds with no answer (a leader on an older app never answers), one round a minute. */
const PING_FAST_ROUNDS = 5;
const PING_SLOW_MS = 60_000;
/** A fresh burst (count-in): quicker, it must land inside the 1.5 s lead. */
const FRESH_PING_GAP_MS = 110;
/** Measure again after this long (clocks drift slowly). */
const RESYNC_MS = 60_000;
/**
 * No internet, and the leader's phone out of Bluetooth reach this long: its
 * click and playhead stop showing (it closed Stage, or left). A shorter
 * dropout keeps the beat going on the shared clock.
 */
export const BLE_LEADER_GONE_MS = 10_000;
/** The longest a count can wait for the start of its recording (bar 1 is within the first ten minutes). */
const AHEAD_MAX_MS = 10 * 60_000;
/** The leader answers at most this many pings per phone per window (a burst is 6). */
const PONGS_PER_WINDOW = 12;
/** And in all, whatever names the pings carry (any member may write the clock topic). */
const ALL_PONGS_PER_WINDOW = 40;
const PONG_WINDOW_MS = 2_000;

/** A setlist song as Stage mode gets it (setlist_songs row id, song id, set). */
export interface LiveSongRef {
  id?: string;
  songId?: string;
  setNumber?: number;
  setName?: string;
  spare?: boolean;
  /** The song the setlist was on when a spare was opened (366). */
  back?: boolean;
  title?: string;
  artist?: string;
  key?: string;
}

/** Channel event carrying the rehearsal session (useRehearsalSession). */
export const SESSION_EVENT = 'session';
/**
 * The leader's "still leading" beat on the live channel (only admins can
 * send there, migration 085), every LEAD_BEAT_MS once it has led. A Bluetooth
 * state (anyone with the band key can make one) is held back only while a
 * state or a beat came in the last LIVE_LEAD_FRESH_MS. Presence can't do
 * this: anyone on the channel can say "lead" in it.
 */
export const LEAD_BEAT_EVENT = 'lead-beat';
export const LEAD_BEAT_MS = 4_000;
/** An admin who opened Live this long ago and hears another leader's state is not "taken over" (C-3). */
export const JOIN_SETTLE_MS = 5_000;
export const LIVE_LEAD_FRESH_MS = 10_000;
/**
 * Live reopened at the song where it was (stageResume.ts): the leader's place,
 * told to who opens Live after it, online only. Not a 'state': a phone that has
 * a song keeps it, and released apps (up to 1.0.36) don't know the event. Its
 * seq is the one the place had.
 */
export const RESUME_EVENT = 'resume';
/** A leader already there answers a join well before this; then this phone's place counts. */
export const RESUME_SETTLE_MS = 2_000;

/**
 * A rehearsal session riding on the live channel: what to do with one that
 * arrives, and (leader) the newest one to send to late arrivals.
 */
export interface StageSessionBridge {
  receive?: (payload: unknown) => void;
  latest?: () => unknown;
}

/**
 * The Regia (useStageRegia) riding on the live channel: states that arrive,
 * the newest one of ours for late arrivals, and who left the channel.
 */
export interface StageRegiaBridge {
  receive?: (payload: unknown) => void;
  latest?: () => unknown;
  left?: (clientId: string) => void;
}

interface Options<T extends LiveSongRef> {
  /** Gig id; band gigs only (the channel checks band membership). */
  eventId?: string;
  /** Rehearsal session (Live mode timer) carried on the same channel. */
  session?: { current: StageSessionBridge };
  /** The Regia (stage manager device), carried on the same channel. */
  regia?: { current: StageRegiaBridge };
  setlistId?: string;
  /** Saved setlist, in saved order. */
  songs: T[];
  /** Stage mode is open: the channel only exists while it is. */
  open: boolean;
  /**
   * Leads: their moves reach everyone. A band admin, or the member an admin
   * named this event's stage manager (219, lib/stageManager.ts).
   */
  isLeader: boolean;
  /**
   * May save to the setlist (reorder it, add a song on stage): the band's
   * admins only (074). Defaults to `isLeader`; false for a stage manager who
   * is a member, who leads without changing what is stored.
   */
  canEdit?: boolean;
  /**
   * Live v2 (band flag `live_v2`, docs/flags.md): a member stepping on their
   * own peeks (followPeek.ts) and comes back to the live song by itself.
   * Off: the step stops following until Follow is tapped (as before).
   */
  v2?: boolean;
  /** Live v2: how long a peek lasts after the last touch (default 8 s). */
  peekMs?: number;
  /** Reads a song by its id, for the row of one the band still plays though it was removed before this phone came. */
  readRemoved?: (row: { id: string } & RemovedSong) => Promise<T | null>;
  /** `songs` is empty because it couldn't be read: nothing was removed. */
  unread?: boolean;
  /** Open on the song where this event's Live was tonight on this device (personal gigs too). */
  resume?: ResumeRef;
}

/** Where a state came from: 'bluetooth' is a band-key state (any member could make one), 'signed' carries the admins' signature. */
type StateSource = 'realtime' | 'bluetooth' | 'signed';

/** `waiting`: no signal, the order is kept on this phone and saved when back online. */
export type StageSaveState = 'idle' | 'saving' | 'saved' | 'error' | 'waiting';
/** A setlist_songs row as stored (row id, song, set). */
type StoredRow = { id: string; songId: string; setNumber: number };

/** Window event after Stage mode saved a new song order: detail `{ setlistId }`. */
export { SETLIST_ORDER_SAVED };

/** The leader's struck-off songs for a gig, kept on the device (survives a restart mid-gig). */
const skippedKey = (eventId: string) => `bw-stage-skipped:${eventId}`;
const readSkipped = (eventId: string | undefined): string[] => {
  if (!eventId) return [];
  try {
    const v = JSON.parse(localStorage.getItem(skippedKey(eventId)) || '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
const writeSkipped = (eventId: string | undefined, ids: string[]) => {
  if (!eventId) return;
  try {
    if (ids.length) localStorage.setItem(skippedKey(eventId), JSON.stringify(ids));
    else localStorage.removeItem(skippedKey(eventId));
  } catch {
    /* storage blocked: tonight only */
  }
};

/** Wait after the last move before saving the order (several taps, one save). */
const SAVE_DELAY_MS = 700;
/** With no signal, a leader near is heard over Bluetooth: longer, before an order kept here is sent as the band's. */
const BLE_SETTLE_MS = 6_000;
/** A song put back takes its old place in the saved setlist too: later, so whoever put it back can still move it. */
const PUT_BACK_SAVE_MS = 20_000;
/** The songs both have, in the same order: nobody has moved one since. */
const stillOn = (on: string[], now: string[]) => sameOrder(now.filter((id) => on.includes(id)), on.filter((id) => now.includes(id)));

/**
 * Live Stage mode for everyone in the band ("follow the leader").
 *
 * - The admin moves to another song or reorders the setlist; their app sends
 *   the state on the gig's private channel (migration 085) and saves the new
 *   order in setlist_songs, so it also reaches apps that open later.
 * - Everyone else follows the newest state while "follow" is on. A member who
 *   steps through the songs on their own stops following until they turn it
 *   back on.
 * - Someone opening Stage mode joins the channel's presence; the leader's app
 *   then sends its state again so late arrivals catch up.
 */
/** The highest seq this phone sent per gig (kept across closing Stage): its next ones never go below it (Claude on #280). */
const ownSeqs = new Map<string, number>();
/**
 * A state this phone sends is always newer than the one it holds. Who built it may have read a state
 * from before the last send: the stage manager's full screen changes song (a Stop) and plays in the
 * same tick, and two states with the same seq are one to the band, the second is dropped.
 */
const newerThan = <S extends { seq: number }>(next: S, held: { seq: number } | null): S => (held && next.seq <= held.seq ? { ...next, seq: nextSeq(held.seq) } : next);
/**
 * The last state, unless its seq is far ahead of now (a clock that ran fast,
 * since fixed): then it counts as none, so the next state (ours, or that
 * leader's) applies at once instead of waiting for the clock to catch up
 * (Claude on #280).
 */
const recent = (s: StageLiveState | null): StageLiveState | null => (s && seqPlausible(s.seq) ? s : null);

export function useStageLive<T extends LiveSongRef>({ eventId, setlistId, songs, open, isLeader, canEdit: canEditOpt, session, regia, v2 = false, peekMs = PEEK_MS, resume, readRemoved, unread = false }: Options<T>) {
  /**
   * One leader at a time (audit 12-15 C-3, owner's decision): an admin who
   * opens Live while another one leads follows like a member ("standby")
   * until they tap Take the lead; the leader whose lead is taken goes to
   * standby and is told. `isLeader` is "may lead" (an admin, the stage
   * manager); `leads` is "leads now".
   */
  const [standby, setStandbyState] = useState(false);
  const standbyRef = useRef(false);
  const setStandby = useCallback((on: boolean) => {
    standbyRef.current = on;
    setStandbyState(on);
  }, []);
  const leads = isLeader && !standby;
  /** "Leads now", for handlers set up once (presence): an admin on standby may lead but doesn't. */
  const leadsRef = useRef(leads);
  leadsRef.current = leads;
  /** Says this phone's presence again (who leads now), while it is on the channel. */
  const retrackRef = useRef<(() => void) | null>(null);
  const canEdit = leads && (canEditOpt ?? true);
  /** First names on the channel by client id (presence and the leader's beat, C-4). */
  const [names, setNames] = useState<Readonly<Record<string, string>>>({});
  const rememberName = useCallback((id: unknown, name: unknown) => {
    if (typeof id !== 'string' || typeof name !== 'string') return;
    const first = name.trim().split(/\s+/)[0]?.slice(0, 40);
    if (!first) return;
    setNames((m) => (m[id] === first ? m : { ...m, [id]: first }));
  }, []);
  /** The client id of the leader followed (C-4: "Following Maya"). */
  const [leaderId, setLeaderId] = useState<string | null>(null);
  const [countsInSaid, setCountsInSaid] = useState(0);
  const tellCountsIn = useCallback(() => void channelRef.current?.send({ type: 'broadcast', event: COUNTS_IN_EVENT, payload: {} }), []);
  /** This phone's lead was taken by another admin: who and when (the old leader is told). */
  const [leadTaken, setLeadTaken] = useState<{ by: string; at: number } | null>(null);
  const auth = useOptionalAuth();
  const myName = auth?.profile?.full_name?.trim().split(/\s+/)[0] ?? null;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const regiaRef = useRef(regia);
  regiaRef.current = regia;
  // A new leader id for every Stage opening (Codex on #280): a phone that reopens
  // with its clock fixed is a new leader for members, not an old one gone back.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const clientId = useMemo(() => Math.random().toString(36).slice(2, 10), [eventId, open]);
  /**
   * Every id this phone has had in this Stage. Closing Stage makes the next
   * one in the same render, before the goodbyes are said, while what this
   * phone started (its click, playhead, count-in) still carries the last.
   */
  const ownIdsRef = useRef(new Set<string>());
  ownIdsRef.current.add(clientId);
  const [order, setOrder] = useState<string[] | null>(null);
  const [songId, setSongId] = useState<string | null>(null);
  const [fallbackIndex, setFallbackIndex] = useState(0);
  /** Following / peeking / on your own (followPeek.ts), v1 and v2 alike. */
  const [peekState, setPeekStateRaw] = useState<FollowPeek>(FOLLOWING);
  const peekRef = useRef(peekState);
  const setPeekState = useCallback((s: FollowPeek) => {
    peekRef.current = s;
    followingRef.current = isFollowing(s);
    setPeekStateRaw(s);
  }, []);
  const following = isFollowing(peekState);
  const namesRef = useRef(names);
  namesRef.current = names;
  const myNameRef = useRef(myName);
  myNameRef.current = myName;
  /** When Live opened on this phone (Date.now ms). */
  const openedAtRef = useRef(Date.now());
  const [leaderSeen, setLeaderSeen] = useState(false);
  /** Leaders' phones in Stage mode on the Realtime channel (presence). */
  const [rtLeaders, setRtLeaders] = useState<ReadonlySet<string>>(() => new Set());
  const [connected, setConnected] = useState(false);
  const [saveState, setSaveState] = useState<StageSaveState>('idle');
  // Struck off for tonight: the leader's choice, shown to the whole band.
  const [skipped, setSkippedState] = useState<string[]>(() => (isLeader ? readSkipped(eventId) : []));
  const skippedRef = useRef(skipped);
  const setSkipped = useCallback((ids: string[]) => {
    skippedRef.current = ids;
    setSkippedState(ids);
  }, []);

  const channelRef = useRef<RealtimeChannel | null>(null);
  /** The clock topic: members' pings (the stage topic only takes the admins' broadcasts). */
  const clockRef = useRef<RealtimeChannel | null>(null);
  /** Newest state applied or sent (Lamport clock + what it said). */
  const lastRef = useRef<StageLiveState | null>(null);
  /** Newest state from the live channel (only admins can send there). */
  const trustedRef = useRef<StageLiveState | null>(null);
  /** lastRef came over Bluetooth. */
  const lastFromBluetoothRef = useRef(false);
  /** When each leader last sent a state or a beat on the live channel (by its id). */
  const liveLeadRef = useRef(new Map<string, number>());
  /** The newest Bluetooth state held back while a leader leads online: it applies once they go quiet. */
  const heldBleRef = useRef<StageLiveState | null>(null);
  /**
   * Another admin's newest live state refused while the followed leader led
   * online (an older seq), with when that admin was last heard: applied when
   * the leader goes quiet, if that admin still leads (Codex on #280).
   */
  const refusedRef = useRef(new Map<string, { state: StageLiveState; at: number }>());
  const quietTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Newest leader state received, kept while not following. */
  const remoteRef = useRef<StageLiveState | null>(null);
  /** This app has led (sent) at least once: only then it answers late joiners. */
  const ledRef = useRef(false);
  /** The place Live opened on (this device's, or the leader's own): its song and how old it is. */
  const placeRef = useRef<{ songId: string; seq: number } | null>(null);
  /** The leader's newest song, in a render (remoteRef's). */
  const [bandSong, setBandSong] = useState<string | null>(null);
  /** …and who said it. In a render too: the same leader back has a new id and the same song. */
  const [bandSongFrom, setBandSongFrom] = useState<string | null>(null);
  /** The place as it was kept, in case its song leaves the setlist after Live opened on it. */
  const keptRef = useRef<StagePlace | null>(null);
  /** The device's place was looked for in this opening. */
  const placeRead = useRef(false);
  /** Leaders on the channel before this phone: while one is there, this phone's place isn't the band's. */
  const aheadRef = useRef(new Set<string>());
  /** The song Live opened on, until the first move or Play ("Back at …"). */
  const [resumedId, setResumedId] = useState<string | null>(null);
  const followingRef = useRef(following);
  followingRef.current = following;
  /** A leader is on the channel or linked over Bluetooth (set where it is worked out, below). */
  const leaderHereRef = useRef(false);
  /** This phone knows it has no signal, and doesn't follow over Bluetooth: nothing to come back to. */
  const cutRef = useRef(false);
  /** …and says it is on another song than this phone's own place (set where it is worked out, below). */
  const leaderElsewhereRef = useRef(false);
  /** The playhead held came over the live channel (only admins send there), not over Bluetooth. */
  const playheadOnlineRef = useRef(false);
  /** The song shown when a peek began: where "Follow" goes back to when no leader said where it is. */
  const peekFromRef = useRef<string | null | undefined>(undefined);
  peekRef.current = peekState;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Order waiting for its save (several moves, one save); flushed on close. */
  const pendingOrder = useRef<string[] | null>(null);
  /**
   * The setlist as stored after a song added on stage (`rows`), and that
   * song's row (`added`), while the reload with it is on the way: orders
   * are made and saved against these rows until `songs` has the new row.
   */
  const addedBase = useRef<{ rows: StoredRow[]; added: Set<string> } | null>(null);
  /** Songs being added on stage (useStageRegia): order saves wait meanwhile. */
  const addsInFlight = useRef(0);
  const saveCtx = useRef({ songs, setlistId, eventId });
  saveCtx.current = { songs, setlistId, eventId };

  // Visual metronome (stageClick.ts): the newest click state, and the leader's clock offset.
  const [click, setClick] = useState<ClickState | null>(null);
  const clickRef = useRef<ClickState | null>(null);
  /** The click leader's clock measured over Realtime (Bluetooth has its own, in useStageBle). */
  const [rtClock, setRtClockState] = useState<PeerClock | null>(null);
  /** The same clock, set at once (states arriving before the next render are judged with it). */
  const rtClockRef = useRef<PeerClock | null>(null);
  const setRtClock = useCallback((c: PeerClock | null) => {
    rtClockRef.current = c;
    setRtClockState(c);
  }, []);
  /** The measure of one peer's clock: its samples, and the t0 of each ping still unanswered. */
  const samplesRef = useRef<{ peer: string; at: number; samples: ClockSample[]; sent: number[] }>({ peer: '', at: 0, samples: [], sent: [] });
  const pingTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Follow the tempo (playhead.ts): the newest playhead state, ours or the leader's.
  const [playhead, setPlayheadState] = useState<PlayheadState | null>(null);
  const playheadRef = useRef<PlayheadState | null>(null);
  /** The clock topic joined: sent to only then (supabase-js would post a ping over HTTP otherwise). */
  const clockJoined = useRef(false);
  /** The stage topic joined: the same for what this phone sends there unasked (pings). */
  const stageJoined = useRef(false);
  // Count-in (countIn.ts): the newest one, ours or the leader's.
  const [countIn, setCountInState] = useState<CountInState | null>(null);
  const countInRef = useRef<CountInState | null>(null);
  /**
   * The count-in showing came over Bluetooth only (no copy of it on the
   * channel): it is shown on its leader's measured clock, never on this
   * phone's own (offline the two can be seconds apart).
   */
  const countInBleRef = useRef(false);
  /**
   * A leader's count-in read over Bluetooth that can't be shown yet: its
   * clock isn't measured, or that leader is on another song here (its move
   * still on the way). Tried again when the clock or a state of the leader's
   * arrives; by then it shows the beats that are left, or nothing.
   */
  const heldCountInRef = useRef<CountInState | null>(null);
  /** The newest count-in start read from the checked Bluetooth link (its leader id and seq). */
  const bleCountRef = useRef<{ from: string; seq: number } | null>(null);
  const retryHeldCountInRef = useRef<() => void>(() => {});
  // The kill switches (app_flags, docs/flags.md). Off: nothing of the feature is sent, taken
  // or kept, on the channel or over Bluetooth; switched off while it runs, see the effects below.
  const countInOn = useFlag('count_in');
  const countInOnRef = useRef(countInOn);
  countInOnRef.current = countInOn;
  const followTempoOn = useFlag('follow_tempo');
  const followTempoOnRef = useRef(followTempoOn);
  followTempoOnRef.current = followTempoOn;

  const live = !!eventId && open;
  useEffect(() => {
    if (live) openedAtRef.current = Date.now();
  }, [live]);
  /** The order made here for songs put back (adding puts them last): it, each one's row and old set, and the saved setlist it was made on. */
  const placedRef = useRef<{ ids: string[]; sets: ReadonlyMap<string, number | undefined>; on: string[] } | null>(null);
  /** The live order as drawn, for the save that comes later. */
  const orderRef = useRef(order);
  orderRef.current = order;
  /** That place is nobody's business any more (the setlist has it, or another order won): its save goes too. */
  const dropPlace = useCallback(() => {
    const placed = placedRef.current;
    placedRef.current = null;
    if (!placed || pendingOrder.current !== placed.ids) return;
    clearTimeout(saveTimer.current);
    pendingOrder.current = null;
  }, []);
  const inSetlist = useMemo(() => {
    const list = applyOrder(songs, order);
    const back = placedRef.current;
    // In its old place, and in its old set too; also once another song is moved by hand, until that is saved.
    const holds = !!back && !!order && (back.ids === order || stillOn(back.on, songs.map((s) => s.id ?? '')));
    return holds ? list.map((s) => (s.id && back.sets.has(s.id) && s.setNumber !== back.sets.get(s.id) ? { ...s, setNumber: back.sets.get(s.id) } : s)) : list;
  }, [songs, order]);
  /**
   * The song on screen is removed from the setlist by someone: it stays, in its old place, on every
   * phone, until the leader moves on (nothing that comes or goes moves what is being read). Then it is
   * gone. `seenRef`: the rows this phone has seen since Live opened, the removed ones still in their
   * place, and the one on screen. Written after each render, below.
   */
  const seenRef = useRef<{ rows: T[]; shown: string | null; since: number }>({ rows: [], shown: null, since: 0 });
  /** The band's song, removed before this phone had the setlist: its row as the leader told it, then as read. */
  const [guest, setGuest] = useState<T | null>(null);
  const readRemovedRef = useRef(readRemoved);
  readRemovedRef.current = readRemoved;
  const takeGuest = useCallback((state: StageLiveState) => {
    const id = state.songId;
    if (!id || !state.removed || seenRef.current.rows.some((s) => s.id === id)) return;
    const row = { id, ...state.removed };
    setGuest((g) => (g?.id === id ? g : (row as unknown as T)));
    void readRemovedRef.current?.(row).then((full) => full && setGuest((g) => (g?.id === id ? { ...full, id } : g)), () => undefined);
  }, []);
  /**
   * Removed, then put back while the band is on it: a new row of the setlist, the same song. Everyone moves onto it
   * and nothing changes on the screen; what plays or counts goes on. `putBack`: the last one, for the stage manager's
   * file; `rowsRef`: each old row's new one, and what the leader said of a row this phone's setlist hasn't got yet.
   */
  const [putBack, setPutBack] = useState<{ from: string; to: string } | null>(null);
  const rowsRef = useRef({ now: new Map<string, string>(), first: new Map<string, string>(), coming: null as { row: string; was: string } | null });
  /** The row a song has on this phone now, whichever of its rows is named. */
  const rowHere = useCallback((id: string | null): string | null => {
    const { now, coming } = rowsRef.current;
    let at = id;
    while (at && now.has(at)) at = now.get(at)!;
    return coming && at === coming.row && !saveCtx.current.songs.some((s) => s.id === at) ? coming.was : at;
  }, []);
  /** The first row the song had in this Live: the same through a removal and a return (what a screen keeps its place by). */
  const rowKey = useCallback((id: string | undefined) => (id && rowsRef.current.first.get(id)) || id, []);
  const onRow = useCallback(<S extends { songId?: string | null }>(s: S): S => {
    const id = rowHere(s.songId ?? null);
    return id === (s.songId ?? null) ? s : { ...s, songId: id };
  }, [rowHere]);
  /** The new row of a song whose row has left the setlist: one that wasn't there before (an encore of it is another place in the set). */
  const newRow = (id: string | null): string | null => {
    if (!id || !open || inSetlist.some((s) => s.id === id)) return null;
    const { coming } = rowsRef.current;
    if (coming?.was === id && inSetlist.some((s) => s.id === coming.row)) return coming.row;
    const { rows } = seenRef.current;
    const song = (rows.find((s) => s.id === id) ?? (guest?.id === id ? guest : null))?.songId;
    if (!song) return null;
    return inSetlist.find((s) => s.songId === song && s.id && !rows.some((r) => r.id === s.id))?.id ?? null;
  };
  const shownId = songId ?? seenRef.current.shown;
  /** Its new row is in this render; the phone moves onto it before anything is drawn (below). */
  const backId = newRow(shownId);
  const missing = open && !!shownId && !inSetlist.some((s) => s.id === shownId);
  // Just opened, nothing heard or done yet: a copy kept on the phone still had it, and nobody reads it.
  const settling = missing && !lastRef.current && Date.now() - seenRef.current.since < JOIN_SETTLE_MS;
  /** The song on screen that isn't in the setlist any more (a row never seen here is one still on its way). */
  const gone = (missing && !settling && (guest?.id === shownId ? guest : seenRef.current.rows.find((s) => s.id === shownId))) || null;
  const goneId = gone?.id ?? null;
  const said = !!gone && !unread && !backId;
  const asKept = useMemo(() => {
    if (!gone) return inSetlist;
    const placed = order?.includes(gone.id!)
      ? applyOrder([...inSetlist, gone], order)
      : keepPlaces(seenRef.current.rows, inSetlist).filter((s) => s === gone || inSetlist.includes(s));
    const all = (placed.includes(gone) ? placed : [...placed, gone]).filter((s) => !backId || s.id !== backId);
    // Said where its artist was, on every screen that names it: nothing on them moves.
    return said ? all.map((s) => (s === gone ? { ...s, artist: t('Removed from the setlist') } : s)) : all;
  }, [inSetlist, order, gone, said, backId]);
  // Set names and the Spares go by place (366).
  const ordered = useMemo(() => marksBySlot(asKept), [asKept]);
  /** The order on this screen, for `send`. */
  const shownRef = useRef<string[]>([]);
  shownRef.current = ordered.map((s) => s.id).filter((id): id is string => !!id);
  /** What `send` adds while the band is on it. */
  const goneRef = useRef<{ id: string; ids: string[]; removed: RemovedSong } | null>(null);
  goneRef.current = gone?.id && gone.songId
    ? { id: gone.id, ids: ordered.map((s) => s.id!), removed: { songId: gone.songId, title: gone.title ?? '', ...(gone.key ? { key: gone.key } : {}), ...(gone.setNumber ? { setNumber: gone.setNumber } : {}) } }
    : null;
  const savedIds = useMemo(() => songs.map((s) => s.id).filter((id): id is string => !!id), [songs]);

  /**
   * The leader followed on the live channel sent a state or a beat just now.
   * Only that leader counts (Codex on #280): another admin still online but no
   * longer leading holds nothing back.
   */
  /** Phones whose presence left the channel (a leave beats a still-fresh state: they closed Live). */
  const presenceGoneRef = useRef(new Set<string>());
  const leadingOnline = useCallback((at: number = Date.now()) => {
    const leader = trustedRef.current?.from;
    return !!leader && leader !== clientId && at - (liveLeadRef.current.get(leader) ?? -Infinity) < LIVE_LEAD_FRESH_MS;
  }, [clientId]);
  /** The leader followed was heard lately (state or beat) and its presence didn't leave. */
  const [leadFresh, setLeadFresh] = useState(false);
  useEffect(() => {
    if (!live || leads) {
      setLeadFresh(false);
      return;
    }
    const tick = () => {
      const from = trustedRef.current?.from;
      setLeadFresh(leadingOnline() && !!from && !presenceGoneRef.current.has(from));
    };
    let id: ReturnType<typeof setTimeout>;
    const loop = () => {
      tick();
      id = setTimeout(loop, 1_000);
    };
    loop();
    return () => clearTimeout(id);
  }, [live, leads, leadingOnline]);


  /**
   * A leader's state from either path; the newest wins, with limits on
   * band-key Bluetooth states ('bluetooth': anyone with the band key can make one):
   * - while a leader leads on the live channel (a state or a beat in the last
   *   LIVE_LEAD_FRESH_MS) they're held back, the newest applying once it goes quiet;
   * - one never holds back a trusted state (Realtime, or Bluetooth signed by the
   *   admins): one newer than the last trusted state applies even when a
   *   band-key one had a higher seq;
   * - a Bluetooth seq (band-key or signed) far ahead of that leader's clock is
   *   dropped, and so is every state of a leader whose clock was measured more
   *   than 5 minutes off (useStageBle drops them too).
   * A live leader not heard before, once the one followed has gone quiet
   * (Stage reopened, maybe on a phone with an earlier clock), is taken
   * whatever its seq.
   */
  const receive = useCallback(
    (told: StageLiveState, source: StateSource = 'realtime') => {
      if (told.from === clientId) return;
      // Put back: from the online channel only (Bluetooth has no word for it).
      if (told.back && told.songId && told.back !== told.songId && !rowsRef.current.now.has(told.back)) {
        if (saveCtx.current.songs.some((s) => s.id === told.songId)) toRowRef.current(told.back, told.songId);
        else if (seenRef.current.rows.some((s) => s.id === told.back)) rowsRef.current.coming = { row: told.songId, was: told.back };
      }
      const state = onRow(told);
      const bluetooth = source === 'bluetooth';
      const at = Date.now();
      const realtime = source === 'realtime';
      if (!realtime) {
        // A Bluetooth seq (band-key or signed) is judged with that leader's clock, when one was
        // measured, and then only ~30 s beyond it (a phone set a few minutes ahead still leads);
        // none measured, at most 5 minutes ahead. Measured more than 5 minutes off: that phone's
        // states never count (MAX_CLOCK_OFFSET_MS, main session's rule).
        const clock = leaderOffsetRef.current(state.from);
        if (!clock || !seqPlausible(state.seq, at + clock.offset, clock.measured ? SEQ_AHEAD_MEASURED : SEQ_AHEAD_MAX)) return;
        if (bluetooth && leadingOnline(at)) {
          if (isNewer(state, heldBleRef.current)) heldBleRef.current = state;
          return;
        }
      }
      // Only the live channel tells who leads online (only admins can send there).
      let newLeader = false;
      if (realtime) {
        const last = lastRef.current;
        // The live copy of the state already applied from Bluetooth (band-key or signed): its
        // sender leads online, recorded before the duplicate is dropped (Codex on #288).
        if (last && last.from === state.from && last.seq === state.seq) {
          liveLeadRef.current.set(state.from, at);
          trustedRef.current = state;
          lastFromBluetoothRef.current = false;
          refusedRef.current.delete(state.from);
          armQuiet();
          return;
        }
        const lead = liveLeadRef.current;
        const followed = trustedRef.current?.from;
        // This phone leading itself counts as a leader online (its own states are in trustedRef).
        const followedFresh = followed === clientId ? ledRef.current : !!followed && at - (lead.get(followed) ?? -Infinity) < LIVE_LEAD_FRESH_MS;
        // The followed leader gone quiet: another admin's state is taken whatever its seq. The
        // leader followed, heard now on the live channel (it led this phone over Bluetooth), is the
        // same leader, compared by seq like any of its states (Codex on #288).
        newLeader = state.from !== followed && !followedFresh;
      }
      // Clock moves on even for states we don't show (Lamport).
      // Trusted (Realtime, or signed over Bluetooth) over a band-key state: applies whatever that one's seq.
      const overBluetooth = !bluetooth && lastFromBluetoothRef.current && isNewer(state, recent(trustedRef.current));
      if (!isNewer(state, recent(lastRef.current)) && !overBluetooth && !newLeader) {
        if (realtime) {
          const kept = refusedRef.current.get(state.from);
          if (!kept || isNewer(state, kept.state)) refusedRef.current.set(state.from, { state, at });
          else kept.at = at;
        }
        return;
      }
      // Taken: only now is its sender a live leader (a refused state marks nothing, Codex on #288).
      // Only the live channel says who leads online: a signed Bluetooth state doesn't.
      if (realtime) {
        liveLeadRef.current.set(state.from, at);
        refusedRef.current.delete(state.from);
        armQuiet();
      }
      // Another leader's newer state: this phone no longer leads (its beats stop).
      // One leader at a time (C-3): an admin's phone that may lead goes to standby, and is told
      // when it was leading. A band-key Bluetooth state proves nobody is an admin: it doesn't count.
      if (isLeader && source !== 'bluetooth' && !standbyRef.current) {
        // Told when it was leading: it had sent, or it had Live open for a while (an admin who just
        // opened Live and hears the band's leader is not told anything was taken).
        if (ledRef.current || at - openedAtRef.current > JOIN_SETTLE_MS) setLeadTaken({ by: state.from, at });
        setStandby(true);
      }
      ledRef.current = false;
      setLeaderId(state.from);
      lastRef.current = state;
      lastFromBluetoothRef.current = bluetooth;
      if (!bluetooth) trustedRef.current = state;
      // A signed leader taken: band-key changes held back meanwhile never apply (Codex on #288).
      if (source === 'signed') heldBleRef.current = null;
      remoteRef.current = state;
      setBandSong(state.songId ?? null);
      setBandSongFrom(state.from);
      setLeaderSeen(true);
      setResumedId(null);
      takeGuest(state);
      // The order and the struck songs are the setlist's: they apply even when not following.
      if (state.order) setOrder((o) => (o && sameOrder(o, state.order!) ? o : state.order));
      setSkipped(state.skipped ?? []);
      if (followingRef.current) setSongId(state.songId);
      // The band left the song it was paused in (an older app stops only what plays). By arrival,
      // not by seq: the two can come from phones whose clocks differ.
      if (playheadRef.current?.paused && playheadRef.current.songId !== state.songId) {
        playheadRef.current = null;
        setPlayheadState(null);
      }
      // A count-in over Bluetooth that waited for this move.
      retryHeldCountInRef.current();
    },
    // armQuiet is stable (refs only).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clientId, setSkipped, leadingOnline, isLeader, setStandby, onRow],
  );

  // Click, playhead, count-in over Bluetooth: checked like the channel's, then the same receivers.
  const bleLiveRef = useRef<(event: LiveEvent, payload: unknown, signed?: boolean) => void>(() => {});
  const onBleLive = useCallback((event: LiveEvent, payload: unknown, signed?: boolean) => bleLiveRef.current(event, payload, signed), []);
  /**
   * Leader: the stopped click and playhead, for phones linked over Bluetooth.
   * 'closing': Stage closes. 'off': the click and playhead over Bluetooth were
   * switched off mid-show (app_flags ble_live) while they run. A phone with no
   * internet then stops. A phone online would stop too (the stop is newer than
   * what the channel told it), so what runs is sent again on the channel,
   * newer still and with the same start: it keeps the beat it had.
   */
  const bleFarewell = useCallback(
    (why: 'closing' | 'off' = 'closing'): LiveEvents => {
      const out: LiveEvents = {};
      // Its own, under the id it had when it started them (ownIdsRef): closing Stage has a new id already.
      const own = (from: string | undefined) => !!from && ownIdsRef.current.has(from);
      const running = clickRef.current;
      if (isLeader && own(running?.from) && running?.on) {
        const stopped = { ...running, on: false, seq: nextSeq(running.seq) };
        out[CLICK_EVENT] = clickWire(stopped);
        if (why === 'off') {
          const again: ClickState = { ...running, seq: nextSeq(stopped.seq) };
          clickRef.current = again;
          setClick(again);
          const wire = clickWire(again);
          void channelRef.current?.send({ type: 'broadcast', event: CLICK_EVENT, payload: wire });
          // Kept as the newest, served again if the switch comes back on (not sent while off).
          blePublishLiveRef.current(CLICK_EVENT, wire);
        }
      }
      const head = playheadRef.current;
      if (isLeader && head && own(head.from) && inPlace(head)) {
        const stopped = stopPlayhead(head);
        out[PLAYHEAD_EVENT] = stopped;
        if (why === 'off') {
          const again: PlayheadState = { ...head, seq: nextSeq(stopped.seq) };
          playheadRef.current = again;
          setPlayheadState(again);
          void channelRef.current?.send({ type: 'broadcast', event: PLAYHEAD_EVENT, payload: again });
          blePublishLiveRef.current(PLAYHEAD_EVENT, again);
        }
      }
      // A count-in still counting stops too (one that played out has nothing to stop). Unlike the
      // click, nothing is sent again on the channel when Bluetooth is switched off: a phone online
      // never lets Bluetooth stop a count the channel brought (receiveBleCountIn), so it counts on
      // undisturbed, and a countdown it had hidden stays hidden.
      const count = countInRef.current;
      if (isLeader && own(count?.from) && count?.on && countInWindow(count, nowMs()) !== 'over') out[COUNTIN_EVENT] = countInBleWire(stopCountIn(count));
      return out;
    },
    [isLeader, clientId],
  );
  /** useStageBle's publishLive, for bleFarewell (made before the hook below returns it). */
  const blePublishLiveRef = useRef<(event: LiveEvent, payload: unknown) => void>(() => {});

  /**
   * The live leader went quiet (or the channel dropped): another admin's
   * refused state applies if that admin still leads, then a held Bluetooth state.
   */
  const releaseHeld = () => {
    if (leadingOnline()) return;
    const at = Date.now();
    let next: { state: StageLiveState; at: number } | null = null;
    refusedRef.current.forEach((r) => {
      if (at - r.at < LIVE_LEAD_FRESH_MS && (!next || r.at > next.at)) next = r;
    });
    refusedRef.current.clear();
    if (next) receiveRef.current((next as { state: StageLiveState }).state, 'realtime');
    const held = heldBleRef.current;
    if (!held || leadingOnline()) return;
    heldBleRef.current = null;
    receiveRef.current(held, 'bluetooth');
  };
  const releaseRef = useRef(releaseHeld);
  releaseRef.current = releaseHeld;
  const receiveRef = useRef(receive);
  receiveRef.current = receive;
  function armQuiet() {
    clearTimeout(quietTimer.current);
    quietTimer.current = setTimeout(() => releaseRef.current(), LIVE_LEAD_FRESH_MS + 50);
  }

  // Offline on stage: the same states over Bluetooth (native apps only).
  const receiveBle = useCallback((state: StageLiveState, signed?: boolean) => receive(state, signed ? 'signed' : 'bluetooth'), [receive]);
  const ble = useStageBle({ eventId, savedIds, open: live, isLeader: leads, onState: receiveBle, onLive: onBleLive, farewell: bleFarewell });
  const bleStatusRef = useRef(ble.status);
  bleStatusRef.current = ble.status;
  /**
   * A leader's clock offset, measured over Bluetooth or Realtime (0 when none
   * was), read from the refs set at once; null when it is more than 5 minutes
   * off (MAX_CLOCK_OFFSET_MS).
   */
  const bleClockRef = ble.clockRef;
  const offsetOf = (from: string): { offset: number; measured: boolean } | null => {
    const b = bleClockRef?.current ?? null;
    const r = rtClockRef.current;
    const sample = b?.from === from ? b.sample : r?.from === from ? r.sample : null;
    if (!sample) return { offset: 0, measured: false };
    // Measured: only ~30 s beyond that clock (Claude on #280).
    const offset = usableOffset(sample.offset);
    return offset === null ? null : { offset, measured: true };
  };
  const leaderOffsetRef = useRef(offsetOf);
  leaderOffsetRef.current = offsetOf;
  const blePublish = ble.publish;
  const blePublishLive = ble.publishLive;
  blePublishLiveRef.current = blePublishLive;
  const bleBurst = ble.burst;
  const hasIds = ordered.length > 0 && ordered.every((s) => !!s.id);
  // A song the setlist hasn't caught up with yet (played off the setlist on
  // stage, its row still on its way): stay on the last song found meanwhile.
  const lastIndexRef = useRef(0);
  const wanted = songId ?? goneId;
  const found = !wanted || ordered.some((s) => s.id === wanted);
  const index = hasIds
    ? found
      ? indexOf(ordered, wanted)
      : Math.min(lastIndexRef.current, ordered.length - 1)
    : Math.min(fallbackIndex, Math.max(0, ordered.length - 1));
  if (hasIds && found) lastIndexRef.current = index;
  /** The song on screen, for what is sent later. */
  const hereRef = useRef<string | null>(null);
  hereRef.current = songId ?? ordered[index]?.id ?? null;

  // The saved order caught up with the live one: drop the override.
  useEffect(() => {
    if (!order || goneId) return;
    const saved = songs.map((s) => s.id ?? '');
    // The songs of it removed meanwhile are not waited for.
    const removedIds = new Set(seenRef.current.rows.map((s) => s.id).filter((id) => !saved.includes(id ?? '')));
    if (sameOrder(saved, order.filter((id) => !removedIds.has(id)))) {
      if (placedRef.current?.ids === order) dropPlace();
      if (!pendingOrder.current) placedRef.current = null; // moved by hand since, and saved: its place is the saved one
      return setOrder(null);
    }
    // Someone has changed the order since a song put back got its old place here: theirs, for everyone.
    const placed = placedRef.current;
    if (!placed || order !== placed.ids || stillOn(placed.on, saved)) return;
    dropPlace();
    setOrder(null);
    if (leads) send({ songId: songId ?? ordered[index]?.id ?? null, order: saved });
    // `send` and the song are read as they are then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songs, order, goneId]);

  const send = useCallback(
    (next: { songId: string | null; order: string[] | null }) => {
      // A seq kept from a clock far ahead (since fixed) is dropped: a new start from now (Codex + Claude on #280).
      const kept = (eventId && ownSeqs.get(eventId)) || 0;
      const own = seqPlausible(kept) ? kept : 0;
      const place = placeRef.current?.seq ?? 0;
      const seq = nextSeq(Math.max(recent(lastRef.current)?.seq ?? 0, own, seqPlausible(place) ? place : 0));
      // On a song removed from the setlist: its place and what it is, for who joins without its row.
      const off = goneRef.current?.id === next.songId ? goneRef.current : null;
      // Removed ones the band has left are in no order any more (over Bluetooth one unknown row stops the whole state).
      const has = new Set(saveCtx.current.songs.map((s) => s.id));
      const left = new Set(seenRef.current.rows.map((s) => s.id).filter((id) => !has.has(id) && id !== off?.id));
      // An order still to be saved is on this device only: every state says it, or who joins now reads the saved one.
      const said = next.order ?? (waitingLiveOrder(deviceAccount(), saveCtx.current.setlistId) ? shownRef.current : null);
      const inOrder = said && left.size ? said.filter((id) => !left.has(id)) : said;
      // Moving on from one: the order said with it is taken back, or a phone would hold on to it.
      const nextOrder = inOrder ?? (lastRef.current?.removed && !off ? saveCtx.current.songs.map((s) => s.id!) : null);
      const state: StageLiveState = {
        seq,
        from: clientId,
        songId: next.songId,
        order: off ? (nextOrder?.includes(off.id) ? nextOrder : off.ids) : nextOrder,
        ...(off ? { removed: off.removed } : {}),
        ...(next.songId && putBackRef.current?.to === next.songId ? { back: putBackRef.current.from } : {}),
        skipped: skippedRef.current,
      };
      setResumedId(null);
      if (eventId) ownSeqs.set(eventId, seq);
      lastRef.current = state;
      // Its own state too: an admin heard for the first time with an older one is compared by seq (Codex on #280).
      trustedRef.current = state;
      ledRef.current = true;
      void channelRef.current?.send({ type: 'broadcast', event: 'state', payload: state });
      blePublish(state);
    },
    [clientId, blePublish, eventId],
  );

  /** This phone's place for who opens Live later: only while it leads, first here, and no state says more. */
  const placeToTell = (): StageLiveState | null => {
    const place = placeRef.current;
    if (!place?.seq || !leadsRef.current || aheadRef.current.size || ledRef.current || lastRef.current) return null;
    return { seq: place.seq, from: clientId, songId: place.songId, order: null, skipped: skippedRef.current };
  };
  const placeToTellRef = useRef(placeToTell);
  placeToTellRef.current = placeToTell;

  /** The leader reopened Live at its place: ours too, only on a phone with no song of its own yet. */
  const receiveResume = useCallback(
    (told: StageLiveState) => {
      const state = onRow(told);
      if (state.from === clientId || !state.songId || !seqPlausible(state.seq)) return;
      // Where "Follow" goes back to. (The same leader back again: same seq, a new id.)
      if (!leadsRef.current && state.seq >= (remoteRef.current?.seq ?? 0)) {
        remoteRef.current = state;
        setBandSong(state.songId);
        setBandSongFrom(state.from);
        setLeaderSeen(true);
      }
      // Two leaders who each thought they were first (one lost the signal): the newer place is the band's.
      const mine = placeRef.current?.seq ?? 0;
      if (leadsRef.current && (state.seq > mine || (state.seq === mine && state.from > clientId))) aheadRef.current.add(state.from);
      // A song from any state or from this phone's own place, however old: never moved (hub, Dec 22).
      if (lastRef.current || placeRef.current) return;
      placeRef.current = { songId: state.songId, seq: state.seq };
      if (!leadsRef.current) {
        setLeaderId(state.from);
        setSkipped(state.skipped ?? []);
      }
      if (!followingRef.current) return;
      setSongId(state.songId);
      setResumedId(state.songId);
    },
    [clientId, setSkipped, onRow],
  );

  const applyRemote = useCallback((state: StageLiveState) => {
    if (state.order) setOrder((o) => (o && sameOrder(o, state.order!) ? o : state.order));
    if (state.songId !== undefined) setSongId(state.songId);
  }, []);

  /**
   * Measure the leader's clock (click, playhead): a few pings, the fastest
   * round trip wins. `again`: measure now, even if measured lately.
   * A round with no answer (the leader's clock channel not in yet, or its
   * answers used up by a band starting together) is tried again, later each
   * time and at a random moment, for as long as that leader's click or
   * playhead runs.
   */
  /** Whose clock this phone needs now: the leader of a running click, else of a running playhead. */
  const clockPeer = (): string | null => {
    const running = clickRef.current;
    if (running?.on && running.from !== clientId) return running.from;
    const head = playheadRef.current;
    return head?.on && head.from !== clientId ? head.from : null;
  };
  const syncWith = useCallback(
    (peer: string, again = false) => {
      const book = samplesRef.current;
      if (!again && book.peer === peer && nowMs() - book.at < RESYNC_MS && bestSample(book.samples)) return;
      const fresh = { peer, at: nowMs(), samples: [] as ClockSample[], sent: [] as number[] };
      samplesRef.current = fresh;
      pingTimers.current.forEach(clearTimeout);
      pingTimers.current = [];
      // A burst asked for again (the count-in, #290): quicker, it must land inside the 1.5 s lead.
      const gap = again ? FRESH_PING_GAP_MS : PING_GAP_MS;
      const round = (attempt: number, delay: number) => {
        const done = (t: ReturnType<typeof setTimeout>) => {
          // A timer that has run is no handle to keep (Codex on #283).
          pingTimers.current = pingTimers.current.filter((x) => x !== t);
        };
        const timers: ReturnType<typeof setTimeout>[] = Array.from({ length: PINGS }, (_, i) => {
          const t = setTimeout(() => {
            done(t);
            if (samplesRef.current !== fresh) return;
            const t0 = nowMs();
            // Only pongs to these pings count (anyone can write the clock topic in our name).
            fresh.sent.push(t0);
            // Pings older than any answer worth waiting for are of no use any more.
            fresh.sent = fresh.sent.filter((t) => t0 - t <= PING_FORGET_MS);
            const payload = { from: clientId, to: peer, t0 };
            if (clockJoined.current) void clockRef.current?.send({ type: 'broadcast', event: PING_EVENT, payload });
            // Admins may write the stage topic too: a leader on an older app listens only there.
            if (isLeader && stageJoined.current) void channelRef.current?.send({ type: 'broadcast', event: PING_EVENT, payload });
          }, delay + i * gap);
          return t;
        });
        // No answer to the whole round: again, while that leader's click runs.
        const check: ReturnType<typeof setTimeout> = setTimeout(
          () => {
            done(check);
            const running = clickRef.current;
            const head = playheadRef.current;
            // What needs that leader's clock: its click, or its playhead (follow the tempo).
            const needed = (running?.on && running.from === peer) || (head?.on && head.from === peer);
            // Answers that came back but none usable (too few slow ones): not a measure, tried again (Codex on #283).
            if (samplesRef.current !== fresh || bestSample(fresh.samples) || !needed) return;
            // This round's timers have all run: not kept (the list would grow for as long as the click runs).
            pingTimers.current = [];
            const wait = attempt + 1 < PING_FAST_ROUNDS ? Math.min(PING_RETRY_MS * 2 ** attempt, PING_RETRY_MAX_MS) : PING_SLOW_MS;
            round(attempt + 1, wait + Math.random() * PING_JITTER_MS);
          },
          delay + PINGS * PING_GAP_MS + MAX_CLOCK_RTT_MS,
        );
        pingTimers.current.push(...timers, check);
      };
      // A random start: phones that got the click together don't all ping at once.
      round(0, Math.random() * PING_JITTER_MS);
    },
    [clientId, isLeader],
  );

  const receiveClick = useCallback(
    (state: ClickState) => {
      if (state.from === clientId) return;
      // The leader's click always replaces one this phone runs on its own.
      if (clickRef.current && clickRef.current.from !== clientId && !isNewer(state, clickRef.current)) return;
      clickRef.current = state;
      setClick(state);
      if (state.on) {
        syncWith(state.from);
        // A fresh measure over Bluetooth too: the better of the two paths is used.
        bleBurst();
      }
    },
    [clientId, syncWith, bleBurst],
  );

  const receivePlayhead = useCallback(
    (told: PlayheadState, online = false) => {
      const state = onRow(told);
      // Follow the tempo switched off (follow_tempo): a leader whose switch isn't read yet is not followed.
      if (!followTempoOnRef.current) return;
      if (state.from === clientId) return;
      if (playheadRef.current && !isNewer(state, playheadRef.current)) return;
      playheadRef.current = state;
      playheadOnlineRef.current = online;
      setPlayheadState(state);
      if (state.on) {
        syncWith(state.from);
        bleBurst();
      }
    },
    [clientId, syncWith, bleBurst, onRow],
  );

  const receiveCountIn = useCallback(
    (told: CountInState, via: 'realtime' | 'bluetooth' = 'realtime') => {
      const state = onRow(told);
      // The count-in switched off (count_in): none is shown, from the channel or from Bluetooth.
      if (!countInOnRef.current) return;
      if (state.from === clientId) return;
      const last = countInRef.current;
      // The channel's copy of the count already showing from Bluetooth (only admins send there):
      // from now on it stands like any count from the channel. Not applied again: shown once.
      if (via === 'realtime' && last && last.seq === state.seq && last.from === state.from) countInBleRef.current = false;
      if (last && !isNewer(state, last)) return;
      // What this one replaces is no longer waiting.
      if (heldCountInRef.current && !isNewer(heldCountInRef.current, state)) heldCountInRef.current = null;
      countInRef.current = state;
      countInBleRef.current = via === 'bluetooth';
      setCountInState(state);
      // Measure the leader's clock again now, over Realtime and Bluetooth: the count must be on the beat.
      if (state.on) {
        syncWith(state.from, true);
        bleBurst();
      }
    },
    [clientId, syncWith, bleBurst, onRow],
  );

  /**
   * The leader's count-in from the Bluetooth live frame. The frame is checked
   * with the band key only (every member has it) and serves the newest count
   * for as long as Stage is open, so much more is asked of it than of a
   * broadcast on the channel (only admins can send there):
   * - `signed`: read from a phone checked as an admin's on this link, its
   *   signed state and its signed clock (useStageBle `linkChecked`); anything
   *   else, a Stop included, is not the leader's;
   * - a seq that leader's clock could have made (one far ahead would win over
   *   every real count that follows);
   * - a count the channel brought, while this phone is on the channel, is the
   *   channel's: Bluetooth neither stops it nor puts another in its place
   *   while it counts;
   * - a Stop only ends a count this same link served (same leader id, the
   *   start read from it), and is never kept on its own;
   * - a start is shown on that leader's measured clock only (held until there
   *   is one): live on it, the count joins on the right beat; played out, or
   *   starting later than a tap can put it, nothing shows;
   * - and for the song that leader is on here, when this phone knows it (held
   *   until its move arrives, in case the frame was read first).
   * The newest seq wins across both paths, so one that also arrives on the
   * channel is shown once.
   */
  const receiveBleCountIn = useCallback(
    (told: CountInState, signed: boolean) => {
      const state = onRow(told);
      if (!countInOnRef.current) return;
      if (state.from === clientId || !signed) return;
      const clock = pickClock(state.from, rtClockRef.current, bleClockRef?.current ?? null);
      if (!seqPlausible(state.seq, Date.now() + (clock?.offset ?? 0), clock ? SEQ_AHEAD_MEASURED : SEQ_AHEAD_MAX)) return;
      const last = countInRef.current;
      const held = heldCountInRef.current;
      // The channel's count: brought by it (or confirmed by its copy), with this phone on the channel.
      const channels = !!last && last.from !== clientId && !countInBleRef.current && stageJoined.current;
      if (!state.on) {
        // The start it stops, if that one was still waiting here.
        if (held && held.from === state.from && state.seq > held.seq) heldCountInRef.current = null;
        const served = bleCountRef.current;
        if (!last?.on || last.from !== state.from || state.seq <= last.seq) return;
        if (!served || served.from !== last.from || served.seq !== last.seq) return;
        if (channels) return;
        receiveCountIn(state, 'bluetooth');
        return;
      }
      // The newest start this link served: only that count can be stopped over it.
      const served = bleCountRef.current;
      if (!served || served.from !== state.from || state.seq > served.seq) bleCountRef.current = { from: state.from, seq: state.seq };
      // This one again (a retry), or one it replaces: no longer waiting.
      if (held && !isNewer(held, state)) heldCountInRef.current = null;
      if (last && !isNewer(state, last)) return;
      if (channels && last?.on && countInWindow(last, nowMs() + (pickClock(last.from, rtClockRef.current, bleClockRef?.current ?? null)?.offset ?? 0)) !== 'over') return;
      if (!clock) {
        heldCountInRef.current = state;
        bleBurst();
        return;
      }
      const at = countInWindow(state, nowMs() + clock.offset);
      if (at === 'ahead') {
        // The recording plays first (planPlay's fileFromTop): shown when its time comes, checked again then.
        const wait = state.startAt - COUNTIN_LEAD_MS - nowMs() - clock.offset;
        if (wait > AHEAD_MAX_MS) return;
        heldCountInRef.current = state;
        window.setTimeout(() => {
          if (heldCountInRef.current === state) retryHeldCountInRef.current();
        }, wait);
        return;
      }
      if (at !== 'live') return;
      const led = remoteRef.current;
      if (led && led.from === state.from && led.songId && state.songId && led.songId !== state.songId) {
        heldCountInRef.current = state;
        return;
      }
      receiveCountIn(state, 'bluetooth');
    },
    [clientId, receiveCountIn, bleBurst, bleClockRef, onRow],
  );
  retryHeldCountInRef.current = () => {
    const held = heldCountInRef.current;
    if (held) receiveBleCountIn(held, true);
  };

  bleLiveRef.current = (event, payload, signed) => {
    if (event === CLICK_EVENT) {
      const state = parseClickState(payload);
      if (state) receiveClick(state);
    } else if (event === PLAYHEAD_EVENT) {
      const state = parsePlayheadState(payload);
      if (state) receivePlayhead(state);
    } else if (event === COUNTIN_EVENT) {
      const state = parseCountInBle(payload);
      if (state) receiveBleCountIn(state, signed === true);
    }
  };

  // The channel lives while Stage mode is open.
  useEffect(() => {
    if (!live || !eventId) return;
    /** This channel joined (SUBSCRIBED); unasked sends wait for it. */
    let joined = false;
    /** Joined a while ago: a leader already here has answered. */
    let settled = false;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const tellPlace = () => {
      const place = joined ? placeToTellRef.current() : null;
      if (place) void channelRef.current?.send({ type: 'broadcast', event: RESUME_EVENT, payload: place });
    };
    /** A leader who was here first left, or no longer leads: with none left, this phone's place counts. */
    const notAhead = (key: string) => {
      if (!aheadRef.current.delete(key) || aheadRef.current.size || !settled) return;
      tellPlace();
    };
    // Presence says who leads now (Codex audit 12-17, 03 #5): an admin on standby may lead but
    // doesn't, and said "lead" all the same; with the leader gone the members kept following.
    // Said again whenever it changes (below). (Released apps still read "lead" from presence.)
    const trackLead = () => {
      void channelRef.current?.track({ lead: leadsRef.current, ...(myNameRef.current ? { name: myNameRef.current } : {}) }).catch(() => {});
    };
    const channel = supabase.channel(stageTopic(eventId), {
      config: { private: true, broadcast: { self: false }, presence: { key: clientId } },
    });
    channelRef.current = channel;
    /**
     * Pongs sent per phone lately, and in all: a flood of pings gets a few answers, not one each.
     * Per claimed name, not per account: a Realtime broadcast carries no
     * verified sender, so one member writing pings in 40 names can use up the
     * overall cap for 2 s (the click keeps its last measure meanwhile). An
     * admin's copy on the stage topic is the same ping (`seen`) and counts once.
     */
    const answered = new Map<string, number[]>();
    let allAnswered: number[] = [];
    /** Pings answered lately, by name and t0: an admin's copy on the other topic isn't answered twice. */
    const seen = new Map<string, number>();
    /**
     * Names in Stage (the stage topic's presence): their pings are answered
     * even when made-up names used up the overall cap (Claude on #283), each
     * still within its own cap. Presence can be claimed too, but each name
     * there takes a join of its own (a band member's), not one message.
     */
    const present = new Set<string>();
    /**
     * A bandmate measuring our clock: answer straight away with our time, on
     * the stage topic (admins only), so nobody else can pose as the leader's clock.
     */
    const answerPing = (raw: unknown, fromAdmin: boolean) => {
      const p = raw as { from?: unknown; to?: unknown; t0?: unknown } | undefined;
      if (!p || p.to !== clientId || typeof p.from !== 'string' || typeof p.t0 !== 'number') return;
      // Answers go on the stage topic: not joined (Realtime reconnecting), supabase-js would post
      // them over HTTP. None is sent, and none counts against the caps (Claude on #283).
      if (!stageJoined.current) return;
      const now = nowMs();
      const ping = `${p.from}|${p.t0}`;
      if (seen.has(ping)) return;
      if (seen.size > 4 * ALL_PONGS_PER_WINDOW) for (const [k, t] of seen) if (now - t >= PONG_WINDOW_MS) seen.delete(k);
      allAnswered = allAnswered.filter((t) => now - t < PONG_WINDOW_MS);
      // The overall cap is for the clock topic, which any member may write; the
      // stage topic is admins only (their pings still count per name).
      const inStage = present.has(p.from);
      if (!fromAdmin && !inStage && allAnswered.length >= ALL_PONGS_PER_WINDOW) return;
      // Names nobody answered lately are forgotten (at most ALL_PONGS_PER_WINDOW stay).
      if (answered.size > ALL_PONGS_PER_WINDOW)
        for (const [name, times] of answered) if (!times.some((t) => now - t < PONG_WINDOW_MS)) answered.delete(name);
      const recent = (answered.get(p.from) ?? []).filter((t) => now - t < PONG_WINDOW_MS);
      if (recent.length >= PONGS_PER_WINDOW) return;
      recent.push(now);
      answered.set(p.from, recent);
      seen.set(ping, now);
      if (!fromAdmin && !inStage) allAnswered.push(now);
      // A member's ping (clock topic) gets the new answer: released apps would take a click-pong in their name.
      void channel.send({ type: 'broadcast', event: fromAdmin ? PONG_EVENT : CLOCK_PONG_EVENT, payload: { from: clientId, to: p.from, t0: p.t0, t1: now } });
    };
    /** The leader's answer to one of this phone's pings (either event). */
    const takePong = (raw: unknown) => {
      const p = raw as { from?: unknown; to?: unknown; t0?: unknown; t1?: unknown } | undefined;
      if (!p || p.to !== clientId || typeof p.from !== 'string' || typeof p.t0 !== 'number' || typeof p.t1 !== 'number') return;
      const book = samplesRef.current;
      if (book.peer !== p.from) return;
      // An answer to a ping this phone sent, once: not one written in our name, nor a replay.
      const asked = book.sent.indexOf(p.t0);
      const t2 = nowMs();
      if (asked < 0 || p.t0 > t2 || !Number.isFinite(p.t1)) return;
      book.sent.splice(asked, 1);
      // Older than any answer worth waiting for (PING_FORGET_MS): no time can be told by it, whatever
      // else came back (Codex on #283). Slower ones under it stay: see below.
      if (t2 - p.t0 > PING_FORGET_MS) return;
      // Slow ones are kept: bestSample prefers answers under MAX_CLOCK_RTT_MS (a late
      // one may be our old ping re-sent by someone else) and takes the fastest slow
      // one only when several came back slow (a slow network).
      book.samples.push(clockSample(p.t0, p.t1, t2));
      const best = bestSample(book.samples);
      if (best) setRtClock({ from: p.from, sample: best });
    };
    // Members' pings (migration 191): everyone in the band may write this topic.
    const clock = supabase.channel(stageClockTopic(eventId), { config: { private: true, broadcast: { self: false } } });
    clockRef.current = clock;
    clock
      .on('broadcast', { event: PING_EVENT }, (msg: { payload?: unknown }) => answerPing(msg?.payload, false))
      .subscribe((status: string) => {
        clockJoined.current = status === 'SUBSCRIBED';
        // Joined (or back after a reconnect) with a leader's click or playhead running and no
        // measure yet: the pings sent meanwhile went nowhere, measure again (12-14: the playhead
        // alone waited for a retry, up to a minute, its line read on this phone's clock).
        const peer = clockPeer();
        if (status !== 'SUBSCRIBED' || !peer) return;
        const book = samplesRef.current;
        if (book.peer === peer && bestSample(book.samples)) return;
        samplesRef.current = { peer: '', at: 0, samples: [], sent: [] };
        syncWith(peer);
      });
    channel
      .on('broadcast', { event: 'state' }, (msg: { payload?: unknown }) => {
        const state = parseStageState(msg?.payload);
        if (state) receive(state);
      })
      .on('broadcast', { event: RESUME_EVENT }, (msg: { payload?: unknown }) => {
        const state = parseStageState(msg?.payload);
        if (state) receiveResume(state);
      })
      .on('broadcast', { event: SESSION_EVENT }, (msg: { payload?: unknown }) => {
        sessionRef.current?.current.receive?.(msg?.payload);
      })
      .on('broadcast', { event: REGIA_EVENT }, (msg: { payload?: unknown }) => {
        regiaRef.current?.current.receive?.(msg?.payload);
      })
      .on('broadcast', { event: CLICK_EVENT }, (msg: { payload?: unknown }) => {
        const state = parseClickState(msg?.payload);
        if (state) receiveClick(state);
      })
      .on('broadcast', { event: PLAYHEAD_EVENT }, (msg: { payload?: unknown }) => {
        const state = parsePlayheadState(msg?.payload);
        if (state) receivePlayhead(state, true);
      })
      .on('broadcast', { event: COUNTS_IN_EVENT }, () => setCountsInSaid((n) => n + 1))
      .on('broadcast', { event: COUNTIN_EVENT }, (msg: { payload?: unknown }) => {
        const state = parseCountInState(msg?.payload);
        if (state) receiveCountIn(state);
      })
      // An admin's ping (an older app pings here; admins may broadcast on this topic).
      .on('broadcast', { event: PING_EVENT }, (msg: { payload?: unknown }) => answerPing(msg?.payload, true))
      .on('broadcast', { event: PONG_EVENT }, (msg: { payload?: unknown }) => takePong(msg?.payload))
      .on('broadcast', { event: CLOCK_PONG_EVENT }, (msg: { payload?: unknown }) => takePong(msg?.payload))
      .on('broadcast', { event: LEAD_BEAT_EVENT }, (msg: { payload?: { from?: unknown; seq?: unknown; name?: unknown } }) => {
        // Only admins can send here: a leader still leading online.
        const from = msg?.payload?.from;
        if (typeof from !== 'string' || from === clientId) return;
        rememberName(from, msg?.payload?.name);
        const refused = refusedRef.current.get(from);
        if (refused) refused.at = Date.now();
        if (!liveLeadRef.current.has(from)) return;
        liveLeadRef.current.set(from, Date.now());
        // Only the followed leader's beat keeps things as they are (Codex on #280).
        if (from !== trustedRef.current?.from) return;
        armQuiet();
        // Its beat names its newest seq: the Bluetooth copy of a live update this phone
        // missed is that leader's latest, and applies (Codex on #280).
        const seq = msg?.payload?.seq;
        const held = heldBleRef.current;
        if (typeof seq === 'number' && held && held.from === from && held.seq === seq && isNewer(held, recent(lastRef.current))) {
          heldBleRef.current = null;
          receiveRef.current(held, 'realtime');
        }
      })
      // The server's word that the band key changed (191: someone left, a gig moved or was hidden).
      // Only a hint: Bluetooth fetches the key again and restarts if it really changed.
      .on('broadcast', { event: STAGE_KEY_BROADCAST }, (msg: { payload?: unknown }) => {
        const p = msg?.payload as { event_id?: unknown } | undefined;
        if (p?.event_id !== eventId || typeof window === 'undefined') return;
        window.dispatchEvent(new CustomEvent(STAGE_KEY_EVENT, { detail: eventId }));
      })
      .on('presence', { event: 'join' }, (msg: { key?: string; newPresences?: Array<{ lead?: unknown; name?: unknown }>; currentPresences?: unknown[] }) => {
        if (msg?.key === clientId) return;
        msg?.newPresences?.forEach((p) => rememberName(msg.key, p?.name));
        if (msg?.key) present.add(msg.key);
        const joined = msg?.key;
        if (joined) presenceGoneRef.current.delete(joined);
        const leading = !!msg?.newPresences?.some((p) => p?.lead === true);
        // (One known already, back after a blip of the signal, was not here first.)
        if (joined && leading && !settled && !msg?.currentPresences?.length) aheadRef.current.add(joined);
        if (joined && !leading && msg?.newPresences?.length) notAhead(joined);
        if (joined && leading) setRtLeaders((s) => (s.has(joined) ? s : new Set(s).add(joined)));
        // It says it no longer leads (went to standby, its lead taken): not a leader here.
        else if (joined && msg?.newPresences?.length) setRtLeaders((s) => (s.has(joined) ? new Set([...s].filter((k) => k !== joined)) : s));
        // (A reopened leader's next state is taken by receive: a leader not heard before.)
        // The click's or the playhead's leader (re)joined while this phone has no measure of its
        // clock (its clock channel late, say): ping now, not at the next, backed-off, retry.
        const peer = clockPeer();
        if (peer && peer === msg?.key) {
          const book = samplesRef.current;
          if (!(book.peer === peer && bestSample(book.samples))) {
            samplesRef.current = { peer: '', at: 0, samples: [], sent: [] };
            syncWith(peer);
          }
        }
        // A running click of ours reaches late arrivals too.
        // Only the phone that leads now: a standby admin's own click stays theirs (Codex audit 12-17, 03 #3).
        if (clickRef.current?.from === clientId && clickRef.current.on && leadsRef.current) {
          void channel.send({ type: 'broadcast', event: CLICK_EVENT, payload: clickWire(clickRef.current) });
        }
        // …and the playhead (Follow the tempo), so a late phone lands on the right bar.
        if (leadsRef.current && playheadRef.current?.from === clientId && inPlace(playheadRef.current)) {
          void channel.send({ type: 'broadcast', event: PLAYHEAD_EVENT, payload: playheadRef.current });
        }
        // …and a count-in still running: the late phone joins on the right beat.
        if (leadsRef.current && countInRef.current?.from === clientId && countInRef.current.on) {
          void channel.send({ type: 'broadcast', event: COUNTIN_EVENT, payload: countInRef.current });
        }
        // So does the rehearsal session (timer) the leader runs.
        const sessionNow = isLeader ? sessionRef.current?.current.latest?.() : null;
        if (sessionNow) void channel.send({ type: 'broadcast', event: SESSION_EVENT, payload: sessionNow });
        // …and the Regia's song (what plays, where it is).
        const regiaNow = regiaRef.current?.current.latest?.();
        if (regiaNow) void channel.send({ type: 'broadcast', event: REGIA_EVENT, payload: regiaNow });
        if (settled) tellPlace();
        if (!ledRef.current || !lastRef.current) return;
        if (lastRef.current.from !== clientId) return;
        void channel.send({ type: 'broadcast', event: 'state', payload: lastRef.current });
      })
      .on('presence', { event: 'leave' }, (msg: { key?: string; currentPresences?: unknown[] }) => {
        // An old presence leaving after the same phone joined again (a reconnect): still here.
        if (msg?.currentPresences?.length) return;
        if (msg?.key) present.delete(msg.key);
        const gone = msg?.key;
        if (gone) presenceGoneRef.current.add(gone);
        if (gone) notAhead(gone);
        if (gone) setRtLeaders((s) => (s.has(gone) ? new Set([...s].filter((k) => k !== gone)) : s));
        if (msg?.key && msg.key !== clientId) regiaRef.current?.current.left?.(msg.key);
        // The click's leader left (closed Stage mode or lost the network): stop showing its click.
        const running = clickRef.current;
        if (!msg?.key || !running || running.from === clientId || running.from !== msg.key) return;
        clickRef.current = null;
        setClick(null);
      })
      .subscribe((status: string) => {
        setConnected(status === 'SUBSCRIBED');
        joined = status === 'SUBSCRIBED';
        stageJoined.current = status === 'SUBSCRIBED';
        // Off the channel: no leader reaches this phone online, Bluetooth takes over at once.
        if (status !== 'SUBSCRIBED') {
          liveLeadRef.current.clear();
          // Bluetooth takes over now, not another admin's older live state.
          refusedRef.current.clear();
          releaseRef.current();
        }
        settled = false;
        clearTimeout(settle);
        if (status !== 'SUBSCRIBED') return;
        trackLead();
        settle = setTimeout(() => {
          settled = true;
          tellPlace();
        }, RESUME_SETTLE_MS);
      });
    retrackRef.current = () => {
      if (joined) trackLead();
    };
    // Once it has led: "still leading", so members hold Bluetooth states back.
    // Only while joined: off it, supabase-js would post the beat over HTTP.
    const beat = setInterval(() => {
      const seq = lastRef.current?.from === clientId ? lastRef.current.seq : undefined;
      if (ledRef.current && joined) void channel.send({ type: 'broadcast', event: LEAD_BEAT_EVENT, payload: { from: clientId, seq, ...(myNameRef.current ? { name: myNameRef.current } : {}) } });
    }, LEAD_BEAT_MS);
    return () => {
      // Our running click stops on everyone's phone too.
      const running = clickRef.current;
      if (isLeader && running?.from === clientId && running.on) {
        const off: ClickState = { ...running, on: false, seq: nextSeq(running.seq) };
        clickRef.current = off;
        void channel.send({ type: 'broadcast', event: CLICK_EVENT, payload: clickWire(off) });
      }
      const count = countInRef.current;
      if (isLeader && count?.from === clientId && count.on) {
        const off = stopCountIn(count);
        countInRef.current = off;
        void channel.send({ type: 'broadcast', event: COUNTIN_EVENT, payload: off });
      }
      const head = playheadRef.current;
      if (isLeader && head?.from === clientId && inPlace(head)) {
        const off = stopPlayhead(head);
        playheadRef.current = off;
        void channel.send({ type: 'broadcast', event: PLAYHEAD_EVENT, payload: off });
      }
      clearInterval(beat);
      clearTimeout(settle);
      clearTimeout(quietTimer.current);
      retrackRef.current = null;
      channelRef.current = null;
      aheadRef.current.clear();
      liveLeadRef.current.clear();
      refusedRef.current.clear();
      heldBleRef.current = null;
      clockRef.current = null;
      clockJoined.current = false;
      stageJoined.current = false;
      setConnected(false);
      setRtLeaders(new Set());
      void supabase.removeChannel(channel);
      void supabase.removeChannel(clock);
    };
  }, [live, eventId, clientId, isLeader, receive, receiveClick, receivePlayhead, receiveCountIn, receiveResume, syncWith, rememberName]);

  // Standby, the lead taken or given up: presence says so at once.
  useEffect(() => {
    retrackRef.current?.();
  }, [leads]);

  /** The rows after a song added on stage, while `current` (the songs loaded) doesn't have its row yet. */
  const baseRows = useCallback((current: readonly { id?: string }[]): StoredRow[] | null => {
    const base = addedBase.current;
    if (!base) return null;
    const have = new Set(current.map((s) => s.id));
    if ([...base.added].some((id) => !have.has(id))) return base.rows;
    addedBase.current = null; // reloaded (or fresher): the songs loaded are the setlist now
    return null;
  }, []);
  const rememberAdded = useCallback((rows: StoredRow[]) => {
    const have = new Set(saveCtx.current.songs.map((s) => s.id));
    const added = new Set(rows.map((r) => r.id).filter((id) => !have.has(id)));
    addedBase.current = added.size ? { rows, added } : null;
  }, []);

  /**
   * Save the pending order now. `closing`: Stage mode is closing, so only the
   * save itself runs (no status, nothing sent).
   */
  /** Being saved, no answer yet: put on this device if the app goes away meanwhile. */
  const orderOut = useRef<{ op: Extract<LiveOp, { kind: 'order' }>; onDevice: boolean } | null>(null);
  /** The last order made by hand: what an older one still on its way answers is nobody's business any more. */
  const lastOut = useRef<Extract<LiveOp, { kind: 'order' }> | null>(null);
  /** Orders sent from here: one may have landed before `songs` has it, or with its answer lost. */
  const sentOrders = useRef<{ list: string; orders: OrderSeen[][] }>({ list: '', orders: [] });
  const flushSave = useCallback(
    async (closing: boolean) => {
      clearTimeout(saveTimer.current);
      // A song being added on stage: its save changes the rows this order is
      // checked against, so the order is saved once that answer is in.
      if (!closing && addsInFlight.current > 0 && pendingOrder.current) {
        saveTimer.current = setTimeout(() => void flushRef.current(false), SAVE_DELAY_MS);
        return;
      }
      const ids = pendingOrder.current;
      pendingOrder.current = null;
      const { songs: current, setlistId: list } = saveCtx.current;
      if (!ids || !list) return;
      const base = baseRows(current);
      const saved = base ?? current.filter((s) => s.id && s.songId).map((s) => ({ id: s.id!, songId: s.songId!, setNumber: s.setNumber }));
      const byId = new Map(saved.map((s) => [s.id, s]));
      let inOrder = ids.map((id) => byId.get(id)).filter((s): s is NonNullable<typeof s> => !!s);
      // A song put back in its old place: nobody moved it by hand, so nothing is said, and if it can't be saved Live goes on as it is.
      const auto = placedRef.current?.ids === ids ? placedRef.current : null;
      // Only on the setlist it was made on, and while Live still goes by it: any other order since is somebody's.
      if (auto && (orderRef.current !== ids || !stillOn(auto.on, saved.map((s) => s.id)))) {
        placedRef.current = null;
        return;
      }
      // Removed again: nothing to save now, its place is kept for when it is put back.
      if (auto && ![...auto.sets.keys()].some((id) => byId.has(id))) return;
      if (auto) inOrder = [...inOrder, ...saved.filter((s) => !ids.includes(s.id))];
      if (inOrder.length !== saved.length) {
        if (!closing) setSaveState('error');
        return;
      }
      // Moved by hand after a song was put back: the setlist it was moved in has that song in its old place and set.
      const placed = placedRef.current;
      const from =
        !auto && placed && stillOn(placed.on, saved.map((s) => s.id))
          ? applyOrder(saved, placed.ids).map((s) => (placed.sets.has(s.id) ? { ...s, setNumber: placed.sets.get(s.id) } : s))
          : saved;
      const moved = reorderRows(list, from, inOrder);
      // Its old set too, and every other song in its own.
      const placedRows = auto ? moved.map((r, i) => ({ ...r, set_number: (auto.sets.has(r.id) ? auto.sets.get(r.id) : inOrder[i].setNumber) ?? 1 })) : moved;
      // Each with its set's name and Spares mark (366): a list without them leaves the server to guess.
      const marks = new Map(current.map((s) => [s.setNumber ?? 1, { set_name: s.setName ?? null, spare: !!s.spare }]));
      const marked = current.some((s) => s.setName || s.spare);
      const rows = marked ? placedRows.map((r) => ({ ...r, ...marks.get(r.set_number) })) : placedRows;
      // What it was made on, names and Spares too; a row just added on stage has its set's.
      const nowAt = new Map(current.map((s) => [s.id, s]));
      const seen = saved.map((s) => {
        const at = nowAt.get(s.id);
        const of = marks.get(s.setNumber ?? 1);
        return { ...s, setName: at ? at.setName : of?.set_name ?? undefined, spare: at ? at.spare : of?.spare };
      });
      const before = seen.map((s) => ({ id: s.id, songId: s.songId, setNumber: s.setNumber, ...(marked ? { setName: s.setName, spare: !!s.spare } : {}) }));
      // An order from before still waits here: this one takes its place, and goes the same way, over the setlist that one was made on.
      // One still being saved: after it, over it too.
      const me = deviceAccount();
      if (sentOrders.current.list !== list) sentOrders.current = { list, orders: [] };
      const tried = sentOrders.current.orders;
      const op: Extract<LiveOp, { kind: 'order' }> = { kind: 'order', setlistId: list, eventId: saveCtx.current.eventId, rows, before, ...(tried.length ? { tried } : {}) };
      const sendWaiting = () => {
        if (me && waitingLiveOrder(me, list) && (typeof navigator === 'undefined' || navigator.onLine)) void flushLiveOutbox(me, liveOutboxApi);
      };
      if (!auto) lastOut.current = op;
      if (!auto && me && (waitingLiveOrder(me, list) || orderOut.current) && queueLiveOp(me, op)) {
        if (!closing) setSaveState('waiting');
        if (!orderOut.current) sendWaiting();
        return;
      }
      const out: NonNullable<typeof orderOut.current> = { op: { ...op, sent: true }, onDevice: false };
      orderOut.current = out;
      sentOrders.current = { list, orders: [...tried, seenOf(rows)].slice(-8) };
      const owner = await sessionUserId(); // queued offline only for this account
      const { error } = await saveStageOrder(list, rows, seen, ...(tried.length ? ([tried.map(seenRows)] as const) : []));
      if (orderOut.current === out) orderOut.current = null;
      const newest = auto || lastOut.current === op;
      // The app went away and came back meanwhile: it is on this device, and goes from there (sent twice is once).
      if (out.onDevice && !error && owner) dropLiveOrder(owner, out.op);
      if (auto && error) return sendWaiting();
      // Moved again meanwhile: that order goes over this one, landed or not, and says how it went.
      if (error && !newest) return sendWaiting();
      if (!auto && !error && placedRef.current === placed) placedRef.current = null;
      if (out.onDevice && error) {
        if (!closing) setSaveState('waiting');
        return;
      }
      // The gig open behind Stage mode reloads its setlist in the new order.
      if (!error) {
        // The same one summary push as a save in the gig overview (107), to
        // the lineup, also for who isn't in Stage mode.
        if (!auto) void notifySetlistSaved({
          setlistId: list,
          eventId: saveCtx.current.eventId,
          change: diffSetlist(
            saved.map((s) => ({ songId: s.songId, setNumber: s.setNumber })),
            rows.map((r) => ({ songId: r.song_id, setNumber: r.set_number })),
          ),
        });
        try {
          window.dispatchEvent(new CustomEvent(SETLIST_ORDER_SAVED, { detail: { setlistId: list } }));
        } catch {
          /* no window */
        }
      }
      let listed = false;
      if (error) {
        const eventIdNow = saveCtx.current.eventId;
        // No signal at the venue, or the server busy for a moment: the new
        // order stands (on screen, over Bluetooth) and is saved as soon as
        // the server answers (plan §3.5).
        if (await keepOrderOffline(error, { setlistId: list, eventId: eventIdNow, rows, before, ...(tried.length ? { tried } : {}), sent: true }, owner)) {
          if (!closing) setSaveState('waiting');
          return;
        }
        // Someone changed the setlist meanwhile (case 244): my order is not
        // lost, also when I just tapped Exit. It waits among the changes not
        // saved, to use over theirs or let go.
        if (owner && isSetlistConflict(error)) listed = keepRefused(owner, { kind: 'order', setlistId: list, eventId: eventIdNow, rows, before }, 'refused', 'changed');
      }
      if (closing) {
        // Stage is gone and nothing else would say it (final audit M7).
        if (error && !listed) showAppToast(t('Couldn’t save your order. Try again.'), 'error', undefined, { inLive: true });
        return;
      }
      if (error) {
        // Back to the saved order, for everyone.
        setSaveState('error');
        setOrder(null);
        send({ songId: lastRef.current?.songId ?? null, order: saved.map((s) => s.id) });
        return;
      }
      if (!auto && newest) setSaveState('saved');
      sendWaiting();
    },
    [send, baseRows],
  );
  const flushRef = useRef(flushSave);
  flushRef.current = flushSave;
  // The app goes away a moment after a move: the band already has the new order on its phones, so it is
  // kept on this device before it is sent, and goes when the app opens again if this doesn't get there.
  useEffect(() => {
    const leaving = () => {
      if (pendingOrder.current) void flushRef.current(false);
      const out = orderOut.current;
      const me = deviceAccount();
      // A newer one already waits here: it goes over this one.
      if (out && !out.onDevice && me && !waitingLiveOrder(me, out.op.setlistId)) out.onDevice = queueLiveOp(me, out.op);
    };
    const hidden = () => document.visibilityState === 'hidden' && leaving();
    window.addEventListener('pagehide', leaving);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', leaving);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);

  // An order kept on this phone (no signal) was sent once back online
  // (liveOutboxApi): "Saved on this device" becomes "Saved".
  useEffect(() => {
    if (!setlistId) return;
    const onSaved = (e: Event) => {
      if ((e as CustomEvent<{ setlistId?: string }>).detail?.setlistId !== setlistId) return;
      // One made since has still to go.
      const left = waitingLiveOrder(deviceAccount(), setlistId);
      if (left && !left.sent) return;
      setSaveState((s) => (s === 'waiting' ? 'saved' : s));
    };
    window.addEventListener(SETLIST_ORDER_SAVED, onSaved);
    return () => window.removeEventListener(SETLIST_ORDER_SAVED, onSaved);
  }, [setlistId]);

  // The order kept on this phone was refused when it was sent (somebody changed the setlist meanwhile, or I may not any
  // more): said, and back to the saved order for everyone, as when it is refused at once. It is among the changes not saved.
  /** The songs as they were then: the ones on the server are being read. */
  const refusedOver = useRef<string | null>(null);
  const songsKey = songs.map((s) => s.id).join();
  const songsKeyRef = useRef(songsKey);
  songsKeyRef.current = songsKey;
  useEffect(() => {
    if (!open || !setlistId) return;
    const onRefused = (e: Event) => {
      if ((e as CustomEvent<{ kind?: string }>).detail?.kind !== 'order') return;
      const me = deviceAccount();
      const op = waitingLiveOrder(me, setlistId);
      const last = readRefusedLiveOps(me).filter((o) => o.kind === 'order' && o.setlistId === setlistId).pop();
      // Moved again since: that one is saved next, and says how it went.
      if (!op || last?.kind !== 'order' || JSON.stringify(last.rows) !== JSON.stringify(op.rows) || pendingOrder.current) return;
      const here = new Set(saveCtx.current.songs.map((s) => s.id));
      const ids = op.before.map((b) => b.id).filter((id): id is string => !!id && here.has(id));
      refusedOver.current = songsKeyRef.current;
      setSaveState('error');
      setOrder(ids);
      if (leadsRef.current) send({ songId: hereRef.current, order: ids });
    };
    window.addEventListener(LIVE_REFUSED_EVENT, onRefused);
    return () => window.removeEventListener(LIVE_REFUSED_EVENT, onRefused);
  }, [open, setlistId, send]);
  useEffect(() => {
    if (refusedOver.current === null || refusedOver.current === songsKey) return;
    refusedOver.current = null;
    setOrder(null);
    if (open && leadsRef.current) send({ songId: hereRef.current, order: songsKey ? songsKey.split(',') : null });
  }, [songsKey, open, send]);

  // Live opened again with an order still to be saved: what the leader reads is what the band reads. Sent once it is
  // known that nobody else leads, so whoever joins has it too.
  useEffect(() => {
    if (!live || !leads || !hasIds || !setlistId) return;
    const timer = setTimeout(() => {
      const op = waitingLiveOrder(deviceAccount(), setlistId);
      if (!op || lastRef.current || aheadRef.current.size || !leadsRef.current) return;
      const ids = withWaitingOrder(saveCtx.current.songs.map((s) => ({ id: s.id, setNumber: s.setNumber })), op).map((s) => s.id!);
      setOrder(ids);
      setSaveState((s) => (s === 'idle' ? 'waiting' : s));
      send({ songId: hereRef.current, order: ids });
    }, connected ? RESUME_SETTLE_MS + 100 : BLE_SETTLE_MS); // after the place it left is back
    return () => clearTimeout(timer);
  }, [live, leads, hasIds, setlistId, connected, send]);

  // Closing Stage mode forgets the live state; the saved order stands
  // (a move still waiting for its save is saved now, not dropped).
  useEffect(() => {
    if (open) return;
    if (pendingOrder.current) void flushRef.current(true);
    clearTimeout(saveTimer.current);
    setOrder(null);
    setSongId(null);
    setFallbackIndex(0);
    setPeekState(FOLLOWING);
    peekFromRef.current = undefined;
    setLeaderSeen(false);
    setStandby(false);
    setLeaderId(null);
    setLeadTaken(null);
    setSaveState('idle');
    lastRef.current = null;
    trustedRef.current = null;
    lastFromBluetoothRef.current = false;
    remoteRef.current = null;
    liveLeadRef.current.clear();
    refusedRef.current.clear();
    heldBleRef.current = null;
    ledRef.current = false;
    placeRef.current = null;
    placeRead.current = false;
    keptRef.current = null;
    setGuest(null);
    setBandSong(null);
    setBandSongFrom(null);
    setResumedId(null);
    clickRef.current = null;
    setClick(null);
    setRtClock(null);
    playheadRef.current = null;
    setPlayheadState(null);
    countInRef.current = null;
    countInBleRef.current = false;
    heldCountInRef.current = null;
    bleCountRef.current = null;
    setCountInState(null);
    pingTimers.current.forEach(clearTimeout);
  }, [open]);

  useEffect(
    () => () => {
      if (pendingOrder.current) void flushRef.current(true);
      clearTimeout(saveTimer.current);
      pingTimers.current.forEach(clearTimeout);
    },
    [],
  );

  // Live opened (again): on the song where it was. Only this screen: nothing is sent, played or
  // counted in. A leader's state, now or later, wins over it.
  const resumeRef = useRef(resume);
  resumeRef.current = resume;
  const openAt = useCallback(
    (place: StagePlace | null) => {
      const id = place && findPlace(ordered, place, new Set(skippedRef.current));
      if (!place || !id) return;
      keptRef.current = place;
      placeRef.current = { songId: id, seq: place.seq };
      setSongId(id);
      setResumedId(id);
    },
    [ordered],
  );
  const openAtRef = useRef(openAt);
  openAtRef.current = openAt;
  const noSong = songId === null;
  // Who leads: before anything is drawn. A member: once it is known that no leader is here. With
  // one, only the leader says the song (one who hasn't moved is on the first, and says nothing).
  useLayoutEffect(() => {
    if (!open || !hasIds || placeRead.current) return;
    const look = () => {
      placeRead.current = true;
      const ref = resumeRef.current;
      if (ref && !lastRef.current && !placeRef.current) openAtRef.current(readPlace(ref, setlistId));
    };
    if (leads) return look();
    if (!noSong) {
      placeRead.current = true;
      return;
    }
    const timer = setTimeout(() => {
      if (leaderHereRef.current) placeRead.current = true;
      else look();
    }, RESUME_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [open, hasIds, leads, noSong, setlistId]);
  // The setlist kept on the phone still had the song, the one just read doesn't: the next one.
  useEffect(() => {
    if (resumedId && !lastRef.current && !ordered.some((s) => s.id === resumedId)) openAt(keptRef.current);
  }, [resumedId, ordered, openAt]);
  // Live open when the show starts: the song on screen counts from then (a place kept at the
  // soundcheck never comes back after the start).
  const [begun, setBegun] = useState(0);
  const start = resume?.start ?? null;
  useEffect(() => {
    const left = (start ?? 0) - Date.now();
    if (!open || left <= 0 || left > RESUME_MS) return;
    const timer = setTimeout(() => setBegun((n) => n + 1), left);
    return () => clearTimeout(timer);
  }, [open, start]);
  // The place, kept at every change of song (a peek is not one). Only the change dates it:
  // opening Live again and again doesn't make an old place last.
  const peeking = peekState.mode === 'peeking' && !isHeld(peekState);
  // An admin reading on their own while another leads: the band's song. They may lead next time.
  const placeSong = isLeader && !leads && peekState.mode === 'own' && bandSong ? bandSong : songId;
  const orderKey = ordered.map((s) => s.id).join();
  useEffect(() => {
    const ref = resumeRef.current;
    if (!open || !ref || !hasIds || !placeSong || peeking || !ordered.some((s) => s.id === placeSong)) return;
    const was = readPlace(ref, setlistId);
    writePlace(ref, {
      setlistId: setlistId ?? '',
      row: placeSong,
      order: ordered.map((s) => [s.id!, s.songId ?? '']),
      seq: lastRef.current?.seq ?? placeRef.current?.seq ?? 0,
      at: was?.row === placeSong ? was.at : Date.now(),
    });
    // `ordered` through its key: a new array with the same songs is no change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hasIds, placeSong, peeking, orderKey, setlistId, begun]);

  /**
   * Start or stop the click on the current song. The leader's reaches the
   * whole band; anyone else's stays on their own phone.
   */
  const setClickOn = useCallback(
    (on: boolean, opts?: { bpm: number; beats: number; bars?: number | null; groups?: number[] | null; startAt?: number }) => {
      const prev = clickRef.current;
      const state: ClickState = {
        seq: nextSeq(prev?.seq),
        from: clientId,
        on,
        bpm: opts?.bpm ?? prev?.bpm ?? 120,
        beats: opts?.beats ?? prev?.beats ?? 4,
        bars: opts?.bars ?? null,
        ...(opts?.groups?.length ? { groups: opts.groups } : !opts && prev?.groups ? { groups: prev.groups } : {}),
        startAt: opts?.startAt ?? nowMs() + (leads && on ? START_LEAD_MS : 0),
        songId: songId ?? ordered[index]?.id ?? null,
      };
      clickRef.current = state;
      setClick(state);
      if (leads) {
        // The same message on both paths (the members' parser reads the wire form, clickWire).
        const wire = clickWire(state);
        void channelRef.current?.send({ type: 'broadcast', event: CLICK_EVENT, payload: wire });
        blePublishLive(CLICK_EVENT, wire);
      }
    },
    [clientId, leads, songId, ordered, index, blePublishLive],
  );

  /**
   * Leader: a new playhead state (start, re-align, Hold, Stop), worked out
   * with playhead.ts; it reaches every phone in Stage mode. Anyone else's
   * stays on their own phone.
   */
  const setPlayhead = useCallback(
    /** `online`: not over Bluetooth, for a row its phones can't have. */
    (next: PlayheadState, online = false) => {
      // Switched off (follow_tempo): no playhead, here or sent.
      if (!followTempoOnRef.current) return;
      const state = { ...newerThan(next, playheadRef.current), from: clientId };
      playheadRef.current = state;
      setPlayheadState(state);
      if (state.on) setResumedId(null);
      if (leads) {
        void channelRef.current?.send({ type: 'broadcast', event: PLAYHEAD_EVENT, payload: state });
        if (!online) blePublishLive(PLAYHEAD_EVENT, state);
        // Play on a song no state carries yet (the leader opened Live and pressed Play): its song goes
        // out as a state too. Followers come back to a state after a long drop, or over Bluetooth, where
        // a playhead alone is not trusted to pick the song (follow-up 12-14). The song only: on the
        // song another leader already sent, Play must not take the lead from it (review on #586).
        if (state.on && state.songId && lastRef.current?.songId !== state.songId) {
          send({ songId: state.songId, order });
        }
      }
    },
    [clientId, leads, blePublishLive, send, order],
  );

  // The lead passes to this phone while the song is paused: the pause is its own from here (it
  // resumes it, tells who comes later, and the one who paused it can close Live).
  useEffect(() => {
    const head = playheadRef.current;
    if (leads && head?.paused && head.from !== clientId) setPlayhead(lastRef.current?.from === clientId && lastRef.current.songId !== head.songId ? stopPlayhead(head) : { ...head, seq: nextSeq(head.seq) });
    // Only as the lead passes, never at each other's pause: two leaders would answer each other for ever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leads]);

  /** Leader: a count-in (start or Stop) on every phone; anyone else's stays on their phone. */
  const setCountIn = useCallback(
    (next: CountInState) => {
      // Switched off (count_in): no count-in, here or sent.
      if (!countInOnRef.current) return;
      const state = { ...newerThan(next, countInRef.current), from: clientId };
      countInRef.current = state;
      countInBleRef.current = false;
      setCountInState(state);
      if (state.on) setResumedId(null);
      if (leads) {
        void channelRef.current?.send({ type: 'broadcast', event: COUNTIN_EVENT, payload: state });
        // No internet on stage: the same count for phones linked over Bluetooth, in its short form.
        blePublishLive(COUNTIN_EVENT, countInBleWire(state));
      }
    },
    [clientId, leads, blePublishLive],
  );

  // The count-in switched off (app_flags count_in) while one is there: it ends like a Stop. The
  // leader's phone says so on both paths, so a phone that has not read the switch yet stops too;
  // then every phone forgets it (no countdown, no button waiting for a count that won't come).
  useEffect(() => {
    if (countInOn) return;
    heldCountInRef.current = null;
    const count = countInRef.current;
    if (!count) return;
    if (isLeader && count.from === clientId && count.on) {
      const off = stopCountIn(count);
      void channelRef.current?.send({ type: 'broadcast', event: COUNTIN_EVENT, payload: off });
      blePublishLive(COUNTIN_EVENT, countInBleWire(off));
    }
    countInRef.current = null;
    countInBleRef.current = false;
    setCountInState(null);
  }, [countInOn, isLeader, clientId, blePublishLive]);

  // Follow the tempo switched off (app_flags follow_tempo) mid-song: the same, with the playhead.
  // The song, the click and the count-in go on as they are.
  useEffect(() => {
    if (followTempoOn) return;
    const head = playheadRef.current;
    if (!head) return;
    if (isLeader && head.from === clientId && inPlace(head)) {
      const off = stopPlayhead(head);
      void channelRef.current?.send({ type: 'broadcast', event: PLAYHEAD_EVENT, payload: off });
      blePublishLive(PLAYHEAD_EVENT, off);
    }
    playheadRef.current = null;
    setPlayheadState(null);
  }, [followTempoOn, isLeader, clientId, blePublishLive]);

  /** Make song `i` (in the live order) the current one. */
  const select = useCallback(
    (i: number) => {
      const clamped = Math.min(Math.max(0, i), Math.max(0, ordered.length - 1));
      const id = ordered[clamped]?.id ?? null;
      setFallbackIndex(clamped);
      setSongId(id);
      setResumedId(null);
      // Another song: the playhead stops, a pause is forgotten (for everyone, when the leader moves).
      const head = playheadRef.current;
      if (head && inPlace(head) && head.songId !== id && (leads || head.from === clientId)) setPlayhead(stopPlayhead(head));
      const count = countInRef.current;
      if (count?.on && count.songId !== id && (leads || count.from === clientId)) setCountIn(stopCountIn(count));
      if (leads) {
        send({ songId: id, order });
      } else if (peekRef.current.mode !== 'own' && (cutRef.current || (isHeld(peekRef.current) && !leaderHereRef.current))) {
        // No signal here: the step stays, before the channel has noticed too (the walk of Dec 28, X1).
        if (peekRef.current.mode === 'following') peekFromRef.current = ordered[index]?.id ?? null;
        setPeekState(hold(peekRef.current));
      } else if (!leaderHereRef.current && peekRef.current.mode !== 'own') {
        // No leader on the channel or linked (offline, say): nobody to come back to, so
        // a step moves this phone on its own, like "Stay here"; Follow (one tap) once a leader is
        // here. Not back by itself: a leader's re-sent state may be stale, another leader's, or
        // a copy dropped as already applied (Codex on #584).
        peekFromRef.current = undefined;
        setPeekState(stayHereState(peekRef.current));
      } else {
        // Stepping on your own is a peek; the screen comes back by itself
        // (v1 too since the audit of 12-15, C-1: a member who tapped Next
        // stayed on the old song mid-set without noticing).
        if (peekRef.current.mode === 'following') peekFromRef.current = ordered[index]?.id ?? null;
        setPeekState(peek(peekRef.current, Date.now(), peekMs));
      }
    },
    [ordered, index, leads, send, order, setPlayhead, setCountIn, clientId, peekMs, setPeekState],
  );

  /** Everything this phone holds of a song's old row, on its new one. */
  const toRow = (from: string, to: string): string[] | null => {
    const { now, first } = rowsRef.current;
    now.set(from, to);
    first.set(to, first.get(from) ?? from);
    if (rowsRef.current.coming?.row === to) rowsRef.current.coming = null;
    const on = <S extends { songId?: string | null }>(s: S): S => (s.songId === from ? { ...s, songId: to } : s);
    const id = (x: string | null) => (x === from ? to : x);
    const ids = (list: string[]) => (list.includes(from) ? (list.includes(to) ? list.filter((x) => x !== from) : list.map((x) => (x === from ? to : x))) : list);
    setSongId((x) => (x === from || (x === null && shownId === from) ? to : x));
    if (pendingOrder.current) pendingOrder.current = ids(pendingOrder.current);
    let next = order && ids(order);
    // As saved, without the places given here.
    const saved = songs.map((s) => s.id!);
    const setOf = seenRef.current.rows.find((s) => s.id === from)?.setNumber;
    const placed = placedRef.current;
    // Added again it goes last, with nothing after it: tonight it is where it was, and what came after it still does.
    if (next && placed && order === placed.ids) {
      const sets = new Map(placed.sets);
      sets.set(to, sets.has(from) ? sets.get(from) : setOf);
      sets.delete(from);
      placedRef.current = { ids: next, sets, on: saved };
    } else if (!next && saved[saved.length - 1] === to) {
      const at = keepPlaces(seenRef.current.rows, inSetlist.slice(0, -1)).map((s) => (s.id === from ? to : s.id!)).filter((x) => saved.includes(x));
      if (at.includes(to) && !sameOrder(at, saved)) {
        next = at;
        placedRef.current = { ids: at, sets: new Map([[to, setOf]]), on: saved };
      }
    }
    setOrder(next);
    setBandSong(id);
    setResumedId(id);
    setGuest((g) => (g?.id === from ? null : g));
    if (peekFromRef.current === from) peekFromRef.current = to;
    for (const ref of [lastRef, trustedRef, remoteRef, heldBleRef]) if (ref.current) ref.current = on(ref.current);
    if (placeRef.current) placeRef.current = placeRef.current.songId === from ? { ...placeRef.current, songId: to } : placeRef.current;
    if (heldCountInRef.current) heldCountInRef.current = on(heldCountInRef.current);
    if (playheadRef.current?.songId === from) setPlayheadState((playheadRef.current = on(playheadRef.current)));
    if (countInRef.current?.songId === from) setCountInState((countInRef.current = on(countInRef.current)));
    setPutBack({ from, to });
    return next;
  };
  const toRowRef = useRef(toRow);
  toRowRef.current = toRow;
  const putBackRef = useRef<{ from: string; to: string } | null>(null);
  // Put back while the band is on it: onto the new row, before anything is drawn. The leader tells the band, and
  // says again what plays, on the new row (an app that doesn't know of it stops at a song it doesn't have).
  useLayoutEffect(() => {
    const held = new Set([shownId, remoteRef.current?.songId, playheadRef.current?.songId, countInRef.current?.songId].filter((x): x is string => !!x));
    for (const from of held) {
      const to = newRow(from);
      if (!to) continue;
      const next = toRow(from, to);
      if (!leads || from !== shownId) continue;
      putBackRef.current = { from, to };
      send({ songId: to, order: next });
      if (canEdit && setlistId && next && placedRef.current?.ids === next) {
        pendingOrder.current = next;
        clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => void flushRef.current(false), PUT_BACK_SAVE_MS);
      }
      const head = playheadRef.current;
      if (head && inPlace(head) && head.songId === to && head.from === clientId) setPlayhead({ ...head, seq: nextSeq(head.seq) }, true);
    }
    // Only as the setlist changes: the rest is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inSetlist]);
  // The song on screen has just been removed: it is this phone's song from here, said to the band by the leader.
  useEffect(() => {
    if (!goneId || backId) return;
    if (!songId) setSongId(goneId);
    if (leads) send({ songId: goneId, order });
    // Once, as it leaves the setlist: a move from there says the rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goneId]);
  // What this phone has seen, for the next change (written after what is above has read it).
  const screenId = ordered[index]?.id ?? null;
  const seenOpen = useRef(false);
  useLayoutEffect(() => {
    if (open !== seenOpen.current) seenRef.current = { rows: [], shown: null, since: Date.now() };
    seenOpen.current = open;
    if (!open) return;
    // As it was in the setlist, not with the words said in its artist's place.
    const rows = ordered.map((s) => (gone && s.id === gone.id ? gone : s));
    seenRef.current = { ...seenRef.current, rows: keepPlaces(seenRef.current.rows, rows), shown: screenId };
  }, [open, ordered, gone, screenId]);

  const skippedSet = useMemo(() => new Set(skipped), [skipped]);
  // Prev / Next step over the songs struck off.
  // The setlist's song left for a spare: where Next goes back.
  const leftRef = useRef<string | null>(null);
  const onSpare = !!ordered[index]?.spare;
  if (!onSpare && ordered[index]?.id) leftRef.current = ordered[index].id!;
  const left = onSpare ? leftRef.current : null;
  const placed = useMemo(() => (left ? ordered.map((s) => (s.id === left ? { ...s, back: true } : s)) : ordered), [ordered, left]);
  const go = useCallback((delta: number) => select(stepOver(placed, index, delta, skippedSet)), [select, placed, index, skippedSet]);

  /**
   * "Start from the top" after Live opened where it was: the leader takes the
   * band to the first song; anyone else only this phone, to the leader's song
   * when it is known ("Follow leader").
   */
  const startOver = useCallback(() => {
    if (leads) {
      select(Math.max(0, ordered.findIndex((s) => !!s.id && !skippedSet.has(s.id))));
      return;
    }
    setResumedId(null);
    const remote = remoteRef.current;
    if (leaderElsewhereRef.current && remote) {
      setPeekState(FOLLOWING);
      applyRemote(remote);
      return;
    }
    if (resumeRef.current) writePlace(resumeRef.current, null);
    placeRef.current = null;
    setSongId(null);
  }, [leads, select, ordered, skippedSet, applyRemote, setPeekState]);

  /** Leader: strike song `i` off tonight's set (or bring it back). Not saved to the setlist. */
  const toggleSkip = useCallback(
    (i: number) => {
      const id = ordered[i]?.id;
      if (!leads || !id) return;
      const next = skippedRef.current.includes(id) ? skippedRef.current.filter((x) => x !== id) : [...skippedRef.current, id];
      setSkipped(next);
      writeSkipped(eventId, next);
      send({ songId: songId ?? ordered[index]?.id ?? null, order });
    },
    [ordered, leads, setSkipped, eventId, send, songId, index, order],
  );

  /**
   * Following again: the leader's last state is the song. A leader that never sent one (12-14: back
   * from a peek, the follower stayed on the song it looked at, its line dark): the song its playhead
   * plays, else where the peek began. The state wins over a playhead (its stop may have been lost).
   */
  const backToLeader = useCallback(
    (from?: string | null) => {
      // The stage manager leads: an old peek (from before it was made one) takes it nowhere.
      if (leads) return;
      const remote = remoteRef.current;
      if (remote) {
        applyRemote(remote);
        return;
      }
      // Only a playhead from the live channel: over Bluetooth its songs were not checked (an older
      // setlist, a clock off) the way a song state is (#288, Codex on #584).
      const head = playheadOnlineRef.current && bleStatusRef.current !== 'outdated' ? playheadRef.current : null;
      if (head && inPlace(head) && head.from !== clientId && head.songId) setSongId(head.songId);
      else if (from !== undefined) setSongId(from);
    },
    [applyRemote, clientId, leads],
  );

  const setFollowing = useCallback(
    (on: boolean) => {
      setPeekState(on ? followAgain(peekRef.current) : stayHereState(peekRef.current));
      if (!on) return;
      const from = peekFromRef.current;
      peekFromRef.current = undefined;
      backToLeader(from);
    },
    [backToLeader, setPeekState],
  );

  /** Live v2, peeking: "Stay here" (on your own until Follow is tapped). */
  const stayHere = useCallback(() => {
    if (peekRef.current.mode !== 'peeking') return;
    setPeekState(stayHereState(peekRef.current));
  }, [setPeekState]);

  /** Live v2, peeking: any touch (scroll, tap) restarts the countdown. */
  const touchPeek = useCallback(() => {
    if (peekRef.current.mode !== 'peeking') return;
    setPeekState(touchPeekState(peekRef.current, Date.now(), peekMs));
  }, [peekMs, setPeekState]);

  // The peek's countdown: when it ends, back to the leader's song (and position: the playhead is shared).
  useEffect(() => {
    if (peekState.mode !== 'peeking' || peekState.until === null) return;
    const timer = setTimeout(() => {
      const next = expirePeek(peekRef.current, Date.now());
      if (next === peekRef.current) return;
      setFollowing(true);
    }, Math.max(0, peekState.until - Date.now()));
    return () => clearTimeout(timer);
  }, [peekState, setFollowing]);

  /** Leader: move a song in the setlist; saved shortly after the last move. */
  const moveRef = useRef<(from: number, to: number) => void>(() => undefined);
  const orderedRef = useRef<readonly { id?: string }[]>([]);
  const move = useCallback(
    (from: number, to: number) => {
      if (!canEdit || !setlistId) return;
      // A locked phone changes nobody's setlist: the row stays where it was, until the unlock.
      const [row, at] = [ordered[from]?.id, ordered[to]?.id];
      const later = () => {
        const now = orderedRef.current;
        const [f, t] = [now.findIndex((s) => s.id === row), now.findIndex((s) => s.id === at)];
        if (row && at && f >= 0 && t >= 0) moveRef.current(f, t);
      };
      if (lockGate(later)) return;
      const next = moveItem(ordered, from, to);
      if (next === ordered) return;
      const ids = next.map((s) => s.id).filter((id): id is string => !!id);
      if (ids.length !== next.length) return;
      // A song just added on stage isn't shown until the reload: it keeps its
      // place (after the song before it in the live order) in what is sent and saved.
      if (baseRows(saveCtx.current.songs) && order) {
        const shown = new Set(ids);
        order.forEach((id, i) => {
          if (shown.has(id) || !addedBase.current?.added.has(id)) return;
          const before = order.slice(0, i).reverse().find((x) => shown.has(x));
          ids.splice(before ? ids.indexOf(before) + 1 : 0, 0, id);
          shown.add(id);
        });
      }
      refusedOver.current = null;
      setOrder(ids);
      send({ songId: songId ?? ordered[index]?.id ?? null, order: ids });
      setSaveState('saving');
      pendingOrder.current = ids;
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void flushSave(false), SAVE_DELAY_MS);
    },
    [canEdit, setlistId, ordered, order, send, songId, index, flushSave, baseRows],
  );
  moveRef.current = move;
  orderedRef.current = ordered;

  /**
   * Leader: make row `id` the current song with this live `order` (a song
   * just added on stage, whose row the others are still loading).
   */
  const jumpTo = useCallback(
    (id: string, nextOrder: string[], rows?: StoredRow[]) => {
      if (!leads) return;
      if (rows) rememberAdded(rows);
      setOrder(nextOrder);
      setSongId(id);
      send({ songId: id, order: nextOrder });
    },
    [leads, send, rememberAdded],
  );

  /** A song is being added on stage: order saves wait until the returned release is called. */
  const holdOrderSaves = useCallback(() => {
    addsInFlight.current += 1;
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      addsInFlight.current = Math.max(0, addsInFlight.current - 1);
    };
  }, []);

  /** The last move's order not saved yet (null: none). */
  const pendingOrderNow = useCallback(() => pendingOrder.current, []);
  /**
   * The order was saved another way (the Regia's added song): its pending
   * save is dropped, only if it is still `ids` (what was pending when that
   * save started); a move made since is still saved.
   */
  const dropPendingOrder = useCallback((ids: string[] | null) => {
    if (!ids || pendingOrder.current !== ids) return;
    clearTimeout(saveTimer.current);
    pendingOrder.current = null;
    setSaveState((s) => (s === 'saving' ? 'saved' : s));
  }, []);
  /**
   * A move made while a song added on stage was saving: its order (with the
   * new row in it) is saved against `rows`, the setlist as stored after the
   * add, not the songs loaded before it.
   */
  const rebasePendingOrder = useCallback(
    (ids: string[], rows: StoredRow[]) => {
      if (!canEdit) return;
      rememberAdded(rows);
      pendingOrder.current = ids;
      setSaveState('saving');
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void flushSave(false), SAVE_DELAY_MS);
    },
    [canEdit, flushSave, rememberAdded],
  );

  /** Send the Regia's state to everyone in Stage mode. */
  const sendRegia = useCallback((payload: unknown) => {
    void channelRef.current?.send({ type: 'broadcast', event: REGIA_EVENT, payload });
  }, []);

  /** Send the rehearsal session to everyone in Live mode (leader). */
  const sendSession = useCallback((payload: unknown) => {
    void channelRef.current?.send({ type: 'broadcast', event: SESSION_EVENT, payload });
  }, []);

  // The click leader's clock: Realtime or Bluetooth, whichever measured it with the shorter round trip.
  const clickLeader = click && click.from !== clientId ? click.from : null;
  const bestClock = pickClock(clickLeader, rtClock, ble.clock);
  const clickOffset = bestClock?.offset ?? 0;
  // The playhead's sender is measured the same way (usually the same leader).
  const playheadPeer = playhead && playhead.from !== clientId ? playhead.from : null;
  const playheadOffset = pickClock(playheadPeer, rtClock, ble.clock)?.offset ?? 0;
  const countInPeer = countIn && countIn.from !== clientId ? countIn.from : null;
  const countInClock = pickClock(countInPeer, rtClock, ble.clock);
  const countInOffset = countInClock?.offset ?? 0;
  // A count that came over Bluetooth only, its leader's clock no longer measured (Bluetooth
  // starting again, say): off the screen rather than counted on this phone's own clock.
  const countInShown = countIn && countInPeer && countIn.on && countInBleRef.current && !countInClock ? null : countIn;
  // The leader's clock measured (or measured again): a count-in held for it shows now.
  useEffect(() => {
    retryHeldCountInRef.current();
  }, [rtClock, ble.clock]);

  // The leader's phone is reachable: on the channel, or linked over Bluetooth.
  // Linked in any of its states (signed, an older app's, not checkable yet: #288).
  const bleLinked = !leads && linkedOverBle(ble.status);
  // On the channel only while this phone is (its internet gone, no leave reaches it: Codex on #584).
  // Or its live state or beat just heard, its presence not in yet (presence can lag the first
  // state; then "left Live" showed on a phone that was following it). A leave still wins.
  const leaderOnline = connected && (rtLeaders.size > 0 || leadFresh);
  const leaderHere = !leads && (leaderOnline || bleLinked);
  leaderHereRef.current = leaderHere;
  const appOffline = useAppOffline();
  const cut = appOffline && !leads && !bleLinked;
  cutRef.current = cut;
  // Looking at another song as the signal goes: it stays there. Back, with a leader to follow: the 8 s start, and say so.
  // Whoever touched nothing is following all along.
  useEffect(() => {
    if (peekState.mode !== 'peeking') return;
    if (cut) setPeekState(hold(peekState));
    else if (isHeld(peekState) && (leads || leaderHere)) setPeekState(peek(peekState, Date.now(), peekMs));
  }, [cut, leads, leaderHere, peekState, peekMs, setPeekState]);
  /**
   * Nobody has led for as long as a quiet leader is still waited for: whoever may lead is asked to (E7).
   * A blip of anybody's signal, or the leader opening Live again, is over before that.
   */
  const [leadOpen, setLeadOpen] = useState(false);
  const mayTake = isLeader && standby;
  useEffect(() => {
    setLeadOpen(false);
    if (!open || !mayTake || leaderHere) return;
    const timer = setTimeout(() => setLeadOpen(true), LIVE_LEAD_FRESH_MS);
    return () => clearTimeout(timer);
  }, [open, mayTake, leaderHere]);
  /** A member back at their own song while the leader here is on another: never moved, told. */
  // Only from a leader still here: another one, silent, is on the first song.
  const songSaid = leaderHere && !!bandSong && !!bandSongFrom && rtLeaders.has(bandSongFrom);
  const leaderElsewhere = !leads && songSaid && !!resumedId && bandSong !== resumedId && ordered.some((s) => s.id === bandSong);
  leaderElsewhereRef.current = leaderElsewhere;
  // The leader's phone in Bluetooth reach, its songs followed or not: a phone with an older
  // setlist ('outdated') is linked too, and the leader's click, playhead and count-in reach it.
  const bleNear = !leads && bleInReach(ble.status);

  // No internet path to the leader, and its Bluetooth link gone a while: stop
  // showing its click and playhead (like the channel does when it leaves).
  // Cleared, not stopped, so the leader back in reach catches up at once.
  // Only a link gone counts: a leader in reach whose setlist this phone lacks keeps its beat here.
  const remoteRunning = !!(click && click.from !== clientId && click.on) || !!(playhead && playhead.from !== clientId && inPlace(playhead));
  useEffect(() => {
    if (leads || leaderOnline || bleNear || !remoteRunning) return;
    const timer = setTimeout(() => {
      if (clickRef.current && clickRef.current.from !== clientId) {
        clickRef.current = null;
        setClick(null);
      }
      if (playheadRef.current && playheadRef.current.from !== clientId) {
        playheadRef.current = null;
        setPlayheadState(null);
      }
    }, BLE_LEADER_GONE_MS);
    return () => clearTimeout(timer);
  }, [leads, leaderOnline, bleNear, remoteRunning, clientId]);
  // A paused song never ends by itself: its leader's phone died and another one leads now
  // (the same person, Live opened again), nobody is paused any more.
  const pausedBy = playhead?.paused && playhead.from !== clientId ? playhead.from : null;
  const pauseOrphan = !!pausedBy && !rtLeaders.has(pausedBy) && presenceGoneRef.current.has(pausedBy) && (leads || rtLeaders.size > 0);
  useEffect(() => {
    // The lead just passed to this phone and it made the pause its own (above): that one stays.
    if (!pauseOrphan || playheadRef.current?.from === clientId) return;
    playheadRef.current = null;
    setPlayheadState(null);
  }, [pauseOrphan, clientId]);
  // The band moved to another song after the pause (an older app stops only what plays): forgotten.
  // Here for whoever leads; a member's phone does it as the leader's state comes in (receive).
  const pauseLeft = leads && !!playhead?.paused && lastRef.current?.from === clientId && lastRef.current.songId !== playhead.songId;
  useEffect(() => {
    if (pauseLeft && playheadRef.current) setPlayhead(stopPlayhead(playheadRef.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the band leaves the paused song
  }, [pauseLeft]);
  // The same for its count-in that came over Bluetooth only. Meanwhile the count has run on
  // the shared clock and ended on its own (it is worked out from its start, never frozen);
  // this forgets it, so the leader back in reach starts from what its phone serves then.
  // A count that came on the channel is left as it always was.
  const remoteCounting = !!(countIn && countIn.from !== clientId && countIn.on);
  useEffect(() => {
    if (leads || leaderOnline || bleNear || !remoteCounting) return;
    const timer = setTimeout(() => {
      heldCountInRef.current = null;
      if (!countInBleRef.current || !countInRef.current || countInRef.current.from === clientId) return;
      countInRef.current = null;
      countInBleRef.current = false;
      setCountInState(null);
    }, BLE_LEADER_GONE_MS);
    return () => clearTimeout(timer);
  }, [leads, leaderOnline, bleNear, remoteCounting, clientId]);

  /**
   * Take the lead (C-3): this admin's phone leads from now on, from the song
   * the band is on; the leader before it goes to standby when the state lands.
   */
  const takeoverRef = useRef(false);
  const takeLead = useCallback(() => {
    if (!isLeader) return;
    setStandby(false);
    setLeadTaken(null);
    setPeekState(FOLLOWING);
    peekFromRef.current = undefined;
    send({ songId: songId ?? ordered[index]?.id ?? null, order });
    takeoverRef.current = true;
  }, [isLeader, setStandby, setPeekState, send, songId, ordered, index, order]);
  // The takeover over Bluetooth too (Codex audit 12-17, 03 #2): `send` above ran with this render's
  // Bluetooth, a follower's, which serves nothing. Once this phone leads, its state goes out there
  // (before Bluetooth is up as leader it waits and is served first, instead of "leading nothing").
  useEffect(() => {
    if (!leads || !takeoverRef.current) return;
    takeoverRef.current = false;
    const own = lastRef.current;
    if (own && own.from === clientId) blePublish(own);
  }, [leads, blePublish, clientId]);

  // Named once the name is in (presence or the new leader's beat), the same object until then.
  const leadTakenName = leadTaken ? names[leadTaken.by] ?? null : null;
  const leadTakenShown = useMemo(
    () => (leadTaken ? { name: leadTakenName, at: leadTaken.at } : null),
    [leadTaken, leadTakenName],
  );

  return {
    /** The setlist in its live order. */
    songs: placed,
    /** The setlist as stored (its saved order). */
    savedSongs: songs,
    pendingOrder: pendingOrderNow,
    dropPendingOrder,
    rebasePendingOrder,
    holdOrderSaves,
    sendSession,
    /** This app's id on the channel (one per Stage mode session). */
    clientId,
    sendRegia,
    jumpTo,
    /** The current song's row id (null before the first song). */
    currentId: ordered[index]?.id ?? null,
    index,
    select,
    go,
    /** Live opened on the song where it was, not moved yet: say so, with the way back to the top. */
    resumed: !!resumedId && ordered[index]?.id === resumedId && (leaderElsewhere || (index > 0 && (leads || !songSaid))),
    leaderElsewhere,
    startOver,
    /** The song on screen was removed from the setlist: it stays until the leader moves on. Its title, to say so. */
    removed: said ? gone?.title ?? null : null,
    /** Removed and put back while the band was on it: its row, before and now (useStageRegia: the file goes on). */
    putBack,
    rowHere,
    rowKey,
    following,
    setFollowing,
    /** Live v2 is on for this band on this phone (band flag live_v2). */
    v2,
    /** Live v2: following / peeking / on your own, and (peeking) when the screen comes back (Date.now ms). */
    followMode: peekState.mode,
    peekUntil: peekState.until,
    stayHere,
    touchPeek,
    /** A leader's state has arrived since Stage mode opened. */
    leaderSeen,
    /** Members: the leader's phone is in Stage mode and reachable (channel or Bluetooth), song picked or not. */
    leaderHere,
    /** The live channel is connected. */
    connected,
    /** Bluetooth link (native apps): leading, searching, connected… */
    bluetooth: ble.status,
    /** Leader: phones linked over Bluetooth. */
    bluetoothFollowers: ble.followers,
    /** Leader: leading over Bluetooth with no key pair (the status line says so). */
    bluetoothUnsigned: ble.unsigned,
    /** Allow Bluetooth / turn it on (the status line's button). */
    fixBluetooth: ble.fix,
    /** This phone leads now (may lead, and not on standby: C-3). */
    isLeader: leads,
    /** An admin's phone following another leader: it may Take the lead (C-3). */
    canTakeLead: mayTake,
    /** …and nobody leads, for long enough to say so. */
    leadOpen: leadOpen && mayTake && !leaderHere,
    takeLead,
    /** The followed leader's first name, when known (C-4). */
    leaderName: leaderId ? names[leaderId] ?? null : null,
    leaderId,
    countsInSaid,
    tellCountsIn,
    /** This phone's lead was taken: by whom (first name) and when (C-3). */
    leadTaken: leadTakenShown,
    /** The leader may also save to the setlist and the band's settings (an admin; not a member named stage manager). */
    canEdit,
    /** Reordering needs saved rows (a band setlist with row ids), and someone who may save them. */
    canReorder: canEdit && !!setlistId && hasIds && ordered.every((s) => !!s.songId),
    move,
    saveState,
    /** Songs struck off tonight (row ids). */
    skipped: skippedSet,
    /** The leader can strike songs off (saved rows with ids). */
    canStrike: leads && hasIds,
    toggleSkip,
    /** Visual metronome: the newest click, whose it is, and the clock offset to use. */
    click: {
      state: click,
      mine: !!click && click.from === clientId,
      offset: click && click.from !== clientId ? clickOffset : 0,
      setOn: setClickOn,
    },
    /**
     * Follow the tempo: the newest playhead (playhead.ts), whose it is, the
     * clock offset to use with it, and (leader) how to send a new one.
     */
    playhead: {
      state: playhead,
      mine: !!playhead && playhead.from === clientId,
      offset: playheadOffset,
      set: setPlayhead,
      clientId,
    },
    /** The count-in (countIn.ts): newest state, whose, offset, and (leader) send. */
    countIn: {
      state: countInShown,
      mine: !!countIn && countIn.from === clientId,
      offset: countInOffset,
      set: setCountIn,
    },
  };
}

export type StageLive<T extends LiveSongRef = LiveSongRef> = ReturnType<typeof useStageLive<T>>;
