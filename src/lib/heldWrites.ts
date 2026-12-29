/**
 * What a tap asks for, kept on this device the moment it is tapped, until its own save is over: an
 * answer or a delete that waits for its Undo, a tick on its way. In the live outbox (liveOutbox.ts),
 * `held` by the page it was made on: that page sends it, or takes it out on Undo. The page closed
 * before the end (the app killed, the tab gone), it is free: sent when the app opens again
 * (useLiveOutboxFlush), by the account that tapped it only.
 *
 * A page is known to be open by a lock with its name, which goes with it; without the browser's
 * locks, by the time its save had to be over.
 */
import type { QueuedTasks } from './offline/eventExtras';
import { deviceAccount } from './deviceAccount';
import { queueLiveOp, readLiveOutbox, writeLiveOutbox, type LiveOp } from './liveOutbox';

export type HeldOp = Extract<LiveOp, { kind: 'tap' | 'delete' | 'date' | 'night' }>;
type Bare<T> = T extends unknown ? Omit<T, 'token' | 'held'> : never;
export type ToHold = Bare<HeldOp>;

/** A save answers, or is kept, well within this. */
const SAVE_MS = 6000;
const LOCK = 'bw:held:';
let tab = Math.random().toString(36).slice(2);
/** On their way from this page. */
const here = new Set<string>();
let locked = false;

const locks = (): LockManager | null => {
  try {
    return (typeof navigator !== 'undefined' && (navigator as Navigator & { locks?: LockManager }).locks) || null;
  } catch {
    return null;
  }
};
/** From the first of them, for as long as this page is open. */
function sayOpen(): void {
  if (locked) return;
  locked = true;
  locks()?.request(LOCK + tab, () => new Promise<void>(() => {})).catch(() => undefined);
}

export interface Held {
  /** Saved, refused and said, or taken back: nothing to keep. */
  done: () => void;
  /** Not sent (no signal): it goes later, by itself. */
  letGo: () => void;
}

const tokenOf = (op: LiveOp): string | undefined => (op as { token?: string }).token;
const change = (userId: string, token: string, to: (op: LiveOp) => LiveOp | null): void => {
  const ops = readLiveOutbox(userId);
  if (ops.some((o) => tokenOf(o) === token)) writeLiveOutbox(userId, ops.flatMap((o) => (tokenOf(o) === token ? to(o) ?? [] : o)));
};
const free = ({ held: _held, ...op }: LiveOp): LiveOp => op as LiveOp;

/** Kept from now on; a newer one of the same `key` takes its place. Null: nobody is in, or the device has no room. */
export function hold(op: ToHold, forMs = 0): Held | null {
  const me = deviceAccount();
  if (!me) return null;
  const token = `${tab}.${Math.random().toString(36).slice(2)}`;
  sayOpen();
  here.add(token);
  if (!queueLiveOp(me, { ...op, token, held: { tab, until: Date.now() + forMs + SAVE_MS } } as LiveOp)) {
    here.delete(token);
    return null;
  }
  return {
    done: () => {
      here.delete(token);
      change(me, token, () => null);
    },
    letGo: () => {
      here.delete(token);
      change(me, token, free);
    },
  };
}

/** One to-do of a gig changed or taken out, as the offline queue has it. */
export const todoOp = (eventId: string, id: string, tasks: QueuedTasks): ToHold => ({
  kind: 'tap', key: `todo:${eventId}:${id}`, type: 'update_event', payload: { eventId, updates: {}, extrasOnly: true, extras: { tasks } },
});

/** `hold` around a save: gone once it has an answer, whatever it is. */
export async function holding<T>(op: ToHold, save: () => Promise<T>): Promise<T> {
  const held = hold(op);
  try {
    return await save();
  } finally {
    held?.done();
  }
}

/** What is kept for this account of a kind, held or not. */
export const kept = <K extends HeldOp['kind']>(kind: K, userId = deviceAccount()): Extract<HeldOp, { kind: K }>[] =>
  readLiveOutbox(userId).filter((o): o is Extract<HeldOp, { kind: K }> => o.kind === kind);

/** Taken back: never sent from here. */
export function dropHeld(kind: HeldOp['kind'], key: string): void {
  const me = deviceAccount();
  const ops = readLiveOutbox(me);
  const left = ops.filter((o) => o.kind !== kind || (o as HeldOp).key !== key);
  if (me && left.length < ops.length) writeLiveOutbox(me, left);
}

/** Those whose page has gone are free to go. Answers in how long to look again; null: none is left held by another page. */
export async function freeHeld(userId: string): Promise<number | null> {
  const elsewhere = (o: LiveOp) => !!o.held && !here.has(tokenOf(o) ?? '');
  if (!readLiveOutbox(userId).some(elsewhere)) return null;
  let open: Set<string> | null = null;
  try {
    const now = await locks()?.query();
    if (now) open = new Set([...(now.held ?? []), ...(now.pending ?? [])].map((l) => l.name ?? ''));
  } catch {
    /* no answer: by the time */
  }
  const now = Date.now();
  const over = (o: LiveOp) => elsewhere(o) && (o.held!.until <= now || (!!open && !open.has(LOCK + o.held!.tab)));
  const ops = readLiveOutbox(userId);
  if (ops.some(over)) writeLiveOutbox(userId, ops.map((o) => (over(o) ? free(o) : o)));
  const left = ops.filter((o) => elsewhere(o) && !over(o)).map((o) => o.held!.until - now);
  return left.length ? Math.max(0, Math.min(...left)) + 50 : null;
}

/** Tests: this page is gone, another one opens (the outbox stays). */
export function __openAgain(): void {
  tab = Math.random().toString(36).slice(2);
  here.clear();
  locked = false;
}
