import React, { useEffect, useRef, useState } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { BwSheet, PillButton } from '@/app/components/bw';
import { announceTrialStarted, confirmStorageLimit, inLiveMode, onOpenPlanScreen, onPlanLimit, type PlanLimitHit } from '@/lib/planLimit';
import { showAppToast } from '@/lib/appToast';
import { invalidatePlan } from '@/lib/usePlan';
import { startTrial, useTrialOffer } from '@/lib/trial';
import { PUBLIC_LIMITS, limitFor, type Entitlements, type LimitKey } from '@/lib/plans';
import { firstOfMonthLabel, mustNotBuy, planName, storageAmounts } from '@/lib/planText';
import { usePaymentOnItsWay } from '@/lib/planArrival';
import { getLocale, useT } from '@/lib/i18n';

interface Shown {
  hit: PlanLimitHit;
  bandId: string | null;
  ent: Entitlements | null;
}

/**
 * The limit prompt (paid plans P3b, §5.2): one sheet for the whole app,
 * opened by `bw:plan-limit` (a server refusal seen by `planAwareFetch`, or
 * the demo). Admins get the limit, what is already there and the way to
 * their plan; members are told to ask their band admin, never prices or
 * buttons to buy. Nothing here blocks reading, and it never opens over
 * Stage / Live mode. No prices and no web link: the plan screen has those
 * rules (and none on iOS).
 *
 * Upgrade nudges (owner 12-13): the same sheet also opens as a heads-up near
 * a limit (`hit.near`, planNudge.ts), and with checkout on an admin's way to
 * the plan reads "Upgrade to Pro" (it opens Settings › Plan, where buying
 * happens under each store's rules). The trial stays for a limit reached.
 */
export const PlanLimitSheet: React.FC<{
  bandId: string | null;
  onOpenPlan: () => void;
  /** The band's admin, named to a member who hits a limit (UX audit 12-15 E-4). */
  admin?: { userId: string; name: string } | null;
  /** Opens a direct chat with that admin. */
  onMessageAdmin?: (userId: string) => void;
}> = ({ bandId, onOpenPlan, admin, onMessageAdmin }) => {
  const t = useT();
  const [shown, setShown] = useState<Shown | null>(null);
  const current = useRef(bandId);
  current.current = bandId;

  // Settings › Plan asked from elsewhere (Analytics' window note).
  const openPlan = useRef(onOpenPlan);
  openPlan.current = onOpenPlan;
  useEffect(() => onOpenPlanScreen(() => openPlan.current()), []);

  useEffect(
    () =>
      onPlanLimit((hit) => {
        if (inLiveMode()) return;
        const band = hit.bandId ?? current.current ?? null;
        // Fresh numbers: the refusal means the cached ones are out of date.
        void invalidatePlan(band).then((ent) => {
          if (hit.unconfirmed && !confirmStorageLimit(ent)) return;
          // The heads-up is an admin's only (planNudge): never to a member.
          if (hit.near && !ent?.isAdmin) return;
          if (inLiveMode()) return;
          setShown({ hit, bandId: band, ent });
        });
      }),
    [],
  );

  const close = () => setShown(null);
  const hit = shown?.hit;
  const ent = shown?.ent ?? null;
  const key = hit?.key;
  // Band creation has no band yet: the person's own wording, always.
  const isAdmin = key === 'bands_as_admin' || !!ent?.isAdmin;
  const limit = hit?.limit ?? (key ? limitFor(ent ? { ...ent, enforced: true } : null, key) : null);
  const used = hit?.used ?? (key ? ent?.usage[key] : undefined) ?? null;

  // The heads-up is for admins only (planNudge); a member never gets one.
  const near = !!hit?.near && isAdmin;
  const title = !key ? '' : near ? nearTitleFor(t, key, limit) : titleFor(t, key);
  const body = !key
    ? ''
    : !isAdmin
      ? admin?.name
        ? t('Your band’s plan has no room for this. {name}, the admin, looks after the plan.', { name: admin.name })
        : t('Your band’s plan has no room for this. Ask your band admin about the plan.')
      : near
        ? nearBodyFor(t, key, used, limit, ent ? planName(ent) : null, new Date())
        : bodyFor(t, key, used, limit, ent ? planName(ent) : null);
  const canOpenPlan = isAdmin && !!shown?.bandId && key !== 'bands_as_admin';
  // Checkout on (`plans_checkout`, admins only): the way to the plan is the upgrade.
  // Just paid, or a subscription of theirs to fix first: the plan's page says it, and nothing here sells another (walk 12-28).
  const { payment } = usePaymentOnItsWay(canOpenPlan ? shown?.bandId ?? null : null);
  const held = !!payment || mustNotBuy(ent);
  const upgrade = canOpenPlan && !!ent?.checkout && !held;
  // P5: the first limit an admin meets can start the Pro trial (164 decides).
  const trialOffer = useTrialOffer(shown?.bandId ?? null, canOpenPlan && !near && !!shown && !held);
  const offer = near ? null : trialOffer;
  const [starting, setStarting] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  useEffect(() => setTrialError(null), [shown]);
  const tryPro = async () => {
    if (!shown?.bandId || starting) return;
    setStarting(true);
    const res = await startTrial(shown.bandId);
    await invalidatePlan(shown.bandId);
    setStarting(false);
    if (res.error) {
      setTrialError(res.error);
      return;
    }
    close();
    // 12-20 #141: Pro is on. The screen that was refused goes on from there
    // (it says so itself); otherwise the app says it.
    if (key && !announceTrialStarted({ bandId: shown.bandId, key })) showAppToast(t('Pro is on'), 'success');
  };

  return (
    <BwSheet
      open={!!shown}
      onClose={close}
      overline={t('Your plan')}
      title={title}
      tone="light"
      zIndex={320}
      portal
      footer={
        <div className="flex flex-col gap-2" data-testid="plan-limit-actions">
          {canOpenPlan && offer && (
            <BottomAction words={t('Try Pro')} about={t('Free for {days} days', { days: offer.days })} spoken={t('Try Pro free for {days} days', { days: offer.days })} onClick={() => void tryPro()} loading={starting} />
          )}
          {canOpenPlan ? (
            <>
              <PillButton
                variant={offer ? 'outline' : undefined}
                onClick={() => {
                  close();
                  onOpenPlan();
                }}
              >
                {upgrade ? t('Upgrade to Pro') : t('See your plan')}
              </PillButton>
              <PillButton variant="outline" onClick={close}>
                {t('Not now')}
              </PillButton>
            </>
          ) : (
            <>
              {!isAdmin && admin && onMessageAdmin && (
                <BottomAction tells words={t('Message', { context: 'verb' })} about={admin.name} spoken={t('Message {name}', { name: admin.name })}
                  onClick={() => {
                    close();
                    onMessageAdmin(admin.userId);
                  }}
                 />
              )}
              <PillButton variant={!isAdmin && admin && onMessageAdmin ? 'outline' : undefined} onClick={close}>
                {t('Close')}
              </PillButton>
            </>
          )}
        </div>
      }
    >
      <div data-testid="plan-limit-sheet" data-key={key} data-near={near ? 'true' : undefined} className="flex flex-col gap-3">
        <p className="bw-body-md text-muted-foreground">{body}</p>
        {trialError && (
          <p role="alert" className="bw-body-sm text-destructive">
            {trialError}
          </p>
        )}
      </div>
    </BwSheet>
  );
};

type T = ReturnType<typeof useT>;

// Whole sentences per key, so every language gets its grammar right.
function titleFor(t: T, key: LimitKey): string {
  switch (key) {
    case 'client_events_month':
      return t('No room for a new client event this month');
    case 'admins':
      return t('No room for another admin');
    case 'storage_mb':
      return t('Your band’s storage is full');
    case 'bands_as_admin':
      return t('No room for another Free band');
    case 'click_track':
      return t('Click tracks come with Pro');
    default:
      return t('Your band’s plan has no room for this');
  }
}

function bodyFor(t: T, key: LimitKey, used: number | null, limit: number | null, plan: string | null): string {
  const n = (v: number | null) => (v === null ? null : String(v));
  switch (key) {
    // A gig counts once, at its first quote or contract to the client (217).
    case 'client_events_month':
      return limit === 1
        ? t('{plan} includes one client event a month, and this month’s is used. A gig counts once, when its first quote or contract reaches the client. Your draft is saved: nothing is lost.', { plan: plan ?? 'Free' })
        : limit !== null
          ? t('{plan} includes {limit} client events a month, and this month’s are used. A gig counts once, when its first quote or contract reaches the client. Your draft is saved: nothing is lost.', { plan: plan ?? 'Free', limit: n(limit)! })
          : t('This month’s client events are used. A gig counts once, when its first quote or contract reaches the client. Your draft is saved: nothing is lost.');
    case 'storage_mb':
      if (used === null || limit === null) return t('Files already there stay; a new upload needs room.');
      return storageAmounts(used, limit).unit === 'GB'
        ? t('Your band uses {used} of {limit} GB. Files already there stay; a new upload needs room.', storageAmounts(used, limit))
        : t('Your band uses {used} of {limit} MB. Files already there stay; a new upload needs room.', { used: n(used)!, limit: n(limit)! });
    case 'click_track':
      return t('The app plays the track on the left and a click on the right, in time with it. On {plan} the track plays in stereo, as it is.', { plan: plan ?? 'Free' });
    // The real number (2 at launch), from the refusal's DETAIL (161).
    case 'bands_as_admin':
      return limit === 1
        ? t('Your account already runs a Free band as admin. To run another, make one of your bands Pro, or let someone else create it and invite you.')
        : limit !== null
          ? t('Your account already runs {limit} Free bands as admin. To run another, make one of your bands Pro, or let someone else create it and invite you.', { limit: n(limit)! })
          : t('Your account already runs its Free bands as admin. To run another, make one of your bands Pro, or let someone else create it and invite you.');
    // Walk 12-28, G13: "room for 1, and 1 are already there" told nobody what Pro would change.
    case 'admins':
      if (limit === 1 && (plan === null || plan === 'Free')) {
        return t('Free includes one admin. Pro has room for {count}. Everything already there stays.', { count: PUBLIC_LIMITS.pro.admins });
      }
      return wordsForMost(t, used, limit);
    default:
      return wordsForMost(t, used, limit);
  }
}

function wordsForMost(t: T, used: number | null, limit: number | null): string {
  return used !== null && limit !== null
    ? t('Your band’s plan has room for {limit}, and {used} are already there. Everything already there stays.', { used: String(used), limit: String(limit) })
    : t('Your band’s plan has no room for this. Everything already there stays.');
}

/** The heads-up near a limit (planNudge): only client events and storage have one. */
function nearTitleFor(t: T, key: LimitKey, limit: number | null): string {
  switch (key) {
    case 'client_events_month':
      return limit === 1 ? t('That was this month’s client event') : t('That was this month’s last client event');
    case 'storage_mb':
      return t('Your band’s storage is almost full');
    default:
      return titleFor(t, key);
  }
}

function nearBodyFor(t: T, key: LimitKey, used: number | null, limit: number | null, plan: string | null, now: Date): string {
  switch (key) {
    case 'client_events_month': {
      const date = firstOfMonthLabel(new Date(now.getFullYear(), now.getMonth() + 1, 1), getLocale());
      return limit === 1 || limit === null
        ? t('{plan} includes one client event a month. The next one opens on {date}. Pro has no monthly limit on client events.', { plan: plan ?? 'Free', date })
        : t('{plan} includes {limit} client events a month, and this month’s are used. The next ones open on {date}. Pro has no monthly limit on client events.', { plan: plan ?? 'Free', limit: String(limit), date });
    }
    case 'storage_mb':
      if (used === null || limit === null) return t('Your band’s storage is almost full. Files already there stay; once it is full, a new upload needs room.');
      return storageAmounts(used, limit).unit === 'GB'
        ? t('Your band uses {used} of {limit} GB. Files already there stay; once it is full, a new upload needs room.', storageAmounts(used, limit))
        : t('Your band uses {used} of {limit} MB. Files already there stay; once it is full, a new upload needs room.', { used: String(used), limit: String(limit) });
    default:
      return bodyFor(t, key, used, limit, plan);
  }
}

export default PlanLimitSheet;
