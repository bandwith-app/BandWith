import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, ChevronRight, Loader2 } from '@/app/components/icons';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { BwSheet } from '@/app/components/bw/Screen';
import { BarGuard } from '@/app/components/moderation/BarGuard';
import { useBlockActions } from '@/app/components/moderation/ModerationHost';
import { CARD, IconTile, PRESSABLE, ROW, RowText } from '@/app/components/settings/rows';
import { cn } from '@/app/components/ui/utils';
import { useCloseOnNavigate } from '@/app/nav/useNav';
import { getBlockedPeople, type BlockedPerson } from '@/lib/blockedPeople';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { useT } from '@/lib/i18n';

/** Settings › Privacy & account › Blocked people: who I blocked, each with Unblock. */
export const BlockedPeople: React.FC<{ userId?: string | null }> = ({ userId }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  useCloseOnNavigate(open, () => setOpen(false));
  const [people, setPeople] = useState<BlockedPerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const asked = useRef(0);
  const { unblock } = useBlockActions(userId);

  const load = useCallback(async () => {
    const mine = ++asked.current;
    setFailed(false);
    try {
      const list = await getBlockedPeople();
      if (mine === asked.current) setPeople(list);
    } catch {
      if (mine === asked.current) setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (!open) return;
    setError('');
    void load();
  }, [open, load]);

  const undo = async (p: BlockedPerson) => {
    if (busy) return;
    setBusy(p.id);
    setError('');
    const problem = await unblock({ id: p.id, name: p.name ?? t('Member') });
    setBusy(null);
    if (problem) setError(problem);
    else setPeople((list) => list?.filter((x) => x.id !== p.id) ?? null);
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={cn(CARD, ROW, PRESSABLE)}>
        <IconTile>
          <Ban />
        </IconTile>
        <RowText title={t('Blocked people')} hint={t('Their chat messages don’t reach you')} />
        <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />
      </button>
      <BarGuard open={open} onClose={() => setOpen(false)} zIndex={88} />
      <BwSheet open={open} onClose={() => setOpen(false)} title={t('Blocked people')} tone="light">
        <div className="flex flex-col gap-3">
          {failed && !people ? (
            <ActionError message={t('Couldn’t load the list.')} onRetry={() => void load()} />
          ) : !people ? (
            <span role="status" className="flex justify-center py-6">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden />
              <span className="sr-only">{t('Loading…')}</span>
            </span>
          ) : people.length === 0 ? (
            <p className="bw-body-md text-muted-foreground">
              {t('You haven’t blocked anyone. You can block a person from their card in the band, or when you report a message.')}
            </p>
          ) : (
            <ul className="flex flex-col gap-2" aria-label={t('Blocked people')}>
              {people.map((p) => {
                const name = p.name ?? t('Member');
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 min-h-14 px-4 py-2 rounded-[20px] bg-card text-card-foreground">
                    <span className={cn('flex-1 min-w-[8rem]', PERSON_NAME)}>{name}</span>
                    <button
                      type="button"
                      onClick={() => void undo(p)}
                      disabled={!!busy}
                      aria-busy={busy === p.id}
                      aria-label={t('Unblock {name}', { name })}
                      className="min-h-11 px-4 rounded-full border border-border bw-label-sm disabled:opacity-60"
                    >
                      {t('Unblock')}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {error && <ActionError message={error} />}
        </div>
      </BwSheet>
    </>
  );
};
