import React, { useEffect, useState } from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useWaitingChanges } from '@/app/hooks/useLiveOutbox';
import { lockGate, useLiveLocked } from '@/lib/liveLock';
import { useOnline } from '@/app/components/event/useLivePack';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import {
  flushLiveOutbox,
  LIVE_REFUSED_EVENT,
  queueLiveOp,
  readRefusedLiveOps,
  refusedId,
  isRefusedKey,
  removeRefusedLiveOp,
  restoreRefusedLiveOp,
  type LiveOp,
  type RefusedLiveOp,
} from '@/lib/liveOutbox';
import { applyMyOrder, keyAgain, liveOutboxApi } from '@/lib/services/liveOutboxApi';
import { actionAgain, actionLeave, actionWhy, keyCanGo, keyWhy, refusedText, sendAgainByHand } from '@/app/components/settings/RefusedLiveChanges';
import { sendMineAgain } from '@/lib/offline/mineAgain';
import { ClashVersions } from '@/app/components/event/edit/ChangedMeanwhileSheet';
import { userMessage } from '@/lib/userError';
import { queueRefusedAgain } from '@/lib/offline/repertoireQueue';
import { syncAll } from '@/lib/offline/syncAll';

/** Opens the "not saved" sheet from elsewhere (317: a "Not saved" row in Repertoire). */
export const OPEN_NOT_SAVED_EVENT = 'bw:open-not-saved';

/**
 * Changes the server refused, kept on this phone: the same list as Settings ›
 * Offline & live (liveOutbox.ts, readRefusedLiveOps), so removing one here
 * removes it there too.
 */
function useLiveRefused(userId?: string | null): RefusedLiveOp[] {
  const [items, setItems] = useState(() => readRefusedLiveOps(userId));
  useEffect(() => {
    const update = () => setItems(readRefusedLiveOps(userId));
    update();
    // Another tab changed the list (it removed one, or one more was refused).
    const fromOtherTab = (e: StorageEvent) => {
      if (!userId || isRefusedKey(e.key, userId)) update();
    };
    window.addEventListener(LIVE_REFUSED_EVENT, update);
    window.addEventListener('storage', fromOtherTab);
    return () => {
      window.removeEventListener(LIVE_REFUSED_EVENT, update);
      window.removeEventListener('storage', fromOtherTab);
    };
  }, [userId]);
  return items;
}

// A 36 px pill that takes a 44 px tap (as the sheet's Close does). 6 px each
// way, not 4: the hit area starts inside the border, and an outlined pill
// measured 41 px on the Duo.
const TAP_44 = "relative after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']";

/** The change as it was queued, without what the refused list added to it. */
function asLiveOp(item: RefusedLiveOp): LiveOp | null {
  if (item.kind !== 'note' && item.kind !== 'noteDelete' && item.kind !== 'marks' && item.kind !== 'suggestion' && item.kind !== 'order' && item.kind !== 'setKey') return null;
  if (item.kind === 'setKey') return keyCanGo(item) ? keyAgain(item) : null;
  const { rid: _rid, why: _why, reason: _reason, ...op } = item as RefusedLiveOp & { kind: LiveOp['kind'] };
  return op as LiveOp;
}

/**
 * "3 changes waiting for signal" (plan §3.5): notes, suggestions and the
 * leader's order made with no signal, kept on this phone until they are
 * sent. With full signal and the server busy for a moment: "waiting to
 * send". A change the server refused is not lost: "1 change wasn't saved"
 * opens it, to copy its words and remove it (the list of Settings › Offline
 * & live, through the same calls). Nothing when
 * nothing waits. `stage`: white on the dark Stage header.
 */
export const WaitingChangesTag: React.FC<{ userId?: string | null; stage?: boolean; className?: string }> = ({
  userId,
  stage,
  className,
}) => {
  const t = useT();
  const n = useWaitingChanges(userId);
  const online = useOnline();
  const refused = useLiveRefused(userId);
  const [open, setOpen] = useState(false);
  // It can show notes and fees, and changes what the band has: locked in Live it asks first, and an open one goes.
  const locked = useLiveLocked();
  useEffect(() => {
    if (locked) setOpen(false);
  }, [locked]);
  const ask = () => {
    const show = () => setOpen(true);
    if (!lockGate(show)) show();
  };
  // Case 256: each button says what it did. `undo`: the last one removed, to put back.
  const [said, setSaid] = useState<{ rid: string; text: string } | null>(null);
  const [undo, setUndo] = useState<{ item: RefusedLiveOp; index: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!refused.length && !undo) setOpen(false);
  }, [refused.length, undo]);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(timer);
  }, [undo]);
  useEffect(() => {
    const show = () => {
      const up = () => setOpen(true);
      if (!lockGate(up)) up();
    };
    window.addEventListener(OPEN_NOT_SAVED_EVENT, show);
    return () => window.removeEventListener(OPEN_NOT_SAVED_EVENT, show);
  }, []);
  if (n <= 0 && !refused.length && !(open && undo)) return null;

  const copy = (rid: string, words: string) => {
    const done = (ok: boolean) => setSaid({ rid, text: ok ? t('Copied') : t('Couldn’t copy. Select the words and copy them.') });
    if (!navigator.clipboard?.writeText) return done(false);
    navigator.clipboard.writeText(words).then(
      () => done(true),
      () => done(false),
    );
  };
  const remove = (item: RefusedLiveOp) => {
    if (!userId) return;
    const index = refused.findIndex((o) => refusedId(o) === refusedId(item));
    removeRefusedLiveOp(userId, refusedId(item));
    setSaid(null);
    setUndo({ item, index: Math.max(0, index) });
  };
  const putBack = () => {
    if (!userId || !undo) return;
    restoreRefusedLiveOp(userId, undo.item, undo.index);
    setUndo(null);
  };
  // Sent again: out of this list; refused again, it comes back with why.
  const tryAgain = async (item: RefusedLiveOp, over = false) => {
    const op = asLiveOp(item);
    if (!userId || (!op && item.kind !== 'repertoire')) return;
    const rid = refusedId(item);
    setUndo(null);
    if (item.kind === 'repertoire') {
      // 317: back in the offline queue as it was (same ids: still one song, one setlist), sent now.
      setBusy(rid);
      try {
        // Queued first; only then out of this list. Once queued it goes with the next pass anyway.
        await queueRefusedAgain(item.mutation, userId, over);
      } catch (error) {
        setSaid({ rid, text: userMessage(error, t('Couldn’t send it. Try again.')) });
        setBusy(null);
        return;
      }
      removeRefusedLiveOp(userId, rid);
      await syncAll().catch(() => undefined);
      setBusy(null);
      return;
    }
    if (!op) return;
    // Queued first: only once it is kept there does it leave this list (never in neither).
    if (!queueLiveOp(userId, op)) {
      setSaid({ rid, text: t('Couldn’t save. Try again.') });
      return;
    }
    setBusy(rid);
    removeRefusedLiveOp(userId, rid);
    await flushLiveOutbox(userId, liveOutboxApi, { force: true });
    setBusy(null);
  };
  // A field of a gig changed on both sides (second audit E1): mine again, now over theirs.
  const keepMine = async (item: RefusedLiveOp) => {
    if (!userId) return;
    const rid = refusedId(item);
    setBusy(rid);
    setUndo(null);
    try {
      await (item.kind === 'action' || item.kind === 'delete' ? sendAgainByHand : sendMineAgain)(userId, item);
    } catch (error) {
      setSaid({ rid, text: userMessage(error, t('Couldn’t send it. Try again.')) });
    }
    setBusy(null);
  };
  // Case 244: my order over theirs (their new songs kept, after mine).
  const applyMine = async (item: RefusedLiveOp) => {
    const op = asLiveOp(item);
    if (!userId || !op || op.kind !== 'order') return;
    const rid = refusedId(item);
    setBusy(rid);
    setUndo(null);
    // It leaves this list only once the new order is queued (applyMyOrder says so).
    const { error } = await applyMyOrder(userId, op, () => removeRefusedLiveOp(userId, rid));
    setBusy(null);
    if (error) {
      setSaid({ rid, text: userMessage(error, t('Couldn’t save your order. Try again.')) });
    }
  };

  const pill = cn(
    'self-start inline-flex items-center gap-1.5 min-h-6 max-w-full px-2.5 rounded-full border bw-label-xs whitespace-nowrap overflow-hidden text-ellipsis',
    stage ? 'border-white/40 text-white/80' : 'border-foreground/30 text-muted-foreground',
  );
  const waiting = online
    ? n === 1
      ? t('1 change waiting to send')
      : t('{n} changes waiting to send', { n })
    : n === 1
      ? t('1 change waiting for signal')
      : t('{n} changes waiting for signal', { n });

  return (
    <>
      {n > 0 && (
        <span
          role="status"
          title={online ? t('Saved on this device, sent as soon as the server answers.') : t('Saved on this device, sent when you’re back online.')}
          className={cn(pill, className)}
        >
          <span aria-hidden className={cn('w-1.5 h-1.5 rounded-full shrink-0', stage ? 'bg-white/60' : 'bg-foreground/50')} />
          <span className="truncate">{waiting}</span>
        </span>
      )}
      {refused.length > 0 && (
        <button
          type="button"
          onClick={ask}
          className={cn(pill, 'relative border-destructive/70 after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-[\'\']', stage ? 'text-white' : 'text-foreground', n > 0 ? '' : className)}
        >
          <span aria-hidden className="w-1.5 h-1.5 rounded-full shrink-0 bg-destructive" />
          <span className="truncate">
            {refused.length === 1 ? t('1 change wasn’t saved') : t('{n} changes weren’t saved', { n: refused.length })}
          </span>
        </button>
      )}
      <BwSheet open={open && !locked} onClose={() => setOpen(false)} overline={t('Offline & sync')} title={t('Not saved')} closeLabel={t('Close')} zIndex={200}>
        <div className="flex flex-col gap-4">
          {refused.length > 0 && (
            <p className="bw-body-sm text-sheet-foreground/80">{t('These changes couldn’t be saved. Copy what you need, then remove them.')}</p>
          )}
          {refused.map((item) => {
            // The words to copy (none for a new order or a deleted note: the label says it).
            const words =
              item.kind === 'note' || item.kind === 'marks' || item.kind === 'suggestion' || item.kind === 'gigSetlist' || item.kind === 'eventChange' || item.kind === 'repertoire' || item.kind === 'action' || item.kind === 'setKey' || item.kind === 'delete' || item.kind === 'date' || item.kind === 'night'
                ? refusedText(item, t)
                : '';
            const what =
              item.kind === 'note'
                ? t('Your note')
                : item.kind === 'suggestion'
                  ? t('Suggestion to the band')
                  : item.kind === 'order'
                    ? t('New song order')
                    : item.kind === 'noteDelete'
                      ? t('Deleting one of my notes')
                      : item.kind === 'marks'
                      ? (item.band ? t('The band’s pencil on a song') : t('Your pencil on a song'))
                      : item.kind === 'eventChange' || item.kind === 'action'
                        ? t('Gig or rehearsal change')
                        : item.kind === 'repertoire'
                          ? item.what === 'song'
                            ? t('New song')
                            : item.what === 'newSetlist'
                              ? t('New setlist')
                              : item.what === 'songEdit'
                                ? t('Song changes')
                                : t('Setlist changes')
                          : null;
            const rid = refusedId(item);
            const changed = item.kind === 'order' && item.reason === 'changed';
            // A setlist someone else changed meanwhile (317): sending it again would meet the same.
            const theirs = item.kind === 'repertoire' && item.what !== 'songEdit' && item.reason === 'changed';
            // A song's field a bandmate changed too (Dec 23): mine can go over it.
            const songClash = item.kind === 'repertoire' && item.what === 'songEdit' && item.reason === 'changed';
            // A gig's fees someone else changed meanwhile (282).
            const clash = item.kind === 'eventChange' ? item.clash : undefined;
            const feesChanged = item.kind === 'eventChange' && item.reason === 'changed' && !clash;
            // Cancelled by another admin while it was being edited.
            const eventCancelled = item.kind === 'eventChange' && item.reason === 'cancelled';
            const canRetry = !!asLiveOp(item) || (item.kind === 'repertoire' && !theirs);
            return (
              <div key={rid} data-refused={rid} className="flex flex-col gap-2 rounded-[16px] border border-sheet-foreground/20 p-4">
                {what && <span className="bw-label-xs text-sheet-foreground/70">{what}</span>}
                {clash && item.kind === 'eventChange' ? (
                  <>
                    <p className="bw-body [overflow-wrap:anywhere]">{item.title}</p>
                    <ClashVersions clash={clash} />
                  </>
                ) : words && <p className="bw-body [overflow-wrap:anywhere] whitespace-pre-wrap select-text">{words}</p>}
                {actionWhy(item, t) ?? keyWhy(item, t) ? (
                  <span className="bw-body-sm text-sheet-foreground/80">{actionWhy(item, t) ?? keyWhy(item, t)}</span>
                ) : changed ? (
                  <span className="bw-body-sm text-sheet-foreground/80">{t('Your new song order wasn’t saved. Someone changed the setlist.')}</span>
                ) : theirs ? (
                  <span className="bw-body-sm text-sheet-foreground/80">{t('Someone changed this setlist meanwhile, so yours wasn’t saved.')}</span>
                ) : clash || songClash ? (
                  <span className="bw-body-sm text-sheet-foreground/80">{t('This was changed elsewhere too, so yours wasn’t saved. Pick the one to keep.')}</span>
                ) : feesChanged ? (
                  <span className="bw-body-sm text-sheet-foreground/80">{t('Someone else changed the fees of this gig meanwhile, so yours weren’t saved.')}</span>
                ) : eventCancelled ? (
                  <span className="bw-body-sm text-sheet-foreground/80">{t('This event was canceled meanwhile, so your changes weren’t saved.')}</span>
                ) : (
                  item.why && (
                    <span className="bw-body-sm text-sheet-foreground/70">
                      {item.why === 'stuck' ? t('The server didn’t answer for too long.') : t('The server didn’t accept it.')}
                    </span>
                  )
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {clash || songClash ? (
                    <>
                      <PillButton size="sm" fullWidth={false} className={TAP_44} loading={busy === rid} onClick={() => void (songClash ? tryAgain(item, true) : keepMine(item))}>
                        {t('Use mine')}
                      </PillButton>
                      <PillButton variant="ghost" size="sm" fullWidth={false} className={TAP_44} disabled={busy === rid} onClick={() => remove(item)}>
                        {t('Keep theirs')}
                      </PillButton>
                    </>
                  ) : changed ? (
                    <>
                      <PillButton size="sm" fullWidth={false} className={TAP_44} loading={busy === rid} onClick={() => void applyMine(item)}>
                        {t('Use my order')}
                      </PillButton>
                      <PillButton variant="ghost" size="sm" fullWidth={false} className={TAP_44} disabled={busy === rid} onClick={() => remove(item)}>
                        {t('Keep theirs')}
                      </PillButton>
                    </>
                  ) : (
                    <>
                      {words && (
                        <PillButton variant="outline" size="sm" fullWidth={false} className={TAP_44} onClick={() => copy(rid, words)}>
                          {t('Copy')}
                        </PillButton>
                      )}
                      {actionAgain(item, t) && (
                        <PillButton variant="outline" size="sm" fullWidth={false} className={TAP_44} loading={busy === rid} onClick={() => void keepMine(item)}>
                          {actionAgain(item, t)}
                        </PillButton>
                      )}
                      {canRetry && (
                        <PillButton variant="outline" size="sm" fullWidth={false} className={TAP_44} loading={busy === rid} onClick={() => void tryAgain(item)}>
                          {item.kind === 'setKey' && item.reason ? t('Use mine') : t('Try again')}
                        </PillButton>
                      )}
                      <PillButton variant="ghost" size="sm" fullWidth={false} className={TAP_44} disabled={busy === rid} onClick={() => remove(item)}>
                        {actionLeave(item, t)}
                      </PillButton>
                    </>
                  )}
                </div>
                {said?.rid === rid && (
                  <span role="status" className="bw-body-sm text-sheet-foreground/80">
                    {said.text}
                  </span>
                )}
              </div>
            );
          })}
          {undo && (
            <div role="status" className="flex items-center gap-3 rounded-[16px] bg-sheet-foreground/10 px-4 py-2">
              <span className="flex-1 bw-label-md">{t('Removed')}</span>
              <PillButton variant="ghost" size="sm" fullWidth={false} className={TAP_44} onClick={putBack}>
                {t('Undo')}
              </PillButton>
            </div>
          )}
        </div>
      </BwSheet>
    </>
  );
};
