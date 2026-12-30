import { keepCopy, readCopy } from '@/lib/offline/keptCopy';
import { SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import React from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { ScreenHeader } from '@/app/components/bw/Screen';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { useT } from '@/lib/i18n';
import { useDeputyClaim } from '@/lib/deputyClaim';
import { waitingActions } from '@/lib/offline/keptActions';
import { subscribeToSyncQueue } from '@/lib/offline/syncQueue';
import { listMyDeputyGigs, type DeputyAnswer, type DeputyClaimResult, type DeputyGig, type MyDeputyGigs } from '@/lib/services/deputies';
import { onSpotGone, useSpotRead } from '@/lib/spotlight';
import { DeputyGigsList } from './DeputyGigsList';
import { DeputyGigsBeside } from './DeputyGigsBeside';
import { useDeputyMemory } from './deputyMemory';
import { HubLayout, useHubShell } from '@/app/components/bw/HubLayout';
import { subOver } from '@/lib/subOver';

/** What the claim did, in a sentence (null while nothing to say). */
export function deputyClaimMessage(r: DeputyClaimResult | null, t: (s: string, v?: Record<string, string>) => string) {
  if (!r) return null;
  const band = r.band_name || t('the band');
  switch (r.status) {
    case 'linked':
      return { tone: 'ok' as const, title: t("You're on {band}'s sub list", { band }), body: t('From now on {band} can ask you in the app: you get a notification and answer here.', { band }) };
    case 'already':
      return { tone: 'ok' as const, title: t("You're on {band}'s sub list", { band }), body: t('Your gigs with {band} are below.', { band }) };
    case 'taken':
      return { tone: 'warn' as const, title: t('This link belongs to another account'), body: t('{band} linked it to someone else. Ask them to send you a new request.', { band }) };
    case 'member':
      return { tone: 'warn' as const, title: t("You're already in {band}", { band }), body: t('This is a sub link: send it to the sub instead.') };
    default:
      return { tone: 'warn' as const, title: t("This link doesn't work."), body: t('Ask the band to send you the request again.') };
  }
}

/** An answer given in Sub gigs: whoever else shows the gigs (Home) says it at once. */
const SUB_ANSWERED = 'bw:sub-answered';

/** Loads the deputy's gigs and keeps them fresh (back to the app, a push). */
export function useMyDeputyGigs(enabled = true, /** Home: who plays as a sub for nobody isn't asked about again at every return. */ quiet = false) {
  const [data, setData] = React.useState<MyDeputyGigs | null>(null);
  const [error, setError] = React.useState(false);
  /** The gigs are the copy kept on this device, from then (no signal). */
  const [savedAt, setSavedAt] = React.useState<number | null>(null);
  const fresh = React.useRef(false);
  const nobody = React.useRef(false);
  const load = React.useCallback(async () => {
    const { data: d, error: e, savedAt: at } = await listMyDeputyGigs(() => fresh.current);
    if (e) setError(true);
    else {
      if (!at) fresh.current = true;
      setSavedAt(at ?? null);
      setError(false);
      nobody.current = d.bands.length === 0;
      setData(d);
    }
    return !e && !at;
  }, []);
  React.useEffect(() => {
    if (!enabled) return;
    void load();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !(quiet && nobody.current)) void load();
    };
    const onRefresh = () => void load();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('bw:refresh-deputy-gigs', onRefresh);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('bw:refresh-deputy-gigs', onRefresh);
    };
  }, [enabled, load, quiet]);
  useBackOnline(load, enabled && (savedAt !== null || error));
  React.useEffect(() => {
    const said = (e: Event) => {
      const g = (e as CustomEvent<DeputyGig>).detail;
      setData((d) => (d ? { ...d, gigs: d.gigs.map((x) => (x.id === g.id ? g : x)) } : d));
    };
    window.addEventListener(SUB_ANSWERED, said);
    return () => window.removeEventListener(SUB_ANSWERED, said);
  }, []);
  const update = React.useCallback((g: DeputyGig) => {
    window.dispatchEvent(new CustomEvent(SUB_ANSWERED, { detail: g }));
    // The answer is in the copy too: opened again with no signal, the gig isn't asked about once more.
    void readCopy<MyDeputyGigs>('sub-gigs', null).then((c) => c && keepCopy('sub-gigs', null, { ...c.value, gigs: c.value.gigs.map((x) => (x.id === g.id ? g : x)) }, c.savedAt));
  }, []);
  // Answers still on this device (walk 2-L1): not asked about again, and read anew once they have gone.
  const [waiting, setWaiting] = React.useState<ReadonlyMap<string, DeputyAnswer>>(new Map());
  const before = React.useRef(0);
  React.useEffect(() => {
    if (!enabled) return;
    return subscribeToSyncQueue(() => {
      void waitingActions('sub_answer').then((all) => {
        setWaiting(new Map(all.map((w) => [w.requestId, w.answer])));
        if (all.length < before.current) void load();
        before.current = all.length;
      });
    });
  }, [enabled, load]);
  // Played is past here, before the server says so (subOver.ts).
  const shown = React.useMemo(
    () => data && { ...data, gigs: data.gigs.map((g) => ({ ...g, ...(waiting.has(g.id) && { waiting: waiting.get(g.id) }), closed: g.closed || subOver(g) })) },
    [data, waiting],
  );
  return { data: shown, error, savedAt, reload: load, update };
}

/**
 * "Sub gigs": the requests bands sent this account as a deputy, answered
 * in the app. Inside the app it opens over the screen (`onClose`); for an
 * account with no band of its own it is the home screen (`standalone`).
 */
export const DeputyGigsScreen: React.FC<{
  onClose?: () => void;
  standalone?: boolean;
  /** Standalone: the way to a band of one's own, and out. */
  footer?: React.ReactNode;
  /** An answer given with no signal that the server didn't take. */
  notSent?: string;
}> = ({ onClose, standalone = false, footer, notSent }) => {
  const t = useT();
  const { result, pending, failed, retry, dismiss } = useDeputyClaim();
  const { data, error, savedAt, reload, update } = useMyDeputyGigs(true);

  // The request a notification is about: its card is lit (spot('request')).
  useSpotRead('request', !!data && !error && !savedAt, reload);
  // Gone: one line. Inside the app its toast says it.
  const [gone, setGone] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!standalone) return;
    const off = onSpotGone(setGone);
    const clear = () => setGone(null);
    window.addEventListener('push-navigate', clear);
    return () => {
      off();
      window.removeEventListener('push-navigate', clear);
    };
  }, [standalone]);

  // A claim that just finished: show its gigs.
  const lastClaim = React.useRef(result);
  React.useEffect(() => {
    if (result && result !== lastClaim.current) void reload();
    lastClaim.current = result;
  }, [result, reload]);

  const message = deputyClaimMessage(result, t);
  const bands = data?.bands.map((b) => b.band_name) ?? [];
  const shell = useHubShell();
  // Two columns (tablet on its side, computer, the open Duo): the requests are the list, one stands beside.
  const two = !standalone && (shell === 'rail' || shell === 'book');

  /** The request picked, and what is held for it: kept as the layout changes (turned, a Duo folded). */
  const pick = React.useState<string | null>(null);
  const memory = useDeputyMemory();

  const notices = (
    <>
      {pending && !result && !failed && (
        <p className="bw-body-md text-muted-foreground" role="status">
          {t('Linking your account to the band…')}
        </p>
      )}
      {pending && !result && failed && (
        <p className="bw-body-md text-muted-foreground" role="alert">
          {t('Couldn’t link your account to the band. Check your connection.')}{' '}
          <button type="button" className="underline underline-offset-2 text-foreground min-h-[32px]" onClick={retry}>
            {t('Try again')}
          </button>
        </p>
      )}
      {message && (
        <section
          role="status"
          className={
            message.tone === 'ok'
              ? 'rounded-[24px] bg-card text-card-foreground p-5 flex flex-col gap-2'
              : 'rounded-[24px] bg-surface-inverse text-surface-inverse-foreground p-5 flex flex-col gap-2'
          }
        >
          <p className="bw-h2 [overflow-wrap:anywhere]">{message.title}</p>
          <p className="bw-body-md opacity-90">{message.body}</p>
          <button type="button" className="bw-label-sm underline underline-offset-2 min-h-[32px] self-start" onClick={dismiss}>
            {t('Close')}
          </button>
        </section>
      )}
      {gone && <p role="status" className="bw-body-md text-foreground">{gone}</p>}
      {notSent && <p role="alert" className="bw-body-md text-destructive">{notSent}</p>}
      {!two && bands.length > 0 && (
        <p className="bw-body-md text-muted-foreground">
          {t('Bands that call you as a sub: {bands}', { bands: bands.join(', ') })}
        </p>
      )}
      <SavedCopyLine savedAt={savedAt} />
    </>
  );

  const list = <DeputyGigsList gigs={data?.gigs ?? null} onChanged={update} error={error && !data} onRetry={() => void reload()} pick={pick} memory={memory} />;

  const body = (
    <div className="flex flex-col gap-5 px-4 pt-2 max-w-[960px] w-full mx-auto" style={{ paddingBottom: 'max(calc(var(--safe-bottom) + 40px), var(--bw-hub-end-clear, 0px))' }}>
      {notices}
      {list}
      {footer}
    </div>
  );

  if (standalone) {
    // Duo in Laptop pose: the full-screen form layout (`.bw-fold-form`, as
    // Sign in does) keeps the title on the Display and starts the gig cards
    // on the Deck, so no reply field lies across the fold. It scrolls on its
    // own (not the page): the title stays on the Display while the cards
    // scroll on the Deck, and no scroll is left over for the next screen
    // ("What brings you here?" opened scrolled onto the fold, 12-11).
    return (
      <div
        className="bw-fold-form h-dvh overflow-y-auto overflow-x-hidden bg-background text-foreground flex flex-col"
        data-bw-deputy-standalone=""
      >
        {/* The wrapper takes the Display's height; the title stays at its top. */}
        <div className="bg-background">
          <header className="px-4 flex items-end gap-3" style={{ paddingTop: 'calc(var(--safe-top) + 24px)' }}>
            <div className="flex flex-col gap-1 flex-1 min-w-0">
              <p className="bw-label-sm text-muted-foreground">BandWith</p>
              <h1 className="bw-display-lg">{t('Sub gigs')}</h1>
            </div>
            {/* First-run tour anchor (src/lib/guidedTour.ts). */}
            <span data-tour="deputy-help" className="inline-flex rounded-full">
              <AcademyHelpButton article="deputy-gigs" />
            </span>
          </header>
        </div>
        <div className="pt-4">{body}</div>
      </div>
    );
  }

  if (two) {
    return <DeputyGigsBeside notices={notices} data={data} error={error} onRetry={() => void reload()} onChanged={update} onBack={onClose ?? (() => {})} pick={pick} memory={memory} />;
  }

  // Upright on a tablet: the shared shell, whose page slides over the list.
  if (shell === 'top') {
    return (
      <HubLayout
        hub="deputy"
        title={t('Sub gigs')}
        onBack={onClose ?? (() => {})}
        actions={<AcademyHelpButton article="deputy-gigs" />}
        detailOpen={!!pick[0] && (!!data?.gigs.some((g) => g.id === pick[0]) || memory.seen.has(pick[0]))}
        onCloseDetail={() => pick[1](null)}
      >
        {notices}
        {list}
      </HubLayout>
    );
  }

  return (
    <div
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      role="dialog"
      aria-modal="true"
      aria-label={t('Sub gigs')}
    >
      <ScreenHeader sticky collapseTitle={t('Sub gigs')} onBack={onClose} title={t('Sub gigs')} actions={<AcademyHelpButton article="deputy-gigs" />} className="max-w-[960px] mx-auto w-full" />
      {body}
    </div>
  );
};

/** The standalone screen's way out: a band of one's own, or sign out. */
export const DeputyHomeFooter: React.FC<{ onStartBand: () => void; onSignOut: () => void }> = ({ onStartBand, onSignOut }) => {
  const t = useT();
  return (
    <section data-tour="deputy-own-band" className="rounded-[24px] bg-foreground/[0.05] p-5 flex flex-col gap-3" aria-label={t('Your own band')}>
      <p className="bw-label-md">{t('Playing in a band too?')}</p>
      <p className="bw-body-sm text-muted-foreground">{t('Create your band or join one with an invite: your sub gigs stay here, in the menu.')}</p>
      <div className="flex flex-wrap gap-2">
        <PillButton size="md" variant="dark" fullWidth={false} onClick={onStartBand}>
          {t('Set up your band')}
        </PillButton>
        <PillButton size="md" variant="ghost" fullWidth={false} onClick={onSignOut}>
          {t('Sign out')}
        </PillButton>
      </div>
    </section>
  );
};
