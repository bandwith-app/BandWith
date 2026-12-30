import { nightGivenText } from '@/lib/oneNight';
import React, { useEffect, useRef, useState } from 'react';
import { eventChangeText } from '@/lib/offline/droppedEventChange';
import { unitText } from '@/lib/eventRowWords';
import { sendMineAgain } from '@/lib/offline/mineAgain';
import { sendActionAgain } from '@/lib/offline/keptActions';
import { queueRefusedAgain } from '@/lib/offline/repertoireQueue';
import { requestSync } from '@/lib/offline/syncNow';
import { sendAgain } from '@/lib/songPage/myMarks';
import type { SetKeyOp } from '@/lib/songPage/setKeyOutbox';
import { sendDeleteAgain, sendKeyAgain } from '@/lib/services/liveOutboxApi';
import { drawnKey } from '@/app/components/songs/reading/SetKey';
import { named } from '@/lib/deleteImpact';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import {
  LIVE_REFUSED_EVENT, readRefusedLiveOps, REFUSED_LIMIT, refusedId, isRefusedKey, removeRefusedLiveOp, restoreRefusedLiveOp,
  type LiveOp, type RefusedAction, type RefusedLiveOp,
} from '@/lib/liveOutbox';
import { getSongTitles } from '@/lib/services/songs';
import { asSongChart } from '@/lib/ireal';
import { chartSectionChords } from '@/lib/songFormat';

type T = ReturnType<typeof useT>;

/** A chord chart as text: title and key, then each section's bars ("A | Cmaj7 | Am7 D7 |"). */
function chartText(raw: unknown): string | null {
  const chart = asSongChart(raw);
  if (!chart) return null;
  const head = [chart.title, chart.key].filter(Boolean).join(' · ');
  const body = chart.sections.map((s) => `${s.label ? `${s.label} ` : ''}| ${chartSectionChords(s).map((bar) => bar.join(' ')).join(' | ')} |`);
  return [head, ...body, chart.link ?? ''].filter(Boolean).join('\n');
}

/** Done with no signal and not taken by the server (keptActionReplay.ts): what it was, for which gig. */
export function actionText(op: RefusedAction, t: T): string {
  const { title } = op;
  switch (op.what) {
    case 'delete':
      return t('Deleting {title}', { title });
    case 'cancel':
      return t('Canceling {title}', { title });
    case 'expense':
      return `${op.words ?? t('Expense')} · ${title}`;
    case 'stage':
      return t('Stage & inputs of {title}', { title });
    case 'version':
      return t('Your version of {title} for {band}', { title, band: op.words ?? '' });
  }
}

/** Why it is asked again: someone changed the same gig meanwhile. */
export function actionWhy(op: RefusedLiveOp, t: T): string | null {
  if ((op.kind !== 'action' && op.kind !== 'delete') || op.reason !== 'changed') return null;
  if (op.kind === 'delete' && op.since?.by) return t('It’s now used in {list}, so it wasn’t deleted. Check it, then decide.', { list: named(op.since.by) });
  if (op.kind === 'delete' && op.since?.inside) return t('Someone changed what’s in it meanwhile, so it wasn’t deleted. Check it, then decide.');
  if (op.kind === 'action' && op.since) {
    const { todos, setlist } = op.since;
    return [todos && t('New to-dos on it: {list}.', { list: named(todos) }), setlist && t('Someone changed its setlist.'), t('So it wasn’t deleted. Check it, then decide.')].filter(Boolean).join(' ');
  }
  if (op.kind === 'delete' || op.what === 'delete') return t('Someone changed it meanwhile, so it wasn’t deleted. Check it, then decide.');
  if (op.what === 'cancel') return t('Someone changed it meanwhile, so it wasn’t canceled. Check it, then decide.');
  if (op.what === 'expense') {
    return op.theirs
      ? t('This was changed elsewhere too, so yours wasn’t saved. Now it’s: {value}', { value: op.theirs.words })
      : t('This was changed elsewhere too, so yours wasn’t saved. Pick the one to keep.');
  }
  if (op.what === 'version') return t('The song was changed meanwhile, so nothing was sent. Open your version to check it again.');
  return t('Someone else changed this stage too. Open the gig’s stage to pick what to keep.');
}

/** The button that sends it again; none for a stage changed on both sides (picked on the gig's page). */
export function actionAgain(op: RefusedLiveOp, t: T): string | null {
  if (op.kind !== 'action' && op.kind !== 'delete') return null;
  if (op.reason !== 'changed') return t('Try again');
  return op.kind === 'delete' || op.what === 'delete' ? t('Delete anyway') : op.what === 'cancel' ? t('Cancel it anyway') : op.what === 'expense' ? t('Use mine') : null;
}

/** Sent again by hand. Throws when it could not be kept to go. */
export async function sendAgainByHand(userId: string, op: RefusedLiveOp): Promise<void> {
  if (op.kind !== 'delete') return sendActionAgain(userId, op);
  if (!(await sendDeleteAgain(userId, op))) throw new Error('not kept');
}

/** The key given, and to which song. */
export const keyText = (op: SetKeyOp, t: T): string => t('Key in this setlist: {key}, {title}', { key: playedIn(op, op.key), title: op.title ?? '' });
const playedIn = (op: SetKeyOp, key: string | null) => drawnKey(key ?? op.own ?? '');
/** A setlist's key not taken: who changed it meanwhile and what it is now, or that it can't be changed. */
export function keyWhy(op: RefusedLiveOp, t: T): string | null {
  if (op.kind !== 'setKey') return null;
  if (op.reason !== 'changed') return t('Could not change the key in this setlist. Try again.');
  return op.theirs === undefined
    ? t('Someone changed this setlist meanwhile, so yours wasn’t saved.')
    : t('This was changed elsewhere too, so yours wasn’t saved. Now it’s: {value}', { value: [op.title, playedIn(op, op.theirs)].filter(Boolean).join(' · ') });
}
/** It can go again; no longer in that setlist, it can't. */
export const keyCanGo = (op: RefusedLiveOp): boolean => op.kind === 'setKey' && (op.reason !== 'changed' || op.theirs !== undefined);

/** What leaves it as it is now. */
export const actionLeave = (op: RefusedLiveOp, t: T): string =>
  (op.kind === 'action' && op.what === 'expense' && op.reason === 'changed') || (op.kind === 'setKey' && op.theirs !== undefined) ? t('Keep theirs') : t('Remove');

/** What the person wrote or did, in words they can copy. `titles`: song id → title, for an order. */
export function refusedText(op: LiveOp | RefusedLiveOp, t: T, titles: Record<string, string> = {}): string {
  switch (op.kind) {
    case 'note':
      return op.body;
    case 'noteDelete':
      return t('Deleting one of my notes');
    case 'marks':
      // What was written with words; a drawing has none to copy.
      return [op.band
        ? (titles[op.songId] ? t('The band’s pencil on “{title}”', { title: titles[op.songId] }) : t('The band’s pencil on a song'))
        : (titles[op.songId] ? t('Your pencil on “{title}”', { title: titles[op.songId] }) : t('Your pencil on a song')), ...Object.values(op.set).flatMap((m) => (m?.k === 'text' && m.t ? [m.t] : []))].join('\n');
    case 'suggestion': {
      const proposed = (op.row.proposed ?? {}) as { note?: unknown; lyrics?: unknown; chord_chart?: unknown };
      const parts = [proposed.note, proposed.lyrics, chartText(proposed.chord_chart), op.row.message].filter(
        (x): x is string => typeof x === 'string' && !!x.trim(),
      );
      return parts.length ? parts.join('\n\n') : t('A suggestion to the band');
    }
    case 'eventChange':
      return eventChangeText(op, t);
    case 'action':
      return actionText(op, t);
    case 'delete':
      return t('Deleting {title}', { title: op.title });
    case 'night':
      return nightGivenText(op.night.answer === 'declined' ? 'no' : 'yes', op.night.night, {});
    case 'date':
    case 'tap':
      return t('Your answer to an invite');
    case 'setKey':
      return [keyText(op, t), op.set].filter(Boolean).join('\n');
    case 'repertoire':
      // A song or setlist made with no signal (317): its own words.
      return op.words;
    case 'gigSetlist': {
      const named = op.songs.map((r) => titles[r.song_id]);
      const head = t('Setlist changes for a gig, not saved: someone else changed it meanwhile.');
      if (!op.songs.length || named.some((x) => !x)) return head;
      return [head, ...named.map((title, i) => `${i + 1}. ${title}`)].join('\n');
    }
    case 'order': {
      const rows = [...op.rows].sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position);
      const named = rows.map((r) => titles[r.song_id]);
      if (!rows.length || named.some((x) => !x)) return t('A new setlist order');
      return [t('A new setlist order'), ...named.map((title, i) => `${i + 1}. ${title}`)].join('\n');
    }
  }
}

/**
 * Changes made on this phone that the server refused for this account (the
 * note was gone, no longer allowed, the setlist changed meanwhile): kept on
 * the phone, never deleted unseen. Each row has what can be done with it.
 * Settings › Offline & live.
 */
export const RefusedLiveChanges: React.FC<{ userId?: string | null }> = ({ userId }) => {
  const t = useT();
  const [ops, setOps] = useState<RefusedLiveOp[]>(() => readRefusedLiveOps(userId));
  const [notSent, setNotSent] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  /** The clipboard refused (none in this browser, or blocked): said, the text stays selectable. */
  const [copyFailed, setCopyFailed] = useState<string | null>(null);
  /** The change just removed, where it was, and whose: Undo puts it back, for that account only. */
  const [removed, setRemoved] = useState<{ uid: string; op: RefusedLiveOp; index: number } | null>(null);
  const uidRef = useRef(userId);
  uidRef.current = userId;
  const [titles, setTitles] = useState<Record<string, string>>({});
  const listRef = useRef<HTMLUListElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<string | null | 'undo'>(null);
  const sending = useRef(false);

  useEffect(() => {
    const sync = () => setOps(readRefusedLiveOps(userId));
    sync();
    // Another account now: nothing of the last one's (an undo, "Copied") carries over.
    setRemoved(null);
    setCopied(null);
    setCopyFailed(null);
    // Another tab changed the list (it removed one, or one more was refused).
    const fromOtherTab = (e: StorageEvent) => {
      if (!userId || isRefusedKey(e.key, userId)) sync();
    };
    window.addEventListener(LIVE_REFUSED_EVENT, sync);
    window.addEventListener('storage', fromOtherTab);
    return () => {
      window.removeEventListener(LIVE_REFUSED_EVENT, sync);
      window.removeEventListener('storage', fromOtherTab);
    };
  }, [userId]);

  // An order names its songs (best effort: without a connection it says "A new setlist order").
  const orderSongs = ops
    .flatMap((op) => (op.kind === 'marks' ? [op.songId] : op.kind === 'order' ? op.rows.map((r) => r.song_id) : op.kind === 'gigSetlist' ? op.songs.map((r) => r.song_id) : []))
    .filter((id) => !titles[id]);
  const orderKey = [...new Set(orderSongs)].sort().join(',');
  useEffect(() => {
    if (!orderKey) return;
    let live = true;
    void getSongTitles(orderKey.split(',')).then((found) => {
      if (live && Object.keys(found).length) setTitles((prev) => ({ ...prev, ...found }));
    });
    return () => {
      live = false;
    };
  }, [orderKey]);

  // After Remove: focus on the next change's Copy, or on Undo when none is left.
  useEffect(() => {
    const next = focusAfter.current;
    if (next === null) return;
    focusAfter.current = null;
    if (next === 'undo') undoRef.current?.focus();
    else listRef.current?.querySelector<HTMLButtonElement>(`[data-rid="${CSS.escape(next)}"]`)?.focus();
  });

  if (!userId || (!ops.length && !removed)) return null;

  const copy = async (rid: string, text: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      setCopyFailed(null);
      setCopied(rid);
    } catch {
      setCopied(null);
      setCopyFailed(rid);
    }
  };
  const remove = (op: RefusedLiveOp, index: number) => {
    const rid = refusedId(op);
    const next = ops[index + 1] ?? ops[index - 1];
    setCopied(null);
    setCopyFailed(null);
    setRemoved({ uid: userId, op, index });
    focusAfter.current = next ? refusedId(next) : 'undo';
    removeRefusedLiveOp(userId, rid);
    setOps((prev) => prev.filter((o) => refusedId(o) !== rid));
  };
  // A field of an event changed on both sides (second audit E1): mine goes again, over theirs.
  const keepMine = async (op: RefusedLiveOp) => {
    // A second tap while it is being queued would send it twice.
    if (sending.current) return;
    sending.current = true;
    setNotSent(null);
    await sendMineAgain(userId, op).catch(() => setNotSent(refusedId(op)));
    sending.current = false;
  };
  const again = async (op: RefusedLiveOp) => {
    if (sending.current || !userId) return;
    sending.current = true;
    setNotSent(null);
    await sendAgainByHand(userId, op).catch(() => setNotSent(refusedId(op)));
    sending.current = false;
  };
  const keyAgain = async (op: RefusedLiveOp) => {
    if (sending.current || !userId) return;
    sending.current = true;
    setNotSent(null);
    if (!(await sendKeyAgain(userId, op).catch(() => false))) setNotSent(refusedId(op));
    sending.current = false;
  };
  // A song's field a bandmate changed too (Dec 23): mine goes again, over theirs.
  const songMine = async (op: RefusedLiveOp) => {
    if (sending.current || op.kind !== 'repertoire' || !userId) return;
    sending.current = true;
    setNotSent(null);
    try {
      await queueRefusedAgain(op.mutation, userId, true);
      removeRefusedLiveOp(userId, refusedId(op));
      requestSync(true);
    } catch {
      setNotSent(refusedId(op));
    }
    sending.current = false;
  };
  const undo = () => {
    // Only into the list of the account that removed it, and only while it is the one shown.
    if (!removed || removed.uid !== userId || uidRef.current !== removed.uid) {
      setRemoved(null);
      return;
    }
    restoreRefusedLiveOp(removed.uid, removed.op, removed.index);
    focusAfter.current = refusedId(removed.op);
    setRemoved(null);
    setOps(readRefusedLiveOps(userId));
  };
  const pill = 'flex items-center min-h-11 px-3 rounded-full bw-label-sm whitespace-nowrap border border-border text-foreground';

  return (
    <section aria-label={t('Changes not saved')} className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-2 min-w-0">
      {/* Static text: read once as a status, not an alert. True of every row: it names no button, each has its own. */}
      {ops.length > 0 && (
        <span className="bw-label-sm" role="status">
          {t('These changes weren’t saved: someone changed the same thing, or they didn’t go through. Choose what to do with each one.')}
        </span>
      )}
      {ops.length >= REFUSED_LIMIT && (
        <span className="bw-body-sm text-destructive">{t('This list is full. Choose what to do with some of them, so new ones can be kept.')}</span>
      )}
      {/* "Copied" is said out loud, not only drawn on the button. */}
      <span className="sr-only" aria-live="polite">
        {copied ? t('Change copied.') : ''}
      </span>
      {removed && (
        <span className="flex flex-wrap items-center gap-2">
          <span className="bw-body-sm text-muted-foreground" aria-live="polite">{t('Change removed.')}</span>
          <button ref={undoRef} type="button" className={pill} onClick={undo}>
            {t('Undo')}
          </button>
        </span>
      )}
      <ul ref={listRef} className="flex flex-col">
        {ops.map((op, i) => {
          const rid = refusedId(op);
          const text = refusedText(op, t, titles);
          const songClash = op.kind === 'repertoire' && op.what === 'songEdit' && op.reason === 'changed';
          const pick = (op.kind === 'eventChange' && !!op.clash) || songClash;
          const leave = pick ? t('Keep theirs') : actionLeave(op, t);
          const short = text.length > 60 ? `${text.slice(0, 59)}…` : text;
          return (
            <li key={rid} className={cn('flex flex-col gap-2 py-2 border-b border-border last:border-b-0 min-w-0')}>
              <span className="bw-body-sm whitespace-pre-wrap break-words select-text">{text}</span>
              {op.kind === 'eventChange' && op.clash && (
                <span className="bw-body-sm text-muted-foreground">{t('This was changed elsewhere too, so yours wasn’t saved. Now it’s: {value}', { value: unitText(op.clash.unit, op.clash.theirs, t) })}</span>
              )}
              {songClash && (
                <span className="bw-body-sm text-muted-foreground">{t('This was changed elsewhere too, so yours wasn’t saved. Pick the one to keep.')}</span>
              )}
              {op.kind === 'eventChange' && op.reason === 'changed' && !op.clash && (
                <span className="bw-body-sm text-muted-foreground">{t('Someone else changed the fees of this gig meanwhile, so yours weren’t saved.')}</span>
              )}
              {op.kind === 'marks' && <span className="bw-body-sm text-muted-foreground">{op.band ? t('Not written for the band: only an admin can. It is still on the song on this device only. Remove takes it off the page.') : t('Still on the song, but only on this device. Remove takes it off the page.')}</span>}
              {(actionWhy(op, t) ?? keyWhy(op, t)) && <span className="bw-body-sm text-muted-foreground">{actionWhy(op, t) ?? keyWhy(op, t)}</span>}
              {op.kind === 'eventChange' && op.reason === 'cancelled' && (
                <span className="bw-body-sm text-muted-foreground">{t('This event was canceled meanwhile, so your changes weren’t saved.')}</span>
              )}
              <span className="flex flex-wrap gap-2">
                <button type="button" data-rid={rid} className={pill} aria-label={t('Copy change: {change}', { change: short })} onClick={() => void copy(rid, text)}>
                  {copied === rid ? t('Copied') : t('Copy')}
                </button>
                {pick && (
                  <button type="button" className={pill} aria-label={`${t('Use mine')}: ${short}`} onClick={() => void (songClash ? songMine(op) : keepMine(op))}>
                    {t('Use mine')}
                  </button>
                )}
                {op.kind === 'marks' && (
                  <button type="button" className={pill} aria-label={`${t('Try again')}: ${short}`} onClick={() => sendAgain(op.songId, !!op.band)}>
                    {t('Try again')}
                  </button>
                )}
                {keyCanGo(op) && (
                  <button type="button" className={pill} aria-label={`${op.reason ? t('Use mine') : t('Try again')}: ${short}`} onClick={() => void keyAgain(op)}>
                    {op.reason ? t('Use mine') : t('Try again')}
                  </button>
                )}
                {actionAgain(op, t) && (
                  <button type="button" className={pill} aria-label={`${actionAgain(op, t)}: ${short}`} onClick={() => void again(op)}>
                    {actionAgain(op, t)}
                  </button>
                )}
                <button type="button" className={pill} aria-label={leave !== t('Remove') ? `${leave}: ${short}` : t('Remove change: {change}', { change: short })} onClick={() => remove(op, i)}>
                  {leave}
                </button>
              </span>
              <span className="bw-body-sm text-destructive" aria-live="polite">
                {notSent === rid ? t('Couldn’t send it. Try again.') : null}
                {copyFailed === rid ? t('Couldn’t copy this change. Select the text and copy it yourself.') : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
