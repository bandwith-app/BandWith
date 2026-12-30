/**
 * Sub gigs on two columns: the requests as rows, grouped by how they stand, and beside them the one picked, with
 * everything its card says and does. The first is the one waiting for an answer.
 */
import React, { useEffect, useState } from 'react';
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
import { useDeputyMemory, withGone, type DeputyMemory } from './deputyMemory';

export const DeputyGigsBeside: React.FC<{
  /** What the screen says over the list: a claim just made, what was not sent, the copy kept. */
  notices: React.ReactNode;
  data: MyDeputyGigs | null;
  error: boolean;
  onRetry: () => void;
  onChanged: (gig: DeputyGig) => void;
  onBack: () => void;
  /** The request picked and what is held, when they outlive this layout. */
  pick?: [string | null, (id: string | null) => void];
  memory?: DeputyMemory;
}> = ({ notices, data, error, onRetry, onChanged, onBack, pick, memory: given }) => {
  const t = useT();
  const ownPick = useState<string | null>(null);
  const [picked, setPicked] = pick ?? ownPick;
  const ownMemory = useDeputyMemory();
  const memory = given ?? ownMemory;
  const polls = useOpenPolls(data?.gigs ?? null);
  // The one beside the list stays there, also once the band took it back.
  const gigs = data ? withGone(data.gigs, memory, [memory.beside, picked]) : [];
  const groups = groupDeputyGigs(gigs, polls?.first);
  const { waiting, booked, other, closed } = groups;
  const rows = [...waiting, ...booked, ...other, ...closed];
  const ids = rows.map((g) => g.id);
  // Not chosen before the polls are read (a moment at most): they say which one, with nothing asked for otherwise.
  const first = polls ? leadDeputyGig(gigs, polls.first) ?? rows[0] : undefined;

  const inFront = useHubInFront();
  const pickBeside = usePickBeside();
  const resting = useRestingId({ on: true, open: picked, ids, first: first?.id, scope: 'deputy' });
  useRestingTouch(!!resting, () => setPicked(resting));
  useLeftOpen('deputy', 'picked', picked, setPicked, { ready: !!data, inList: true });
  const shown = rows.find((g) => g.id === (resting ?? picked));
  const current = inFront ? undefined : shown;
  if (shown) {
    memory.beside = shown.id;
    memory.seen.set(shown.id, data?.gigs.find((g) => g.id === shown.id) ?? memory.seen.get(shown.id) ?? shown);
  }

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
  const none = t('No requests right now. When a band asks you to play, it shows up here and you get a notification.');
  /** No request to open beside the list: the right column says what the list says (bw/StartPage.tsx). */
  const start = !data
    ? error
      ? { failed: { message: t('Couldn’t load your sub gigs'), onRetry } }
      : undefined
    : rows.length === 0
      ? { empty: true, line: none }
      : undefined;
  return (
    <>
      <HubLayout
        hub="deputy"
        title={t('Sub gigs')}
        onBack={onBack}
        actions={<AcademyHelpButton article="deputy-gigs" />}
        context={bands.length > 0 ? t('Bands that call you as a sub: {bands}', { bands: bands.join(', ') }) : undefined}
        detailOpen={!!current}
        waiting={(!data && !error) || (rows.length > 0 && !polls)}
        start={start}
      >
        <div className="flex flex-col gap-6 empty:hidden">{notices}</div>
        {!data ? (
          error ? <LoadFailed message={t('Couldn’t load your sub gigs')} onRetry={onRetry} /> : <SkeletonRows lead="date" />
        ) : rows.length > 0 && !polls ? (
          <SkeletonRows lead="date" />
        ) : rows.length === 0 ? (
          // The place stays for the tour also while the right side says it.
          <div data-tour="deputy-requests" className="min-h-11"><EmptyState>{none}</EmptyState></div>
        ) : (
          <DeputyGigRows groups={groups} polls={polls} lit={current?.id} onPick={(id) => (id === current?.id ? setPicked(id) : pickBeside(() => setPicked(id)))} />
        )}
      </HubLayout>
      {current && <DeputyGigPage key={current.id} gig={current} onChanged={onChanged} mine={subClashes(gigs)} drafts={memory.drafts} />}
    </>
  );
};
