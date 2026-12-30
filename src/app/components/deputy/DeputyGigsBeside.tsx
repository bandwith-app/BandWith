/**
 * Sub gigs on two columns: the requests as rows, grouped by how they stand, and beside them the one picked, with
 * everything its card says and does. The first is the one waiting for an answer.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { HubLayout } from '@/app/components/bw/HubLayout';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';
import { useLeftOpen } from '@/app/nav/leftOpen';
import { useHubInFront, usePickBeside, useRestingId, useRestingTouch } from '@/lib/restingPane';
import { useSpotAsk } from '@/lib/spotlight';
import { subClashes } from '@/lib/subHome';
import { useT } from '@/lib/i18n';
import type { DeputyGig, MyDeputyGigs } from '@/lib/services/deputies';
import { DeputyGigPage, DeputyGigRows, groupDeputyGigs, leadDeputyGig } from './DeputyGigsList';
import { useOpenPolls } from './useOpenPolls';

export const DeputyGigsBeside: React.FC<{
  /** What the screen says over the list: a claim just made, what was not sent, the copy kept. */
  notices: React.ReactNode;
  data: MyDeputyGigs | null;
  error: boolean;
  onRetry: () => void;
  onChanged: (gig: DeputyGig) => void;
  onBack: () => void;
}> = ({ notices, data, error, onRetry, onChanged, onBack }) => {
  const t = useT();
  const polls = useOpenPolls(data?.gigs ?? null);
  const groups = groupDeputyGigs(data?.gigs ?? [], polls);
  const { waiting, booked, other, closed } = groups;
  const rows = [...waiting, ...booked, ...other, ...closed];
  const ids = rows.map((g) => g.id);
  // With nothing asked for in the requests themselves, the polls say which one: not known before they are read.
  const first = leadDeputyGig(data?.gigs ?? [], polls) ?? (polls ? rows[0] : undefined);

  const inFront = useHubInFront();
  const pickBeside = usePickBeside();
  const [picked, setPicked] = useState<string | null>(null);
  const resting = useRestingId({ on: true, open: picked, ids, first: first?.id, scope: 'deputy' });
  useRestingTouch(!!resting, () => setPicked(resting));
  useLeftOpen('deputy', 'picked', picked, setPicked, { ready: !!data, inList: true });
  const shown = rows.find((g) => g.id === (resting ?? picked));
  const current = inFront ? undefined : shown;
  /** Messages typed and not sent, by request: kept while the page changes around them. */
  const drafts = useRef(new Map<string, string>()).current;

  // The request a notification is about opens on its own row, asking first about a message half typed.
  const ask = useSpotAsk('request');
  const asked = ask?.id && ids.includes(ask.id) ? ask : null;
  useEffect(() => {
    const id = asked?.id;
    if (!id) return;
    if (id === current?.id) setPicked(id);
    else pickBeside(() => setPicked(id));
    // Once for each tap on a notification, when its request is in the list.
  }, [asked?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const bands = data?.bands.map((b) => b.band_name) ?? [];
  return (
    <>
      <HubLayout
        hub="deputy"
        title={t('Sub gigs')}
        onBack={onBack}
        actions={<AcademyHelpButton article="deputy-gigs" />}
        context={bands.length > 0 ? t('Bands that call you as a sub: {bands}', { bands: bands.join(', ') }) : undefined}
        detailOpen={!!current}
        waiting={(!data && !error) || (rows.length > 0 && !first)}
      >
        <div className="flex flex-col gap-6 empty:hidden">{notices}</div>
        {!data ? (
          error ? <LoadFailed message={t('Couldn’t load your sub gigs')} onRetry={onRetry} /> : <SkeletonRows lead="date" />
        ) : rows.length === 0 ? (
          <EmptyState>
            <span data-tour="deputy-requests">{t('No requests right now. When a band asks you to play, it shows up here and you get a notification.')}</span>
          </EmptyState>
        ) : (
          <DeputyGigRows groups={groups} polls={polls} lit={current?.id} onPick={(id) => (id === current?.id ? setPicked(id) : pickBeside(() => setPicked(id)))} />
        )}
      </HubLayout>
      {current && <DeputyGigPage key={current.id} gig={current} onChanged={onChanged} mine={subClashes(data?.gigs ?? [])} drafts={drafts} />}
    </>
  );
};
