/**
 * Walk H2, H9 (and deleting a band or an account): what is still open, said in
 * the sheet that asks, before anything goes. Text only, no new kind of panel.
 */
import React from 'react';
import { Loader2 } from '@/app/components/icons';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { dateName, useT } from '@/lib/i18n';
import { useLoad, must } from '@/lib/loadState';
import { bandOpen, standingIn } from '@/lib/openMoney';
import { getFormerBandMoney } from '@/lib/services/formerMoney';
import { listMemberGigsToCome } from '@/lib/services/lineupSpots';

const gigDay = (day: string) => dateName(new Date(`${day.slice(0, 10)}T12:00:00`), { month: 'short', day: 'numeric' });

/** The signed-in member about to leave: what they are owed and the dates they said yes to. */
export function useLeaving(bandId: string | null | undefined, userId: string | null | undefined) {
  return useLoad(
    async () => {
      const [standing, gigs] = await Promise.all([
        standingIn(String(bandId), String(userId)),
        listMemberGigsToCome(String(bandId), String(userId)).then(must),
      ]);
      return { ...standing, gigs: gigs.filter((g) => g.status === 'confirmed') };
    },
    [bandId, userId],
    { enabled: !!bandId && !!userId },
  );
}

export const LeavingFacts: React.FC<{ load: ReturnType<typeof useLeaving>; bandName: string }> = ({ load, bandName }) => {
  const t = useT();
  if (load.status === 'error') return <LoadFailed compact message={t('Couldn’t check what is still open.')} onRetry={load.retry} />;
  if (load.status !== 'ready') {
    return (
      <p role="status" className="flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
        {t('Checking what is still open…')}
      </p>
    );
  }
  const { owed, played, gigs } = load.data;
  return (
    <>
      {owed ? (
        <p className="text-foreground">{t('{band} still owes you {amount}. It stays in My money, for you only.', { band: bandName, amount: owed })}</p>
      ) : played ? (
        <p>{t('What you earned stays in My money, for you only.')}</p>
      ) : null}
      {gigs.length > 0 && (
        <>
          <p>{t('You said yes to these. Leaving takes you off them:')}</p>
          <ul className="flex flex-col gap-2" aria-label={t('Dates you said yes to')}>
            {gigs.map((g) => (
              <li key={g.eventId} className="flex flex-col rounded-[16px] bg-card px-3 py-2.5">
                <span className={cn(LIST_TITLE, 'text-foreground')}>{g.title}</span>
                <span className="bw-body-sm text-muted-foreground">{g.date ? gigDay(g.date) : t('Date to be confirmed')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {/* Not "The band is told.", what a toast says once it was. */}
      <p>{t('The band will be told.')}</p>
    </>
  );
};

/** An admin about to remove somebody: what the band still owes them. */
export const OwedToThemLine: React.FC<{ bandId: string; userId: string; name: string }> = ({ bandId, userId, name }) => {
  const t = useT();
  const load = useLoad(() => standingIn(bandId, userId), [bandId, userId]);
  // Said, without a second "Try again" in a sheet that has its own.
  if (load.status === 'error') return <p>{t('Couldn’t check what you owe {name}.', { name })}</p>;
  if (load.status !== 'ready' || !load.data.owed) return null;
  return <p className="text-foreground">{t('You still owe {name} {amount}. It stays in Money.', { name, amount: load.data.owed })}</p>;
};

/** Deleting a band alone: fees still to pay and dates to come go with it. */
export const BandOpenLines: React.FC<{ bandId: string; userId: string; bandName: string }> = ({ bandId, userId, bandName }) => {
  const t = useT();
  const load = useLoad(() => bandOpen(bandId, userId), [bandId, userId]);
  if (load.status !== 'ready') return null;
  const { unpaid, dates } = load.data;
  return (
    <>
      {unpaid && <p className="bw-body-md text-foreground">{t('{band} still has fees to pay for gigs already played. Deleting it erases that record too.', { band: bandName })}</p>}
      {dates > 0 && (
        <p className="bw-body-md text-foreground">
          {dates === 1 ? t('It has 1 date to come.') : t('It has {count} dates to come.', { count: dates })}
        </p>
      )}
    </>
  );
};

/** Deleting the account: what each band still owes them and the dates they are still down for. */
export const AccountOpenLines: React.FC<{ bands: { id: string; name: string }[]; userId: string }> = ({ bands, userId }) => {
  const t = useT();
  const load = useLoad(
    async () => {
      // Bands already left keep their own record too (353): it goes with the account.
      const former = (await getFormerBandMoney()).bands;
      return Promise.all([...bands, ...former].map(async (b) => {
        const mine = bands.includes(b);
        const [standing, gigs] = await Promise.all([standingIn(b.id, userId), mine ? listMemberGigsToCome(b.id, userId).then(must) : []]);
        return { id: b.id, name: b.name, owed: standing.owed, dates: gigs.filter((g) => g.status === 'confirmed').length };
      }));
    },
    [bands.map((b) => b.id).join(), userId],
  );
  if (load.status !== 'ready') return null;
  return (
    <>
      {load.data.filter((b) => b.owed).map((b) => (
        <p key={b.id} className="bw-body-md text-foreground">
          {t('{band} still owes you {amount}. Deleting your account erases this record.', { band: b.name, amount: b.owed ?? '' })}
        </p>
      ))}
      {load.data.filter((b) => b.dates > 0).map((b) => (
        <p key={`${b.id}-dates`} className="bw-body-md text-foreground">
          {b.dates === 1
            ? t('You said yes to 1 date to come with {band}.', { band: b.name })
            : t('You said yes to {count} dates to come with {band}.', { count: b.dates, band: b.name })}
        </p>
      ))}
    </>
  );
};
