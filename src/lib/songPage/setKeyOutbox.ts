import { deviceAccount, onDeviceAccountChange } from '../deviceAccount';
import { readLiveOutbox, type LiveOp } from '../liveOutbox';

/**
 * The key of a song in one setlist (330) while it is on its way: kept on this device first (liveOutbox.ts),
 * so an app closed right after Done still sends it, and shown wherever the setlist is read meanwhile.
 */
export type SetKeyOp = Extract<LiveOp, { kind: 'setKey' }>;
/** The server answered about a row's key: this is the key it has now (`detail`: rowId, key). */
export const SET_KEY_EVENT = 'bw:set-key';

/** Answered since the app opened: a list asked for before the answer may still bring the old key. */
let settled = new Map<string, { key: string | null; at: number }>();
onDeviceAccountChange(() => {
  settled = new Map();
});

export const waitingKeys = (): SetKeyOp[] => readLiveOutbox(deviceAccount()).filter((o): o is SetKeyOp => o.kind === 'setKey');

/** Setlist rows with the keys changed here in them. `asked`: when these rows were asked for (ms). */
export function withMyKeys<T extends { id?: string }>(rows: T[], asked = Infinity): T[] {
  const waiting = new Map(waitingKeys().map((o) => [o.rowId, o.key]));
  if (!waiting.size && !settled.size) return rows;
  return rows.map((r) => {
    if (!r.id) return r;
    const s = settled.get(r.id);
    const key = waiting.has(r.id) ? waiting.get(r.id)! : s && s.at >= asked ? s.key : undefined;
    return key === undefined || key === ((r as { key?: string | null }).key ?? null) ? r : { ...r, key };
  });
}

/** The row's key on the server now; the screens are told, unless it was changed here again meanwhile. */
export function keySettled(op: SetKeyOp, key: string | null): void {
  settled.set(op.rowId, { key, at: Date.now() });
  if (waitingKeys().some((o) => o.rowId === op.rowId && !o.sent)) return;
  window.dispatchEvent(new CustomEvent(SET_KEY_EVENT, { detail: { rowId: op.rowId, key } }));
}
