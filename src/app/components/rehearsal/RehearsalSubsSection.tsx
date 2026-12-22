import React, { useCallback, useEffect, useState } from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { SectionTitle } from '@/app/components/event/parts';
import { showAppToast } from '@/lib/appToast';
import { sameAccount } from '@/lib/deviceAccount';
import { isRehearsalOff } from '@/lib/rehearsalRefusal';
import { openRehearsalTell, rehearsalWhen } from '@/lib/rehearsalTell';
import { inviteRehearsalSubs, listGigSubsForRehearsal, listNewDateSubs, readRehearsalGig, type GigSub } from '@/lib/services/rehearsalSubs';
import { listDeputyRequests } from '@/lib/services/deputies';
import { useT } from '@/lib/i18n';

/**
 * On a rehearsal for a gig (admins, until it is over): the gig's booked subs
 * who are not asked yet, each with "Ask", and those who said no to a date
 * that has changed since. Nothing to show when there is neither.
 */
export const RehearsalSubsSection: React.FC<{ eventId: string; bandId: string; date?: string | null; time?: string | null }> = ({
  eventId,
  bandId,
  date,
  time,
}) => {
  const t = useT();
  const [state, setState] = useState<{ gigId: string; missing: GigSub[]; again: Set<string> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    setFailed(false);
    void (async () => {
      const gig = await readRehearsalGig(eventId);
      if (gig.error) throw gig.error;
      if (!gig.data) return live ? setState(null) : undefined;
      const [booked, asked, newDate] = await Promise.all([listGigSubsForRehearsal(gig.data), listDeputyRequests(eventId), listNewDateSubs(eventId)]);
      if (booked.error || asked.error || newDate.error) throw booked.error || asked.error || newDate.error;
      const again = new Set(newDate.data);
      const has = new Set(asked.data.filter((r) => r.status !== 'cancelled').map((r) => r.deputy_id));
      if (live) setState({ gigId: gig.data, missing: booked.data.filter((s) => !has.has(s.deputy_id) || again.has(s.deputy_id)), again });
    })().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [eventId, tick]);

  const ask = async (sub: GigSub, gigId: string) => {
    setAsking(sub.deputy_id);
    const same = sameAccount();
    const { data, error } = await inviteRehearsalSubs(eventId, [sub.deputy_id]);
    // Another account is in: the answer is not theirs to read.
    if (!same()) return;
    setAsking(null);
    if (isRehearsalOff(error)) {
      showAppToast(t('{name} wasn’t asked: the gig or the rehearsal is off, over, or still a draft or a quote.', { name: sub.name }), 'error');
      reload();
      return;
    }
    if (error) {
      showAppToast(t('Couldn’t ask {name}. Try again.', { name: sub.name }), 'error');
      return;
    }
    const byLink = data.filter((i) => i.channel === 'link');
    if (byLink.length > 0) void openRehearsalTell({ what: 'invite', bandId, gigId, whenLabel: rehearsalWhen(date, time), subs: byLink });
    else showAppToast(t('Asked {name}', { name: sub.name }), 'success');
    reload();
  };

  if (!failed && (!state || state.missing.length === 0)) return null;

  return (
    <section className="flex flex-col gap-3" aria-label={t('Subs for this rehearsal')}>
      <SectionTitle title={t('Subs for this rehearsal')} />
      {failed ? (
        <div role="alert" className="flex items-center justify-between gap-3">
          <p className="bw-body-sm text-destructive">{t('Couldn’t load the gig’s subs.')}</p>
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={reload}>
            {t('Try again')}
          </PillButton>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {state!.missing.map((sub) => (
            <li key={sub.deputy_id} className="bg-card rounded-[16px] p-4 flex items-center justify-between gap-3">
              <span className="bw-body-md [overflow-wrap:anywhere]">
                {[sub.name, sub.role].filter(Boolean).join(' · ')}
                {state!.again.has(sub.deputy_id) && <span className="block bw-body-sm text-muted-foreground">{t('Said no to the old date')}</span>}
              </span>
              <PillButton
                size="sm"
                variant="outline"
                fullWidth={false}
                loading={asking === sub.deputy_id}
                disabled={asking !== null}
                aria-label={t('Ask {name}', { name: sub.name })}
                onClick={() => void ask(sub, state!.gigId)}
              >
                {t('Ask')}
              </PillButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
