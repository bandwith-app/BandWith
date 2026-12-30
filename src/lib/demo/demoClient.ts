/**
 * Demo mode: an in-memory stand-in for the Supabase client, used only in
 * development (see `isDemoMode` in ../supabase.ts). It implements the subset
 * of supabase-js the app calls: the PostgREST query builder (filters, order,
 * limit, embedded relations), auth, realtime channels, storage, functions and
 * RPCs. Data comes from ./seed.ts and is kept in localStorage so changes
 * survive a reload; signing out wipes it.
 */
import { Capacitor } from '@capacitor/core';
import { buildSeed, DEMO_USER, type DemoDB, type Row } from './seed';
import { demoInvoke } from './demoFunctions';
import { demoInvitationRpc } from './demoInvitations';
import { demoBandLinkRpc, demoLinkDecide, type DemoLinkCtx } from './demoBandLink';
import { voicesKey } from '@/lib/voicesKey';
import { toLocalDateString, todayLocal } from '@/lib/dates';
import { memberStatsFromRows } from '@/lib/memberStats';
import { daysOf, nextDayOf } from '@/lib/recurrenceSkips';
import { demoKeepNights, demoKeptNights } from './demoNights';
import { demoAnswerNight, demoCantNights, demoNightsFollow } from './demoOneNight';
import { freeSlotsFromRows, type MemberCommitment } from '@/lib/freeSlots';
import { billingOf, computeEntitlements, entitlementsRow, limitFor, resolvePlan, type BandPlanRow, type Entitlements, type LimitKey } from '@/lib/plans';
import { reportPlanLimit } from '@/lib/planLimit';
import { isDateHoldType, isQuoteStageEvent } from '@/lib/dateHoldRules';
import { isCancelledStatus } from '@/lib/eventStatus';
import { applyDemoFixtures, demoFileUrl } from './fixtures/tempoTestSong';
import { demoScoreFiles, demoScoreRpc } from './fixtures/demoScores';
import { demoPageFiles, demoPagesRpc } from './demoPages';
import { realName } from '@/lib/personName';
import { demoResidencyRpc } from './demoResidency';
import { demoPlugInsRpc } from './demoPlugIns';
import { demoStageRpc, demoStageVersion } from './demoStage';
import { demoHoldSaid, demoRemindRpc } from './demoRemind';
import { demoModerationRpc, isDemoBlocked, demoWordsRefusal } from './demoModeration';
import { demoAnswerOwnInvite } from './demoAnswerOwnInvite';
import { demoCopySong } from './demoCopySong';
import { demoTwoFiles } from './demoSongFiles';
import { demoMySongsRpc, keepBarSigns } from './demoMySongs';
import { demoNewClientName, demoQuoteAnswersRpc } from './demoQuoteAnswers';
import { previousOtherReceived } from '@/lib/otherReceived';
import { demoBalanceDay, demoGigDayMoved, demoOtherOn, demoPageOut, demoQuoteChangeRpc, demoQuoteHasMoney } from './demoQuoteChange';

// v5: song suggestions (108) refer to seed songs added with them.
// v7: rider/stage/money waves 1–2 seed (stage extras, day of show, payouts).
const DB_KEY = 'bw-demo-db-v7';
const SESSION_KEY = 'bw-demo-session';

// ---------------------------------------------------------------- storage --

const readLS = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const writeLS = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: demo still works in memory */
  }
};

let db: DemoDB | null = null;
const getDB = (): DemoDB => {
  if (db) return db;
  const raw = readLS(DB_KEY);
  if (raw) {
    try {
      db = JSON.parse(raw) as DemoDB;
      // Tables added to the seed after this demo was saved start seeded.
      const seed = buildSeed();
      for (const t of Object.keys(seed)) if (!(t in db)) db[t] = seed[t];
      // A test fixture this device asked for (live v2 part T's emulator gate).
      if (applyDemoFixtures(db)) persist();
      else demoKeepNights(db);
      return db;
    } catch {
      /* corrupt: reseed */
    }
  }
  db = buildSeed();
  applyDemoFixtures(db);
  persist();
  return db;
};
const persist = () => {
  if (!db) return;
  demoKeepNights(db);
  demoNightsFollow(db);
  writeLS(DB_KEY, JSON.stringify(db));
};
const table = (name: string): Row[] => {
  const d = getDB();
  if (!d[name]) d[name] = [];
  return d[name];
};

/** n random hex digits from the browser's crypto (demo tokens, codes, keys). */
const randomHex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b & 15).toString(16)).join('');

// Old WebViews lack randomUUID; getRandomValues is there everywhere crypto is.
const uuid = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => randomHex(1));

const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

// ------------------------------------------------------- relation helpers --

/** FK column name → table it points to. */
const FK_TABLE: Record<string, string> = {
  user_id: 'profiles',
  invited_by: 'profiles',
  assigned_to: 'profiles',
  proposed_by: 'profiles',
  created_by: 'profiles',
  sender_id: 'profiles',
  added_by: 'profiles',
  accepted_by: 'profiles',
  reviewed_by: 'profiles',
  band_id: 'bands',
  event_id: 'events',
  song_id: 'songs',
  chat_id: 'chats',
  poll_id: 'rehearsal_polls',
  option_id: 'rehearsal_poll_options',
  setlist_id: 'setlists',
  quote_id: 'quotes',
  proposal_id: 'song_proposals',
  reply_to_id: 'messages',
};

/** Table → the FK column other tables use to point at it. */
const BACK_FK: Record<string, string> = {
  profiles: 'user_id',
  bands: 'band_id',
  events: 'event_id',
  songs: 'song_id',
  chats: 'chat_id',
  rehearsal_polls: 'poll_id',
  rehearsal_poll_options: 'option_id',
  setlists: 'setlist_id',
  quotes: 'quote_id',
  song_proposals: 'proposal_id',
  rehearsal_notes: 'note_id',
  song_scores: 'song_id',
  song_pages: 'song_id',
};

const KNOWN_TABLES = new Set([...Object.values(FK_TABLE), ...Object.keys(BACK_FK)]);

interface SelectField {
  kind: 'star' | 'col' | 'rel';
  name: string; // column or relation token
  alias?: string;
  hint?: string;
  inner?: boolean;
  children?: SelectField[];
}

/** Split on top-level commas (ignores commas inside parentheses and "quoted values"). */
const splitTop = (s: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  let quoted = false;
  let escaped = false;
  for (const ch of s) {
    if (quoted) {
      cur += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
};

const parseSelect = (s: string | undefined): SelectField[] => {
  if (!s || !s.trim()) return [{ kind: 'star', name: '*' }];
  return splitTop(s.replace(/\s+/g, ' ')).map((tok): SelectField => {
    const paren = tok.indexOf('(');
    if (paren === -1) {
      if (tok === '*') return { kind: 'star', name: '*' };
      const [a, b] = tok.split(':').map((x) => x.trim());
      const name = (b ?? a).split('::')[0];
      return { kind: 'col', name, alias: b ? a : undefined };
    }
    const head = tok.slice(0, paren).trim();
    const body = tok.slice(paren + 1, tok.lastIndexOf(')'));
    let alias: string | undefined;
    let rel = head;
    if (head.includes(':')) {
      [alias, rel] = head.split(':').map((x) => x.trim());
    }
    const [name, ...hints] = rel.split('!').map((x) => x.trim());
    const inner = hints.includes('inner');
    const hint = hints.find((h) => h !== 'inner' && h !== 'left');
    return { kind: 'rel', name, alias, hint, inner, children: parseSelect(body) };
  });
};

/** Resolve an embedded relation for one row. Returns undefined when unknown. */
const resolveRelation = (srcTable: string, row: Row, f: SelectField): Row | Row[] | null => {
  let target = f.name;
  let fkCol: string | undefined;

  if (!KNOWN_TABLES.has(target) && FK_TABLE[target]) {
    // `alias:fk_column(...)` form
    fkCol = target;
    target = FK_TABLE[target];
  }
  if (f.hint) {
    const h = f.hint.replace(new RegExp(`^${srcTable}_`), '').replace(/_fkey$/, '');
    if (h in row) fkCol = h;
  }

  // Many-to-one: the row carries the FK.
  if (!fkCol) {
    const singular = BACK_FK[target];
    if (singular && singular in row) fkCol = singular;
    else if (target === 'profiles' && 'id' in row && srcTable === 'auth_users') fkCol = 'id';
  }
  if (fkCol) {
    const id = row[fkCol];
    if (id == null) return null;
    return table(target).find((r) => r.id === id) ?? null;
  }

  // One-to-many: target rows point back at this row.
  const back = BACK_FK[srcTable];
  // A table whose key is the song itself (song_scores) has no id.
  if (back) return table(target).filter((r) => r[back] === (row.id ?? row[back]));
  return null;
};

/** A column, or a key of a JSON one (`change->>status`). */
const columnOf = (row: Row, name: string): unknown => {
  const [col, key] = name.split('->>');
  const v = row[col];
  if (key === undefined) return v;
  const at = v?.[key];
  return at == null || typeof at === 'string' ? at : typeof at === 'object' ? JSON.stringify(at) : String(at);
};

const project = (srcTable: string, row: Row, fields: SelectField[]): Row | null => {
  const out: Row = {};
  for (const f of fields) {
    if (f.kind === 'star') Object.assign(out, clone(row));
    else if (f.kind === 'col') out[f.alias ?? f.name] = clone(columnOf(row, f.name) ?? null);
  }
  for (const f of fields) {
    if (f.kind !== 'rel') continue;
    const key = f.alias ?? f.name;
    const targetTable = !KNOWN_TABLES.has(f.name) && FK_TABLE[f.name] ? FK_TABLE[f.name] : f.name;
    const rel = resolveRelation(srcTable, row, f);
    if (Array.isArray(rel)) {
      const items = rel.map((r) => project(targetTable, r, f.children!)).filter(Boolean) as Row[];
      if (f.inner && items.length === 0) return null;
      out[key] = items;
    } else if (rel) {
      out[key] = project(targetTable, rel, f.children!);
    } else {
      if (f.inner) return null;
      out[key] = null;
    }
  }
  return out;
};

// ----------------------------------------------------------------- filters --

type Pred = (row: Row) => boolean;

const coerce = (v: any): any => {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
};
const cmp = (a: any, b: any) => {
  if (a == null || b == null) return NaN;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b);
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
};
const likeToRe = (pattern: string, ci: boolean) =>
  new RegExp(
    '^' + String(pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$',
    ci ? 'i' : ''
  );
const containsVal = (have: any, want: any): boolean => {
  if (Array.isArray(want)) return Array.isArray(have) && want.every((w) => have.includes(w));
  if (want && typeof want === 'object')
    return !!have && typeof have === 'object' && Object.entries(want).every(([k, v]) => containsVal(have[k], v));
  return have === want;
};

const opPred = (col: string, op: string, val: any): Pred => {
  switch (op) {
    case 'eq':
      // A text[] column is matched by its literal, "{rider,contract}".
      return (r) => r[col] === coerce(val) || (r[col] != null && (Array.isArray(r[col]) ? `{${r[col]}}` : String(r[col])) === String(val));
    case 'neq':
      return (r) => r[col] !== coerce(val) && String(r[col]) !== String(val);
    case 'gt':
      return (r) => cmp(r[col], val) > 0;
    case 'gte':
      return (r) => cmp(r[col], val) >= 0;
    case 'lt':
      return (r) => cmp(r[col], val) < 0;
    case 'lte':
      return (r) => cmp(r[col], val) <= 0;
    case 'like':
      return (r) => r[col] != null && likeToRe(val, false).test(String(r[col]));
    case 'ilike':
      return (r) => r[col] != null && likeToRe(val, true).test(String(r[col]));
    case 'is':
      return (r) => (coerce(val) === null ? r[col] == null : r[col] === coerce(val));
    case 'in': {
      const list = Array.isArray(val)
        ? val
        : String(val).replace(/^\(|\)$/g, '').split(',').map((x) => x.trim().replace(/^"|"$/g, ''));
      return (r) => list.some((x: any) => r[col] === x || String(r[col]) === String(x));
    }
    case 'cs':
    case 'contains':
      return (r) => containsVal(r[col], typeof val === 'string' ? safeJSON(val) : val);
    default:
      return () => true;
  }
};
const safeJSON = (s: string) => {
  try {
    return JSON.parse(s);
  } catch {
    // An array as Postgres writes it, "{a,b}".
    return /^\{[^"]*\}$/.test(s) ? s.slice(1, -1).split(',').filter(Boolean) : s;
  }
};

/** A PostgREST "double-quoted" value (backslash escapes), as the server reads it. */
const unquote = (v: string) => (/^".*"$/s.test(v) ? v.slice(1, -1).replace(/\\(.)/gs, '$1') : v);

/** Parse a PostgREST `or=(...)` expression such as `a.eq.1,and(b.is.null,c.eq.2)`. */
const parseLogic = (expr: string, mode: 'or' | 'and'): Pred => {
  const parts = splitTop(expr).map((p): Pred => {
    const m = p.match(/^(and|or)\((.*)\)$/);
    if (m) return parseLogic(m[2], m[1] as 'or' | 'and');
    const [col, maybeNot, ...rest] = p.split('.');
    if (maybeNot === 'not') {
      const [op, ...v] = rest;
      const inner = opPred(col, op, unquote(v.join('.')));
      return (r) => !inner(r);
    }
    return opPred(col, maybeNot, unquote(rest.join('.')));
  });
  return mode === 'or' ? (r) => parts.some((p) => p(r)) : (r) => parts.every((p) => p(r));
};

// ------------------------------------------------------ database changes --

/**
 * Tables published to Realtime (postgres_changes) in the demo: a write is
 * applied to the other tabs' copy of the demo and reaches their channels,
 * like the real thing (two tabs = two band members in the same rehearsal).
 */
const REALTIME_TABLES = new Set(['rehearsal_notes', 'rehearsal_note_assignees']);
type DbChange = { table: string; eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: Row | null; old: Row | null };
const dbListeners = new Set<(c: DbChange) => void>();
let dbBus: BroadcastChannel | null = null;
const rowKey = (t: string) => (t === 'rehearsal_note_assignees' ? ['note_id', 'user_id'] : ['id']);
const sameRow = (t: string, a: Row, b: Row) => rowKey(t).every((k) => a[k] === b[k]);

// The e2e suite's "a row arrives while the app is open" (dev builds only; e2e/support/launchAsk.ts).
if (import.meta.env.DEV) {
  (globalThis as { __bwDemoArrives?: (table: string, row: Row) => void }).__bwDemoArrives = (name, row) =>
    dbListeners.forEach((l) => l({ table: name, eventType: 'INSERT', new: row, old: null }));
}

/** Another tab wrote: the same change here (memory only; that tab saved it). */
const applyRemote = (c: DbChange) => {
  const rows = table(c.table);
  if (c.eventType === 'DELETE' && c.old) {
    getDB()[c.table] = rows.filter((r) => !sameRow(c.table, r, c.old!));
  } else if (c.new) {
    const at = rows.findIndex((r) => sameRow(c.table, r, c.new!));
    if (at >= 0) rows[at] = clone(c.new);
    else rows.push(clone(c.new));
  }
};
const openDbBus = () => {
  if (dbBus || typeof BroadcastChannel === 'undefined') return dbBus;
  dbBus = new BroadcastChannel('bw-demo-db');
  dbBus.onmessage = (e: MessageEvent) => {
    const c = e.data as DbChange;
    if (!c || !REALTIME_TABLES.has(c.table)) return;
    applyRemote(c);
    dbListeners.forEach((l) => l(c));
  };
  return dbBus;
};
const emitChange = (c: DbChange) => {
  if (!REALTIME_TABLES.has(c.table)) return;
  const all = [c];
  // 132's touch trigger: a change of assignees updates its note.
  if (c.table === 'rehearsal_note_assignees') {
    const noteId = (c.new ?? c.old)?.note_id;
    const note = table('rehearsal_notes').find((n) => n.id === noteId);
    if (note) {
      note.updated_at = new Date().toISOString();
      all.push({ table: 'rehearsal_notes', eventType: 'UPDATE', new: clone(note), old: { id: note.id } });
    }
  }
  for (const x of all) {
    openDbBus()?.postMessage(x);
    setTimeout(() => dbListeners.forEach((l) => l(x)), 0);
  }
};

/** 132's guard trigger, for the demo: the author, and who confirmed OK. */
const guardNote = (row: Row, before?: Row) => {
  if (!before) {
    row.created_by = row.created_by ?? demoUid();
    row.ok_by = null;
    row.ok_at = null;
    // 371: whose idea an ask was.
    const by = table('song_suggestions').filter((g) => (row.ideas ?? []).includes(g.id) && g.kind === 'practice' && ['pending', 'accepted'].includes(g.status)).map((g) => g.created_by);
    row.idea_by = by.length ? by : null;
    return;
  }
  if (row.status === 'ok' && before.status !== 'ok') {
    row.ok_by = demoUid();
    row.ok_at = new Date().toISOString();
  } else if (row.status !== 'ok') {
    row.ok_by = null;
    row.ok_at = null;
  }
};

/** 371: somebody is asked, so the ideas the ask came from are accepted. */
const takeIdeas = (noteId: unknown) => {
  const note = table('rehearsal_notes').find((n) => n.id === noteId);
  for (const g of table('song_suggestions'))
    if (g.kind === 'practice' && g.status === 'pending' && (note?.ideas ?? []).includes(g.id)) Object.assign(g, { status: 'accepted', reviewed_by: demoUid(), reviewed_at: new Date().toISOString() });
};

// ----------------------------------------------------------- query builder --

const UNIQUE_KEYS: Record<string, string[]> = {
  profiles: ['id'],
  onboarding_progress: ['user_id'],
  push_tokens: ['token'],
  chat_participants: ['chat_id', 'user_id'],
  event_members: ['event_id', 'user_id'],
  band_members: ['band_id', 'user_id'],
  rehearsal_poll_votes: ['option_id', 'user_id'],
  rehearsal_poll_unavailable: ['poll_id', 'user_id'],
  proposal_votes: ['proposal_id', 'user_id'],
  public_gigs: ['event_id'],
};

type Result = { data: any; error: any; count?: number | null; status: number; statusText: string };

/** The e2e suite took the network away (dev builds only; the public demo always answers). */
const demoNetworkDown = () => !!import.meta.env.DEV && typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * The e2e suite makes reads of a table fail, or come back empty (dev builds
 * only; the public demo always answers): window.__bwDemoReads =
 * { setlist_songs: 'fail' | 'empty' | 'slow' } ('slow': the real answer,
 * after 1.5 s). Writes are never touched.
 */
const demoReadFault = (table: string): 'fail' | 'empty' | 'slow' | null => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  const f = (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads?.[table];
  return f === 'fail' || f === 'empty' || f === 'slow' ? f : null;
};

/**
 * The e2e suite makes writes to a table fail (dev builds only): window.__bwDemoWrites =
 * { gear_items: 'fail' | 'refuse' | 'zero' }, or for one kind of write only
 * { 'rehearsal_polls.delete': 'fail' }. 'fail': a server error;
 * 'refuse': a row-level security refusal (42501, as a real insert answers);
 * 'zero': no error and no row changed (how a real update answers a quiet
 * refusal, Dec 20 feedback 219); 'keep': an update answers the row as it
 * was (the server kept the detail, 276). Nothing is written.
 * 'slow': written, and answered, only after 2.5 s (a tap while it saves).
 * 'hang': no answer ever, nothing written (a venue's Wi-Fi with no internet).
 */
const demoWriteFault = (table: string, op: string): 'fail' | 'refuse' | 'zero' | 'keep' | 'slow' | 'hang' | null => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  const w = (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites;
  const f = w?.[`${table}.${op}`] ?? w?.[table];
  return f === 'fail' || f === 'refuse' || f === 'zero' || f === 'keep' || f === 'slow' || f === 'hang' ? f : null;
};

/** PostgREST answers at most this many rows a request (max-rows), whatever range is asked (case 88). */
const DEMO_MAX_ROWS = 1000;

/**
 * The e2e suite makes deletes from a table fail, or delete nothing (dev builds
 * only): window.__bwDemoDeletes = { quotes: 'fail' | 'empty' } (a refused
 * write, as RLS gives, 12-20 feedback #114). Reads and other writes answer.
 */
const demoDeleteFault = (table: string): 'fail' | 'empty' | null => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  const f = (window as unknown as { __bwDemoDeletes?: Record<string, string> }).__bwDemoDeletes?.[table];
  return f === 'fail' || f === 'empty' ? f : null;
};

class DemoQuery implements PromiseLike<Result> {
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectStr: string | undefined;
  private returning = false;
  private countMode: string | undefined;
  private head = false;
  private preds: Pred[] = [];
  private orders: { col: string; asc: boolean; nullsFirst?: boolean }[] = [];
  private lim: number | undefined;
  private from: number | undefined;
  private to: number | undefined;
  private mode: 'many' | 'single' | 'maybe' = 'many';
  private payload: Row | Row[] | undefined;
  private onConflict: string[] | undefined;
  private ignoreDuplicates = false;

  constructor(private readonly name: string) {}

  select(cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === 'select') {
      this.selectStr = cols;
      this.countMode = opts?.count;
      this.head = !!opts?.head;
    } else {
      this.returning = true;
      this.selectStr = cols;
    }
    return this;
  }
  insert(values: Row | Row[]) {
    this.op = 'insert';
    this.payload = values;
    return this;
  }
  upsert(values: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = 'upsert';
    this.payload = values;
    if (opts?.onConflict) this.onConflict = opts.onConflict.split(',').map((s) => s.trim());
    this.ignoreDuplicates = !!opts?.ignoreDuplicates;
    return this;
  }
  update(values: Row) {
    this.op = 'update';
    // Like the real client (JSON): keys set to undefined are not sent, so they leave the column as it is.
    this.payload = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined));
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }

  private add(p: Pred) {
    this.preds.push(p);
    return this;
  }
  /**
   * A filter on a column, or on an embedded table ("events.band_id", as
   * PostgREST reads it): with `events!inner(...)` a row stays only when its
   * embedded row matches. A plain embed only filters what it shows in the
   * real API; here the row stays (review of #736, L2).
   */
  private col(c: string, op: string, v: any, negate = false): Pred {
    const dot = c.indexOf('.');
    if (dot < 0) {
      const p = opPred(c, op, v);
      return negate ? (r) => !p(r) : p;
    }
    const rel = c.slice(0, dot);
    const p = opPred(c.slice(dot + 1), op, v);
    const test: Pred = negate ? (r) => !p(r) : p;
    return (row) => {
      const f = parseSelect(this.selectStr).find((x) => x.kind === 'rel' && (x.alias ?? x.name) === rel);
      if (!f || !f.inner) return true;
      const got = resolveRelation(this.name, row, f);
      const list = Array.isArray(got) ? got : got ? [got] : [];
      return list.some(test);
    };
  }
  eq(c: string, v: any) { return this.add(this.col(c, 'eq', v)); }
  neq(c: string, v: any) { return this.add(this.col(c, 'neq', v)); }
  gt(c: string, v: any) { return this.add(this.col(c, 'gt', v)); }
  gte(c: string, v: any) { return this.add(this.col(c, 'gte', v)); }
  lt(c: string, v: any) { return this.add(this.col(c, 'lt', v)); }
  lte(c: string, v: any) { return this.add(this.col(c, 'lte', v)); }
  like(c: string, v: any) { return this.add(this.col(c, 'like', v)); }
  ilike(c: string, v: any) { return this.add(this.col(c, 'ilike', v)); }
  is(c: string, v: any) { return this.add(this.col(c, 'is', v)); }
  in(c: string, v: any[]) { return this.add(this.col(c, 'in', v)); }
  contains(c: string, v: any) { return this.add(this.col(c, 'contains', v)); }
  match(obj: Row) {
    Object.entries(obj).forEach(([c, v]) => this.add(this.col(c, 'eq', v)));
    return this;
  }
  not(c: string, op: string, v: any) {
    return this.add(this.col(c, op, v, true));
  }
  or(expr: string) { return this.add(parseLogic(expr, 'or')); }
  filter(c: string, op: string, v: any) {
    if (op.startsWith('not.')) return this.not(c, op.slice(4), v);
    return this.add(this.col(c, op, v));
  }
  textSearch(c: string, q: string) { return this.add(opPred(c, 'ilike', `%${q}%`)); }
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string; referencedTable?: string }) {
    if (!opts?.foreignTable && !opts?.referencedTable) {
      this.orders.push({ col, asc: opts?.ascending !== false, nullsFirst: opts?.nullsFirst });
    }
    return this;
  }
  limit(n: number, opts?: { foreignTable?: string; referencedTable?: string }) {
    if (!opts?.foreignTable && !opts?.referencedTable) this.lim = n;
    return this;
  }
  range(from: number, to: number) {
    this.from = from;
    this.to = to;
    return this;
  }
  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }
  abortSignal() { return this; }
  returns() { return this; }
  throwOnError() { return this; }
  overrideTypes() { return this; }

  private matches(): Row[] {
    const rows = table(this.name).filter((r) => this.preds.every((p) => p(r)));
    // Reads follow the date-on-hold rules (178): quotes stay with the admins.
    return this.op === 'select' ? rows.filter((r) => demoReadable(this.name, r)) : rows;
  }

  private shape(rows: Row[]): Result {
    const fields = parseSelect(this.selectStr);
    let data = rows.map((r) => project(this.name, r, fields)).filter(Boolean) as Row[];
    const count = this.countMode ? data.length : null;
    if (this.op === 'select') {
      for (const o of [...this.orders].reverse()) {
        data = [...data].sort((a, b) => {
          const av = a[o.col];
          const bv = b[o.col];
          if (av == null && bv == null) return 0;
          if (av == null) return o.nullsFirst ? -1 : 1;
          if (bv == null) return o.nullsFirst ? 1 : -1;
          const c = cmp(av, bv);
          return o.asc ? c : -c;
        });
      }
      if (this.from !== undefined) data = data.slice(this.from, (this.to ?? data.length) + 1);
      if (this.lim !== undefined) data = data.slice(0, this.lim);
      if (import.meta.env.DEV && data.length > DEMO_MAX_ROWS) data = data.slice(0, DEMO_MAX_ROWS);
    }
    if (this.head) return ok(null, count);
    if (this.op !== 'select' && !this.returning) return ok(null, count);
    if (this.mode === 'single') {
      if (data.length !== 1) {
        return {
          data: null,
          error: {
            code: 'PGRST116',
            message: 'JSON object requested, multiple (or no) rows returned',
            details: `The result contains ${data.length} rows`,
            hint: null,
          },
          count,
          status: 406,
          statusText: 'Not Acceptable',
        };
      }
      return ok(data[0], count);
    }
    if (this.mode === 'maybe') return ok(data[0] ?? null, count);
    return ok(data, count);
  }

  private withDefaults(row: Row): Row {
    const now = new Date().toISOString();
    const out: Row = { id: uuid(), created_at: now, updated_at: now, ...row };
    if (this.name === 'band_members' && out.is_active === undefined) out.is_active = true;
    if (this.name === 'notifications' && out.read === undefined) out.read = false;
    if (this.name === 'messages' && out.deleted === undefined) out.deleted = false;
    // 109: my notes and files are mine (user_id default auth.uid()).
    if ((this.name === 'song_personal_notes' || this.name === 'song_personal_files' || this.name === 'song_personal_marks') && !out.user_id) out.user_id = demoUid();
    // 226: the code is the database's, the link starts off, the venue shows.
    if (this.name === 'public_gigs') {
      out.code = randomHex(16);
      if (out.is_public === undefined) out.is_public = false;
      if (out.show_venue === undefined) out.show_venue = true;
      if (out.title === undefined) out.title = null;
    }
    return out;
  }

  private run(): Result {
    const t = table(this.name);
    switch (this.op) {
      case 'select':
        return this.shape(this.matches());
      case 'insert': {
        const rows = (Array.isArray(this.payload) ? this.payload : [this.payload!]).map((r) => this.withDefaults(r));
        // 314's trigger: a message with a word that can't be sent.
        const words = this.name === 'messages' ? demoWordsRefusal(rows) : null;
        if (words) return { data: null, error: words, count: null, status: 400, statusText: 'Bad Request' };
        // 265's notifications_answer_request_once: an answer's notice, once per admin and request.
        if (this.name === 'notifications' && rows.some((r) => r.data?.answer_request != null
          && t.some((x) => x.user_id === r.user_id && x.data?.answer_request === r.data.answer_request))) {
          return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "notifications_answer_request_once"', details: null, hint: null }, count: null, status: 409, statusText: 'Conflict' };
        }
        // 317, 132: a song, setlist or rehearsal note sent twice (a reply lost) meets its own id, like the primary key.
        if ((this.name === 'songs' || this.name === 'setlists' || this.name === 'rehearsal_notes' || this.name === 'inventory') && rows.some((r) => t.some((x) => x.id === r.id))) {
          return { data: null, error: { code: '23505', message: `duplicate key value violates unique constraint "${this.name}_pkey"`, details: null, hint: null }, count: null, status: 409, statusText: 'Conflict' };
        }
        if (this.name === 'song_suggestions') rows.forEach(fillSuggestion);
        if (this.name === 'rehearsal_notes') rows.forEach((r) => guardNote(r));
        rows.forEach((r) => demoPlanWrite(this.name, r));
        if (this.name === 'songs') rows.forEach((r) => demoTwoFiles(r, null));
        if (this.name === 'bands') rows.forEach(demoBandCurrency);
        t.push(...rows);
        rows.forEach((r) => emitChange({ table: this.name, eventType: 'INSERT', new: clone(r), old: null }));
        // 108's trigger: a member's suggested song gets its suggestion row.
        if (this.name === 'songs') rows.forEach(suggestedSongRow);
        // 208's trigger: a new band gig starts from the band rider.
        if (this.name === 'events') rows.forEach(copyBandStage);
        persist();
        return this.shape(rows);
      }
      case 'upsert': {
        const words = this.name === 'messages' ? demoWordsRefusal(Array.isArray(this.payload) ? this.payload : [this.payload!]) : null;
        if (words) return { data: null, error: words, count: null, status: 400, statusText: 'Bad Request' };
        const keys = this.onConflict ?? UNIQUE_KEYS[this.name] ?? ['id'];
        const out: Row[] = [];
        for (const r of Array.isArray(this.payload) ? this.payload : [this.payload!]) {
          // 208's RLS: only band admins write the hospitality & notes (no row comes back for anyone else).
          if (this.name === 'band_stage_terms' && !isDemoAdmin(r.band_id)) continue;
          const existing = keys.every((k) => r[k] !== undefined)
            ? t.find((x) => keys.every((k) => x[k] === r[k]))
            : undefined;
          if (existing) {
            if (!this.ignoreDuplicates) {
              const before = { ...existing };
              Object.assign(existing, r, { updated_at: new Date().toISOString() });
              if (this.name === 'rehearsal_notes') guardNote(existing, before);
              // 300: the stage's trigger (revision, venue agreed reset) on an old-style whole-row save.
              if (this.name === 'event_stage') Object.assign(existing, demoStageVersion(before, { ...r, updated_by: demoUid() }));
              emitChange({ table: this.name, eventType: 'UPDATE', new: clone(existing), old: before });
            }
            out.push(existing);
          } else {
            const row = this.withDefaults(r);
            if (this.name === 'rehearsal_notes') guardNote(row);
            t.push(row);
            if (this.name === 'rehearsal_note_assignees') takeIdeas(row.note_id);
            emitChange({ table: this.name, eventType: 'INSERT', new: clone(row), old: null });
            out.push(row);
          }
        }
        persist();
        return this.shape(out);
      }
      case 'update': {
        const rows = this.matches();
        for (const r of rows) demoPlanWrite(this.name, { ...r, ...this.payload }, r);
        for (const r of rows) {
          const before = { ...r };
          // A write always moves the stamp on (as the DB's trigger does), even in the same millisecond,
          // so a 264 Undo taken before it sees the change.
          const stamp = Math.max(Date.now(), (Date.parse(String(before.updated_at ?? '')) || 0) + 1);
          Object.assign(r, this.payload, { updated_at: new Date(stamp).toISOString() });
          if (this.name === 'events') {
            const no = demoPaidAmount(r, before);
            if (no) {
              Object.assign(r, before);
              return { data: null, error: { message: no, code: '22023' }, count: null, status: 400, statusText: 'Bad Request' };
            }
            demoGigDayMoved(table, before, r);
          }
          if (this.name === 'songs' && this.payload && ['audio_url', 'other_audio_url', 'backing_track'].some((k) => k in this.payload!)) demoTwoFiles(r, before);
          if (this.name === 'bands' && this.payload && 'pricing_settings' in this.payload) demoBandCurrency(r);
          // 242 (F16): a contract keeps its first send date; a rider's new version clears it.
          if (this.name === 'contracts' && before.type !== 'rider' && before.sent_at) r.sent_at = before.sent_at;
          // 300: a rider's new version takes "changed after the venue agreed" off its gig's stage.
          if (this.name === 'contracts' && r.type === 'rider' && r.version !== before.version) {
            for (const st of table('event_stage')) if (st.event_id === r.event_id) st.agreed_reset_at = null;
          }
          // 300: the stage's trigger (revision, venue agreed reset) on a direct write.
          if (this.name === 'event_stage') Object.assign(r, demoStageVersion(before, { ...this.payload, updated_by: demoUid() }));
          if (this.name === 'rehearsal_notes') guardNote(r, before);
          if (this.name === 'quotes') demoNewClientName({ table, uuid, uid: demoUid() }, before, r);
          emitChange({ table: this.name, eventType: 'UPDATE', new: clone(r), old: before });
          // 258's trigger: a new day or start time asks the lineup again (290: a gig that was off, once it is back).
          if (this.name === 'events') {
            demoHoldSaid(before, r, table, (was, now) => emitChange({ table: 'event_members', eventType: 'UPDATE', new: clone(now), old: was }));
            if (isCancelledStatus(before.status) || isCancelledStatus(r.status) || (before.status !== r.status && wasOff(r))) reaskBackOn(before, r);
            else reaskLineup(before, r);
            reaskMovedDate(before, r);
          }
        }
        persist();
        return this.shape(rows);
      }
      case 'delete': {
        const rows = this.matches();
        // 352: a quote with money recorded isn't deleted.
        if (this.name === 'quotes' && rows.some((r) => demoQuoteHasMoney(table, r))) {
          return { data: null, error: { message: 'This quote has money recorded, so it can’t be deleted. Take back the payment first, or cancel the gig.', code: 'P0001', hint: 'BW_QUOTE_HAS_MONEY' }, status: 400, statusText: 'Bad Request' } as Result;
        }
        const gone = new Set(rows);
        const kept = t.filter((r) => !gone.has(r));
        getDB()[this.name] = kept;
        // A note's assignees go with it (on delete cascade).
        if (this.name === 'rehearsal_notes') {
          const ids = new Set(rows.map((r) => r.id));
          getDB().rehearsal_note_assignees = table('rehearsal_note_assignees').filter((a) => !ids.has(a.note_id));
        }
        // 292 (case 192): a member out of the band no longer counts on the gigs to
        // come: their answer there becomes "declined" ("Find a sub" shows).
        if (this.name === 'band_members') {
          const now = new Date();
          const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          for (const m of rows) {
            const events = table('events').filter((e) => e.band_id === m.band_id && !['cancelled', 'canceled', 'completed'].includes(String(e.status || '')) && (!e.event_date || String(nextDayOf(e, today)) >= today));
            const ids = new Set(events.map((e) => e.id));
            for (const em of table('event_members')) {
              if (em.user_id === m.user_id && ids.has(em.event_id) && em.status !== 'declined') {
                em.status = 'declined';
                em.responded_at = now.toISOString();
              }
            }
          }
          // 353: that band's notices close for them, saying which band it was.
          for (const m of rows) {
            const band = String(table('bands').find((b) => b.id === m.band_id)?.name ?? '');
            for (const n of table('notifications')) {
              const type = String(n.type ?? '');
              if (n.user_id !== m.user_id || n.band_id !== m.band_id || /^(member_left|payment_|invite_|deputy)/.test(type)) continue;
              n.read = true;
              n.read_at = n.read_at ?? now.toISOString();
              n.data = { ...((n.data as object) ?? {}), band_left: band };
            }
          }
        }
        // 270: a deleted sub's live requests for gigs still to come are cancelled
        // (their spots open again); a gig already played keeps its booking.
        if (this.name === 'band_deputies') {
          const ids = new Set(rows.map((r) => r.id));
          const now = new Date();
          const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          const played = (eventId: unknown) => {
            const e = table('events').find((x) => x.id === eventId);
            const day = e?.event_date ?? e?.date;
            return !!day && String(day).slice(0, 10) < today;
          };
          for (const r of table('deputy_requests')) {
            if (ids.has(r.deputy_id) && ['pending', 'maybe', 'available'].includes(String(r.status)) && !played(r.event_id)) {
              r.status = 'cancelled';
              r.updated_at = new Date().toISOString();
            }
            if (ids.has(r.deputy_id)) r.deputy_id = null;
          }
        }
        // An event's chat goes with it (on delete cascade), with its people and messages.
        if (this.name === 'events') {
          const ids = new Set(rows.map((r) => r.id));
          const chats = new Set(table('chats').filter((c) => c.event_id && ids.has(c.event_id)).map((c) => c.id));
          if (chats.size) {
            getDB().chats = table('chats').filter((c) => !chats.has(c.id));
            for (const child of ['chat_participants', 'messages']) getDB()[child] = table(child).filter((r) => !chats.has(r.chat_id));
          }
        }
        // A poll's dates, votes and "none work" go with it (038, 102: on delete cascade).
        if (this.name === 'rehearsal_polls') {
          const ids = new Set(rows.map((r) => r.id));
          for (const child of ['rehearsal_poll_options', 'rehearsal_poll_votes', 'rehearsal_poll_unavailable']) {
            if (getDB()[child]) getDB()[child] = table(child).filter((r) => !ids.has(r.poll_id));
          }
        }
        rows.forEach((r) => emitChange({ table: this.name, eventType: 'DELETE', new: null, old: clone(r) }));
        persist();
        return this.shape(rows);
      }
    }
  }

  then<A = Result, B = never>(
    onFulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: any) => B | PromiseLike<B>) | null
  ): Promise<A | B> {
    let res: Result;
    // Dev builds (the e2e suite): the browser is offline (context.setOffline)
    // → the request fails like a real one with no network, so offline
    // screens can be tested (live packs, plan §3).
    if (demoNetworkDown()) {
      return new Promise<Result>((r) =>
        setTimeout(() => r({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0, statusText: '' }), 40),
      ).then(onFulfilled, onRejected);
    }
    let writeFault = this.op === 'select' ? null : demoWriteFault(this.name, this.op);
    if (writeFault === 'keep') {
      // The update becomes a read of the same rows: they come back unchanged.
      if (this.op === 'update') this.op = 'select';
      writeFault = null;
    }
    if (writeFault === 'hang') return new Promise<Result>(() => {}).then(onFulfilled, onRejected);
    if (writeFault === 'slow') {
      const real = () => { try { return this.run(); } catch (e: any) { return { data: null, error: { message: String(e?.message ?? e), code: '500' }, status: 500, statusText: 'Error' } as Result; } };
      return new Promise<Result>((r) => setTimeout(() => r(real()), 2500)).then(onFulfilled, onRejected);
    }
    if (writeFault) {
      const out: Result =
        writeFault === 'zero'
          ? { data: this.returning ? [] : null, error: null, count: 0, status: 200, statusText: 'OK' }
          : writeFault === 'refuse'
            ? { data: null, error: { message: `new row violates row-level security policy for table "${this.name}"`, code: '42501' }, status: 403, statusText: 'Forbidden' }
            : { data: null, error: { message: 'Simulated server error', code: '500' }, status: 500, statusText: 'Error' };
      return new Promise<Result>((r) => setTimeout(() => r(out), 40)).then(onFulfilled, onRejected);
    }
    const fault = this.op === 'select' ? demoReadFault(this.name) : this.op === 'delete' ? demoDeleteFault(this.name) : null;
    // 'slow': the real answer, after a slow round-trip (a loading state to see).
    const delay = fault === 'slow' ? 1500 : 40;
    if (fault && fault !== 'slow') {
      const out: Result = fault === 'empty'
        ? { data: [], error: null, count: 0, status: 200, statusText: 'OK' }
        : { data: null, error: { message: 'Simulated server error', code: '500' }, status: 500, statusText: 'Error' };
      return new Promise<Result>((r) => setTimeout(() => r(out), 40)).then(onFulfilled, onRejected);
    }
    try {
      res = this.run();
    } catch (e: any) {
      res = e instanceof DemoPlanLimit
        ? { data: null, error: e.planLimit, status: 400, statusText: 'Bad Request' }
        : { data: null, error: { message: String(e?.message ?? e), code: 'DEMO' }, status: 500, statusText: 'Error' };
      // What planAwareFetch does on the real client.
      if (e instanceof DemoPlanLimit) reportPlanLimit(e.planLimit);
    }
    // Resolve on a later tick, like a network round-trip.
    return new Promise<Result>((r) => setTimeout(() => r(res), delay)).then(onFulfilled, onRejected);
  }
  catch<B = never>(onRejected?: ((reason: any) => B | PromiseLike<B>) | null) {
    return this.then(undefined, onRejected);
  }
  finally(cb?: (() => void) | null) {
    return this.then(
      (v) => { cb?.(); return v; },
      (e) => { cb?.(); throw e; }
    );
  }
}

const ok = (data: any, count: number | null = null): Result => ({ data, error: null, count, status: 200, statusText: 'OK' });

// -------------------------------------------------------------------- auth --

type AuthListener = (event: string, session: any) => void;
const listeners = new Set<AuthListener>();

const makeSession = () => ({
  access_token: 'demo-access-token',
  refresh_token: 'demo-refresh-token',
  token_type: 'bearer',
  expires_in: 3600 * 24,
  expires_at: Math.floor(Date.now() / 1000) + 3600 * 24,
  user: DEMO_USER,
});

const isSignedIn = () => readLS(SESSION_KEY) === '1';
const linkCtx = (): DemoLinkCtx => ({ table, persist, uuid, me: isSignedIn() ? DEMO_USER.id : null, email: DEMO_USER.email });
// e2e only: a person who never gave a name (a new account made from an invite, 220).
if (import.meta.env.DEV && readLS('bw-e2e-no-name') === '1') DEMO_USER.user_metadata.full_name = '';
// e2e only: an account made with Sign in with Apple (its deletion, guideline 5.1.1(v)).
if (import.meta.env.DEV && readLS('bw-e2e-apple-delete') === '1') {
  Object.assign(DEMO_USER, {
    app_metadata: { provider: 'apple', providers: ['apple'] },
    identities: [{ provider: 'apple', id: 'demo-apple', identity_data: { sub: 'demo-apple' } }],
  });
}
// Browser tests: signed in with Apple, with Hide My Email and no name given.
if (import.meta.env.DEV && readLS('bw-e2e-apple') === '1') {
  Object.assign(DEMO_USER, { email: 'x7k2pq9w@privaterelay.appleid.com', app_metadata: { provider: 'apple', providers: ['apple'] } });
  DEMO_USER.user_metadata.full_name = '';
}
const emit = (event: string) => {
  const s = isSignedIn() ? makeSession() : null;
  listeners.forEach((cb) => {
    try {
      cb(event, s);
    } catch (e) {
      console.error('[demo] auth listener failed', e);
    }
  });
};

const signInDemo = async () => {
  writeLS(SESSION_KEY, '1');
  getDB();
  setTimeout(() => emit('SIGNED_IN'), 0);
  return { data: { user: DEMO_USER, session: makeSession() }, error: null };
};

/**
 * Email confirmation in the demo, off unless localStorage
 * bw-demo-confirm-email = 1 (the e2e suite's sign-up spec): Create account
 * then gives no session, as with confirmation on, and "Check your email"
 * takes the code below; any other code is refused the way Supabase refuses
 * a wrong or expired one.
 */
const CONFIRM_EMAIL_KEY = 'bw-demo-confirm-email';
export const DEMO_SIGNUP_CODE = '482913';
const confirmEmailOn = () => readLS(CONFIRM_EMAIL_KEY) === '1';
const signUpDemo = async () =>
  confirmEmailOn()
    ? // (identities not empty: an empty list means "this address already has an account".)
      { data: { user: { ...DEMO_USER, email_confirmed_at: null, identities: [{ provider: 'email' }] }, session: null }, error: null }
    : signInDemo();
const verifyOtpDemo = async (params?: { token?: string }) =>
  confirmEmailOn() && params?.token !== DEMO_SIGNUP_CODE
    ? {
        data: { user: null, session: null },
        error: { name: 'AuthApiError', status: 403, code: 'otp_expired', message: 'Token has expired or is invalid' },
      }
    : signInDemo();

const auth = {
  getSession: async () => ({ data: { session: isSignedIn() ? makeSession() : null }, error: null }),
  getUser: async () => ({ data: { user: isSignedIn() ? DEMO_USER : null }, error: null }),
  refreshSession: async () => ({ data: { session: isSignedIn() ? makeSession() : null, user: DEMO_USER }, error: null }),
  onAuthStateChange: (cb: AuthListener) => {
    listeners.add(cb);
    // As supabase-js: every new listener is told the session there is now (INITIAL_SESSION). The
    // offline queue learns its account from it: without it, answers kept or sent from the demo were
    // refused as another account's (WebKit e2e, #703).
    setTimeout(() => {
      if (!listeners.has(cb)) return;
      try {
        cb('INITIAL_SESSION', isSignedIn() ? makeSession() : null);
      } catch (e) {
        console.error('[demo] auth listener failed', e);
      }
    }, 0);
    return { data: { subscription: { id: uuid(), callback: cb, unsubscribe: () => listeners.delete(cb) } } };
  },
  // Any email/password opens the demo account.
  signInWithPassword: async () => signInDemo(),
  signUp: signUpDemo,
  resend: async () => ({ data: { user: null, session: null }, error: null }),
  signInWithOAuth: async () => {
    await signInDemo();
    return { data: { provider: 'demo', url: null }, error: null };
  },
  signInWithOtp: async () => ({ data: {}, error: null }),
  signOut: async () => {
    writeLS(SESSION_KEY, null);
    writeLS(DB_KEY, null);
    db = null;
    setTimeout(() => emit('SIGNED_OUT'), 0);
    return { error: null };
  },
  resetPasswordForEmail: async () => ({ data: {}, error: null }),
  updateUser: async (attrs: Row) => {
    if (attrs?.data) Object.assign(DEMO_USER.user_metadata, attrs.data);
    return { data: { user: DEMO_USER }, error: null };
  },
  exchangeCodeForSession: async () => signInDemo(),
  setSession: async () => signInDemo(),
  verifyOtp: verifyOtpDemo,
};

// ---------------------------------------------------- realtime / storage --

/**
 * Demo channels: broadcast and presence reach the other tabs of the same demo
 * (BroadcastChannel), so two tabs can try live features such as Stage mode's
 * "follow the leader"; database changes arrive for REALTIME_TABLES only.
 * Presence as the real one: whoever joins hears who is already there, and a
 * tab that closes is said to have left.
 */
const makeChannel = (name: string, opts?: { config?: { presence?: { key?: string } } }) => {
  const handlers: { type: string; event?: string; cb: (msg: any) => void }[] = [];
  let bc: BroadcastChannel | null = null;
  const key = opts?.config?.presence?.key || randomHex(12);
  /** What this tab said of itself (track): said again to whoever joins later. */
  let here: { meta: unknown } | null = null;
  const leave = () => {
    if (here) bc?.postMessage({ kind: 'leave', key });
  };
  const open = () => {
    if (bc || typeof BroadcastChannel === 'undefined') return bc;
    bc = new BroadcastChannel(`bw-demo-rt:${name}`);
    bc.onmessage = (e: MessageEvent) => {
      const m = e.data || {};
      if (m.to && m.to !== key) return;
      if (m.kind === 'join' && !m.to && here) bc?.postMessage({ kind: 'join', key, meta: here.meta, to: m.key });
      for (const h of handlers) {
        if (m.kind === 'broadcast' && h.type === 'broadcast' && (!h.event || h.event === '*' || h.event === m.event)) {
          h.cb({ type: 'broadcast', event: m.event, payload: m.payload });
        } else if (m.kind === 'join' && h.type === 'presence' && h.event === 'join') {
          h.cb({ event: 'join', key: m.key, newPresences: [m.meta], currentPresences: [] });
        } else if (m.kind === 'leave' && h.type === 'presence' && h.event === 'leave') {
          h.cb({ event: 'leave', key: m.key, leftPresences: [], currentPresences: [] });
        }
      }
    };
    return bc;
  };
  const changes: { event: string; table: string; filter?: string; cb: (msg: any) => void }[] = [];
  const onChange = (c: DbChange) => {
    for (const h of changes) {
      if (h.table !== c.table || (h.event !== '*' && h.event !== c.eventType)) continue;
      if (h.filter) {
        // "column=eq.value" (the only filter the app uses); deletes can't be filtered.
        const [col, rest] = h.filter.split('=');
        const want = rest?.startsWith('eq.') ? rest.slice(3) : rest;
        const row = c.new ?? c.old;
        if (c.eventType !== 'DELETE' && String(row?.[col]) !== want) continue;
      }
      h.cb({ schema: 'public', table: c.table, eventType: c.eventType, new: c.new ?? {}, old: c.old ?? {} });
    }
  };
  const ch: any = {
    topic: name,
    on: (type: string, filter: { event?: string; table?: string; filter?: string } | undefined, cb: (msg: any) => void) => {
      if ((type === 'broadcast' || type === 'presence') && typeof cb === 'function') {
        handlers.push({ type, event: filter?.event, cb });
      } else if (type === 'postgres_changes' && filter?.table && typeof cb === 'function') {
        changes.push({ event: filter.event ?? '*', table: filter.table, filter: filter.filter, cb });
      }
      return ch;
    },
    subscribe: (cb?: (status: string) => void) => {
      if (changes.length > 0) {
        openDbBus();
        dbListeners.add(onChange);
      }
      if (handlers.length > 0) open();
      setTimeout(() => cb?.('SUBSCRIBED'), 0);
      return ch;
    },
    unsubscribe: async () => {
      dbListeners.delete(onChange);
      if (here) window.removeEventListener('pagehide', leave);
      leave();
      here = null;
      bc?.close();
      bc = null;
      return 'ok';
    },
    send: async (msg: { type?: string; event?: string; payload?: unknown }) => {
      if (msg?.type === 'broadcast') open()?.postMessage({ kind: 'broadcast', event: msg.event, payload: msg.payload });
      return 'ok';
    },
    track: async (meta?: unknown) => {
      if (!here) window.addEventListener('pagehide', leave);
      here = { meta: meta ?? {} };
      open()?.postMessage({ kind: 'join', key, meta: here.meta });
      return 'ok';
    },
    untrack: async () => {
      leave();
      here = null;
      return 'ok';
    },
    presenceState: () => ({}),
  };
  return ch;
};

// Files sent in a demo chat (feedback 12-20 #223) and a song's audio: kept for this page only, so they open.
const demoFiles = new Map<string, string>();
const keepDemoFile = (bucket: string, path: string, body: unknown) => {
  if (!['chat-files', 'song-files'].includes(bucket) || typeof Blob === 'undefined' || !(body instanceof Blob) || typeof URL.createObjectURL !== 'function') return;
  if (bucket === 'song-files' && !/^(audio|video)\//.test(body.type)) return;
  demoFiles.set(`${bucket}/${path}`, URL.createObjectURL(body));
};

const storage = {
  from: (bucket: string) => ({
    upload: async (path: string, body?: unknown) => {
      keepDemoFile(bucket, path, body);
      if (bucket === 'song-scores') demoScoreFiles.keep(path, body);
      demoPageFiles.keep(bucket, path, body);
      return { data: { path, id: uuid(), fullPath: `${bucket}/${path}` }, error: null };
    },
    move: async () => ({ data: { message: 'Successfully moved' }, error: null }),
    copy: async (from: string, to: string) => {
      demoPageFiles.copy(bucket, from, to);
      return { data: { path: to }, error: null };
    },
    update: async (path: string) => ({ data: { path }, error: null }),
    // As Storage: the objects it removed (nothing is stored in the demo, so all of them).
    remove: async (paths: string[]) => {
      if (bucket === 'song-scores') demoScoreFiles.drop(paths ?? []);
      demoPageFiles.drop(bucket, paths ?? []);
      return { data: (paths ?? []).map((name) => ({ name, bucket_id: bucket })), error: null };
    },
    list: async () => ({ data: [], error: null }),
    download: async (path: string) => {
      if (bucket === 'song-scores') return demoScoreFiles.read(path);
      const page = demoPageFiles.read(bucket, path);
      return page ? { data: page, error: null } : { data: null, error: { message: 'Not available in demo mode' } };
    },
    getPublicUrl: () => ({ data: { publicUrl: '' } }),
    // A test fixture's files (fixtures/tempoTestSong.ts) are on the dev server; nothing else is.
    createSignedUrl: async (path: string) => ({ data: { signedUrl: demoFiles.get(`${bucket}/${path}`) || demoFileUrl(bucket, path) }, error: null }),
  }),
};

// ------------------------------------------------- song suggestions (108) --

// ------------------------------------------------------- band rider (208) --

/** As 208's trigger: a new band gig (not a rehearsal) gets a copy of a non-empty band rider. */
function copyBandStage(ev: Row) {
  if (!ev.band_id || String(ev.event_type ?? '').toLowerCase() === 'rehearsal') return;
  const b = table('band_stage').find((r) => r.band_id === ev.band_id);
  const any = (v: unknown) => Array.isArray(v) && v.length > 0;
  if (!b || !(any(b.plots) || any(b.inputs) || any(b.band_brings) || any(b.venue_provides) || any(b.monitor_mixes))) return;
  if (table('event_stage').some((r) => r.event_id === ev.id)) return;
  // The gig's own time, as in the database (one transaction): that is how a copy is told from a stage made for the gig.
  const now = String(ev.created_at ?? new Date().toISOString());
  table('event_stage').push(
    clone({
      event_id: ev.id, band_id: b.band_id, plots: b.plots ?? [], inputs: b.inputs ?? [], input_details: b.input_details ?? {},
      plot_extras: b.plot_extras ?? {}, show_info: {}, monitor_mixes: b.monitor_mixes ?? [], mixer: b.mixer ?? null, band_brings: b.band_brings ?? [],
      venue_provides: b.venue_provides ?? [], venue_agreed: false, updated_by: demoUid(), created_at: now, updated_at: now,
    }),
  );
}

// ------------------------------------------------ a new date asks again (258) --

const reaskDay = (e: Row) => String(e.event_date ?? e.date ?? '');
const reaskStart = (e: Row) => String(e.start_time ?? e.time ?? '').slice(0, 5);
const reaskLeftAlone = (ev: Row) => {
  const status = String(ev.status ?? '').toLowerCase();
  return !ev.band_id || ['draft', 'cancelled', 'canceled', 'completed', 'quote', 'quoted', 'tentative'].includes(status) || (!!ev.quote_id && status !== 'confirmed');
};

/**
 * As 258's trigger: a band event's new day or start time puts the yes / maybe
 * answers of its band members back to pending (not the editor's; declined
 * stays). Quotes, drafts, cancelled / completed and past events are left alone;
 * a repeating rehearsal (one answer per member for the series) is asked again
 * however long ago it started.
 */
function reaskLineup(before: Row, ev: Row) {
  if (reaskDay(before) === reaskDay(ev) && reaskStart(before) === reaskStart(ev)) return;
  if (reaskLeftAlone(ev)) return;
  const today = new Date().toISOString().slice(0, 10);
  if (!ev.is_recurring && reaskDay(ev) && reaskDay(ev) < today) return;
  resetLineupAnswers(ev);
}

/**
 * As 290's bw_trg_event_back_on (audit of #760): while a gig is off its new
 * day or start asks nobody, only the ones it had are kept; put back on others,
 * the lineup is asked again. Put back as it was, the answers stay.
 */
const wasOff = (ev: Row) => table('event_off_dates').some((o) => o.event_id === ev.id);
function reaskBackOn(before: Row, ev: Row) {
  const off = table('event_off_dates');
  const at = off.findIndex((o) => o.event_id === ev.id);
  const moved = reaskDay(before) !== reaskDay(ev) || reaskStart(before) !== reaskStart(ev);
  if (isCancelledStatus(ev.status)) {
    if (at < 0 && (moved || !reaskLeftAlone(before))) off.push({ event_id: ev.id, event_date: reaskDay(before), start_time: reaskStart(before) });
    return;
  }
  // A draft or a quote for now: kept, asked when it is a gig again.
  if (reaskLeftAlone(ev) && String(ev.status).toLowerCase() !== 'completed') return;
  const was = at >= 0 ? off.splice(at, 1)[0] : before;
  reaskLineup(was, ev);
}

/**
 * As 258's "Only this date" trigger: the series skips a date right after its
 * one-off copy was made (rehearsalSkip's step-by-step move): the copy's
 * lineup is asked again when its day or start differs from the date it
 * replaces. A date deleted (no fresh copy): nothing. The copy keeps which
 * date it replaces (357), so 291's "moved" can be said, until that date is
 * back in the series.
 */
function reaskMovedDate(before: Row, series: Row) {
  const skips = (e: Row): string[] => (Array.isArray(e.recurrence_rule?.skip_dates) ? e.recurrence_rule.skip_dates : []);
  for (const e of table('events')) if (e.moved_from && e.parent_event_id === series.id && skips(before).includes(e.moved_from) && !skips(series).includes(e.moved_from)) e.moved_from = null;
  const added = skips(series).filter((d) => !skips(before).includes(d)).sort();
  if (!added.length) return;
  const fresh = Date.now() - 60_000;
  const copy = table('events')
    .filter((e) => e.parent_event_id === series.id && (!e.created_at || Date.parse(String(e.created_at)) >= fresh))
    .pop();
  if (copy && !copy.moved_from) copy.moved_from = added[0];
  if (!copy || reaskLeftAlone(copy)) return;
  if (reaskDay(copy) === added[0] && reaskStart(copy) === reaskStart(series)) return;
  resetLineupAnswers(copy);
}

function resetLineupAnswers(ev: Row) {
  const inBand = new Set(table('band_members').filter((m) => m.band_id === ev.band_id && m.is_active !== false).map((m) => m.user_id));
  for (const m of table('event_members')) {
    if (m.event_id !== ev.id || m.user_id === demoUid() || !inBand.has(m.user_id)) continue;
    if (!['confirmed', 'accepted', 'available', 'maybe', 'tentative'].includes(String(m.status ?? '').toLowerCase())) continue;
    const old = { ...m };
    m.status = 'pending';
    m.responded_at = null;
    emitChange({ table: 'event_members', eventType: 'UPDATE', new: clone(m), old });
  }
  // 350: its subs too, their yes was for the other day.
  for (const r of table('deputy_requests')) {
    if (r.event_id !== ev.id || !['available', 'maybe'].includes(String(r.status))) continue;
    const old = { ...r };
    Object.assign(r, { status: 'pending', new_date: true, reply_note: null, responded_at: null, answer_snapshot: null });
    emitChange({ table: 'deputy_requests', eventType: 'UPDATE', new: clone(r), old });
  }
}

/** The demo is always signed in as DEMO_USER (flip their band_members role to try a member). */
const demoUid = (): string => DEMO_USER.id;
const isDemoAdmin = (bandId: string, uid = demoUid()) =>
  table('bands').some((b) => b.id === bandId && b.is_personal && b.personal_owner === uid) ||
  table('band_members').some((m) => m.band_id === bandId && m.user_id === uid && m.role === 'admin' && m.is_active !== false);

// ------------------------------------------------------ date on hold (178) --

/** A band event still at quote stage that the demo user doesn't administer. */
const demoQuoteHidden = (eventId: unknown): boolean => {
  const ev = table('events').find((e) => e.id === eventId);
  return !!ev && !!ev.band_id && isQuoteStageEvent(ev) && !isDemoAdmin(ev.band_id);
};

/** What the database lets the demo user read, as 178 has it. */
function demoReadable(name: string, r: Row): boolean {
  switch (name) {
    case 'events':
      return !(r.band_id && isQuoteStageEvent(r) && !isDemoAdmin(r.band_id));
    case 'event_members':
    case 'event_stage':
    case 'event_gear_kits':
      return !demoQuoteHidden(r.event_id);
    // 208: the band rider's hospitality & notes are for band admins only.
    case 'band_stage_terms':
      return isDemoAdmin(r.band_id);
    // 221: a person reads only their own payout preference.
    case 'member_payout_prefs':
      return r.user_id === demoUid();
    case 'chats':
      return !(r.type === 'event' && demoQuoteHidden(r.event_id));
    // 108: a member reads their own suggestions, an admin the band's.
    case 'song_suggestions':
      return r.created_by === demoUid() || isDemoAdmin(r.band_id);
    // 371: what somebody keeps to practice is theirs alone.
    case 'rehearsal_notes':
      return !r.only_me || r.created_by === demoUid();
    case 'rehearsal_note_assignees':
      return !table('rehearsal_notes').some((n) => n.id === r.note_id && n.only_me && n.created_by !== demoUid());
    // 314: nothing from who I blocked.
    case 'messages':
      return !isDemoBlocked(table, demoUid(), r.sender_id);
    case 'notifications':
      // Hold notices go to members only; other notices about a quote, to admins only.
      if (isDateHoldType(r.type)) return !r.band_id || !isDemoAdmin(r.band_id);
      // A suggestion to review goes to the band's admins.
      if (r.type === 'song_suggestion') return !r.band_id || isDemoAdmin(r.band_id);
      return !demoQuoteHidden(r.data?.event_id ?? (r.reference_type === 'event' ? r.reference_id : null));
    default:
      return true;
  }
}

/** Live holds for the demo user: quote-stage band gigs from today on, in bands they don't run. */
function demoDateHolds(): Row[] {
  const today = new Date().toISOString().slice(0, 10);
  const mine = table('band_members').filter((m) => m.user_id === demoUid() && m.is_active !== false && m.role !== 'admin');
  const bandIds = new Set(mine.map((m) => m.band_id));
  const closed = (ev: Row) =>
    table('quotes').some(
      (q) => (q.id === ev.quote_id || q.converted_to_event_id === ev.id) && ['declined', 'rejected', 'expired', 'archived', 'cancelled'].includes(String(q.status).toLowerCase()),
    );
  return table('events')
    .filter((e) => bandIds.has(e.band_id) && isQuoteStageEvent(e) && !['cancelled', 'canceled', 'draft'].includes(String(e.status)) && String(e.event_date || e.date || '') >= today && !closed(e))
    .map((e) => {
      const a = table('event_hold_answers').find((x) => x.event_id === e.id && x.user_id === demoUid());
      return {
        event_id: e.id,
        band_id: e.band_id,
        band_name: table('bands').find((b) => b.id === e.band_id)?.name ?? '',
        event_date: e.event_date || e.date,
        start_time: e.start_time ?? null,
        end_time: e.end_time ?? null,
        venue_name: e.venue_name ?? null,
        venue_city: e.venue_city ?? null,
        my_answer: a?.answer ?? null,
        answered_at: a?.answered_at ?? null,
      };
    });
}

/** 246 as the server reads it (bw_my_quote_reminders). */
function demoQuoteReminders(): Row[] {
  const today = new Date().toISOString().slice(0, 10);
  const rows: Row[] = [];
  const gigOf = (q: Row) => table('events').find((e) => e.band_id === q.band_id && (e.id === q.converted_to_event_id || e.quote_id === q.id));
  const place = (q: Row, kind: string, acked: boolean): Row | null => {
    const g = gigOf(q);
    const date = String(g?.event_date || g?.date || q.event_date || '').slice(0, 10) || null;
    if (String(q.status).toLowerCase() !== 'accepted' || (date && date < today)) return null;
    if (kind === 'date_confirmed' && !date) return null;
    if (kind === 'create_gig' && ['confirmed', 'completed'].includes(String(g?.status || '').toLowerCase())) return null;
    // 294 (12-20 #142): "Date confirmed" only once the gig is confirmed.
    if (kind === 'date_confirmed' && !['confirmed', 'completed'].includes(String(g?.status || '').toLowerCase())) return null;
    // 294: its lineup hears "Gig confirmed" from the gig itself: no card on top. 350: nor for who said they can't.
    if (kind === 'date_confirmed' && g && table('event_members').some((m) => m.event_id === g.id && m.user_id === demoUid())) return null;
    const admin = kind === 'create_gig';
    return {
      kind, quote_id: q.id, band_id: q.band_id, band_name: table('bands').find((b) => b.id === q.band_id)?.name ?? '',
      event_id: g?.id ?? null, event_date: date, start_time: g?.start_time ?? q.event_time_start ?? null, end_time: g?.end_time ?? q.event_time_end ?? null,
      venue_name: g?.venue_name || q.venue_name || null, venue_city: g?.venue_city || q.venue_city || null,
      client_name: admin ? q.client_name ?? null : null, title: admin ? q.event_name ?? null : null, accepted_at: admin ? q.accepted_at ?? q.responded_at ?? null : null, acked,
    };
  };
  for (const q of table('quotes')) {
    if (isDemoAdmin(q.band_id)) {
      const r = place(q, 'create_gig', false);
      if (r) rows.push(r);
    }
  }
  for (const m of table('quote_date_reminders').filter((x) => x.user_id === demoUid())) {
    const q = table('quotes').find((x) => x.id === m.quote_id);
    if (!q || isDemoAdmin(q.band_id)) continue;
    const r = place(q, 'date_confirmed', !!m.acked_at);
    if (r) rows.push(r);
  }
  return rows.sort((a, b) => String(a.event_date ?? '9999').localeCompare(String(b.event_date ?? '9999')));
}

/** BEFORE INSERT: the server-side copy of the song, a pending row. */
function fillSuggestion(row: Row) {
  const song = table('songs').find((s) => s.id === row.song_id);
  row.created_by = row.created_by ?? demoUid();
  row.song_title = song?.title ?? '';
  row.status = 'pending';
  row.reason = null;
  row.applied = null;
  row.reviewed_by = null;
  row.reviewed_at = null;
  // 371: one idea waiting a song for each member.
  if (row.kind === 'practice')
    for (const g of table('song_suggestions'))
      if (g.kind === 'practice' && g.status === 'pending' && g.song_id === row.song_id && g.created_by === row.created_by) Object.assign(g, { status: 'withdrawn', reviewed_at: new Date().toISOString() });
  row.original =
    row.kind === 'note' ? { notes: song?.notes ?? null } : row.kind === 'new_song' || row.kind === 'practice' ? {} : { lyrics: song?.lyrics ?? null, chord_chart: song?.chord_chart ?? null };
}

function suggestedSongRow(song: Row) {
  const by = song.added_by ?? demoUid();
  if (song.status !== 'suggested' || !by || isDemoAdmin(song.band_id, by)) return;
  const row: Row = { id: uuid(), band_id: song.band_id, song_id: song.id, kind: 'new_song', proposed: {}, message: null, created_by: by, created_at: new Date().toISOString() };
  fillSuggestion(row);
  table('song_suggestions').push(row);
}

function reviewSuggestion(args: Row): { data: any; error: any } {
  const g = table('song_suggestions').find((r) => r.id === args.p_id);
  if (!g || !isDemoAdmin(g.band_id)) return { data: null, error: { message: 'Only band admins can review suggestions', code: '42501' } };
  if (g.status !== 'pending') return { data: null, error: { message: 'This suggestion was already reviewed', code: '55000' } };
  if (g.kind === 'practice' && args.p_decision !== 'reject') return { data: null, error: { message: 'Update BandWith to review this', code: '55000', hint: 'app_update' } };
  const song = table('songs').find((s) => s.id === g.song_id);
  const now = new Date().toISOString();
  let files: string[] = [];
  g.reason = (args.p_reason || '').trim() || null;
  g.reviewed_by = demoUid();
  g.reviewed_at = now;
  if (args.p_decision === 'reject') {
    g.status = 'rejected';
    if (g.kind === 'new_song' && song && song.status === 'suggested') {
      files = [song.audio_url, song.other_audio_url, song.chart_url].filter(Boolean);
      getDB().songs = table('songs').filter((s) => s.id !== song.id);
    }
  } else {
    if (!song) return { data: null, error: { message: 'The song no longer exists', code: '55000' } };
    g.status = args.p_edited ? 'accepted_edited' : 'accepted';
    if (g.kind === 'new_song') {
      if (song.status === 'suggested') song.status = 'learning';
    } else {
      let apply: Row;
      if (g.kind === 'note') {
        apply = args.p_applied && 'notes' in args.p_applied
          ? { notes: args.p_applied.notes }
          : args.p_applied && !Object.keys(args.p_applied).length
          ? {} // 267
          : { notes: song.notes?.trim() ? `${String(song.notes).trimEnd()}\n\n${g.proposed.note}` : g.proposed.note };
      } else {
        const src = args.p_applied ?? g.proposed;
        apply = {};
        if ('lyrics' in src) apply.lyrics = src.lyrics;
        if ('chord_chart' in src) apply.chord_chart = src.chord_chart;
      }
      g.applied = apply;
      Object.assign(song, apply, { updated_at: now });
      if ('chord_chart' in apply) keepBarSigns(song, false);
    }
  }
  if (g.created_by !== g.reviewed_by) {
    table('notifications').push({
      id: uuid(), user_id: g.created_by, band_id: g.band_id, type: 'song_suggestion_reviewed',
      title: `${g.kind === 'practice' ? 'Not now' : g.status === 'rejected' ? 'Suggestion not accepted' : g.status === 'accepted_edited' ? 'Accepted with changes' : 'Suggestion accepted'} · ${g.song_title}`,
      body: [g.reason, g.status === 'rejected' && g.from_my_songs && 'It’s still in My songs: change it and suggest it again when you like.'].filter(Boolean).join(' '), data: { suggestion_id: g.id, song_id: g.song_id, status: g.status, reason: g.reason }, read: false,
      reference_id: g.id, reference_type: 'song_suggestion', created_at: now,
    });
  }
  persist();
  return { data: { status: g.status, song_id: g.song_id, files }, error: null };
}

function withdrawSuggestion(args: Row): { data: any; error: any } {
  const g = table('song_suggestions').find((r) => r.id === args.p_id);
  if (!g || g.created_by !== demoUid()) return { data: null, error: { message: 'Not your suggestion', code: '42501' } };
  if (g.status !== 'pending') return { data: null, error: { message: 'This suggestion was already reviewed', code: '55000' } };
  g.status = 'withdrawn';
  g.reviewed_at = new Date().toISOString();
  let files: string[] = [];
  const song = table('songs').find((s) => s.id === g.song_id);
  if (g.kind === 'new_song' && song && song.status === 'suggested') {
    files = [song.audio_url, song.other_audio_url, song.chart_url].filter(Boolean);
    getDB().songs = table('songs').filter((s) => s.id !== song.id);
  }
  persist();
  return { data: { status: 'withdrawn', files }, error: null };
}

// ------------------------------------------------- song files (197) --

const SONG_REF = 'sb://song-files/';
const demoFileInUse = (ref: string) => table('songs').some((s) => s.audio_url === ref || s.other_audio_url === ref || s.chart_url === ref);

/**
 * 197's adoption RPCs, as the server answers them for one admin: the
 * destination is `<band>/<kind>/<song id>-<name>`, the repoint changes the
 * song only while it still links the original. The demo's Storage holds no
 * objects, so the sweep has nothing to list and a delete claim is any file
 * no song uses.
 */
function demoSongFiles(fn: string, args: Row): { data: any; error: any } {
  const notAdmin = { data: null, error: { message: 'Only band admins can move song files', code: '42501' } };
  const song = args.p_song_id ? table('songs').find((s) => s.id === args.p_song_id) : null;
  const field = args.p_field === 'chart_url' ? 'chart_url' : 'audio_url';
  switch (fn) {
    case 'bw_song_file_adopt_begin': {
      if (!song || !isDemoAdmin(song.band_id)) return notAdmin;
      if (song.status === 'suggested') return { data: { won: false, reason: 'waiting' }, error: null };
      const ref = song[field] as string | null;
      const parts = typeof ref === 'string' && ref.startsWith(SONG_REF) ? ref.slice(SONG_REF.length).split('/') : [];
      if (parts.length !== 5 || parts[0] !== song.band_id || parts[1] !== 'suggestions') return { data: { won: false, reason: 'nothing', ref }, error: null };
      return { data: { won: true, from: parts.join('/'), to: `${parts[0]}/${parts[3]}/${song.id}-${parts[4]}` }, error: null };
    }
    case 'bw_song_file_copy_reserve':
      return song && isDemoAdmin(song.band_id) ? { data: { registered: true, reserved_at: new Date().toISOString() }, error: null } : notAdmin;
    case 'bw_song_file_copy_release':
      return song && isDemoAdmin(song.band_id) ? { data: true, error: null } : notAdmin;
    case 'bw_song_file_adopt_repoint': {
      if (!song || !isDemoAdmin(song.band_id)) return notAdmin;
      const to = `${SONG_REF}${args.p_to}`;
      if (song[field] !== `${SONG_REF}${args.p_from}`) return { data: { won: false, ref: song[field], to_referenced: demoFileInUse(to) }, error: null };
      song[field] = to;
      persist();
      return { data: { won: true, ref: to, to_referenced: true }, error: null };
    }
    case 'bw_song_file_sweep_list':
      return isDemoAdmin(args.p_band_id) ? { data: [], error: null } : notAdmin;
    case 'bw_song_file_sweep_claim':
      return isDemoAdmin(args.p_band_id) ? { data: { ok: false, reason: 'gone' }, error: null } : notAdmin;
    case 'bw_song_file_sweep_done':
      return isDemoAdmin(args.p_band_id) ? { data: 0, error: null } : notAdmin;
    case 'bw_song_files_claim_delete':
      return { data: ((args.p_refs as string[] | null) || []).filter((r) => typeof r === 'string' && r.startsWith(SONG_REF) && !demoFileInUse(r)), error: null };
    case 'bw_song_files_removed':
      return { data: ((args.p_refs as string[] | null) || []).length, error: null };
  }
  return { data: null, error: null };
}

// ------------------------------------------------------------ plans --

const demoGraceDays = (): number | null => {
  const v = table('plan_settings').find((r) => r.key === 'grace_days')?.value;
  return typeof v === 'number' ? v : null;
};

/** 347: one of the demo user's accounts and where it stands (the day its card was refused is on the band's row). */
const demoBillingOf = (a: Row, holds: boolean) =>
  billingOf({ ...a, past_due_since: a.past_due_since ?? table('band_plans').find((r) => r.billing_account_id === a.id)?.past_due_since }, holds, new Date(), demoGraceDays());

/** 347 bw_payer_billing: the reader's own for this band, the one it runs on first. */
function demoOwnAccount(band: string, bandPlan: Row | null): Row | null {
  const mine = table('billing_accounts').filter((a) => a.payer_user_id === DEMO_USER.id && (a.id === bandPlan?.billing_account_id || a.band_id === band) && demoBillingOf(a, true));
  return mine.find((a) => a.id === bandPlan?.billing_account_id) ?? mine[mine.length - 1] ?? null;
}

/** 347 bw_other_pays: the plan the band has now is paid by somebody else, and goes on. */
function demoOtherPays(band: unknown): boolean {
  const row = table('band_plans').find((r) => r.band_id === band);
  const account = row?.billing_account_id ? table('billing_accounts').find((r) => r.id === row.billing_account_id) : null;
  return !!account?.payer_user_id && account.payer_user_id !== DEMO_USER.id && account.status === 'active' && !account.cancel_at && resolvePlan(row as BandPlanRow, new Date(), demoGraceDays()) !== 'free';
}

/** 347 bw_other_waits: mine holds the band, and another admin's Pro is paid behind it. */
function demoOtherWaits(band: unknown): boolean {
  const holder = table('billing_accounts').find((a) => a.id === table('band_plans').find((r) => r.band_id === band)?.billing_account_id);
  return holder?.payer_user_id === DEMO_USER.id && table('billing_accounts').some((a) => a.band_id === band && a.plan === 'pro' && a.payer_user_id !== DEMO_USER.id && demoBillingOf(a, true)?.state === 'active' && demoAdmin(band, a.payer_user_id));
}

const demoAdmin = (band: unknown, uid: unknown) => table('band_members').some((m) => m.band_id === band && m.user_id === uid && m.role === 'admin' && m.is_active !== false);

/** 347: bought at the founding price, and its months are over by the day it ends. */
const demoFoundingEnds = (a: Row, until: string | null) =>
  a.founding === true && !table('plan_founders').some((f) => f.band_id === a.band_id && Date.parse(String(f.window_until)) > (until ? Date.parse(until) : Date.now()));

/** 347 bw_my_subscriptions, for the demo user. */
function demoMySubscriptions() {
  return table('billing_accounts')
    .filter((a) => a.payer_user_id === DEMO_USER.id)
    .flatMap((a) => {
      const b = demoBillingOf(a, true);
      if (!b) return [];
      const ids = [...new Set([a.band_id, ...table('band_plans').filter((r) => r.billing_account_id === a.id && !r.covered_until).map((r) => r.band_id)])];
      const bands = table('bands').filter((x) => ids.includes(x.id)).map((x) => ({
        id: x.id, name: x.name,
        member: table('band_members').some((m) => m.band_id === x.id && m.user_id === DEMO_USER.id && m.is_active !== false),
      }));
      return [{ plan: b.plan, source: b.source, state: b.state, until: b.until, renews_at: b.renewsAt, other_pays: b.plan === 'pro' && demoOtherPays(a.band_id), other_waits: b.plan === 'pro' && demoOtherWaits(a.band_id),
        holds: b.plan === 'bandleader' || table('band_plans').some((r) => r.band_id === a.band_id && r.billing_account_id === a.id), bands }];
    });
}

/** 347 bw_checkout_hold: the demo's payments arrive at once, so only a refused or paused one stops a purchase. */
function demoCheckoutHold(band: string, plan: string): string | null {
  const states = table('billing_accounts').flatMap((a) => {
    const b = demoBillingOf(a, true);
    const here = a.band_id === band || table('band_plans').some((r) => r.band_id === band && r.billing_account_id === a.id);
    return b ? [{ a, state: b.state, mine: a.payer_user_id === DEMO_USER.id, here }] : [];
  });
  const about = states.filter((s) => s.mine && (s.here || s.a.plan === 'bandleader' || plan === 'bandleader'));
  const refused = (s: { state: string }) => s.state === 'card_refused' || s.state === 'unpaid';
  if (about.some(refused)) return 'payment_failed';
  if (about.some((s) => s.state === 'paused')) return 'paused';
  if (about.some((s) => s.state === 'refunded')) return 'refund_running';
  if (plan === 'pro' && about.some((s) => s.a.plan === 'pro' && s.a.band_id === band)) return 'already_paid';
  return plan === 'pro' && states.some((s) => !s.mine && s.here && refused(s) && demoAdmin(band, s.a.payer_user_id)) ? 'payment_failed_other' : null;
}

/** 347 bw_other_plan_running: another admin's Pro for this band is stopped, and can charge them again. */
function demoOtherRunning(band: string): boolean {
  return table('billing_accounts').some((a) => a.band_id === band && a.payer_user_id !== DEMO_USER.id && ['card_refused', 'unpaid', 'paused'].includes(demoBillingOf(a, true)?.state ?? '') && demoAdmin(band, a.payer_user_id));
}

/** bw_band_entitlements (160) from the demo's own rows, usage counted like bw_plan_count (161). */
function demoEntitlements(band: string): Entitlements | null {
  const me = table('band_members').find((r) => r.band_id === band && r.user_id === DEMO_USER.id && r.is_active !== false);
  const bandPlan = table('band_plans').find((r) => r.band_id === band) ?? null;
  const account = bandPlan?.billing_account_id ? table('billing_accounts').find((r) => r.id === bandPlan.billing_account_id) : null;
  const own = demoOwnAccount(band, bandPlan);
  const e = computeEntitlements({
    billing: own && demoBillingOf(own, own.id === bandPlan?.billing_account_id),
    switches: table('platform_switches') as { key: string; enabled: boolean }[],
    planLimits: table('plan_limits') as { plan: string; key: string; value: number | null }[],
    settings: table('plan_settings') as { key: string; value: unknown }[],
    bandPlan: bandPlan as BandPlanRow | null,
    payerUserId: (account?.payer_user_id as string | undefined) ?? null,
    userId: DEMO_USER.id,
    isMember: !!me,
    isAdmin: me?.role === 'admin',
    now: new Date(),
  });
  if (e?.billing && own) {
    if (e.billing.plan === 'pro' && demoOtherPays(band)) e.billing.otherPays = true;
    if (demoOtherWaits(band)) e.billing.otherWaits = true;
    if (demoFoundingEnds(own, e.billing.until)) e.billing.foundingEnds = true;
  }
  if (e?.isAdmin && bandPlan?.status === 'past_due' && account) e.refusedUntil = demoBillingOf(account, true)?.until ?? null;
  if (e) e.usage = demoUsage(band);
  return e;
}

/** 217: a quote's client engagement is its gig (or the gig made from it), else the quote. */
function demoEngagementOfQuote(quoteId: unknown): string {
  const q = table('quotes').find((r) => r.id === quoteId);
  const gig = q?.event_id ?? table('events').find((e) => e.quote_id === quoteId)?.id;
  return gig ? String(gig) : `quote:${String(quoteId)}`;
}

/** 217: every successful send to a client of the band, with its engagement. */
function demoClientSends(band: string): { engagement: string; at: number }[] {
  const sends: { engagement: string; at: number }[] = [];
  for (const l of [...table('quote_links'), ...table('quote_link_retired')]) {
    if (l.band_id === band && l.sent_at) sends.push({ engagement: demoEngagementOfQuote(l.quote_id), at: Date.parse(String(l.sent_at)) });
  }
  for (const c of table('contracts')) {
    if (c.band_id === band && c.sent_at && c.type !== 'rider') sends.push({ engagement: c.event_id ? String(c.event_id) : `contract:${String(c.id)}`, at: Date.parse(String(c.sent_at)) });
  }
  return sends;
}

const demoEngagementSent = (band: string, engagement: string) => demoClientSends(band).some((s) => s.engagement === engagement);

function demoUsage(band: string): Record<string, number> {
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const first = new Map<string, number>();
  for (const s of demoClientSends(band)) first.set(s.engagement, Math.min(first.get(s.engagement) ?? Infinity, s.at));
  return {
    client_events_month: [...first.values()].filter((at) => at >= monthStart).length,
    admins: table('band_members').filter((r) => r.band_id === band && r.role === 'admin' && r.is_active !== false).length,
    storage_mb: 0,
  };
}

/** The server's shape of bw_band_entitlements (snake_case). */
const snakeEntitlements = (e: Entitlements | null) => e && entitlementsRow(e);

/** 222 bw_bandleader_offer, for the demo user: same rules as the server. */
function demoBandleaderOffer() {
  const capRaw = table('plan_settings').find((r) => r.key === 'bandleader_band_cap')?.value;
  const cap = typeof capRaw === 'number' && capRaw >= 1 ? Math.floor(capRaw) : null;
  const live = ['active', 'trialing', 'past_due'];
  const acct = table('billing_accounts').find((r) => r.payer_user_id === DEMO_USER.id && r.plan === 'bandleader' && live.includes(String(r.status))) ?? null;
  const freeLimit = (key: string) => {
    const v = table('plan_limits').find((r) => r.plan === 'free' && r.key === key)?.value;
    return typeof v === 'number' ? v : null;
  };
  const admin = table('band_members').filter((r) => r.user_id === DEMO_USER.id && r.role === 'admin' && r.is_active !== false);
  const bands = admin.map((m) => {
    const band = String(m.band_id);
    const row = table('band_plans').find((r) => r.band_id === band) ?? null;
    const other = row?.billing_account_id ? table('billing_accounts').find((r) => r.id === row.billing_account_id) ?? null : null;
    const grace = table('plan_settings').find((r) => r.key === 'grace_days')?.value;
    const plan = resolvePlan(row as BandPlanRow | null, new Date(), typeof grace === 'number' ? grace : null);
    const usage = demoUsage(band);
    const at = (key: string, strict: boolean) => {
      const l = freeLimit(key);
      return l !== null && (strict ? (usage[key] ?? 0) > l : (usage[key] ?? 0) >= l);
    };
    const paidRow = row && row.source !== 'trial' && row.source !== 'grant';
    const mine = !!acct && row?.billing_account_id === acct.id;
    return {
      band_id: band,
      name: table('bands').find((b) => b.id === band)?.name ?? '',
      plan,
      paid_by: row?.source === 'trial' ? null : row?.source === 'grant' ? (plan !== 'free' ? 'bandwith' : null) : plan === 'free' ? null : other?.payer_user_id === DEMO_USER.id ? 'me' : 'other',
      covered: mine && !row?.covered_until && plan !== 'free',
      covered_until: mine ? row?.covered_until ?? null : null,
      other_ends_at: plan !== 'free' && paidRow && other?.payer_user_id !== DEMO_USER.id ? other?.cancel_at ?? other?.current_period_end ?? null : null,
      grant_until: row?.source === 'grant' && plan !== 'free' ? row?.grant_until ?? null : null,
      // 280: founding months a Bandleader would take (the caller is the band's only admin).
      founding_until:
        row?.source === 'grant' && plan !== 'free' && row?.grant_reason === 'founding' && demoFoundingWindowOpen(band) &&
        !table('band_members').some((r) => r.band_id === band && r.role === 'admin' && r.is_active !== false && r.user_id !== DEMO_USER.id)
          ? row?.grant_until ?? null
          : null,
      needs_pro: (plan !== 'free' && row?.source !== 'grant') || at('client_events_month', false) || at('admins', true) || at('storage_mb', true),
    };
  });
  return {
    eligible: bands.length >= 2,
    cap,
    account: acct ? { status: acct.status, current_period_end: acct.current_period_end ?? null, cancel_at: acct.cancel_at ?? null } : null,
    bands,
  };
}

/** 224 bw_checkout_offer, for the demo user: same rules as the server (no sandbox list in the demo). */
function demoCheckoutOffer(band: string, plan: string) {
  if (plan !== 'pro' && plan !== 'bandleader') return { ok: false, reason: 'plan' };
  const adminOf = (b: unknown) =>
    table('band_members').some((r) => r.band_id === b && r.user_id === DEMO_USER.id && r.role === 'admin' && r.is_active !== false);
  if (!adminOf(band)) return { ok: false, reason: 'not_admin' };
  const live = ['active', 'trialing', 'past_due'];
  const status = demoFounderStatus(band);
  let reason: string | null = null;
  if (plan === 'pro') {
    const row = table('band_plans').find((r) => r.band_id === band);
    const grace = table('plan_settings').find((r) => r.key === 'grace_days')?.value;
    const held = !!row && resolvePlan(row as BandPlanRow, new Date(), typeof grace === 'number' ? grace : null) !== 'free';
    if (held && ['paddle', 'apple', 'google'].includes(String(row!.source))) reason = 'already_paid';
    // 244 (F15): never over an offer from BandWith; 280 (12-20 #174): except a founding band's free months.
    else if (held && row!.source === 'grant' && !(row!.grant_reason === 'founding' && demoFoundingWindowOpen(band))) reason = 'granted';
  } else if (table('band_members').filter((r) => r.user_id === DEMO_USER.id && r.role === 'admin' && r.is_active !== false).length < 2) {
    reason = 'needs_two_bands';
  } else if (table('billing_accounts').some((a) => a.payer_user_id === DEMO_USER.id && a.plan === 'bandleader' && live.includes(String(a.status)))) {
    reason = 'already_paid';
  } else if (
    // 244 (F5), 347: Pro runs first, unless it is the App Store's own upgrade.
    table('billing_accounts').some((a) => a.payer_user_id === DEMO_USER.id && a.plan === 'pro' && live.includes(String(a.status)) && !a.cancel_at &&
      ['paddle', 'google', ...(Capacitor.getPlatform() === 'ios' ? [] : ['apple'])].includes(String(a.provider)))
  ) {
    reason = 'pro_running';
  }
  reason = demoCheckoutHold(band, plan) ?? reason;
  const on = table('platform_switches').some((r) => r.key === 'plans_checkout' && r.enabled === true);
  if (!reason && !on) reason = 'off';
  const founder = plan === 'pro' ? status?.founder === true : status?.bandleader_founder === true;
  return { ok: reason === null, reason, plan, offering: founder ? 'founder' : 'standard', sandbox: false, other_running: demoOtherRunning(band) };
}

/** The demo's checkout: what Paddle's (or the store's) webhook would write, at once. */
function demoCheckout(band: string, plan: string, period: string, source: 'paddle' | 'apple' | 'google' = 'paddle') {
  const offer = demoCheckoutOffer(band, plan);
  if (!offer.ok) return false;
  const id = `demo-${plan}-${Date.now()}`;
  const end = new Date(Date.now() + (period === 'year' ? 365 : 30) * 86_400_000).toISOString();
  table('billing_accounts').push({ id, payer_user_id: DEMO_USER.id, plan, period, status: 'active', provider: source, current_period_end: end, founding: offer.offering === 'founder', band_id: plan === 'pro' ? band : null });
  const bands = plan === 'pro'
    ? [band]
    : table('band_members').filter((r) => r.user_id === DEMO_USER.id && r.role === 'admin' && r.is_active !== false).map((r) => String(r.band_id));
  for (const b of bands) {
    const rows = table('band_plans');
    const i = rows.findIndex((r) => r.band_id === b);
    const next = { band_id: b, billing_account_id: id, plan, source, status: 'active' };
    if (i >= 0) rows[i] = next;
    else rows.push(next);
  }
  persist();
  return true;
}

/** 280 bw_founding_window_open: the band's founding months are not over. */
function demoFoundingWindowOpen(band: string) {
  const f = table('plan_founders').find((r) => r.band_id === band);
  return !!f && f.reason === 'founding' && !f.ended_at && Date.parse(String(f.window_until)) > Date.now();
}

/** 220 bw_founder_status: the band's admins only. */
function demoFounderStatus(band: string) {
  const admin = (b: unknown) =>
    table('band_members').some((r) => r.band_id === b && r.user_id === DEMO_USER.id && r.role === 'admin' && r.is_active !== false);
  if (!admin(band)) return null;
  const now = Date.now();
  const live = ['active', 'trialing', 'past_due'];
  const founder = (f: Row) =>
    f.reason === 'founding' && !f.ended_at && (
      Date.parse(String(f.window_until)) > now ||
      table('band_plans').some((bp) => bp.band_id === f.band_id && table('billing_accounts').some((a) => a.id === bp.billing_account_id && a.founding === true && live.includes(String(a.status))))
    );
  const mine = table('plan_founders').find((f) => f.band_id === band) ?? null;
  return {
    founder: !!mine && founder(mine),
    partner: mine?.reason === 'partner' && !mine.ended_at,
    window_until: mine && founder(mine) ? mine.window_until ?? null : null,
    bandleader_founder: table('plan_founders').some((f) => founder(f) && admin(f.band_id)),
    upcoming: demoFoundingUpcoming(band),
  };
}

/** 313 bw_founding_upcoming: before the launch, what the band gets when the plans start. */
function demoFoundingUpcoming(band: string) {
  const r = table('plan_settings').find((x) => x.key === 'founding_rules')?.value as Record<string, unknown> | undefined;
  const months = r?.window_months;
  if (!r || typeof r.launch_date !== 'string' || typeof months !== 'number') return null;
  const launch = new Date(`${r.launch_date}T00:00:00`);
  if (!(launch.getTime() > Date.now())) return null;
  if ([r.partner_band_ids, r.exclude_band_ids].some((l) => Array.isArray(l) && l.includes(band))) return null;
  const founding = table('events').some((e) => e.band_id === band);
  if (!founding && r.free_months !== 'all') return null;
  const last = new Date(launch.getFullYear(), launch.getMonth() + months, launch.getDate() - 1);
  const two = (n: number) => String(n).padStart(2, '0');
  return { founding, starts_on: r.launch_date, free_until: `${last.getFullYear()}-${two(last.getMonth() + 1)}-${two(last.getDate())}` };
}

/** 164 bw_trial_days: plan_settings.trial_days, 1–90. */
function demoTrialDays(): number | null {
  const v = table('plan_settings').find((r) => r.key === 'trial_days')?.value;
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 90 ? v : null;
}

/** 164 bw_trial_refusal, for the demo user. */
function demoTrialRefusal(band: string): string | null {
  const admin = table('band_members').some((r) => r.band_id === band && r.user_id === DEMO_USER.id && r.role === 'admin' && r.is_active !== false);
  if (!admin) return 'not_admin';
  if (!table('platform_switches').some((r) => r.key === 'plans_trial' && r.enabled === true) || demoTrialDays() === null) return 'off';
  if (table('plan_trials').some((r) => r.user_id === DEMO_USER.id)) return 'used';
  if (table('band_plans').some((r) => r.band_id === band)) return 'band_had_plan';
  return null;
}

/** The server's refusal (161 bw_plan_guard): P0001, the key in MESSAGE and DETAIL. */
class DemoPlanLimit extends Error {
  readonly planLimit: { code: string; message: string; details: string; hint: string };
  constructor(key: LimitKey, used: number, limit: number) {
    super(`BW_PLAN_LIMIT:${key}`);
    this.planLimit = {
      code: 'P0001',
      message: `BW_PLAN_LIMIT:${key}`,
      details: `BW_PLAN_LIMIT:${key} used=${used} limit=${limit}`,
      hint: 'Your band’s plan has no room for this. Update BandWith to see the plans.',
    };
  }
}

/** bw_plan_guard: passes when the plans are off or the key has no number. */
function demoPlanGuard(band: unknown, key: LimitKey, add = 1) {
  if (typeof band !== 'string' || !band) return;
  const switches = table('platform_switches');
  if (!switches.some((r) => r.key === 'plans_enforced' && r.enabled === true)) return;
  const e = demoEntitlements(band);
  const limit = limitFor(e ? { ...e, enforced: true } : null, key);
  if (limit === null) return;
  const used = demoUsage(band)[key] ?? 0;
  if (used + add > limit) throw new DemoPlanLimit(key, used, limit);
}

/** bw_plan_guard_new_band (161): the Free bands the person runs as an active admin. */
function demoNewBandGuard() {
  if (!table('platform_switches').some((r) => r.key === 'plans_enforced' && r.enabled === true)) return;
  const row = table('plan_limits').find((r) => r.plan === 'free' && r.key === 'bands_as_admin');
  if (!row || typeof row.value !== 'number') return;
  const free = (band: unknown) => {
    const p = table('band_plans').find((r) => r.band_id === band);
    return !p || p.plan === 'free' || !['active', 'trialing', 'past_due'].includes(String(p.status));
  };
  const used = table('band_members').filter((r) => r.user_id === DEMO_USER.id && r.role === 'admin' && r.is_active !== false && free(r.band_id)).length;
  if (used + 1 > row.value) throw new DemoPlanLimit('bands_as_admin', used, row.value);
}

/** 077's trigger: the band's currency, which every member reads, follows its pricing settings. */
function demoBandCurrency(row: Row) {
  const code = (row.pricing_settings as { currency?: unknown } | null | undefined)?.currency;
  if (typeof code === 'string' && code) row.pricing_currency = code;
}

/** 161's triggers as 217/218 left them, for the demo's writes. */
function demoPlanWrite(name: string, row: Row, before?: Row) {
  if (name === 'bands' && !before) demoNewBandGuard();
  // 218: deputies, band gear and the band's own templates have no limit.
  if (name === 'contracts' && row.type !== 'rider' && row.sent_at && !before?.sent_at
      && !demoEngagementSent(String(row.band_id), row.event_id ? String(row.event_id) : `contract:${String(row.id)}`)) {
    demoPlanGuard(row.band_id, 'client_events_month');
  }
  if (name === 'band_members' && row.role === 'admin' && row.is_active !== false && (!before || before.role !== 'admin' || before.is_active === false)) {
    demoPlanGuard(row.band_id, 'admins');
  }
}

// -------------------------------------------------------------------- rpc --

let demoCalendarToken = '';
const demoEventCalendarTokens = new Map<string, string>();

/** bw_can_manage_event: an admin of the event's band, or the creator of a personal gig. */
const demoManagesEvent = (eventId: unknown): boolean => {
  const e = table('events').find((r) => r.id === eventId);
  if (!e) return false;
  if (!e.band_id) return e.created_by === DEMO_USER.id;
  return table('band_members').some((r) => r.band_id === e.band_id && r.user_id === DEMO_USER.id && r.role === 'admin' && r.is_active !== false);
};
const NOT_ADMIN = { message: 'Only band admins can mark payouts', code: '42501' };
/** A payout row as the 207 functions return it. */
const payoutStamp = (r: Row) => ({
  user_id: r.user_id,
  paid_at: r.paid_at ?? null,
  paid_method: r.paid_method ?? null,
  paid_on: r.paid_on ?? null,
  paid_note: r.paid_note ?? null,
});
const METHODS_207 = ['zelle', 'venmo', 'paypal', 'cash', 'check', 'bank'];
const METHODS_221 = [...METHODS_207, 'cashapp', 'revolut', 'wise', 'upi', 'bizum', 'satispay', 'interac', 'payid', 'other'];
/**
 * 221 in the demo: a receipt lives on the event_members row. `received_at`
 * missing on a paid row = a payout from before 221, closed (not by the
 * member); null = sent, not confirmed; a time = confirmed.
 */
const receiptOf = (r: Row): { event_id: string; user_id: string; received_at: string; by_member: boolean; by_admin: boolean } | null => {
  if (!r.paid_at) return null;
  if (r.received_at === undefined) return { event_id: r.event_id, user_id: r.user_id, received_at: r.paid_at, by_member: false, by_admin: false };
  if (!r.received_at) return null;
  // Closed by an admin after 30 days: `admin_closed_at` is that very receipt's time, so a later receipt is never mistaken for it.
  const byAdmin = r.admin_closed_at === r.received_at;
  return { event_id: r.event_id, user_id: r.user_id, received_at: r.received_at, by_member: !byAdmin, by_admin: byAdmin };
};
/** bw_close_unconfirmed_payout (221): an admin may close a payout this long after it was sent. */
const CLOSE_AFTER_MS = 30 * 86_400_000;
/** bw_undo_payout_received (281): the member's own "Received" can be undone this long after the tap. */
const UNDO_RECEIVED_MS = 10 * 60_000;
/** bw_event_shares_locked (221): a band gig with a fee to collect that the client has not paid in full. */
const demoSharesLocked = (eventId: unknown): boolean => {
  const e = table('events').find((r) => r.id === eventId);
  return !!e && !!e.band_id && Number(e.fee) > 0 && String(e.payment_status ?? '').toLowerCase() !== 'paid';
};
const SHARES_LOCKED = { message: 'The client has not paid this gig in full yet', code: 'BW221' };
/** bw_check_payout_details (207; `methods` = 221's wider list): a known method, a short note, a day up to tomorrow. */
/**
 * 338's trigger on a gig just written (`was`: the row of before): what the client had paid, the part that came
 * later and how much was kept. Words back: refused, nothing may be written.
 */
const demoPaidAmount = (r: Row, was: Row | null): string | null => {
  const paidIs = (e: Row | null) => String(e?.payment_status ?? '').toLowerCase() === 'paid';
  const num = (v: unknown) => (v == null || v === '' ? null : Math.round(Number(v) * 100) / 100);
  const [paid, wasPaid] = [paidIs(r), paidIs(was)];
  const said = r.paid_amount != null && num(r.paid_amount) !== num(was?.paid_amount);
  const price = !!was && num(r.fee) !== num(was.fee);
  const both = price && !!was?.currency && !!r.currency && String(r.currency).toUpperCase() !== String(was.currency).toUpperCase();
  const off = !!was && isCancelledStatus(r.status) && !isCancelledStatus(was.status);
  if (!paid && !r.deposit_paid) r.kept_amount = null;
  else if (was && num(r.kept_amount) === num(was.kept_amount) && (paid !== wasPaid || said || both || off || !!r.deposit_paid !== !!was.deposit_paid || num(r.deposit_amount) !== num(was.deposit_amount))) r.kept_amount = null;
  if (!paid) r.paid_amount = null;
  else if (!wasPaid) {
    if (!said) r.paid_amount = Number(r.fee) > 0 ? num(r.fee) : null;
  } else if (both && !said) r.paid_amount = null;
  else if (price) r.paid_amount = num(r.paid_amount) ?? (Number(was?.fee) > 0 ? num(was?.fee) : null);
  if (r.paid_amount == null || !(Number(r.paid_later_amount) > 0)) Object.assign(r, { paid_later_amount: null, paid_later_on: null });
  else {
    if (!r.paid_later_on || (was && num(r.paid_later_amount) !== num(was.paid_later_amount) && r.paid_later_on === was.paid_later_on)) r.paid_later_on = todayLocal();
    r.paid_later_amount = Math.min(Number(r.paid_later_amount), Number(r.paid_amount));
  }
  if (r.kept_amount != null) {
    const quotes = table('quotes').filter((q) => q.id === r.quote_id || q.converted_to_event_id === r.id).map((q) => q.id);
    const got = paid ? num(r.paid_amount) ?? num(r.fee) ?? 0 : Math.max(Number(r.deposit_amount) || 0, ...table('quote_links').filter((l) => quotes.includes(l.quote_id)).map((l) => Number(l.deposit_received_amount) || 0));
    if (Number(r.kept_amount) > got || Number(r.kept_amount) < 0) return 'kept_amount is more than what the client had paid';
  }
  return null;
};

const payoutDetailsOf = (args: Row, methods: string[] = METHODS_207): { paid_method: string | null; paid_on: string; paid_note: string | null } | { error: { message: string; code: string } } => {
  const method = args.p_method ?? null;
  const note = String(args.p_note ?? '').trim();
  const today = new Date();
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const on = args.p_paid_on ? String(args.p_paid_on).slice(0, 10) : iso(today);
  if (method !== null && !methods.includes(method)) return { error: { message: 'Unknown payout method', code: '22023' } };
  if (note.length > 120) return { error: { message: 'The payout note is 120 characters at most', code: '22001' } };
  if (on < '2000-01-01' || on > iso(tomorrow)) return { error: { message: 'The payout date is out of range', code: '22008' } };
  return { paid_method: method, paid_on: on, paid_note: note || null };
};

const rpcOnline = (fn: string, args: Row = {}) => {
  let data: any = null;
  let error: any = null;
  // Gig residencies (250).
  const residency = demoResidencyRpc(fn, args, {
    table, uuid, persist, uid: demoUid(),
    isAdmin: (b) => isDemoAdmin(b),
    isMember: (b) => table('band_members').some((m) => m.band_id === b && m.user_id === demoUid() && m.is_active !== false),
  });
  if (residency.handled) {
    const res = { data: residency.data ?? null, error: residency.error ?? null, count: null, status: residency.error ? 400 : 200, statusText: residency.error ? 'Bad Request' : 'OK' };
    return chainable(Promise.resolve(res));
  }
  // 294: Accepted / Declined with its Undo, and "Revert to quote" (12-20 #142 #144 #161).
  const answer = demoQuoteAnswersRpc(fn, args, { table, uuid, persist, uid: demoUid(), isAdmin: (b) => isDemoAdmin(b) });
  if (answer.handled) {
    const res = { data: answer.data ?? null, error: answer.error ?? null, count: null, status: answer.error ? 400 : 200, statusText: answer.error ? 'Bad Request' : 'OK' };
    return chainable(Promise.resolve(res));
  }
  // 352: a change of an accepted quote, and the second quote that takes the first one's place.
  const change = demoQuoteChangeRpc(fn, args, {
    table, uuid, persist, uid: demoUid(), isAdmin: (b) => isDemoAdmin(b),
    paid: (g, was) => void demoPaidAmount(g, was),
    publish: (a) => rpcOnline('bw_quote_link_publish', a),
  });
  if (change.handled) {
    const res = { data: change.data ?? null, error: change.error ?? null, count: null, status: change.error ? 400 : 200, statusText: change.error ? 'Bad Request' : 'OK' };
    return chainable(Promise.resolve(res));
  }
  // 314: report, block, unblock, who I blocked.
  const moderation = demoModerationRpc(fn, args, { table, persist, uid: demoUid() });
  if (moderation.handled) {
    const res = { data: moderation.data ?? null, error: moderation.error ?? null, count: null, status: moderation.error ? 400 : 200, statusText: moderation.error ? 'Bad Request' : 'OK' };
    return chainable(Promise.resolve(res));
  }
  // The gig's stage, saved over the revision the screen loaded (300).
  const stage = demoStageRpc(fn, args, { table, persist, uid: demoUid(), managesEvent: demoManagesEvent });
  if (stage.handled) {
    const res = { data: stage.data ?? null, error: stage.error ?? null, count: null, status: stage.error ? 400 : 200, statusText: stage.error ? 'Bad Request' : 'OK' };
    return chainable(Promise.resolve(res));
  }
  // How each musician plugs in (349).
  const plugged = demoPlugInsRpc(fn, args, { table, persist, uuid, uid: demoUid(), isAdmin: (b) => isDemoAdmin(String(b)) });
  if (plugged) {
    return chainable(Promise.resolve({ data: plugged.data ?? null, error: plugged.error ?? null, count: null, status: plugged.error ? 400 : 200, statusText: plugged.error ? 'Bad Request' : 'OK' }));
  }
  // The pages of a score on paper (336).
  const paged = demoPagesRpc(fn, args, table, (b) => isDemoAdmin(b), demoUid());
  if (paged) {
    if (!paged.error) persist();
    return chainable(Promise.resolve({ ...paged, count: null, status: paged.error ? 400 : 200, statusText: paged.error ? 'Bad Request' : 'OK' }));
  }
  // Remind (350).
  const remind = demoRemindRpc(fn, args, { table, uid: demoUid(), isAdmin: (b) => isDemoAdmin(b) });
  if (remind) return chainable(Promise.resolve({ ...remind, count: null, status: remind.error ? 400 : 200, statusText: remind.error ? 'Bad Request' : 'OK' }));
  // Digital scores (320).
  const scored = demoScoreRpc(fn, args, table, demoUid());
  if (scored) {
    if (!scored.error) persist();
    return chainable(Promise.resolve({ ...scored, count: null, status: scored.error ? 400 : 200, statusText: scored.error ? 'Bad Request' : 'OK' }));
  }
  switch (fn) {
    case 'generate_quote_number': {
      const n = table('quotes').length + 1;
      data = `Q-${new Date().getFullYear()}-${String(n).padStart(4, '0')}`;
      break;
    }
    case 'bw_event_quote_hidden':
      data = demoQuoteHidden(args.p_event_id);
      break;
    case 'bw_my_date_holds':
      data = demoDateHolds();
      break;
    // 291: a date off or back on; subs with no address are the admin's to tell.
    case 'bw_rehearsal_date_to_tell': {
      const series = table('events').find((e) => e.id === args.p_event_id);
      const rule = series?.recurrence_rule as { skip_dates?: string[] } | null | undefined;
      const off = !!rule?.skip_dates?.includes(String(args.p_date));
      // Moved with "only this date": where to, as 291 says it (place only if different).
      const copy = off ? table('events').find((e) => e.parent_event_id === args.p_event_id && e.moved_from === args.p_date) : undefined;
      const movedTo = copy
        ? { day: reaskDay(copy), time: String(copy.start_time ?? '').slice(0, 5) || undefined, place: copy.venue && copy.venue !== series?.venue ? String(copy.venue) : undefined }
        : null;
      data = table('deputy_requests')
        .filter((r) => r.event_id === args.p_event_id && ['pending', 'available', 'maybe'].includes(String(r.status)))
        .filter((r) => table('band_deputies').some((d) => d.id === r.deputy_id && !d.user_id && !d.email))
        .map((r) => ({ request_id: r.id, deputy_id: r.deputy_id, name: r.deputy_name, token: r.token, off, moved_to: movedTo }));
      break;
    }
    // 292: whether our email goes to the sub of a withdrawn request (they have an address).
    case 'bw_sub_email_results': {
      let tick = 0;
      data = (args.p_request_ids as string[]).flatMap((rid) => {
        const request = table('deputy_requests').find((r) => r.id === rid);
        const deputy = request && table('band_deputies').find((d) => d.id === request.deputy_id);
        // Each kind, asked for just now (298: a change, off, back on).
        const row = { request_id: rid, emailed: !!deputy?.email && !deputy.user_id, created_at: new Date(Date.now() + tick++).toISOString() };
        return deputy ? ['withdrawn', 'rehearsal', 'cancelled', 'changed'].map((kind) => ({ ...row, kind })) : [];
      });
      break;
    }
    // 265: the member's own answer, checked and written in one step (Codex rev2 of #703 #14).
    case 'bw_answer_own_invite': {
      // The answer is a write to event_members: its simulated faults hold here too (271).
      const fault = demoWriteFault('event_members', 'update');
      if (fault) {
        if (fault === 'zero') data = { result: 'not_on_event' };
        else error = fault === 'refuse'
          ? { code: '42501', message: 'new row violates row-level security policy for table "event_members"' }
          : { code: '500', message: 'Simulated server error' };
        break;
      }
      const r = demoAnswerOwnInvite(args, { table, persist, uid: demoUid() });
      data = r.data;
      error = r.error;
      break;
    }
    // 355: a no to one night, or taken back; its simulated faults are event_members' too.
    case 'bw_answer_night': {
      const fault = demoWriteFault('event_members', 'update');
      if (fault === 'zero') data = { result: 'not_on_event' };
      else if (fault) error = { code: '500', message: 'Simulated server error' };
      else ({ data, error } = demoAnswerNight(args, { table, persist, uid: demoUid(), changed: (name, now, was) => emitChange({ table: name, eventType: was ? 'UPDATE' : 'INSERT', new: clone(now), old: was ?? {} }) }));
      break;
    }
    // 339: the person's own kept nights, for "Export my data".
    case 'bw_my_kept_nights':
      data = table('event_member_nights').filter((k) => k.user_id === demoUid()).map((k) => ({ event_id: k.event_id, nights: k.nights, counts_from: k.since === 'infinity' ? null : k.since }));
      break;
    // My songs (325 and after).
    case 'bw_my_space':
    case 'bw_my_song_links':
    case 'bw_bring_songs':
    case 'bw_propose_song':
    case 'bw_take_band_song':
    case 'bw_review_song_version':
      ({ data, error } = demoMySongsRpc(fn, args, { table, persist, uuid, uid: demoUid(), isAdmin: (b) => isDemoAdmin(b) })!);
      break;
    // 284: Copy to my bands (case 55).
    case 'bw_copy_song_to_band':
      ({ data, error } = demoCopySong(args, { table, persist, uuid, uid: demoUid(), isAdmin: (b) => isDemoAdmin(b) }));
      break;
    // 246: a quote accepted, Home's cards (admins: create the gig; members: Date confirmed).
    case 'bw_my_quote_reminders':
      data = demoQuoteReminders();
      break;
    case 'bw_quote_reminder_ack': {
      const r = table('quote_date_reminders').find((x) => x.user_id === demoUid() && x.quote_id === args.p_quote_id && !x.acked_at);
      if (r) {
        r.acked_at = new Date().toISOString();
        persist();
      }
      data = !!r;
      break;
    }
    // 226: what a visitor of bandwith.fun/g/<code> reads. Only the public fields.
    case 'bw_public_gig': {
      const gig = table('public_gigs').find((g) => g.code === args.p_code);
      const ev = gig && table('events').find((e) => e.id === gig.event_id);
      if (!gig || !/^[0-9a-f]{16}$/.test(String(args.p_code ?? ''))) break;
      const today = new Date().toISOString().slice(0, 10);
      if (!gig.is_public || !ev?.band_id || !['confirmed', 'completed'].includes(ev.status) || ev.event_type === 'rehearsal' || !ev.event_date) {
        data = { status: 'closed' };
        break;
      }
      const band = table('bands').find((b) => b.id === ev.band_id)?.name ?? null;
      if (ev.event_date < today || ev.status === 'completed') {
        data = { status: 'past', band };
        break;
      }
      data = {
        status: 'public',
        title: gig.title || ev.title,
        date: ev.event_date,
        start_time: ev.start_time ? String(ev.start_time).slice(0, 5) : null,
        end_time: ev.end_time ? String(ev.end_time).slice(0, 5) : null,
        venue: gig.show_venue ? ev.venue_name || null : null,
        city: ev.venue_city || null,
        band,
      };
      break;
    }
    // 254: an admin hands the band over (one swap: the target becomes the admin, the caller a member).
    case 'bw_hand_over_admin': {
      const rows = table('band_members').filter((m) => m.band_id === args.p_band_id);
      const me = rows.find((m) => m.user_id === demoUid() && m.role === 'admin' && m.is_active !== false);
      const to = rows.find((m) => m.user_id === args.p_user_id && m.role !== 'admin' && m.is_active !== false);
      if (!me) { error = { code: '42501', message: 'Only a band admin can hand the band over' }; break; }
      if (!to || to.user_id === demoUid()) { error = { code: 'P0002', message: 'Pick an active member of the band' }; break; }
      to.role = 'admin';
      me.role = 'member';
      persist();
      data = null;
      break;
    }
    case 'bw_answer_date_hold': {
      if (args.p_answer !== 'free' && args.p_answer !== 'busy') {
        error = { code: '22023', message: 'Answer free or busy' };
        break;
      }
      const held = demoDateHolds().find((h) => h.event_id === args.p_event_id);
      if (!held) {
        error = { code: 'P0002', message: 'This date is free again' };
        break;
      }
      // The day or time the card showed is not the hold's any more (178).
      if (args.p_date && String(held.event_date).slice(0, 10) !== args.p_date) {
        error = { code: 'BWD01', message: 'The date changed' };
        break;
      }
      if (args.p_date && (String(held.start_time || '').slice(0, 5) !== String(args.p_start_time || '')
        || String(held.end_time || '').slice(0, 5) !== String(args.p_end_time || ''))) {
        error = { code: 'BWD02', message: 'The time changed' };
        break;
      }
      const rows = table('event_hold_answers');
      const at = new Date().toISOString();
      const row = rows.find((x) => x.event_id === args.p_event_id && x.user_id === demoUid());
      if (row) Object.assign(row, { answer: args.p_answer, answered_at: at });
      else rows.push({ event_id: args.p_event_id, user_id: demoUid(), answer: args.p_answer, answered_at: at });
      persist();
      break;
    }
    case 'bw_date_hold_answers': {
      const ev = table('events').find((e) => e.id === args.p_event_id);
      if (!ev?.band_id || !isDemoAdmin(ev.band_id)) {
        error = { code: '42501', message: 'Only band admins see the answers' };
        break;
      }
      // Every active member who is not an admin, and anyone else who answered (178).
      const asked = table('band_members').filter((m) => m.band_id === ev.band_id && m.is_active !== false && m.role !== 'admin').map((m) => String(m.user_id));
      const answered = table('event_hold_answers').filter((x) => x.event_id === ev.id).map((x) => String(x.user_id));
      const people = [...new Set([...asked, ...answered])].map((user_id) => ({ user_id }));
      data = people.map((m) => {
        const a = table('event_hold_answers').find((x) => x.event_id === ev.id && x.user_id === m.user_id);
        const p = table('profiles').find((x) => x.id === m.user_id);
        return {
          user_id: m.user_id,
          name: p?.full_name || p?.email || '',
          answer: a?.answer ?? null,
          answered_at: a?.answered_at ?? null,
          on_lineup: table('event_members').some((em) => em.event_id === ev.id && em.user_id === m.user_id && !['declined', 'dropped_out', 'removed'].includes(String(em.status))),
        };
      });
      break;
    }
    // Calendar sync (165): a fixed link per demo session; rotate makes a new one.
    case 'bw_my_calendar_token': {
      if (args.p_rotate || !demoCalendarToken) {
        demoEventCalendarTokens.clear();
        if (args.p_rotate) {
          try {
            localStorage.removeItem('bw-demo-calendar-review');
          } catch {
            /* private mode */
          }
        }
        demoCalendarToken = randomHex(64);
      }
      data = demoCalendarToken;
      break;
    }
    // Calendar link made before 182 (asked once): e2e turns it on with
    // localStorage bw-demo-calendar-review = 1.
    case 'bw_my_calendar_link_review': {
      try {
        data = localStorage.getItem('bw-demo-calendar-review') === '1';
      } catch {
        data = false;
      }
      break;
    }
    case 'bw_my_calendar_link_keep': {
      try {
        localStorage.removeItem('bw-demo-calendar-review');
      } catch {
        /* private mode */
      }
      data = null;
      break;
    }
    // "Add to calendar" (182): a link token per event and date.
    case 'bw_my_event_calendar_token': {
      const k = `${args.p_event_id}|${args.p_date ?? ''}`;
      if (!demoEventCalendarTokens.has(k)) {
        demoEventCalendarTokens.set(k, randomHex(64));
      }
      data = demoEventCalendarTokens.get(k);
      break;
    }
    // Opening the event: the link it has, made only by the tap above.
    case 'bw_my_event_calendar_link':
      data = demoEventCalendarTokens.get(`${args.p_event_id}|${args.p_date ?? ''}`) ?? null;
      break;
    // Band members → Invited (166): the demo's own band_invitations rows.
    case 'bw_band_invitations': {
      const now = Date.now();
      data = table('band_invitations')
        .filter((r) => r.band_id === args.p_band_id && ['pending', 'expired', 'declined'].includes(String(r.status)))
        .map((r) => ({
          id: r.id,
          role: r.role === 'admin' ? 'admin' : 'member',
          status: r.status === 'pending' && r.expires_at && Date.parse(String(r.expires_at)) <= now ? 'expired' : r.status,
          created_at: r.created_at,
          expires_at: r.expires_at ?? null,
          email_sent_at: r.email_sent_at ?? null,
          token: r.token,
          inviter_name: null,
          ...((acc) => ({
            // 232: an account's address is masked, with their name.
            email: acc ? `${String(r.email).split('@')[0].slice(0, 2)}•••@${String(r.email).split('@')[1] ?? ''}` : r.email,
            has_account: !!acc,
            email_hidden: !!acc,
            invitee_name: acc ? String(acc.full_name ?? '').trim() || null : null,
          }))(table('profiles').find((p) => String(p.email ?? '').toLowerCase() === String(r.email).toLowerCase())),
        }));
      break;
    }
    // As bw_decide_join_request (256): an admin approves or declines a request
    // to join with another email; an ended or expired invitation closes it.
    case 'bw_decide_join_request': {
      const req = table('band_join_requests').find((r) => r.id === args.p_request_id);
      if (!req) {
        error = { message: 'join_request_not_found', code: 'P0002' };
        break;
      }
      if (req.link_id) {
        ({ data, error } = demoLinkDecide(req, !!args.p_approve, linkCtx()));
        break;
      }
      if (req.status !== 'pending') {
        data = { status: req.status };
        break;
      }
      const inv = table('band_invitations').find((r) => r.id === req.invitation_id);
      const now = Date.now();
      if (!inv || inv.status !== 'pending') {
        req.status = 'cancelled';
        persist();
        error = { message: 'invite_not_found', code: 'P0002' };
        break;
      }
      if ((inv.expires_at && Date.parse(String(inv.expires_at)) <= now) || (req.expires_at && Date.parse(String(req.expires_at)) <= now)) {
        inv.status = 'expired';
        req.status = 'expired';
        persist();
        error = { message: 'invite_expired', code: 'P0001' };
        break;
      }
      if (args.p_approve) {
        const members = table('band_members');
        const m = members.find((r) => r.band_id === inv.band_id && r.user_id === req.user_id);
        if (m) Object.assign(m, { is_active: true, left_at: null, role: m.role === 'admin' ? 'admin' : inv.role ?? 'member' });
        else members.push({ id: uuid(), band_id: inv.band_id, user_id: req.user_id, role: inv.role ?? 'member', is_active: true, left_at: null, joined_at: new Date(now).toISOString() });
        inv.status = 'accepted';
      }
      req.status = args.p_approve ? 'approved' : 'declined';
      persist();
      data = { status: req.status, band_id: req.band_id };
      break;
    }
    case 'bw_cancel_invitation': {
      const rows = table('band_invitations');
      const i = rows.findIndex((r) => r.id === args.p_invitation_id && r.status !== 'accepted');
      if (i < 0) {
        error = { message: 'invite_not_found', code: 'P0002' };
        break;
      }
      rows.splice(i, 1);
      persist();
      break;
    }
    // Feature flags (130): platform switches, and the band's own for its members.
    case 'bw_band_features': {
      const bools = (rows: Row[]) => Object.fromEntries(rows.filter((r) => typeof r.enabled === 'boolean').map((r) => [r.key, r.enabled]));
      const member = table('band_members').some((r) => r.band_id === args.p_band_id && r.user_id === DEMO_USER.id);
      data = {
        platform: bools(table('platform_switches')),
        band: member ? bools(table('band_features').filter((r) => r.band_id === args.p_band_id)) : {},
      };
      break;
    }
    // Paid plans (160): same rules as the server, from the demo's own rows, so
    // e2e can switch plans on locally (platform_switches.plans_enforced).
    case 'bw_band_entitlements': {
      data = snakeEntitlements(demoEntitlements(String(args.p_band_id)));
      break;
    }
    // Bandleader (222): the demo user's admin bands, same rules as the server.
    case 'bw_bandleader_offer': {
      data = demoBandleaderOffer();
      break;
    }
    // Who pays (347).
    case 'bw_my_subscriptions': {
      data = demoMySubscriptions();
      break;
    }
    case 'bw_payment_sent':
      break;
    // Checkout (224): the offer, and the demo's stand-in for Paddle.
    case 'bw_checkout_offer': {
      data = demoCheckoutOffer(String(args.p_band_id), String(args.p_plan));
      break;
    }
    case 'bw_demo_checkout': {
      const source = args.p_source === 'apple' || args.p_source === 'google' ? args.p_source : 'paddle';
      if (!demoCheckout(String(args.p_band_id), String(args.p_plan), String(args.p_period), source)) error = { message: 'BW_CHECKOUT', code: 'P0001' };
      break;
    }
    // The demo's store account: the products its payer has live through this store (bw_pro_monthly, …).
    case 'bw_demo_store_subscriptions': {
      const live = ['active', 'trialing', 'past_due'];
      data = table('billing_accounts')
        .filter((a) => a.payer_user_id === DEMO_USER.id && a.provider === args.p_source && live.includes(String(a.status)))
        .map((a) => `bw_${a.plan}_${a.period === 'year' ? 'annual' : 'monthly'}`);
      break;
    }
    // Founding bands (220): the demo's plan_founders rows, same rules as the server.
    case 'bw_founder_status': {
      data = demoFounderStatus(String(args.p_band_id));
      break;
    }
    // Grants (164): the trial, same rules as the server.
    case 'bw_trial_offer': {
      const band = String(args.p_band_id);
      data = demoTrialRefusal(band) ? null : { plan: 'pro', days: demoTrialDays() };
      break;
    }
    case 'bw_start_trial': {
      const band = String(args.p_band_id);
      const why = demoTrialRefusal(band);
      if (why) {
        error = { message: `BW_TRIAL:${why}`, code: 'P0001' };
        break;
      }
      const now = new Date();
      table('plan_trials').push({ user_id: DEMO_USER.id, band_id: band, started_at: now.toISOString() });
      table('band_plans').push({
        band_id: band, plan: 'pro', source: 'trial', status: 'trialing',
        trial_ends_at: new Date(now.getTime() + demoTrialDays()! * 86_400_000).toISOString(),
      });
      persist();
      data = snakeEntitlements(demoEntitlements(band));
      break;
    }
    // Minimum app version (162): the demo's own app_versions rows (none = no minimum).
    case 'bw_app_version': {
      const v = table('app_versions').find((r) => r.platform === args.p_platform);
      data = v ? { min_version: v.min_version ?? null, latest_version: v.latest_version ?? null, store_url: v.store_url ?? null } : null;
      break;
    }
    // The invitee's side of the invites (demoInvitations.ts).
    case 'bw_preview_invitation':
    case 'bw_my_pending_invitations':
    case 'bw_accept_invitation':
    case 'bw_decline_invitation':
    case 'bw_decline_invitation_by_token':
    case 'bw_invitation_state':
    case 'bw_undecline_invitation':
    case 'bw_request_join_with_invite':
    case 'bw_invite_details': {
      ({ data, error } =
        demoInvitationRpc(fn, args, { table, persist, uuid, me: DEMO_USER.id, email: DEMO_USER.email }));
      break;
    }
    // The band's one link (demoBandLink.ts, 349).
    case 'bw_band_link':
    case 'bw_band_link_new':
    case 'bw_band_link_off':
    case 'bw_band_link_look':
    case 'bw_band_link_ask':
    case 'bw_join_request_people':
    case 'bw_my_join_requests': {
      ({ data, error } = demoBandLinkRpc(fn, args, linkCtx()));
      break;
    }
    case 'bw_search_invitable_users': {
      const q = String(args.p_query ?? '').trim().toLowerCase();
      const members = new Set(table('band_members').filter((r) => r.band_id === args.p_band_id).map((r) => r.user_id));
      data = q.length < 3 ? [] : table('profiles')
        .filter((p) => p.id !== DEMO_USER.id && !members.has(p.id))
        .filter((p) => String(p.email ?? '').toLowerCase() === q || String(p.full_name ?? '').toLowerCase().includes(q))
        .slice(0, 8)
        .map((p) => {
          const email = String(p.email ?? '');
          const exact = email.toLowerCase() === q;
          return {
            id: p.id,
            full_name: p.full_name ?? null,
            avatar_url: p.avatar_url ?? null,
            email_hint: exact ? email : `${email.split('@')[0].slice(0, 2)}•••@${email.split('@')[1] ?? ''}`,
            email_exact: exact,
          };
        });
      break;
    }
    // Free-slot heatmap (095): counts only, any active member may ask.
    case 'bw_band_free_slots': {
      const bandId = args.p_band_id;
      const members = table('band_members').filter((r) => r.band_id === bandId && r.user_id && r.is_active !== false && !r.left_at);
      if (!members.some((r) => r.user_id === DEMO_USER.id)) {
        data = [];
        break;
      }
      const ids = members.map((r) => String(r.user_id));
      const events = new Map(table('events').map((e) => [e.id, e]));
      const commitments: MemberCommitment[] = [
        ...table('event_members').filter((em) => events.has(em.event_id)).map((em) => {
          const e = events.get(em.event_id)!;
          return {
            user_id: String(em.user_id), event_id: String(e.id), event_date: String(e.event_date),
            start_time: e.start_time ?? null, end_time: e.end_time ?? null, event_status: e.status, answer: em.status ?? '',
            // The nights they can't make too (355).
            skip_dates: [...(Array.isArray(e.recurrence_rule?.skip_dates) ? e.recurrence_rule.skip_dates : []), ...demoCantNights(table, e, em.user_id)],
          };
        }),
        ...table('events').filter((e) => !e.band_id && e.created_by).map((e) => ({
          user_id: String(e.created_by), event_id: String(e.id), event_date: String(e.event_date),
          start_time: e.start_time ?? null, end_time: e.end_time ?? null, event_status: e.status, answer: null,
          skip_dates: Array.isArray(e.recurrence_rule?.skip_dates) ? e.recurrence_rule.skip_dates : null,
        })),
        ...table('demo_member_busy').map((b) => ({ ...b, user_id: String(b.user_id), event_date: String(b.event_date), answer: null })),
        // A day a member marked busy (248): busy all day.
        ...table('member_busy_days').map((b) => ({ user_id: String(b.user_id), event_date: String(b.day), start_time: null, end_time: null, answer: null, busy_day: true })),
      ];
      data = freeSlotsFromRows(ids, commitments, {
        from: String(args.p_from ?? ''), to: String(args.p_to ?? ''), start: args.p_start ?? null, end: args.p_end ?? null,
        slotMinutes: args.p_slot_minutes ?? null, excludeEventId: args.p_exclude_event ?? null,
      }).map((r) => ({ day: r.day, slot_start: r.slotStart, free_count: r.free, total_count: r.total }));
      break;
    }
    // 196 (#296 round 8): a running rehearsal session saved on the revision it read.
    case 'bw_save_rehearsal_session': {
      const r = table('rehearsal_sessions').find(
        (x) => x.event_id === args.p_event_id && x.occurrence_date === args.p_occurrence_date && x.updated_at === args.p_rev,
      );
      if (r) {
        const before = { ...r };
        Object.assign(r, {
          started_at: args.p_started_at,
          paused_ms: args.p_paused_ms,
          paused_at: args.p_paused_at,
          ended_at: args.p_ended_at,
          summary: args.p_summary,
          updated_at: new Date().toISOString(),
        });
        emitChange({ table: 'rehearsal_sessions', eventType: 'UPDATE', new: clone(r), old: before });
        persist();
        data = r.updated_at;
      }
      break;
    }
    case 'bw_mark_chats_delivered':
      data = 0;
      break;
    // Member stats (083): every member for an admin, own row otherwise.
    case 'bw_member_stats': {
      const bandId = args.p_band_id;
      const from = String(args.p_from ?? '');
      const to = String(args.p_to ?? '');
      const members = table('band_members').filter((r) => r.band_id === bandId && r.user_id);
      const me = members.find((r) => r.user_id === DEMO_USER.id);
      const isAdmin = me?.role === 'admin' && me?.is_active !== false;
      const repeats = (e: Row) => !!e.is_recurring && !!e.recurrence_rule && String(e.event_type ?? '').toLowerCase() === 'rehearsal';
      const events = new Map(
        table('events')
          .filter((e) => e.band_id === bandId)
          // 339: a rehearsal that repeats brings each of its nights in the period.
          .map((e): Row => ({ ...e, nights: repeats(e) ? daysOf({ ...e, date: e.event_date }, from, to) : null }))
          .filter((e) => (e.nights ? e.nights.length > 0 : e.event_date >= from && e.event_date <= to))
          .map((e) => [e.id, e]),
      );
      const { kept, sinceOf } = demoKeptNights(getDB(), bandId, from, to);
      const rows = table('event_members')
        .filter((em) => events.has(em.event_id))
        .map((em) => {
          const e = events.get(em.event_id)!;
          return {
            user_id: String(em.user_id), answer: em.status, fee: em.fee, paid_at: em.paid_at,
            // 223: paid only once the payout has a receipt (221).
            closed: receiptOf(em) != null,
            event_date: String(e.event_date), event_type: e.event_type, event_status: e.status,
            nights: e.nights && e.nights.filter((n: string) => !demoCantNights(table, e, em.user_id).includes(n)),
            since: sinceOf(em.event_id, em.user_id),
          };
        });
      const visible = (isAdmin ? members : members.filter((r) => r.user_id === DEMO_USER.id))
        .map((r) => ({ user_id: String(r.user_id), is_active: r.is_active !== false, joined_at: r.joined_at, left_at: r.left_at }));
      data = memberStatsFromRows(rows, visible, String(args.p_today ?? new Date().toISOString().slice(0, 10)), kept);
      break;
    }
    // Fees and payouts (071). The demo user is the band admin.
    case 'bw_event_member_money': {
      const ids: string[] | null = Array.isArray(args.p_event_ids) ? args.p_event_ids : null;
      data = table('event_members')
        .filter((r) => (ids ? ids.includes(r.event_id) : r.user_id === DEMO_USER.id))
        .map((r) => ({ event_id: r.event_id, user_id: r.user_id, fee: r.fee ?? 0, paid_at: r.paid_at ?? null }));
      break;
    }
    // Fees and payouts with how and when (207): every row of the events the
    // user manages, their own row elsewhere (flip the demo user to a member to see it).
    case 'bw_event_member_payouts': {
      const ids: string[] | null = Array.isArray(args.p_event_ids) ? args.p_event_ids : null;
      data = table('event_members')
        .filter((r) => (ids ? ids.includes(r.event_id) && (r.user_id === DEMO_USER.id || demoManagesEvent(r.event_id)) : r.user_id === DEMO_USER.id))
        .map((r) => ({ event_id: r.event_id, fee: r.fee ?? 0, ...payoutStamp(r) }));
      break;
    }
    // One musician's gigs in a period (207): the gigs the member stats count, by date.
    case 'bw_member_statement': {
      const members = table('band_members').filter((r) => r.band_id === args.p_band_id);
      const meRow = members.find((r) => r.user_id === DEMO_USER.id && r.is_active !== false);
      // 353: your own rows, also out of the band.
      const allowed = meRow?.role === 'admin' || args.p_user_id === DEMO_USER.id;
      const from = String(args.p_from ?? '');
      const to = String(args.p_to ?? '');
      const lower = (v: unknown) => String(v ?? '').toLowerCase();
      data = !allowed
        ? []
        : table('events')
            .filter((e) => e.band_id === args.p_band_id && e.event_date >= from && e.event_date <= to)
            .filter((e) => lower(e.event_type) !== 'rehearsal' && (['confirmed', 'completed'].includes(lower(e.status)) || isCancelledStatus(e.status)))
            .flatMap((e) => {
              const em = table('event_members').find((r) => r.event_id === e.id && r.user_id === args.p_user_id && lower(r.status) === 'confirmed');
              // 338: a fee already paid is on it also when the gig was cancelled later.
              if (!em || (isCancelledStatus(e.status) && !em.paid_at)) return [];
              const { user_id: _user, ...paid } = payoutStamp(em);
              return [{ event_id: e.id, title: e.title, event_date: e.event_date, venue: e.venue_name || e.venue || null, fee: Number(em.fee) || 0, ...paid }];
            })
            .sort((x, y) => String(x.event_date).localeCompare(String(y.event_date)));
      break;
    }
    // 353: your own pay in the bands you are no longer in.
    case 'bw_my_former_band_money': {
      const mine = new Set(table('band_members').filter((m) => m.user_id === demoUid() && m.is_active !== false).map((m) => m.band_id));
      const lower = (v: unknown) => String(v ?? '').toLowerCase();
      data = table('event_members')
        .filter((r) => r.user_id === demoUid() && lower(r.status) === 'confirmed' && Number(r.fee) > 0)
        .flatMap((r) => {
          const e = table('events').find((x) => x.id === r.event_id);
          if (!e?.band_id || mine.has(e.band_id) || lower(e.event_type) === 'rehearsal') return [];
          if (!(['confirmed', 'completed'].includes(lower(e.status)) || (isCancelledStatus(e.status) && r.paid_at))) return [];
          const band = table('bands').find((b) => b.id === e.band_id);
          const { user_id: _user, ...paid } = payoutStamp(r);
          return [{ band_id: e.band_id, band_name: String(band?.name ?? ''), currency: e.currency || band?.pricing_currency || 'USD', event_id: e.id, title: e.title, event_date: e.event_date, venue: e.venue_name || e.venue || null, fee: Number(r.fee), ...paid, cancelled: isCancelledStatus(e.status) }];
        });
      break;
    }
    // "W-9 on file" per musician or deputy (213). Admins only.
    case 'bw_set_w9_on_file': {
      const band = args.p_band_id;
      const kind = args.p_kind;
      const payee = args.p_payee_id;
      if (!band || !isDemoAdmin(band)) {
        error = { message: 'Only band admins can change the W-9 flag', code: '42501' };
        break;
      }
      if (!payee || (kind !== 'member' && kind !== 'deputy')) {
        error = { message: 'Unknown payee', code: '22023' };
        break;
      }
      const known =
        kind === 'member'
          ? table('band_members').some((m) => m.band_id === band && m.user_id === payee)
          : table('band_deputies').some((d) => d.band_id === band && d.id === payee);
      if (!known) {
        error = { message: kind === 'member' ? 'No such musician in this band' : 'No such deputy in this band', code: 'P0002' };
        break;
      }
      const on = args.p_on === true;
      const today = new Date().toISOString().slice(0, 10);
      const rows = table('band_payee_tax');
      const row = rows.find((r) => r.band_id === band && r.payee_kind === kind && r.payee_id === payee);
      if (row) {
        row.w9_on_file_since = on ? row.w9_on_file_since ?? today : null;
        row.w9_on_file = on;
        row.updated_at = new Date().toISOString();
      } else {
        rows.push({ band_id: band, payee_kind: kind, payee_id: payee, w9_on_file: on, w9_on_file_since: on ? today : null, updated_by: DEMO_USER.id, updated_at: new Date().toISOString() });
      }
      persist();
      data = on;
      break;
    }
    // Money overview (212): the rows of the band's gigs, payouts, deputies and expenses. Admins only.
    case 'bw_money_overview': {
      const band = args.p_band_id;
      const from = String(args.p_from ?? '');
      const to = String(args.p_to ?? '');
      if (!band || !isDemoAdmin(band)) {
        error = { message: 'Only band admins can read the money overview', code: '42501' };
        break;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
        error = { message: 'Invalid period', code: '22023' };
        break;
      }
      const lower = (v: unknown) => String(v ?? '').toLowerCase();
      const within = (d: unknown) => typeof d === 'string' && d.slice(0, 10) >= from && d.slice(0, 10) <= to;
      const dayOf = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 10) : null);
      const expenses = table('transactions').filter((t) => t.band_id === band && t.type === 'expense');
      const gigs = table('events')
        .filter((e) => e.band_id === band && !['rehearsal', 'quote'].includes(lower(e.event_type)))
        .map((e) => {
          const q =
            table('quotes').find((x) => x.band_id === band && x.converted_to_event_id === e.id) ??
            table('quotes').find((x) => x.band_id === band && x.id === e.quote_id) ??
            null;
          const l = q ? table('quote_links').find((x) => x.quote_id === q.id) ?? null : null;
          const depositAt = q
            ? table('quote_activity')
                .filter((a) => a.quote_id === q.id && a.kind === 'deposit_received')
                .map((a) => String(a.created_at))
                .sort()
                .pop() ?? null
            : null;
          const sent = l?.balance_sent ?? (l?.balance_sent_at ? l?.balance : null);
          return {
            id: e.id,
            title: e.title,
            event_date: e.event_date,
            status: lower(e.status),
            event_type: lower(e.event_type),
            venue: e.venue_name || e.venue || null,
            currency: e.currency ? String(e.currency).toUpperCase() : null,
            fee: e.fee ?? null,
            deposit_amount: e.deposit_amount ?? null,
            deposit_paid: !!e.deposit_paid,
            payment_status: lower(e.payment_status),
            client_name: q?.client_name || e.client_name || null,
            quote_id: q?.id ?? null,
            deposit_received_amount: l?.deposit_received_amount ?? null,
            deposit_paid_on: e.deposit_paid ? dayOf(e.deposit_paid_on) ?? dayOf(depositAt) : null,
            paid_on: lower(e.payment_status) === 'paid' ? dayOf(e.paid_on) ?? dayOf(l?.balance_paid_at) : null,
            paid_amount: e.paid_amount ?? null,
            paid_later_amount: e.paid_later_amount ?? null,
            paid_later_on: e.paid_later_on ?? null,
            kept_amount: e.kept_amount ?? null,
            balance: sent
              ? { amount: sent.amount ?? null, due_date: sent.dueDate ?? null, invoice: sent.invoice ?? null, sent_at: l?.balance_sent_at ?? null, other: previousOtherReceived(sent), other_on: demoOtherOn(l, table('quote_activity')), currency: sent.currency ?? null, paid_at: l?.balance_paid_at ?? null }
              : null,
          };
        })
        .filter(
          (g) =>
            within(g.event_date) ||
            within(g.deposit_paid_on) ||
            within(g.paid_on) ||
            within(g.paid_later_on) ||
            within(g.balance?.other_on) ||
            table('event_members').some((m) => m.event_id === g.id && m.paid_at && within(m.paid_on ?? m.paid_at)) ||
            expenses.some((t) => t.event_id === g.id && within(t.date)),
        )
        .sort((a, b) => String(a.event_date).localeCompare(String(b.event_date)) || String(a.id).localeCompare(String(b.id)));
      const shown = new Set(gigs.map((g) => g.id));
      data = {
        gigs,
        payouts: table('event_members')
          .filter((m) => shown.has(m.event_id))
          .map((m) => ({
            event_id: m.event_id,
            user_id: m.user_id,
            name: table('profiles').find((p) => p.id === m.user_id)?.full_name ?? null,
            status: lower(m.status),
            fee: Number(m.fee) || 0,
            paid_at: m.paid_at ?? null,
            paid_on: m.paid_on ?? null,
            paid_method: m.paid_method ?? null,
          })),
        deputies: table('deputy_requests')
          .filter((d) => d.band_id === band && shown.has(d.event_id) && d.status === 'available')
          .map((d) => ({ event_id: d.event_id, deputy_id: d.deputy_id ?? null, name: d.deputy_name, fee: Number(d.fee_offered) || 0 })),
        expenses: expenses
          .filter((t) => within(t.date) || shown.has(t.event_id))
          .sort((a, b) => String(a.date).localeCompare(String(b.date)))
          .map((t) => ({
            id: t.id,
            event_id: t.event_id ?? null,
            date: t.date,
            title: t.title,
            category: t.category ?? null,
            amount: Number(t.amount) || 0,
            distance: t.distance ?? null,
            distance_unit: t.distance_unit ?? null,
            distance_rate: t.distance_rate ?? null,
          })),
      };
      break;
    }
    // Member fees (076): all rows of bands the user administers, own row elsewhere.
    case 'bw_band_member_fees': {
      const ids: string[] = Array.isArray(args.p_band_ids) ? args.p_band_ids : [];
      const members = table('band_members');
      const adminOf = new Set(members.filter((r) => r.user_id === DEMO_USER.id && r.role === 'admin').map((r) => r.band_id));
      data = members
        .filter((r) => ids.includes(r.band_id) && (r.user_id === DEMO_USER.id || adminOf.has(r.band_id)))
        .map((r) => ({ band_id: r.band_id, user_id: r.user_id, default_fee: r.default_fee ?? null, fee_percentage: r.fee_percentage ?? null }));
      break;
    }
    // Band banking, tax and pricing (077): bands the user administers only.
    case 'bw_band_private': {
      const ids: string[] = Array.isArray(args.p_band_ids) ? args.p_band_ids : [];
      const adminOf = new Set(table('band_members').filter((r) => r.user_id === DEMO_USER.id && r.role === 'admin').map((r) => r.band_id));
      const PRIVATE = [
        'pricing_settings', 'pricing_rules', 'extra_services', 'core_musician_fee', 'additional_musician_fee',
        'ceremony_musician_fee', 'cocktail_musician_fee', 'dj_hourly_rate', 'production_standard_fee',
        'production_pro_fee', 'production_extra_location_fee', 'travel_rate_per_km', 'default_payment_terms',
        'bank_account_holder', 'bank_iban', 'bank_bic_swift', 'bank_name', 'tax_vat_id', 'legal_company_name',
        'legal_address', 'signature_url', 'signer_name', 'signer_role', 'contact_email', 'contact_phone', 'stripe_customer_id',
      ];
      data = table('bands')
        .filter((b) => ids.includes(b.id) && adminOf.has(b.id))
        .map((b) => ({ band_id: b.id, private: Object.fromEntries(PRIVATE.map((k) => [k, b[k] ?? null])) }));
      break;
    }
    // Gig price, payments and client (078): events the user manages only.
    case 'bw_event_private': {
      const ids: string[] = Array.isArray(args.p_event_ids) ? args.p_event_ids : [];
      const adminOf = new Set(table('band_members').filter((r) => r.user_id === DEMO_USER.id && r.role === 'admin').map((r) => r.band_id));
      const PRIVATE = [
        'price', 'fee', 'pay', 'deposit_amount', 'deposit_paid', 'payment_status', 'client_name', 'client_email',
        'client_phone', 'client_company', 'internal_notes', 'contract_url', 'contract_signed',
        'paid_on', 'paid_amount', 'paid_later_amount', 'paid_later_on', 'kept_amount',
      ];
      data = table('events')
        .filter((e) => ids.includes(e.id) && (e.band_id ? adminOf.has(e.band_id) : e.created_by === DEMO_USER.id))
        .map((e) => ({ event_id: e.id, private: Object.fromEntries(PRIVATE.map((k) => [k, e[k] ?? null])) }));
      break;
    }
    // Poll room cost (114): the total for admins, everyone's share.
    case 'bw_rehearsal_poll_costs': {
      const ids: string[] = Array.isArray(args.p_poll_ids) ? args.p_poll_ids : [];
      const members = table('band_members');
      const isAdminOf = (bandId: unknown) =>
        members.some((r) => r.band_id === bandId && r.user_id === DEMO_USER.id && r.role === 'admin' && r.is_active !== false);
      data = table('rehearsal_polls')
        .filter((p) => ids.includes(p.id) && members.some((r) => r.band_id === p.band_id && r.user_id === DEMO_USER.id && r.is_active !== false))
        .map((p) => {
          const invited: unknown[] = Array.isArray(p.invited_user_ids) ? p.invited_user_ids : [];
          const n = Math.max(1, invited.length || members.filter((r) => r.band_id === p.band_id && r.is_active !== false).length);
          const total = p.room_cost != null ? Number(p.room_cost) : null;
          return {
            poll_id: p.id,
            room_cost: isAdminOf(p.band_id) ? total : null,
            cost_share: total && total > 0 ? Math.round((total / n) * 100) / 100 : null,
            share_count: n,
          };
        });
      break;
    }
    // Gear purchase data (115): every item for admins, own personal gear otherwise.
    case 'bw_inventory_private': {
      const bandId = args.p_band_id;
      const me = table('band_members').find((r) => r.band_id === bandId && r.user_id === DEMO_USER.id && r.is_active !== false);
      const isAdmin = me?.role === 'admin';
      data = !me
        ? []
        : table('inventory')
            .filter((i) => i.band_id === bandId && (isAdmin || i.owner_id === DEMO_USER.id))
            .map((i) => ({
              inventory_id: i.id,
              serial_number: i.serial_number ?? null,
              purchase_date: i.purchase_date ?? null,
              purchase_price: i.purchase_price ?? null,
            }));
      break;
    }
    // What is packed for a gig (310): the lineup and the admins tick, the latest tap wins.
    case 'bw_gear_packed':
    case 'bw_pack_gear': {
      const ev = table('events').find((e) => e.id === args.p_event_id);
      const may = !!ev?.band_id && (isDemoAdmin(ev.band_id) || table('event_members').some((m) => m.event_id === ev.id && m.user_id === demoUid() && !['declined', 'dropped_out', 'removed'].includes(m.status)));
      const shown = ({ event_id: _gig, ...r }: Row) => ({ ...r, by_name: table('profiles').find((p) => p.id === r.changed_by)?.full_name ?? null });
      const rows = table('event_gear_packed');
      if (fn === 'bw_gear_packed') {
        data = { may, rows: may ? rows.filter((r) => r.event_id === args.p_event_id).map(shown) : [] };
        break;
      }
      if (!may) { error = { code: '42501', message: 'Only the lineup and the admins can pack for this gig' }; break; }
      const at = new Date(Date.now() - Math.max(0, Number(args.p_ago_ms) || 0)).toISOString();
      let row = rows.find((r) => r.event_id === args.p_event_id && r.inventory_id === args.p_inventory_id);
      const next = { packed: !!args.p_packed, changed_by: demoUid(), changed_at: at, tap: Number(args.p_tap) || 0 };
      if (!row) rows.push((row = { event_id: args.p_event_id, inventory_id: args.p_inventory_id, ...next }));
      else if (row.changed_by === next.changed_by && row.tap && next.tap ? row.tap < next.tap : row.packed !== next.packed && row.changed_at <= at)
        Object.assign(row, next, row.packed === next.packed ? { changed_at: row.changed_at } : {});
      data = shown(row);
      persist();
      break;
    }
    case 'bw_save_event_lineup': {
      const rows = table('event_members');
      const now = new Date().toISOString();
      const list: Row[] = Array.isArray(args.p_rows) ? args.p_rows : [];
      list.forEach((r) => {
        const existing = rows.find((x) => x.event_id === args.p_event_id && x.user_id === r.user_id);
        if (existing) {
          existing.role = r.role ?? null;
          existing.fee = r.fee ?? 0;
        } else {
          rows.push({ id: uuid(), created_at: now, event_id: args.p_event_id, user_id: r.user_id, role: r.role ?? null, fee: r.fee ?? 0, status: r.status ?? 'pending' });
        }
      });
      persist();
      data = list.length;
      break;
    }
    // The fees of the fee and lineup sheets, only over the ones loaded (282).
    case 'bw_save_event_fees': {
      const ev = table('events').find((r) => r.id === args.p_event_id);
      const save = (args.p_save ?? {}) as Row;
      const rows = ((save.members ?? []) as Row[])
        .map((m) => ({ m, row: table('event_members').find((x) => x.event_id === args.p_event_id && x.user_id === m.user_id) }));
      const addedElsewhere = ((save.added ?? []) as Row[]).some((r) =>
        table('event_members').some((x) => x.event_id === args.p_event_id && x.user_id === r.user_id && Number(x.fee ?? 0) !== Number(r.fee ?? 0)));
      if (!ev || ('expected_fee' in save && Number(ev.fee ?? 0) !== Number(save.expected_fee ?? 0)) || addedElsewhere || rows.some(({ m, row }) => !row || Number(row.fee ?? 0) !== Number(m.expected ?? 0))) {
        data = 0;
        break;
      }
      const evWas = { ...ev };
      for (const k of ['fee', 'payment_status', 'internal_notes']) if (k in save) ev[k] = save[k];
      demoPaidAmount(ev, evWas);
      rows.forEach(({ m, row }) => (row!.fee = m.fee ?? 0));
      persist();
      data = 1;
      break;
    }
    case 'bw_mark_event_paid': {
      const now = new Date().toISOString();
      data = table('event_members')
        .filter((r) => r.event_id === args.p_event_id && !r.paid_at && r.status !== 'declined')
        .map((r) => {
          r.paid_at = now;
          r.received_at = null;
          return { user_id: r.user_id, paid_at: now };
        });
      persist();
      break;
    }
    // One musician paid / not paid (093).
    case 'bw_set_member_paid': {
      const row = table('event_members').find(
        (r) => r.event_id === args.p_event_id && r.user_id === args.p_user_id && r.status !== 'declined',
      );
      if (!row) {
        error = { message: 'No such musician on this event', code: 'P0002' };
        break;
      }
      if (args.p_paid && !row.paid_at) row.received_at = null;
      row.paid_at = args.p_paid ? row.paid_at || new Date().toISOString() : null;
      // 207: no method, date or note without a payout.
      if (!row.paid_at) Object.assign(row, { paid_method: null, paid_on: null, paid_note: null });
      persist();
      data = [{ user_id: row.user_id, paid_at: row.paid_at }];
      break;
    }
    // One musician paid with how and when, or not paid (207).
    case 'bw_set_member_payout': {
      if (!demoManagesEvent(args.p_event_id)) {
        error = NOT_ADMIN;
        break;
      }
      const row = table('event_members').find(
        (r) => r.event_id === args.p_event_id && r.user_id === args.p_user_id && r.status !== 'declined',
      );
      if (!row) {
        error = { message: 'No such musician on this event', code: 'P0002' };
        break;
      }
      const details = payoutDetailsOf(args);
      if (args.p_paid && 'error' in details) {
        error = details.error;
        break;
      }
      // 221: a payout that starts here has no receipt (sent); unmarked, its receipt goes.
      if (!args.p_paid || !row.paid_at) row.received_at = null;
      Object.assign(
        row,
        args.p_paid && !('error' in details)
          ? { paid_at: row.paid_at || new Date().toISOString(), ...details }
          : { paid_at: null, paid_method: null, paid_on: null, paid_note: null },
      );
      persist();
      data = [payoutStamp(row)];
      break;
    }
    // ---- M1 (221): paid for real, confirmed by who gets it ----
    // The receipts the user may see: all of the events they manage, their own elsewhere.
    case 'bw_payout_receipts': {
      const ids: string[] | null = Array.isArray(args.p_event_ids) ? args.p_event_ids : null;
      data = table('event_members')
        .filter((r) => (ids ? ids.includes(r.event_id) && (r.user_id === DEMO_USER.id || demoManagesEvent(r.event_id)) : r.user_id === DEMO_USER.id))
        .flatMap((r) => {
          const got = receiptOf(r);
          return got ? [got] : [];
        });
      break;
    }
    // 254: "I haven't received this" (or "Remind the admins"), kept as the server keeps it: one line per payout.
    case 'bw_flag_payout': {
      const row = table('event_members').find((r) => r.event_id === args.p_event_id && r.user_id === DEMO_USER.id);
      if (!row) {
        error = { message: 'There is no payout to report', code: 'P0002' };
        break;
      }
      const at = new Date().toISOString();
      const notes = table('payout_notes');
      const mine = notes.find((n) => n.event_id === row.event_id && n.user_id === row.user_id);
      if (mine) Object.assign(mine, { flagged_at: at, flag_note: args.p_note ?? null });
      else notes.push({ event_id: row.event_id, user_id: row.user_id, paid_by: null, paid_by_name: null, flagged_at: at, flag_note: args.p_note ?? null });
      persist();
      data = at;
      break;
    }
    case 'bw_payout_notes': {
      const ids: string[] = Array.isArray(args.p_event_ids) ? args.p_event_ids : [];
      data = table('payout_notes').filter((n) => ids.includes(n.event_id) && (n.user_id === DEMO_USER.id || demoManagesEvent(n.event_id)));
      break;
    }
    // "Received": the user's own payout of the gig.
    case 'bw_confirm_payout_received': {
      const row = table('event_members').find((r) => r.event_id === args.p_event_id && r.user_id === DEMO_USER.id && r.paid_at);
      if (!row) {
        error = { message: 'There is no payout to confirm', code: 'P0002' };
        break;
      }
      if (!receiptOf(row)) {
        row.received_at = new Date().toISOString();
        persist();
      }
      data = [receiptOf(row)];
      break;
    }
    // 281 (12-20 #176): the user's own "Received", undone right after the tap.
    case 'bw_undo_payout_received': {
      const row = table('event_members').find((r) => r.event_id === args.p_event_id && r.user_id === DEMO_USER.id && r.paid_at);
      const got = row ? receiptOf(row) : null;
      if (!row || !got || !got.by_member || row.received_at === undefined) {
        error = { message: 'No “Received” of yours to undo on this event', code: 'P0002' };
        break;
      }
      if (Date.now() - new Date(got.received_at).getTime() > UNDO_RECEIVED_MS) {
        error = { message: 'A “Received” can be undone only right after it was tapped', code: 'BW224' };
        break;
      }
      row.received_at = null;
      persist();
      data = [{ event_id: row.event_id, user_id: row.user_id, received_at: null, by_member: false, by_admin: false }];
      break;
    }
    // An admin closes a payout sent 30 days ago or more that the musician never confirmed.
    case 'bw_close_unconfirmed_payout': {
      if (!demoManagesEvent(args.p_event_id)) {
        error = { message: 'Only band admins can close a payout', code: '42501' };
        break;
      }
      const row = table('event_members').find((r) => r.event_id === args.p_event_id && r.user_id === args.p_user_id && r.paid_at);
      if (!row) {
        error = { message: 'No payout sent to close on this event', code: 'P0002' };
        break;
      }
      if (!receiptOf(row)) {
        if (Date.now() - new Date(row.paid_at).getTime() < CLOSE_AFTER_MS) {
          error = { message: 'A payout can be closed 30 days after it was sent', code: 'BW222' };
          break;
        }
        row.received_at = new Date().toISOString();
        row.admin_closed_at = row.received_at;
        persist();
      }
      data = [receiptOf(row)];
      break;
    }
    // One musician paid (sent): locked until the client has paid in full; a payout already sent can be corrected.
    case 'bw_pay_member': {
      if (!demoManagesEvent(args.p_event_id)) {
        error = NOT_ADMIN;
        break;
      }
      const row = table('event_members').find(
        (r) => r.event_id === args.p_event_id && r.user_id === args.p_user_id && r.status !== 'declined',
      );
      if (!row) {
        error = { message: 'No such musician on this event', code: 'P0002' };
        break;
      }
      if (!row.paid_at && demoSharesLocked(args.p_event_id)) {
        error = SHARES_LOCKED;
        break;
      }
      const details = payoutDetailsOf(args, METHODS_221);
      if ('error' in details) {
        error = details.error;
        break;
      }
      const now = new Date().toISOString();
      // The payer's own share is closed at once.
      if (!row.paid_at) row.received_at = row.user_id === DEMO_USER.id ? now : null;
      Object.assign(row, { paid_at: row.paid_at || now, ...details });
      persist();
      data = [payoutStamp(row)];
      break;
    }
    // Everyone owed paid (sent) with one method and date; locked like bw_pay_member.
    case 'bw_pay_event_members': {
      if (!demoManagesEvent(args.p_event_id)) {
        error = NOT_ADMIN;
        break;
      }
      if (demoSharesLocked(args.p_event_id)) {
        error = SHARES_LOCKED;
        break;
      }
      const details = payoutDetailsOf(args, METHODS_221);
      if ('error' in details) {
        error = details.error;
        break;
      }
      const now = new Date().toISOString();
      data = table('event_members')
        .filter((r) => r.event_id === args.p_event_id && !r.paid_at && r.status === 'confirmed' && Number(r.fee) > 0)
        .map((r) => {
          Object.assign(r, { paid_at: now, ...details, received_at: r.user_id === DEMO_USER.id ? now : null });
          return payoutStamp(r);
        });
      persist();
      break;
    }
    // The user's own payout preference: set, changed, or removed (null method).
    case 'bw_set_my_payout_pref': {
      const prefs = table('member_payout_prefs');
      const at = prefs.findIndex((r) => r.user_id === DEMO_USER.id);
      if (args.p_method == null) {
        if (at >= 0) prefs.splice(at, 1);
        persist();
        data = [];
        break;
      }
      const handle = String(args.p_handle ?? '').trim() || null;
      const inPerson = args.p_method === 'cash' || args.p_method === 'check';
      if (!METHODS_221.includes(args.p_method)) {
        error = { message: 'Unknown payout method', code: '22023' };
        break;
      }
      if ((!inPerson && !handle) || (handle && handle.length > 140)) {
        error = { message: 'Say where the money should be sent (140 characters at most)', code: '22023' };
        break;
      }
      const next = { user_id: DEMO_USER.id, method: args.p_method, handle: inPerson ? null : handle, updated_at: new Date().toISOString() };
      if (at >= 0) prefs[at] = next;
      else prefs.push(next);
      persist();
      data = [{ method: next.method, handle: next.handle }];
      break;
    }
    // How a band gig's lineup wants to be paid: for the band's admins only.
    case 'bw_event_payout_prefs': {
      const e = table('events').find((r) => r.id === args.p_event_id);
      if (!e?.band_id || !isDemoAdmin(e.band_id)) {
        data = [];
        break;
      }
      const lineup = new Set(table('event_members').filter((r) => r.event_id === e.id && r.status !== 'declined').map((r) => r.user_id));
      data = table('member_payout_prefs')
        .filter((p) => lineup.has(p.user_id))
        .map((p) => ({ user_id: p.user_id, method: p.method, handle: p.handle ?? null }));
      break;
    }
    // 231: names only of people on lineups of band gigs the demo user can see.
    case 'bw_lineup_names': {
      const ids = new Set<string>(Array.isArray(args.p_user_ids) ? args.p_user_ids : []);
      const myBands = new Set(
        table('band_members').filter((m) => m.user_id === demoUid() && m.is_active !== false).map((m) => m.band_id),
      );
      const seen = new Set(
        table('events').filter((e) => e.band_id && myBands.has(e.band_id) && !demoQuoteHidden(e.id)).map((e) => e.id),
      );
      const onLineup = new Set(table('event_members').filter((r) => seen.has(r.event_id)).map((r) => r.user_id));
      data = table('profiles')
        .filter((p) => ids.has(p.id) && onLineup.has(p.id))
        .map((p) => ({ user_id: p.id, full_name: realName(p.full_name, p.email) || null }))
        .filter((p) => p.full_name);
      break;
    }
    // Everyone owed (confirmed, a fee, unpaid: 186) paid with one method and date (207).
    case 'bw_mark_event_payouts': {
      if (!demoManagesEvent(args.p_event_id)) {
        error = NOT_ADMIN;
        break;
      }
      const details = payoutDetailsOf(args);
      if ('error' in details) {
        error = details.error;
        break;
      }
      const now = new Date().toISOString();
      data = table('event_members')
        .filter((r) => r.event_id === args.p_event_id && !r.paid_at && r.status === 'confirmed' && Number(r.fee) > 0)
        .map((r) => {
          Object.assign(r, { paid_at: now, ...details, received_at: null });
          return payoutStamp(r);
        });
      persist();
      break;
    }
    // Rider linked to a gig (093): latest version, members read it too.
    case 'bw_event_rider': {
      const r = table('contracts')
        .filter((c) => c.event_id === args.p_event_id && c.type === 'rider')
        .sort((a, b) => (b.version ?? 1) - (a.version ?? 1))[0];
      data = r
        ? [{ id: r.id, title: r.title, version: r.version ?? 1, status: r.status, sent_at: r.sent_at ?? null, viewed_at: r.viewed_at ?? null }]
        : [];
      break;
    }
    // The venue's answer on the rider's current version (210): members get the outcome only.
    case 'bw_event_rider_answer': {
      const r = table('contracts')
        .filter((c) => c.event_id === args.p_event_id && c.type === 'rider')
        .sort((x, y) => (y.version ?? 1) - (x.version ?? 1))[0];
      const a = r
        ? table('rider_answers')
            .filter((x) => x.contract_id === r.id)
            .sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)))[0]
        : null;
      data =
        a && a.version === (r.version ?? 1)
          ? { answer: a.answer, version: a.version, at: a.created_at, ...(isDemoAdmin(r.band_id) ? { name: a.name, role: a.role, note: a.note ?? null } : {}) }
          : null;
      break;
    }
    case 'bw_rider_share_link': {
      const r = table('contracts').find((c) => c.id === args.p_contract_id && c.type === 'rider');
      if (!r) {
        error = { message: 'Only riders have a web link', code: '22023' };
        break;
      }
      if (!r.view_token) {
        r.view_token = (uuid() + uuid()).replace(/-/g, '').slice(0, 64);
        persist();
      }
      data = r.view_token;
      break;
    }
    // 12-20 review M1 (297): a contract's client link, as the server makes it (admins, not riders).
    case 'bw_contract_share_link': {
      const c = table('contracts').find((x) => x.id === args.p_contract_id);
      if (!c || !isDemoAdmin(c.band_id)) {
        error = { message: 'Not allowed', code: '42501' };
        break;
      }
      if (c.type === 'rider') {
        error = { message: 'A rider has its own web link', code: '22023' };
        break;
      }
      if (!c.view_token) {
        c.view_token = (uuid() + uuid()).replace(/-/g, '').slice(0, 64);
        persist();
      }
      data = c.view_token;
      break;
    }
    case 'bw_mark_chat_read': {
      const now = new Date().toISOString();
      table('chat_participants')
        .filter((r) => r.chat_id === args.p_chat_id && r.user_id === DEMO_USER.id)
        .forEach((r) => { r.last_read_at = now; r.last_delivered_at = now; });
      persist();
      data = true;
      break;
    }
    // Deputy reply links (084): the request is real in the demo, the page is not.
    case 'bw_deputy_request_open': {
      const rows = table('deputy_requests');
      let r = rows.find((x) => x.event_id === args.p_event_id && x.deputy_id === args.p_deputy_id && x.status !== 'cancelled');
      if (!r) {
        const dep = table('band_deputies').find((x) => x.id === args.p_deputy_id);
        const ev = table('events').find((x) => x.id === args.p_event_id);
        const now = new Date().toISOString();
        r = {
          id: uuid(), band_id: ev?.band_id, event_id: args.p_event_id, deputy_id: args.p_deputy_id,
          deputy_name: dep?.name || 'Sub', replaces_user_id: args.p_replaces_user_id ?? null,
          role: args.p_role ?? null, fee_offered: args.p_fee ?? null, currency: ev?.currency ?? null,
          token: (uuid() + uuid()).replace(/-/g, ''), status: 'pending', reply_note: null,
          responded_at: null, answer_snapshot: null, created_at: now, updated_at: now,
        };
        rows.push(r);
        persist();
      }
      data = [{ id: r.id, token: r.token, status: r.status }];
      break;
    }
    // 292 (case 196): a request not yet accepted moves to another musician's spot in
    // one step (the old one withdrawn, a fresh one with its own fee and part).
    case 'bw_deputy_request_move': {
      const rows = table('deputy_requests');
      const old = rows.find((x) => x.id === args.p_request_id);
      if (!old || !['pending', 'maybe', 'unavailable'].includes(String(old.status))) {
        error = { message: 'Only a request not yet accepted can move', code: 'P0001' };
        break;
      }
      const now = new Date().toISOString();
      old.status = 'cancelled';
      old.updated_at = now;
      const ev = table('events').find((x) => x.id === old.event_id);
      const r = {
        id: uuid(), band_id: ev?.band_id, event_id: old.event_id, deputy_id: old.deputy_id,
        deputy_name: old.deputy_name, replaces_user_id: args.p_replaces_user_id ?? null,
        role: args.p_role ?? null, fee_offered: args.p_fee ?? null, currency: ev?.currency ?? null,
        token: (uuid() + uuid()).replace(/-/g, ''), status: 'pending', reply_note: null,
        responded_at: null, answer_snapshot: null, created_at: now, updated_at: now,
      };
      rows.push(r);
      persist();
      data = [{ id: r.id, token: r.token, status: r.status }];
      break;
    }
    case 'bw_deputy_request_view': {
      // The demo user's own deputy gigs (086) answer with their band, for the welcome screen.
      const g = table('demo_deputy_gigs').find((x) => x.token === args.p_token);
      data = g ? { band_name: g.band_name, status: g.status, changes: [] } : { changes: [] };
      break;
    }
    // 189/190: the gig's booked subs, and asking them to a rehearsal.
    case 'bw_gig_subs_for_rehearsal': {
      const deps = table('band_deputies');
      const seen = new Set<string>();
      // 291: nobody while the gig is off.
      const off = table('events').some((x) => x.id === args.p_gig_id && x.status === 'cancelled');
      data = table('deputy_requests')
        .filter((r) => !off && r.event_id === args.p_gig_id && r.status === 'available')
        .filter((r) => (seen.has(r.deputy_id) ? false : (seen.add(r.deputy_id), true)))
        .map((r) => {
          const d = deps.find((x) => x.id === r.deputy_id);
          const account = !!d?.user_id;
          return { deputy_id: r.deputy_id, name: d?.name ?? r.deputy_name, role: r.role ?? d?.instrument ?? null, account, reach: account ? 'push' : d?.email ? 'email' : 'link' };
        });
      break;
    }
    // 253/264: who is booked to play in someone's place (their lineup row, a no included, reads it).
    case 'bw_event_booked_subs': {
      const deps = table('band_deputies');
      const mayRead = table('event_members').some((m) => m.event_id === args.p_event_id && m.user_id === demoUid())
        || isDemoAdmin(table('events').find((x) => x.id === args.p_event_id)?.band_id);
      data = table('deputy_requests')
        .filter((r) => mayRead && r.event_id === args.p_event_id && r.status === 'available' && r.deputy_id)
        .map((r) => ({ request_id: r.id, deputy_name: r.deputy_name, role: r.role ?? null, instrument: deps.find((x) => x.id === r.deputy_id)?.instrument ?? null, replaces_user_id: r.replaces_user_id ?? null }));
      break;
    }
    case 'bw_rehearsal_invite_subs': {
      const rows = table('deputy_requests');
      const ev = table('events').find((x) => x.id === args.p_event_id);
      const out: Row[] = [];
      for (const depId of (args.p_deputy_ids ?? []) as string[]) {
        const dep = table('band_deputies').find((x) => x.id === depId);
        if (!dep || !ev) continue;
        let r = rows.find((x) => x.event_id === ev.id && x.deputy_id === depId && x.status !== 'cancelled');
        if (!r) {
          const now = new Date().toISOString();
          r = {
            id: uuid(), band_id: ev.band_id, event_id: ev.id, deputy_id: depId, deputy_name: dep.name, replaces_user_id: null,
            role: dep.instrument ?? null, fee_offered: null, currency: ev.currency ?? null, token: (uuid() + uuid()).replace(/-/g, ''),
            status: 'pending', reply_note: null, responded_at: null, answer_snapshot: null, created_at: now, updated_at: now,
          };
          rows.push(r);
        }
        out.push({ request_id: r.id, deputy_id: depId, name: dep.name, token: r.token, status: r.status, channel: dep.user_id ? 'push' : dep.email ? 'email' : 'link' });
      }
      persist();
      data = out;
      break;
    }
    // 291: nobody in the demo said no to a date that changed since.
    case 'bw_rehearsal_new_date_subs': {
      data = [];
      break;
    }
    // 191/285: what a sub reads on a rehearsal for a gig, and its poll.
    case 'bw_deputy_request_rehearsal': {
      const g = table('demo_deputy_gigs').find((x) => x.token === args.p_token && x.event_type === 'rehearsal');
      data = g ? { for_title: g.for_title ?? null, for_date: null, songs: clone(g.setlist ?? []) } : null;
      break;
    }
    // 285: what the gig's booked subs answered to the poll for its rehearsal.
    case 'bw_poll_sub_answers': {
      const poll = table('rehearsal_polls').find((x) => x.id === args.p_poll_id);
      const answers = table('rehearsal_poll_sub_answers');
      data = !poll?.for_event_id
        ? []
        : table('deputy_requests')
            .filter((r) => r.event_id === poll.for_event_id && r.status === 'available')
            .map((r) => {
              const a = answers.find((x) => x.poll_id === poll.id && x.request_id === r.id);
              return { name: r.deputy_name, role: r.role ?? null, option_ids: a?.option_ids ?? [], answered: !!a };
            });
      break;
    }
    case 'bw_deputy_polls': {
      const g = table('demo_deputy_gigs').find((x) => x.token === args.p_token);
      data = g && g.status === 'available' ? clone(g.polls ?? []) : [];
      break;
    }
    case 'bw_deputy_poll_answer': {
      const g = table('demo_deputy_gigs').find((x) => x.token === args.p_token && x.status === 'available');
      const poll = (g?.polls ?? []).find((x: Row) => x.poll_id === args.p_poll_id);
      if (!g || !poll) {
        error = { code: '42501', message: 'Not allowed' };
        break;
      }
      poll.my_option_ids = [...(args.p_option_ids ?? [])];
      poll.answered = true;
      persist();
      data = { poll_id: poll.poll_id, option_ids: poll.my_option_ids, answered: true };
      break;
    }
    // Deputies in the app (086): the demo user is a deputy for "The Late Shift".
    case 'bw_deputy_request_ping':
      data = 'sent';
      break;
    case 'bw_deputy_unlink':
    case 'bw_deputy_revoke_links': {
      const d = table('band_deputies').find((x) => x.id === args.p_deputy_id);
      // "Revoke sent links" never unlinks (182, Codex review #285 round 5).
      if (fn === 'bw_deputy_revoke_links' && d?.user_id) {
        data = 'linked';
        break;
      }
      data = d?.user_id ? 'unlinked' : 'revoked';
      if (d) d.user_id = null;
      // As 182: every request's reply and calendar links change, so an old
      // one stops (Codex review #285 round 5).
      const fresh = () => (uuid() + uuid()).replace(/-/g, '');
      for (const r of table('deputy_requests')) {
        if (r.deputy_id !== args.p_deputy_id) continue;
        r.token = fresh();
        if (r.calendar_token) r.calendar_token = fresh();
        if (r.gig_calendar_token) r.gig_calendar_token = fresh();
      }
      persist();
      break;
    }
    case 'bw_deputy_claim':
      data = { status: 'already', band_name: 'The Late Shift', deputy_name: DEMO_USER.user_metadata.full_name };
      break;
    case 'bw_my_deputy_gigs': {
      const gigs = table('demo_deputy_gigs');
      data = {
        bands: gigs.length ? [{ band_name: 'The Late Shift', deputy_name: DEMO_USER.user_metadata.full_name }] : [],
        gigs: gigs.map(({ polls: _polls, ...g }) => ({ ...clone(g), venue_address: g.status === 'available' ? g.venue_address : null })),
      };
      break;
    }
    case 'bw_deputy_request_reply': {
      const g = table('demo_deputy_gigs').find((x) => x.token === args.p_token);
      if (!g) {
        data = null;
        break;
      }
      g.status = args.p_answer;
      g.reply_note = args.p_note ?? null;
      g.responded_at = new Date().toISOString();
      g.changes = [];
      g.before = {};
      persist();
      const { id: _id, token: _token, ...view } = clone(g);
      data = { ...view, venue_address: g.status === 'available' ? g.venue_address : null };
      break;
    }
    // An edited quote's lineup (185's saves): the demo answers as a database
    // without them, so the app writes the quote and its quote_musicians rows
    // directly (services/quotes.ts fallbacks). Without this a lineup edit came
    // back with nothing and the demo said the quote was not updated.
    case 'bw_quote_save_current':
    case 'bw_quote_save_with_lineup':
    case 'bw_quote_save_lineup':
    case 'bw_quote_save_musicians':
      error = { code: 'PGRST202', message: `Could not find the function public.${fn}` };
      break;
    // Quote confirmation link (099): the link and timeline are real in the demo, the page is not.
    case 'bw_quote_link_publish': {
      const links = table('quote_links');
      const q = table('quotes').find((x) => x.id === args.p_quote_id);
      if (!q) {
        error = { message: 'Not allowed', code: '42501' };
        break;
      }
      const now = new Date().toISOString();
      let l = links.find((x) => x.quote_id === args.p_quote_id);
      if (!l) {
        l = { id: uuid(), quote_id: q.id, band_id: q.band_id, token: (uuid() + uuid()).replace(/-/g, ''), lang: 'en', version: 0, status: 'draft', snapshot: null, created_at: now };
        links.push(l);
      }
      if (JSON.stringify(l.snapshot) !== JSON.stringify(args.p_snapshot)) {
        // A draft (never sent) keeps its version (105).
        if (!(l.status === 'draft' && l.version >= 1)) l.version = (l.version || 0) + 1;
        l.version_at = now;
        l.pdf_url = null;
        l.pdf_version = null;
        if (l.status !== 'draft' && l.version > 1) {
          table('quote_activity').push({ id: uuid(), quote_id: q.id, band_id: q.band_id, kind: 'updated', version: l.version, body: null, channel: null, created_at: now });
        }
      }
      l.snapshot = args.p_snapshot;
      if (args.p_lang) l.lang = args.p_lang;
      if (args.p_pdf_url) {
        l.pdf_url = args.p_pdf_url;
        l.pdf_version = l.version;
      }
      l.updated_at = now;
      persist();
      data = [{ token: l.token, status: l.status, version: l.version, revoked: !!l.revoked_at }];
      break;
    }
    // 347: would this send be a new client event of the month?
    case 'bw_send_counts': {
      const k = args.p_contract_id ? table('contracts').find((x) => x.id === args.p_contract_id) : null;
      const row = k ?? table(args.p_quote_id ? 'quotes' : 'events').find((x) => x.id === (args.p_quote_id ?? args.p_event_id));
      const engagement = k ? (k.event_id ? String(k.event_id) : `contract:${String(k.id)}`) : args.p_quote_id ? demoEngagementOfQuote(args.p_quote_id) : String(args.p_event_id);
      data = !row || k?.type === 'rider' || !isDemoAdmin(String(row.band_id)) ? null : !demoEngagementSent(String(row.band_id), engagement);
      break;
    }
    case 'bw_contract_send_check': {
      // 242 (F11): may this contract's first send go out? Records nothing.
      const k = table('contracts').find((x) => x.id === args.p_contract_id);
      if (!k) {
        error = { message: 'Not allowed', code: '42501' };
        break;
      }
      const engagement = k.event_id ? String(k.event_id) : `contract:${String(k.id)}`;
      if (k.type !== 'rider' && !k.sent_at && !demoEngagementSent(String(k.band_id), engagement)) {
        try {
          demoPlanGuard(k.band_id, 'client_events_month');
        } catch (e) {
          error = (e as DemoPlanLimit).planLimit;
          reportPlanLimit(error);
          break;
        }
      }
      data = true;
      break;
    }
    case 'bw_quote_link_mark_sent': {
      const l = table('quote_links').find((x) => x.quote_id === args.p_quote_id);
      if (!l) {
        error = { message: 'Publish the quote first', code: 'P0002' };
        break;
      }
      if (l.status === 'draft' && args.p_kind !== 'reminded' && !demoEngagementSent(String(l.band_id), demoEngagementOfQuote(l.quote_id))) {
        try {
          demoPlanGuard(l.band_id, 'client_events_month');
        } catch (e) {
          error = (e as DemoPlanLimit).planLimit;
          reportPlanLimit(error);
          break;
        }
      }
      const now = new Date().toISOString();
      const kind = args.p_kind === 'reminded' ? 'reminded' : l.status === 'draft' ? 'sent' : 'resent';
      table('quote_activity').push({ id: uuid(), quote_id: l.quote_id, band_id: l.band_id, kind, channel: args.p_channel ?? null, version: l.version, body: null, created_at: now });
      if (l.status === 'draft') {
        l.status = 'sent';
        l.sent_at = now;
      }
      const q = table('quotes').find((x) => x.id === l.quote_id);
      if (q && (q.status || 'draft') === 'draft') {
        q.status = 'sent';
        q.sent_at = now;
      }
      demoPageOut(l, q);
      persist();
      data = l.status;
      break;
    }
    case 'bw_quote_reply': {
      const l = table('quote_links').find((x) => x.quote_id === args.p_quote_id);
      const body = String(args.p_body ?? '').trim();
      if (!l || !body) {
        error = { message: !l ? 'Publish the quote first' : 'Empty message', code: '22023' };
        break;
      }
      const row = { id: uuid(), quote_id: l.quote_id, band_id: l.band_id, kind: 'band_reply', channel: null, version: l.version, body, created_at: new Date().toISOString() };
      table('quote_activity').push(row);
      persist();
      data = row.id;
      break;
    }
    case 'bw_quote_link_set_outcome': {
      const l = table('quote_links').find((x) => x.quote_id === args.p_quote_id);
      const outcome = args.p_outcome === 'declined' ? 'declined' : 'accepted';
      if (!l || l.status === 'draft' || l.status === 'accepted' || l.status === outcome) {
        data = l ? l.status : null;
        break;
      }
      const now = new Date().toISOString();
      const q = table('quotes').find((x) => x.id === l.quote_id);
      l.status = outcome;
      l.responded_at = now;
      if (outcome === 'accepted') {
        l.accepted_name = q?.client_name || null;
        l.accepted_version = l.version;
        l.decline_reason = null;
      } else l.decline_reason = args.p_reason ?? null;
      table('quote_activity').push({ id: uuid(), quote_id: l.quote_id, band_id: l.band_id, kind: outcome, channel: null, version: l.version, body: outcome === 'accepted' ? l.accepted_name : l.decline_reason, actor_id: demoUid(), created_at: now });
      persist();
      data = outcome;
      break;
    }
    case 'bw_quote_link_rotate':
    case 'bw_quote_link_revoke': {
      const l = table('quote_links').find((x) => x.quote_id === args.p_quote_id);
      if (!l) {
        error = { message: 'No link yet', code: 'P0002' };
        break;
      }
      const rotate = fn === 'bw_quote_link_rotate';
      if (rotate) {
        l.token = (uuid() + uuid()).replace(/-/g, '');
        l.revoked_at = null;
      } else l.revoked_at = new Date().toISOString();
      table('quote_activity').push({ id: uuid(), quote_id: l.quote_id, band_id: l.band_id, kind: rotate ? 'link_rotated' : 'link_revoked', channel: null, version: l.version, body: null, created_at: new Date().toISOString() });
      persist();
      data = rotate ? l.token : true;
      break;
    }
    // Final balance (168): the same checks and states as the database.
    case 'bw_quote_balance_publish': {
      const b = args.p_balance as Record<string, any> | null;
      const q = table('quotes').find((x) => x.id === args.p_quote_id);
      const gigId = q?.converted_to_event_id || table('events').find((e) => e.quote_id === args.p_quote_id)?.id || null;
      const g = gigId ? table('events').find((e) => e.id === gigId) : null;
      const l = table('quote_links').find((x) => x.quote_id === args.p_quote_id);
      const fail = (message: string, code = '22023') => (error = { message, code });
      if (!q) fail('Not allowed', '42501');
      else if (!b || typeof b !== 'object' || JSON.stringify(b).length > 16000) fail('Invalid balance');
      else if (!(Number(b.amount) > 0)) fail('Nothing left to pay');
      else if (!/^[A-Z]{3}$/.test(String(b.currency || ''))) fail('Invalid currency');
      else if (b.stripeUrl && !/^https:\/\/[^\s"'<>]+$/.test(String(b.stripeUrl))) fail('Invalid payment link');
      else if (!(b.bank?.length || b.stripeUrl || b.cash)) fail('Add a way to pay');
      else if (String(g?.status || '').toLowerCase() === 'cancelled') fail('The gig is cancelled');
      else if (!l) fail('Publish the quote first', 'P0002');
      else if (l.revoked_at) fail('The client link is turned off');
      else if (l.status !== 'accepted' && String(q.status || '').toLowerCase() !== 'accepted') fail('The quote is not accepted');
      if (error || !l || !q) break;
      const now = new Date().toISOString();
      if (l.status !== 'accepted') {
        l.status = 'accepted';
        l.responded_at ||= now;
        l.accepted_name = q.client_name || null;
        l.accepted_version = l.version;
        table('quote_activity').push({ id: uuid(), quote_id: q.id, band_id: q.band_id, kind: 'accepted', channel: null, version: l.version, body: l.accepted_name, created_at: now });
      }
      const changed = JSON.stringify(l.balance ?? null) !== JSON.stringify(b);
      if (changed) {
        // 211: the number on the balance is the one given, never the app's (as the trigger).
        const inv = b!.invoice && typeof b!.invoice === 'object' ? { ...b!.invoice } : l.balance?.invoice ? { ...l.balance.invoice } : null;
        if (l.invoice_seq) b!.invoice = { ...(inv ?? {}), year: l.invoice_year, seq: l.invoice_seq, issuedOn: l.invoice_issued_on };
        else if (inv) {
          delete inv.year;
          delete inv.seq;
          b!.invoice = inv;
        }
        l.balance = b;
        l.balance_version = (l.balance_version || 0) + 1;
        l.balance_at = now;
        l.balance_paid_at = null;
        if (l.balance_sent_at) {
          table('quote_activity').push({ id: uuid(), quote_id: q.id, band_id: q.band_id, kind: 'balance_updated', channel: null, version: l.balance_version, body: String(b!.amountLabel || '').slice(0, 60), created_at: now });
        }
      }
      l.updated_at = now;
      persist();
      data = { token: l.token, balance_version: l.balance_version, changed };
      break;
    }
    // 211 (plan F5): the next number of the band's invoice series, once per quote.
    case 'bw_quote_invoice_assign': {
      const q = table('quotes').find((x) => x.id === args.p_quote_id);
      const l = table('quote_links').find((x) => x.quote_id === args.p_quote_id);
      if (!q || !isDemoAdmin(q.band_id)) {
        error = { message: 'Not allowed', code: '42501' };
        break;
      }
      if (!l) {
        error = { message: 'Publish the quote first', code: 'P0002' };
        break;
      }
      if (l.status !== 'accepted' && String(q.status || '').toLowerCase() !== 'accepted') {
        error = { message: 'The quote is not accepted', code: '22023' };
        break;
      }
      if (!l.invoice_seq) {
        const sent = typeof args.p_issued_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.p_issued_on) ? args.p_issued_on : null;
        let day = sent ?? toLocalDateString(new Date());
        const year = Number(day.slice(0, 4));
        const series = table('quote_links').filter((x) => x.band_id === q.band_id && x.invoice_year === year && x.invoice_seq);
        const last = Math.max(0, ...series.map((x) => Number(x.invoice_seq) || 0));
        // Numbers follow the calendar (as the function).
        const lastDay = series.map((x) => String(x.invoice_issued_on || '')).sort().pop() || '';
        if (lastDay && day < lastDay) {
          if (sent) {
            error = { message: `BW_INVOICE_DATE_ORDER: the issue date is before the last invoice of the series (${lastDay})`, code: 'P0001' };
            break;
          }
          day = lastDay;
        }
        l.invoice_year = year;
        l.invoice_seq = last + 1;
        l.invoice_issued_on = day;
      }
      // A balance without its number yet gets it in place, with who pays; its version stays.
      {
        const given = args.p_invoice && typeof args.p_invoice === 'object' && !Array.isArray(args.p_invoice) ? args.p_invoice : {};
        const stamp = { ...given, year: l.invoice_year, seq: l.invoice_seq, issuedOn: l.invoice_issued_on };
        for (const key of ['balance', 'balance_sent'] as const) {
          const b = l[key];
          if (b && typeof b === 'object' && !b.invoice?.seq) l[key] = { ...b, invoice: { ...(b.invoice ?? {}), ...stamp } };
        }
        persist();
      }
      data = { year: l.invoice_year, seq: l.invoice_seq, issued_on: l.invoice_issued_on };
      break;
    }
    case 'bw_quote_balance_mark_sent': {
      const l = table('quote_links').find((x) => x.quote_id === args.p_quote_id);
      if (!l || !l.balance) {
        error = { message: 'Publish the balance first', code: 'P0002' };
        break;
      }
      if (l.revoked_at) {
        error = { message: 'The client link is turned off', code: '22023' };
        break;
      }
      // 185: sent for another balance than the one there now: nothing recorded.
      if (args.p_balance_version != null && Number(args.p_balance_version) !== Number(l.balance_version || 0)) {
        error = { message: 'BW_BALANCE_CHANGED: another balance was published meanwhile', code: 'P0001' };
        break;
      }
      // 185: a pending send confirmed (Copy / WhatsApp / email delivered): recorded already.
      const pend = l.balance_send_pending as Record<string, any> | null | undefined;
      if (args.p_pending === false && pend && pend.version === l.balance_version) {
        l.balance_send_pending = null;
        persist();
        data = pend.kind;
        break;
      }
      const now = new Date().toISOString();
      const kind = args.p_kind === 'reminded' && l.balance_sent_at ? 'balance_reminded' : 'balance_requested';
      const activityId = uuid();
      const before = { sent_at: l.balance_sent_at ?? null, sent: l.balance_sent ?? null };
      table('quote_activity').push({ id: activityId, quote_id: l.quote_id, band_id: l.band_id, kind, channel: args.p_channel ?? null, version: l.balance_version, body: String(l.balance.amountLabel || '').slice(0, 60), created_at: now });
      l.balance_sent_at ||= now;
      // 185: what the client has now is the balance just sent.
      l.balance_sent = l.balance;
      l.balance_send_pending = args.p_pending === true ? { version: l.balance_version, kind, activity_id: activityId, before } : null;
      l.updated_at = now;
      persist();
      data = kind;
      break;
    }
    // 185: a pending send that did not go out is put back (the page as before it).
    case 'bw_quote_balance_send_failed': {
      const l = table('quote_links').find((x) => x.quote_id === args.p_quote_id);
      const pend = l?.balance_send_pending as Record<string, any> | null | undefined;
      if (!l || !pend || pend.version !== Number(args.p_balance_version) || Number(l.balance_version || 0) !== pend.version) {
        data = false;
        break;
      }
      const rows = table('quote_activity');
      const at = rows.findIndex((r) => r.id === pend.activity_id);
      if (at >= 0) rows.splice(at, 1);
      l.balance_sent_at = pend.before?.sent_at ?? null;
      l.balance_sent = pend.before?.sent ?? null;
      l.balance_send_pending = null;
      l.updated_at = new Date().toISOString();
      persist();
      data = true;
      break;
    }
    // 264 (Codex r10 #10): Final balance only on the link its sheet read, and
    // the send recorded with it. The demo keeps the app's amount (the database
    // works it out again from the quote, its deposit and its payments).
    case 'bw_quote_balance_publish_checked': {
      const l = table('quote_links').find((x) => x.quote_id === args.p_quote_id);
      const x = (args.p_expect || {}) as Record<string, any>;
      if (!l) {
        error = { message: 'Publish the quote first', code: 'P0002' };
        break;
      }
      if (x.token !== l.token || Number(x.version) !== Number(l.version) || x.status !== l.status
          || Number(x.balance_version ?? 0) !== Number(l.balance_version ?? 0) || !!x.paid !== !!l.balance_paid_at) {
        error = { message: 'BW_QUOTE_CHANGED: the quote or its balance changed since this sheet read it', code: 'P0001' };
        break;
      }
      const send = args.p_send && typeof args.p_send === 'object' ? (args.p_send as Record<string, any>) : null;
      return chainable(
        (async () => {
          const pub: any = await rpcOnline('bw_quote_balance_publish', { p_quote_id: args.p_quote_id, p_balance: args.p_balance });
          if (pub.error || !send) return pub;
          const sent: any = await rpcOnline('bw_quote_balance_mark_sent', {
            p_quote_id: args.p_quote_id, p_kind: send.kind, p_channel: send.channel, p_balance_version: pub.data.balance_version, p_pending: send.pending ?? null,
          });
          if (sent.error) return sent;
          const token = table('quote_links').find((r) => r.quote_id === args.p_quote_id)?.token ?? pub.data.token;
          return { ...pub, data: { ...pub.data, token, kind: sent.data, pending: send.pending === true } };
        })(),
      );
    }
    // 264 (Codex r10 #10): "Confirm as Gig" in one step, as bw_event_confirm_as_gig:
    // an accepted quote confirms through 168's step; otherwise the date's quotes
    // are accepted with it. The record its own Undo needs comes back.
    case 'bw_event_confirm_as_gig': {
      const g = table('events').find((e) => e.id === args.p_event_id);
      if (!g || !isDemoAdmin(g.band_id)) {
        error = { message: 'Only band admins can confirm a gig', code: '42501' };
        break;
      }
      const st = String(g.status || '').toLowerCase();
      const type = !g.event_type || g.event_type === 'quote' || g.event_type === 'rehearsal' ? 'gig' : g.event_type;
      if (!['tentative', 'quoted', 'quote'].includes(st)) {
        data = { event_id: g.id, confirmed: st === 'confirmed' || st === 'completed', event_type: type, changed: false };
        break;
      }
      const own = (q: Row) => q.band_id === g.band_id && (q.converted_to_event_id === g.id || q.id === g.id);
      const ofDate = (q: Row) => own(q) || (q.band_id === g.band_id && q.id === g.quote_id);
      const accepted = table('quotes').find((q) => ofDate(q) && String(q.status || '').toLowerCase() === 'accepted');
      const now = new Date().toISOString();
      const before = table('quotes').filter((q) => own(q) && String(q.status || '').toLowerCase() !== 'accepted')
        .map((q) => ({ id: q.id, status: q.status ?? null, responded_at: q.responded_at ?? null, response_type: q.response_type ?? null }));
      const possible = { ...g };
      g.status = 'confirmed';
      g.event_type = type;
      demoHoldSaid(possible, g, table, (was, now) => emitChange({ table: 'event_members', eventType: 'UPDATE', new: clone(now), old: was }));
      g.updated_at = now;
      if (!accepted) {
        for (const q of table('quotes').filter(own)) {
          q.status = 'accepted';
          q.responded_at = now;
          q.response_type = 'accepted';
        }
      }
      const after = table('quotes').filter(ofDate)
        .map((q) => ({ id: q.id, status: q.status ?? null, responded_at: q.responded_at ?? null, response_type: q.response_type ?? null, accepted_at: q.accepted_at ?? null }));
      persist();
      data = { event_id: g.id, confirmed: true, event_type: type, quote_id: accepted?.id ?? null, changed: true,
        undo: { event_status: st, at: now, quotes: accepted ? [] : before, after } };
      break;
    }
    // 264: its Undo (with the confirm's record) or Event Detail's "Revert to quote" (none).
    case 'bw_event_unconfirm_gig': {
      const g = table('events').find((e) => e.id === args.p_event_id);
      if (!g || !isDemoAdmin(g.band_id)) {
        error = { message: 'Only band admins can change a gig', code: '42501' };
        break;
      }
      const u = (args.p_undo && typeof args.p_undo === 'object' ? args.p_undo : null) as Record<string, any> | null;
      if (String(g.status || '').toLowerCase() !== 'confirmed' || (u && (u.at ?? null) !== (g.updated_at ?? null))) {
        data = { event_id: g.id, undone: false };
        break;
      }
      const quotes = table('quotes');
      if (u && Array.isArray(u.after) && u.after.some((a: Row) => {
        const q = quotes.find((r) => r.id === a.id && r.band_id === g.band_id);
        return !q || (q.status ?? null) !== a.status || (q.responded_at ?? null) !== a.responded_at
          || (q.response_type ?? null) !== a.response_type || (q.accepted_at ?? null) !== a.accepted_at;
      })) {
        data = { event_id: g.id, undone: false, changed: true };
        break;
      }
      const own = (q: Row) => q.band_id === g.band_id && (q.converted_to_event_id === g.id || q.id === g.id);
      const linkAccepted = (q: Row) => table('quote_links').some((l) => l.quote_id === q.id && l.status === 'accepted');
      const isAccepted = (q: Row) => String(q.status || '').toLowerCase() === 'accepted';
      const gig = { ...g };
      g.updated_at = new Date().toISOString();
      if (u) {
        g.status = ['quoted', 'quote'].includes(u.event_status) ? u.event_status : 'tentative';
        for (const b of (Array.isArray(u.quotes) ? u.quotes : []) as Row[]) {
          const q = quotes.find((r) => r.id === b.id);
          if (!q || !own(q) || !isAccepted(q) || linkAccepted(q)) continue;
          if (!['draft', 'sent', 'viewed', 'declined', 'expired', 'negotiating', 'archived'].includes(String(b.status || '').toLowerCase())) continue;
          q.status = b.status;
          q.responded_at = b.responded_at;
          q.response_type = b.response_type;
        }
      } else {
        g.status = 'tentative';
        for (const q of quotes.filter((r) => own(r) && isAccepted(r) && !linkAccepted(r))) {
          q.status = q.viewed_at ? 'viewed' : q.sent_at ? 'sent' : 'draft';
          q.responded_at = null;
          q.response_type = null;
        }
      }
      demoHoldSaid(gig, g, table, (was, now) => emitChange({ table: 'event_members', eventType: 'UPDATE', new: clone(now), old: was }));
      persist();
      data = { event_id: g.id, undone: true };
      break;
    }
    case 'bw_quote_balance_mark_paid': {
      const paid = args.p_paid !== false;
      const q = table('quotes').find((x) => x.id === args.p_quote_id);
      if (!q) {
        error = { message: 'Not allowed', code: '42501' };
        break;
      }
      const gigId = q.converted_to_event_id || table('events').find((e) => e.quote_id === q.id)?.id || null;
      const g = gigId ? table('events').find((e) => e.id === gigId && e.band_id === q.band_id) : null;
      if (g) {
        const gWas = { ...g };
        g.payment_status = paid ? 'paid' : g.deposit_paid ? 'partial' : 'pending';
        if (paid) g.deposit_paid = true;
        demoPaidAmount(g, gWas);
      }
      const l = table('quote_links').find((x) => x.quote_id === q.id);
      if (l && !!l.balance_paid_at !== paid) {
        const now = new Date().toISOString();
        l.balance_paid_at = paid ? now : null;
        l.updated_at = now;
        const day = String(g?.event_date ?? q.event_date ?? '').slice(0, 10);
        if (!paid) demoBalanceDay(table, q.id, g ?? undefined, day, day);
        table('quote_activity').push({ id: uuid(), quote_id: q.id, band_id: q.band_id, kind: paid ? 'balance_paid' : 'balance_reopened', channel: null, version: l.balance_version ?? 0, body: String(l.balance?.amountLabel || '').slice(0, 60) || null, created_at: now });
      }
      persist();
      data = { paid, event_id: gigId };
      break;
    }
    // 168: the shared confirm step and the deposit received (as the SQL).
    case 'bw_quote_confirm_gig':
    case 'bw_quote_deposit_received': {
      const q = table('quotes').find((x) => x.id === args.p_quote_id);
      if (!q) {
        error = { message: 'Not allowed', code: '42501' };
        break;
      }
      const gigId = q.converted_to_event_id || table('events').find((e) => e.quote_id === q.id)?.id || null;
      const g = gigId ? table('events').find((e) => e.id === gigId && e.band_id === q.band_id) : null;
      const confirm = () => {
        if (g && String(g.status || '').toLowerCase() === 'tentative') {
          const possible = { ...g };
          g.status = 'confirmed';
          demoHoldSaid(possible, g, table, (was, now) => emitChange({ table: 'event_members', eventType: 'UPDATE', new: clone(now), old: was }));
        }
        return !!g && String(g.status || '').toLowerCase() === 'confirmed';
      };
      if (fn === 'bw_quote_confirm_gig') {
        const confirmed = confirm();
        persist();
        data = { event_id: g ? gigId : null, confirmed };
        break;
      }
      const received = args.p_received !== false;
      const l = table('quote_links').find((x) => x.quote_id === q.id);
      if (String(q.status || '').toLowerCase() !== 'accepted' && l?.status !== 'accepted') {
        error = { message: 'The quote is not accepted', code: '22023' };
        break;
      }
      if (!g) {
        data = { event_id: null, received: false, confirmed: false, needs_gig: received };
        break;
      }
      if (received && String(g.status || '').toLowerCase() === 'cancelled') {
        error = { message: 'The gig is cancelled', code: '22023' };
        break;
      }
      const method = ['transfer', 'cash', 'other'].includes(String(args.p_method || '').toLowerCase()) ? String(args.p_method).toLowerCase() : 'other';
      // 352: a payment far above the price is a slip of the keys.
      const price = Number(q.total) || 0;
      if (received && price > 0 && Number(args.p_amount) > Math.max(price * 2, price + 500)) {
        error = { message: 'That’s far more than the quote’s total. Check the amount.', code: 'P0001', hint: 'BW_PAYMENT_TOO_HIGH' };
        break;
      }
      const was = !!g.deposit_paid;
      const gWas = { ...g };
      g.deposit_paid = received;
      if (received && Number(args.p_amount) > 0) g.deposit_amount = Number(args.p_amount);
      if (String(g.payment_status || '').toLowerCase() !== 'paid') g.payment_status = received ? 'partial' : 'pending';
      demoPaidAmount(g, gWas);
      const confirmed = received ? confirm() : String(g.status || '').toLowerCase() === 'confirmed';
      if (was !== received) {
        table('quote_activity').push({ id: uuid(), quote_id: q.id, band_id: q.band_id, kind: received ? 'deposit_received' : 'deposit_reopened', channel: null, version: l?.version ?? 1, body: received ? method : null, created_at: new Date().toISOString() });
      }
      persist();
      data = { event_id: gigId, received, confirmed, needs_gig: false };
      break;
    }
    case 'bw_review_song_suggestion':
      ({ data, error } = reviewSuggestion(args));
      break;
    // 304: nothing accepted over a text of the song that changed since the admin opened it.
    case 'bw_review_song_suggestion_seen': {
      const g = table('song_suggestions').find((r) => r.id === args.p_id);
      const song = g && g.status === 'pending' && isDemoAdmin(g.band_id) ? table('songs').find((s) => s.id === g.song_id) : undefined;
      const seen = (args.p_decision === 'accept' && args.p_seen) || {};
      const now: Row = { lyrics: song?.lyrics ?? null, chord_chart: song?.chord_chart ?? null, notes: song?.notes ?? null };
      if (song && Object.keys(seen).some((k) => k in now && JSON.stringify(seen[k] || null) !== JSON.stringify(now[k] || null))) {
        data = { conflict: true, current: now };
        break;
      }
      ({ data, error } = reviewSuggestion(args));
      break;
    }
    case 'bw_withdraw_song_suggestion':
      ({ data, error } = withdrawSuggestion(args));
      break;
    // Moving an accepted song's files (197): the demo's Storage keeps nothing.
    case 'bw_song_file_adopt_begin':
    case 'bw_song_file_copy_reserve':
    case 'bw_song_file_copy_release':
    case 'bw_song_file_adopt_repoint':
    case 'bw_song_file_sweep_list':
    case 'bw_song_file_sweep_claim':
    case 'bw_song_file_sweep_done':
    case 'bw_song_files_claim_delete':
    case 'bw_song_files_removed':
      ({ data, error } = demoSongFiles(fn, args));
      break;
    // No one else to notify in the demo: keep the call for checks.
    case 'bw_notify_setlist_saved':
    case 'bw_notify_song_updated': {
      const g = globalThis as { __bwDemoNotifications?: unknown[] };
      (g.__bwDemoNotifications ||= []).push({ fn, args });
      data = 0;
      break;
    }
    // Offline readiness "Remind" (170): one push to that member; kept for checks.
    case 'bw_live_pack_remind': {
      const g = globalThis as { __bwDemoNotifications?: unknown[] };
      (g.__bwDemoNotifications ||= []).push({ fn, args });
      data = true;
      break;
    }
    // A setlist saved in one go (188): rows of songs still there keep their id, notes, voice parts and key (340).
    case 'bw_save_setlist_songs': {
      const id = args.p_setlist_id;
      const all = table('setlist_songs');
      const before = all
        .filter((r) => r.setlist_id === id)
        .sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position);
      // Changed since the editor loaded it (188 p_expected): nothing is written.
      const exp = args.p_expected as { name?: string; songs?: Row[] } | null | undefined;
      if (exp && typeof exp === 'object') {
        const sl = table('setlists').find((r) => r.id === id);
        const now = before.map((r) => ({ id: r.id, song_id: r.song_id, set_number: r.set_number ?? 1, vocal_parts: r.vocal_parts ?? null, ...(r.set_name ? { set_name: r.set_name } : {}), ...(r.spare ? { spare: true } : {}) }));
        const want = Array.isArray(exp.songs) ? exp.songs : [];
        // Per place: song and set; the row when named; who sings it when sent (188, voicesKey).
        const differs =
          now.length !== want.length ||
          want.some((w, i) =>
            w.song_id !== now[i].song_id ||
            (w.set_number ?? 1) !== now[i].set_number ||
            (w.id && w.id !== now[i].id) ||
            ('set_name' in w && (w.set_name || null) !== (now[i].set_name ?? null)) ||
            ('spare' in w && !!w.spare !== !!now[i].spare) ||
            ('vocal_parts' in w && voicesKey(w.vocal_parts) !== voicesKey(now[i].vocal_parts)));
        if (('name' in exp && exp.name !== sl?.name) || ('songs' in exp && differs)) {
          data = { saved: false, conflict: true, current: { name: sl?.name ?? '', songs: now } };
          break;
        }
      }
      const left = [...before];
      const list: Row[] = Array.isArray(args.p_songs) ? args.p_songs : [];
      const now = new Date().toISOString();
      const next: Row[] = list.map((e, i) => {
        // An entry naming its row keeps it (188), else that song's in its own set (366), else the first of that song.
        const byId = e.id ? left.findIndex((r) => r.id === e.id && r.song_id === e.song_id) : -1;
        const inSet = byId >= 0 ? byId : left.findIndex((r) => r.song_id === e.song_id && (r.set_number ?? 1) === (e.set_number ?? 1));
        const k = inSet >= 0 ? inSet : left.findIndex((r) => r.song_id === e.song_id);
        const old = k >= 0 ? left.splice(k, 1)[0] : null;
        return {
          ...(old ?? { id: uuid(), created_at: now, vocal_parts: null }),
          setlist_id: id,
          song_id: e.song_id,
          position: i + 1,
          set_number: typeof e.set_number === 'number' && e.set_number >= 1 ? Math.floor(e.set_number) : 1,
          notes: 'notes' in e ? (e.notes ?? null) : (old?.notes ?? null),
          key: 'key' in e ? e.key || null : (old?.key ?? null),
          // 366: as sent; a list that says nothing keeps what the row had.
          ...('set_name' in e || 'spare' in e ? { set_name: String(e.set_name ?? '').trim().slice(0, 40) || null, spare: e.spare === true ? true : null } : {}),
        };
      });
      const keysSent = list.some((e) => 'key' in e);
      for (let i = all.length - 1; i >= 0; i--) if (all[i].setlist_id === id) all.splice(i, 1);
      all.push(...next);
      const s = table('setlists').find((r) => r.id === id);
      if (s) {
        s.song_count = next.length;
        const name = typeof args.p_name === 'string' ? args.p_name.trim() : '';
        if (name) s.name = name;
        s.updated_at = now;
      }
      persist();
      data = {
        saved: true,
        song_count: next.length,
        previous: before.map((r) => ({ song_id: r.song_id, set_number: r.set_number ?? 1, position: r.position })),
        rows: next.map((r) => ({ id: r.id, song_id: r.song_id, set_number: r.set_number, position: r.position, ...(keysSent ? { key: r.key } : {}) })),
      };
      break;
    }
    // Lyrics written only over the version the editor loaded (189).
    case 'bw_save_song_lyrics': {
      const song = table('songs').find((r) => r.id === args.p_song_id);
      if (!song) {
        error = { code: '42501', message: 'Only band admins can change this song' };
        break;
      }
      const current = song.lyrics ?? null;
      if (current !== (args.p_expected ?? null)) {
        data = { saved: false, lyrics: current };
        break;
      }
      if (args.p_fields && typeof args.p_fields === 'object') Object.assign(song, args.p_fields);
      song.lyrics = args.p_lyrics;
      song.updated_at = new Date().toISOString();
      persist();
      data = { saved: true, lyrics: args.p_lyrics };
      break;
    }
    case 'update_setlist_song_count': {
      const id = args.p_setlist_id ?? args.setlist_id;
      const s = table('setlists').find((r) => r.id === id);
      if (s) s.song_count = table('setlist_songs').filter((r) => r.setlist_id === id).length;
      persist();
      break;
    }
  }
  const res = { data, error, count: null, status: error ? 400 : 200, statusText: error ? 'Bad Request' : 'OK' };
  return chainable(Promise.resolve(res));
};

// rpc() is sometimes chained with .single()/.maybeSingle().
const chainable = (p: any) => {
  p.single = () => p;
  p.maybeSingle = () => p;
  p.select = () => p;
  return p;
};

/**
 * e2e only (dev builds; the public demo never reads it): localStorage
 * bw-e2e-rpc-faults = {"<rpc name>": "fail" | <ms>} makes that one RPC fail
 * like a dropped connection, or answer that many ms late, while the rest of
 * the backend answers (a read that fails before a save that works).
 */
const e2eRpcFault = (fn: string): 'fail' | number | null => {
  if (!import.meta.env.DEV) return null;
  try {
    const v = (JSON.parse(localStorage.getItem('bw-e2e-rpc-faults') || '{}') as Record<string, unknown>)[fn];
    return v === 'fail' || typeof v === 'number' ? v : null;
  } catch {
    return null;
  }
};
/** e2e only (dev builds): a test that sets `__bwDemoAsked` hears every table, function and bucket the app asks for. */
const asked = (kind: 'table' | 'rpc' | 'bucket' | 'function', name: string) => {
  if (import.meta.env.DEV) (globalThis as { __bwDemoAsked?: (kind: string, name: string) => void }).__bwDemoAsked?.(kind, name);
};
const failedFetch = () => ({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, count: null, status: 0, statusText: '' });

// Offline (dev builds, the e2e suite): an RPC fails like a real one with no
// network and writes nothing, as table requests do (DemoQuery.then).
const rpc = (fn: string, args: Row = {}) => {
  asked('rpc', fn);
  if (demoNetworkDown()) return chainable(new Promise((r) => setTimeout(() => r(failedFetch()), 40)));
  const fault = e2eRpcFault(fn);
  if (fault === 'fail') return chainable(new Promise((r) => setTimeout(() => r(failedFetch()), 40)));
  if (typeof fault === 'number') return chainable(new Promise((r) => setTimeout(() => r(rpcOnline(fn, args)), fault)));
  return rpcOnline(fn, args);
};

// ------------------------------------------------------------------ client --

export const createDemoClient = () => {
  const channels = new Set<any>();
  // e2e: another admin's change while a sheet is open, without a reload (a
  // reload closes it). The demo's own data, on this device only.
  (globalThis as { __bwDemoDb?: () => DemoDB }).__bwDemoDb = getDB;
  // e2e: a bandmate's change arriving live, in a table the demo doesn't share between tabs.
  (globalThis as { __bwDemoLive?: (c: DbChange) => void }).__bwDemoLive = (c) => {
    applyRemote(c);
    dbListeners.forEach((l) => l(c));
  };
  return {
    from: (name: string) => {
      asked('table', name);
      return new DemoQuery(name);
    },
    rpc,
    auth,
    storage: {
      ...storage,
      from: (bucket: string) => {
        asked('bucket', bucket);
        return storage.from(bucket);
      },
    },
    functions: {
      // Invites (block 5 H3): invite-member and send-email act on the demo's rows.
      invoke: (name: string, opts?: { body?: Record<string, unknown> }) => (asked('function', name), demoInvoke(name, opts, { table, persist, uuid, me: DEMO_USER.id })),
    },
    channel: (name: string, opts?: Parameters<typeof makeChannel>[1]) => {
      const ch = makeChannel(name, opts);
      channels.add(ch);
      return ch;
    },
    removeChannel: async (ch: any) => {
      channels.delete(ch);
      await ch?.unsubscribe?.();
      return 'ok';
    },
    removeAllChannels: async () => {
      await Promise.all([...channels].map((ch) => ch?.unsubscribe?.()));
      channels.clear();
      return [];
    },
    getChannels: () => [...channels],
  };
};
