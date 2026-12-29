import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlertTriangle, ArrowUpRight } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useOptionalBand } from '@/lib/BandContext';
import { invalidatePlan, usePlan } from '@/lib/usePlan';
import { startTrial, useTrialOffer } from '@/lib/trial';
import { bandleaderAdvice, bandleaderSteps, bandleaderTakesOver, useBandleaderOffer } from '@/lib/bandleader';
import { BandleaderCard } from './BandleaderCard';
import { OtherSubscriptions } from './OtherSubscriptions';
import { PlansAhead } from './PlansAhead';
import { founderCheckoutNote, founderLines, foundingPromise, useFounderStatus } from '@/lib/founding';
import { checkoutHere, checkoutOpen, checkoutRefusal, offerFailed, openCheckout, otherPaymentFailed, sandboxNoteShown, useCheckoutOffer, useWebPrices, type CheckoutOffer, type PaidPlan, type Period } from '@/lib/checkout';
import { billingDoor, boughtElsewhere, openBilling } from '@/lib/billingDoor';
import { paymentElsewhere, paymentMade, usePaymentOnItsWay } from '@/lib/planArrival';
import { cardRefused, isPaidSource, oneTooMany, type PaidSource } from '@/lib/plans';
import { openStoreManage } from '@/lib/storeManage';
import { buyInStore, priceNeeded, pricesWhole, restoreInStore, storeFor, storeHasNone, storeHere, useStoreHasOne, useStorePrices, type Store, type StoreResult } from '@/lib/storePurchase';
import { restoredOn } from '@/lib/restorePlan';
import { LegalSheet, type LegalDoc } from '@/app/components/legal/LegalSheet';
import { PillButton } from '@/app/components/bw';
import { PLAN_SITE_URL, chooseFrom, noticeDate, ownPlanLine, planIncludes, planLine, planName, planStart, planUsageRows } from '@/lib/planText';
import { SITE_URL } from '@/lib/appUrl';
import { openExternal } from '@/lib/nativeFiles';
import { isPlayBuild } from '@/lib/androidStore';
import { useT } from '@/lib/i18n';

/**
 * Settings → Plan (paid plans P3a). The band's plan, in words, and for admins
 * the meters of the counted limits. The app never writes a price: on the web
 * the checkout shows it (L7), in the phone and tablet apps the store's own
 * price string fills the buttons (L7b). The web page with the plans is linked
 * only from an Android build without the store, never on iOS (Apple 3.1.1).
 */
/** Before the plans start the price shown is the standard one (the founding one is a promise, in words). */
const AHEAD: readonly CheckoutOffer[] = (['pro', 'bandleader'] as const).map((plan) => ({ ok: false, reason: 'off', plan, offering: 'standard', sandbox: false }));
const NONE: readonly CheckoutOffer[] = [];
// Two halves side by side, or one under the other when the words don't fit (large text, long prices):
// the words decide, so no side padding counts here, and the corners stay clear of a second line.
/** A small way out under the plans (terms, privacy, restore): outlined, a finger high. */
const SMALL = 'min-h-11 px-4 rounded-full border-[1.5px] border-foreground/40 text-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground';
const PRICE = 'h-auto min-h-14 w-auto grow basis-[calc(50%-0.5rem)] min-w-fit px-0 py-2 rounded-[28px] whitespace-normal text-center text-balance';

/** Something did not load: said in one line, with the way to ask again. */
const DidNotLoad: React.FC<{ text: string; onRetry: () => void; testId: string }> = ({ text, onRetry, testId }) => {
  const t = useT();
  return (
    <p role="status" className="bw-body-sm flex flex-wrap items-center gap-x-2" data-testid={testId}>
      <span>{text}</span>
      <button type="button" className="bw-label-sm min-h-11 underline underline-offset-2" onClick={onRetry}>
        {t('Try again')}
      </button>
    </p>
  );
};

export const PlanSection: React.FC = () => {
  const t = useT();
  const bandCtx = useOptionalBand();
  const band = bandCtx?.selectedBand ?? null;
  const bandNow = useRef<string | null>(null);
  const ent = usePlan(band?.id);
  const rows = planUsageRows(ent);
  // Until anyone can buy: the start date and what each plan includes, for every admin.
  const notice = planStart(ent);
  const paidBand = isPaidSource(ent?.source);
  // It pays now (an ended subscription leaves the band on Free): the start is news for the others.
  const paying = paidBand && ent?.plan !== 'free';
  // L7b: the phone and tablet apps buy through their store, when this build has its key (or in the demo).
  const store = ent?.isAdmin ? storeHere() : null;
  // The web app takes the payment itself (L7); the tester APK without the store links out; iOS never
  // does (3.1.1), nor does the Google Play build (Play payments policy).
  const canLinkOut = !!ent?.checkout && ent.isAdmin && !store && Capacitor.getPlatform() === 'android' && !isPlayBuild();
  // P5: the Pro trial, when the server offers it to this admin (164).
  const offer = useTrialOffer(band?.id ? String(band.id) : null, !!ent?.isAdmin, ent?.plan);
  // L5: Bandleader, for an admin of two or more bands while the plans are on (222).
  // Asked again on "Try again", each on its own: what did load stays on screen.
  const [again, setAgain] = useState({ pro: 0, leader: 0 });
  const leader = useBandleaderOffer(!!ent?.enforced && !!ent?.isAdmin, `${band?.id ?? ''}:${ent?.plan ?? ''}:${again.leader}`);
  const advice = bandleaderAdvice(leader);
  // L6: a founding band's window and price (220), admins only, plans on.
  const founderStatus = useFounderStatus(band?.id ? String(band.id) : null, (!!ent?.enforced || !!notice) && !!ent?.isAdmin, ent?.plan);
  const founding = founderLines(founderStatus, ent, new Date()) ?? (notice ? foundingPromise(founderStatus) : null);
  // L7: checkout on the web, L7b in the stores, when the server offers it to this admin (224).
  const buyHere = !!ent?.isAdmin && (checkoutHere() || !!store);
  // A payment is done and its plan isn't here yet (walk 12-28, N1): said, and nothing is sold meanwhile.
  const { payment, again: lookAgain } = usePaymentOnItsWay(band?.id ? String(band.id) : null);
  // The reader's own subscription (347), whatever their role; from an older server, where the band's plan is paid.
  const billing = ent?.enforced ? ent.billing : null;
  const own: PaidSource | null = billing?.source ?? (ent?.isPayer && isPaidSource(ent.source) ? ent.source : null);
  // Its card was refused, or it is paused: that one is what to put right, never a second one.
  const refused = cardRefused(billing) || (!billing && !!own && ent?.status === 'past_due');
  // Another admin pays for the band: this one is one too many, to cancel (347).
  const tooMany = oneTooMany(billing);
  // Given back, and it would charge again (web).
  const refunded = billing?.state === 'refunded';
  const held = !!payment || refused || billing?.state === 'paused' || refunded;
  // Asked again when the plan, who pays it or how it is held changes: a founding band buying
  // Pro in its free months stays on Pro (a grant becomes a paid plan), and the offer must go.
  const offerKey = `${ent?.plan ?? ''}:${ent?.source ?? ''}:${ent?.isPayer ? 1 : 0}:${billing?.state ?? ''}:${payment ? 1 : 0}`;
  const proOffer = useCheckoutOffer(band?.id ? String(band.id) : null, 'pro', buyHere, `${offerKey}:${again.pro}`);
  const leaderOffer = useCheckoutOffer(band?.id ? String(band.id) : null, 'bandleader', buyHere && !!leader?.eligible, `${offerKey}:${again.leader}`);
  const waited = [proOffer, leaderOffer].find((o) => o?.reason === 'payment_arriving');
  const arriving = waited?.plan ?? null;
  const arrivingLate = !!waited?.paymentLate;
  const arrivingOn = arriving && band?.id ? String(band.id) : null;
  useEffect(() => {
    if (arriving && arrivingOn) paymentElsewhere(arrivingOn, arriving, arrivingLate);
  }, [arriving, arrivingOn, arrivingLate]);
  const buyPlans = held || arriving ? [] : ([proOffer, leaderOffer] as const).filter((o) => checkoutOpen(o)).map((o) => o!);
  // Closed for a payment that failed elsewhere: another admin's, or the reader's for other bands.
  // Not next to the reader's own plan that is running: the one to put right is in the list below, by its name.
  const running = billing?.state === 'active' || billing?.state === 'cancelled';
  const stopped = held || arriving || running ? null : ([proOffer?.reason, leaderOffer?.reason].find((why) => why === 'payment_failed' || why === 'payment_failed_other' || why === 'paused' || why === 'refund_running') ?? null);
  const stoppedText = stopped === 'payment_failed_other' ? otherPaymentFailed(ent) : stopped && checkoutRefusal(stopped);
  const storeAsk = useStorePrices(store, buyPlans);
  const storePrices = storeAsk.prices;
  // With the plans on, an offer the server could not give is said, never passed off as a plan not sold yet.
  const proFailed = !!ent?.enforced && offerFailed(proOffer);
  const leaderFailed = !!ent?.enforced && buyHere && (!!leader?.failed || offerFailed(leaderOffer));
  const askAgain = () => setAgain((a) => ({ pro: a.pro + (proFailed ? 1 : 0), leader: a.leader + (leaderFailed ? 1 : 0) }));
  // Not the ones that can be bought here already (a test band: its buttons are below), and
  // nothing until its offers have answered, so a card never turns into buttons.
  const asking = !!ent?.enforced && buyHere && (!proOffer || leader === undefined || (!!leader?.eligible && !leaderOffer));
  // Nor a plan the band has: Pro on any band that is not on Free, Bandleader once the reader pays it.
  const has = (plan: PaidPlan) => (plan === 'pro' ? !!ent && ent.plan !== 'free' : ent?.plan === 'bandleader' || !!leader?.account);
  const failed = (plan: PaidPlan) => (plan === 'pro' ? proFailed : leaderFailed);
  const ahead = notice && !asking ? AHEAD.filter((o) => !buyPlans.some((b) => b.plan === o.plan) && !held && !has(o.plan) && !failed(o.plan)) : NONE;
  const aheadPrices = useStorePrices(store, ahead).prices;
  // E-5: the web shows Paddle's prices on the buttons too (the stores' come from RevenueCat).
  const webPrices = useWebPrices(band?.id ? String(band.id) : null, buyPlans, !store && checkoutHere());
  const [buying, setBuying] = useState<string | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [buyNote, setBuyNote] = useState<string | null>(null);
  // The store said "use Manage subscription": the row shows right under its message (TestFlight 12-07).
  const [needsManage, setNeedsManage] = useState(false);
  // The store has a subscription and no band of ours showed it yet.
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [storeTick, setStoreTick] = useState(0);
  // iOS: an App Store account that already has one of our plans changes it only in Manage subscription.
  const storeHasOne = useStoreHasOne(store, `${band?.id ?? ''}:${ent?.plan ?? ''}:${storeTick}`);
  const [legal, setLegal] = useState<LegalDoc | null>(null);
  // The plan arrives from the webhook a moment after the payment: look again a few times.
  const refresh = (bandId: string) => {
    for (const ms of [0, 3000, 10000]) setTimeout(() => void invalidatePlan(bandId), ms);
  };
  const shown = (res: StoreResult) => {
    if (res.status === 'error') {
      setBuyError(res.error);
      setNeedsManage(res.manage === true);
    } else if (res.status === 'pending') setBuyNote(t('The store is still confirming the payment. The plan starts as soon as it does.'));
    setStoreTick((n) => n + 1);
  };
  // The App Store changes one of our plans in its own sheet: a price on an account that has one opens it,
  // and the row stays below with the reason (owner test 12-23: a price ended in a red error).
  const planNow = ent?.plan;
  const planBefore = useRef(planNow);
  const changeInAppStore = async (bandId: string, why: string) => {
    const was = planBefore.current;
    const how = await openStoreManage('apple').catch(() => 'page' as const);
    setStoreTick((n) => n + 1);
    if (how === 'sheet') refresh(bandId);
    // Another band is open, or the change is already here.
    if (bandNow.current !== bandId || planBefore.current !== was) return;
    setNeedsManage(true);
    setBuyNote(why);
  };
  const clearMessages = () => {
    setRestoreOpen(false);
    setBuyError(null);
    setBuyNote(null);
    setNeedsManage(false);
  };
  const buy = async (o: CheckoutOffer, period: Period) => {
    if (!band?.id || buying) return;
    const bandId = String(band.id);
    setBuying(`${o.plan}:${period}`);
    clearMessages();
    if (store) {
      const res = await buyInStore(store, bandId, o, period, () => paymentMade(bandId, o.plan));
      if (store === 'apple' && res.status === 'error' && res.manage) await changeInAppStore(bandId, res.error);
      else shown(res);
    } else {
      const res = await openCheckout(bandId, o.plan, period, (transactionId) => paymentMade(bandId, o.plan, transactionId));
      if (res.error) setBuyError(res.error);
    }
    setBuying(null);
  };
  const restore = async () => {
    if (!band?.id || !store || buying) return;
    const bandId = String(band.id);
    setBuying('restore');
    clearMessages();
    const res = await restoreInStore(store);
    const mine = (bandCtx?.bands ?? []).map((b) => ({ id: String(b.id), name: b.name }));
    const on = res.status === 'found' ? await restoredOn(store, bandId, mine.map((b) => b.id)) : null;
    setBuying(null);
    setStoreTick((n) => n + 1);
    if (res.status === 'found') refresh(on ?? bandId); // that band's plan here too, and a late webhook
    if (bandNow.current !== bandId) return; // another band is open: this answer is not about it
    if (res.status === 'error') setBuyError(res.error);
    else if (res.status !== 'cancelled') {
      setRestoreOpen(res.status === 'found' && !on);
      const paidOn = res.status === 'none' ? boughtElsewhere(own) : null; // G3: someone who pays, just not here
      setBuyNote([restoreNote(store, res.status, on === bandId, mine.find((b) => b.id === on)?.name), paidOn].filter(Boolean).join(' '));
    }
  };
  // What was said is about the band it was said on.
  const bandId = band?.id ? String(band.id) : null;
  useEffect(() => {
    bandNow.current = bandId;
    setBuyError(null);
    setBuyNote(null);
    setNeedsManage(false);
    setRestoreOpen(false);
  }, [bandId]);
  // The change made in the store's sheet arrived: the reason it opened is over.
  useEffect(() => {
    if (planBefore.current === planNow) return;
    planBefore.current = planNow;
    if (!needsManage || store !== 'apple') return;
    setNeedsManage(false);
    setBuyNote(null);
  }, [planNow, needsManage, store]);
  // The webhook came after the answer: the plan is on this band after all.
  const arrived = restoreOpen && paying && !!ent?.isPayer && ent.source === store;
  useEffect(() => {
    if (!arrived) return;
    setRestoreOpen(false);
    setBuyNote(t('Your subscription is restored on this band.'));
  }, [arrived, t]);
  const restoreNote = (on: Store, status: 'found' | 'none' | 'elsewhere', here: boolean, other?: string) => {
    const store = on === 'apple' ? 'App Store' : 'Google Play';
    if (status === 'none') return t('No subscription to restore on this {store} account.', { store });
    if (here) return t('Your subscription is restored on this band.');
    return other
      ? t('Your {store} account has a subscription. It is on {band}.', { store, band: other })
      : t('Your {store} account has a subscription. It stays on the band it was bought for.', { store });
  };
  // The store of this phone or tablet app, with or without its key (a build without one buys nothing).
  // UX audit 12-15 E-3: the payer too, admin or not (a payer who was made a member must still be able to cancel).
  const appStore = ent?.isAdmin || ent?.isPayer ? storeFor(Capacitor.getPlatform()) : null;
  // With the plans on, an admin of a band not paid anywhere always has a way out: a buy button, or
  // Manage subscription (TestFlight 12-07: a build without the store key showed neither).
  const offersSettled = !store || (proOffer !== null && (!(buyHere && !!leader?.eligible) || leaderOffer !== null));
  // Free months without the founding price: Pro can't be bought until they end. Said once every
  // answer is in, so the line never turns into buttons.
  const from =
    leader === undefined || leaderFailed || (buyHere && (!proOffer || (!!leader?.eligible && !leaderOffer)))
      ? null
      : chooseFrom(ent, founderStatus?.founder, new Date(), bandleaderTakesOver(leader, ent?.grantUntil) ? 'bandleader' : buyPlans.length > 0 ? 'pro' : 'plan');
  // Nor is there anything to manage in the store: only a founding band has something to buy then.
  // Until they end: the row keeps the offer after its last day (the band is on Free).
  // No end written: free for good (a partner's band).
  const offered = ent?.source === 'grant' && (!ent.grantUntil || Date.parse(ent.grantUntil) > Date.now()) && founderStatus?.founder !== true;
  const noWayToBuy = !offered && !held && !arriving && !stopped && !!appStore && !!ent?.enforced && !paidBand && !canLinkOut && buyPlans.length === 0 && offersSettled;
  // The store's Manage subscription: for the band it pays, whenever the store account already has one of
  // our plans, and whenever there is nothing to buy here.
  const storeManage = !!appStore && ((!!ent?.isPayer && ent.source === appStore) || storeHasOne || needsManage || noWayToBuy);
  // Their own, from here: the portal on the web, the store in its app, the store's page from the web.
  const door = billingDoor(own);
  const elsewhere = boughtElsewhere(own);
  const canManage = storeManage || door !== null;
  const manage = async () => {
    if (!band?.id) return;
    const bandId = String(band.id);
    setBuyError(null);
    const how = own && door ? await openBilling(own, bandId) : appStore ? await openStoreManage(appStore) : null;
    // iOS: StoreKit's sheet, closed again by now; a change made there shows at once.
    if (how === 'sheet') {
      setStoreTick((n) => n + 1);
      refresh(bandId);
    } else if (!how) setBuyError(t('Could not open the billing page. Try again.'));
  };
  const [starting, setStarting] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const begin = async () => {
    if (!band?.id || starting) return;
    setStarting(true);
    setTrialError(null);
    const res = await startTrial(String(band.id));
    if (res.error) setTrialError(res.error);
    await invalidatePlan(String(band.id));
    setStarting(false);
  };

  // The store cannot fill these buttons (it did not answer, or a product is missing): they stay off.
  const noPrice = !!store && priceNeeded && !storeAsk.loading && buyPlans.some((o) => !storeHasNone(o, storePrices[o.plan]) && !pricesWhole(storePrices[o.plan]));
  // Terms, privacy and Restore: always there for an admin where the store is, bought or not (App Store 3.1.1, 3.1.2).
  const storeTerms = store && (
    <div className="flex flex-col gap-2" data-testid="plan-store-terms">
      {(buyPlans.length > 0 || (paying && !!ent?.isPayer && ent.source === store)) && (
        <span className="bw-body-sm text-muted-foreground">
          {store === 'apple'
            ? t('Renews automatically until you cancel. Cancel anytime in your App Store account, at least a day before it renews.')
            : t('Renews automatically until you cancel. Cancel anytime in Google Play, at least a day before it renews.')}
        </span>
      )}
      <span className="flex flex-wrap gap-2 bw-label-sm">
        <button type="button" className={SMALL} onClick={() => setLegal('terms')}>
          {t('Terms of Service')}
        </button>
        <button type="button" className={SMALL} onClick={() => setLegal('privacy')}>
          {t('Privacy Policy')}
        </button>
        <button type="button" className={SMALL} onClick={() => void restore()} disabled={!!buying} aria-busy={buying === 'restore' || undefined}>
          {buying === 'restore' ? t('Restoring…') : t('Restore purchases')}
        </button>
      </span>
    </div>
  );

  if (!band) {
    return (
      <div className="bg-card text-card-foreground rounded-[24px] p-4">
        <p className="bw-body-md text-muted-foreground">{t('Plans are per band. Join or create a band to see its plan.')}</p>
        <OtherSubscriptions bandId={null} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3" data-testid="plan-section">
      {/* First thing: the plan the band has, on the page's own ground. */}
      <div className="px-1 pb-2 flex flex-col gap-1">
        <span className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{band.name}</span>
        <h2 className="bw-display text-[28px] leading-[1.05] text-foreground [overflow-wrap:anywhere]">{planName(ent)}</h2>
        <p className="bw-body-md text-foreground">{planLine(ent, new Date())}</p>
        {ownPlanLine(ent) && <p className="bw-body-md text-foreground">{ownPlanLine(ent)}</p>}
        {elsewhere && (
          <p className="bw-body-md text-foreground" data-testid="plan-elsewhere">
            {elsewhere}
          </p>
        )}
        {from && (
          <p className="bw-body-md text-foreground" data-testid="plan-choose-from">
            {from}
          </p>
        )}
      </div>

      {payment && (
        <div className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-3" data-testid="plan-arriving">
          <div role="status" className="flex flex-col gap-1">
            <span className="bw-label-md">{payment.mine ? t('Payment received, turning your plan on') : t('A payment for this plan is on its way')}</span>
            <span className="bw-body-sm">
              {payment.late
                ? t('It’s taking longer than usual. Don’t pay again: we get a notice when a plan is late. You can close the app, the plan comes on by itself.')
                : t('It can take a few minutes. You can leave this page: the plan comes on by itself.')}
            </span>
          </div>
          {payment.late && (
            <div className="flex flex-wrap gap-2">
              <PillButton variant="outline" className="flex-1 min-w-fit" onClick={lookAgain} loading={payment.looking}>
                {t('Check again')}
              </PillButton>
              <PillButton variant="outline" className="flex-1 min-w-fit" onClick={() => setLegal('help')}>
                {t('Write to us')}
              </PillButton>
            </div>
          )}
        </div>
      )}

      {(refused || tooMany || refunded) && (
        <div className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-3" data-testid="plan-card-refused">
          <span className="bw-body-sm">
            {tooMany ? t('The band keeps its plan when you cancel yours.') : refunded ? t('You can choose a plan again once it’s canceled.') : t('There’s nothing to buy again: the same subscription goes on as soon as the card works.')}
          </span>
          {door && (
            <PillButton onClick={() => void manage()}>
              {tooMany ? t('Cancel yours') : refunded ? t('Cancel plan') : t('Update card')}
            </PillButton>
          )}
        </div>
      )}

      {stoppedText && (
        <p role="note" className="bg-card text-card-foreground rounded-[24px] p-4 bw-body-sm" data-testid="plan-stopped">
          {stoppedText}
        </p>
      )}

      {/* "Choose a plan to keep the founding price" is not for who chose one: theirs is what to put right. */}
      {founding && !held && !tooMany && billing?.state !== 'cancelled' && (
        <div role="note" className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-1" data-testid="plan-founding">
          <span className="bw-label-md">{founding.title}</span>
          <span className="bw-body-sm">{founding.body}</span>
        </div>
      )}

      {notice && !paying && (
        <div role="note" className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-1">
          <span className="bw-label-md">{t('Plans start on {date}', { date: noticeDate(notice) })}</span>
          <span className="bw-body-sm">
            {buyPlans.length > 0
              ? t('That’s when they open to every band. This band can already subscribe, below.')
              : t('Music, the stage, your people and your money are free on every plan. Pro is for bands that work with clients, or want the click apart from the backing track.')}
          </span>
        </div>
      )}

      {ahead.length > 0 && (
        <PlansAhead
          plans={ahead.map((o): PaidPlan => o.plan)}
          prices={aheadPrices}
          onOpenPricing={!store && checkoutHere() ? () => void openExternal(`${SITE_URL}/pricing/`) : undefined}
        />
      )}

      {(proFailed || leaderFailed) && (
        <div className="bg-card text-card-foreground rounded-[24px] px-4 py-2">
          <DidNotLoad testId="plan-offers-failed" text={t('Plans didn’t load.')} onRetry={askAgain} />
        </div>
      )}

      {offer && !held && (
        <div className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-3" data-testid="plan-trial">
          <div className="flex flex-col gap-1">
            <span className="bw-label-md">{t('Try Pro free for {days} days', { days: offer.days })}</span>
            <span className="bw-body-sm text-muted-foreground">{t('No card. Once per account; then the band is on Free again, and nothing is deleted.')}</span>
          </div>
          <PillButton spoken={t('Try Pro free for {days} days', { days: offer.days })} onClick={() => void begin()} loading={starting}>
            {t('Try Pro')}
          </PillButton>
          {trialError && (
            <p role="alert" className="bw-body-sm text-destructive">
              {trialError}
            </p>
          )}
        </div>
      )}

      {buyPlans.length > 0 && (
        <div className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-3" data-testid="plan-checkout">
          {buyPlans.some((o) => o.otherRunning) && (
            <p role="note" className="bw-body-sm" data-testid="plan-other-running">
              {t('Another admin still has a Pro for this band. Yours will be the one in use, but theirs can charge them again: ask them to cancel it.')}
            </p>
          )}
          {buyPlans.map((o, i) => (
            <div key={o.plan} className="flex flex-col gap-2 border-t border-border pt-4 first:border-t-0 first:pt-0" data-plan={o.plan}>
              <div className="flex flex-col gap-1">
                <span className="bw-label-md">{o.plan === 'pro' ? t('Choose Pro for this band') : t('Choose Bandleader')}</span>
                <span className="bw-body-sm">{planIncludes(o.plan, ent, leader?.cap)}</span>
                <span className="bw-body-sm text-muted-foreground" data-testid="plan-checkout-price-note">
                  {founderCheckoutNote(o.offering, founderStatus, ent, new Date())}
                </span>
              </div>
              {store && storeHasNone(o, storePrices[o.plan]) ? (
                <p role="status" className="bw-body-sm" data-testid="plan-store-none">
                  {t('Your founding price isn’t in the store yet. Check again soon: there’s nothing you need to do.')}
                </p>
              ) : (
              <div className="flex flex-wrap gap-2" data-testid="plan-prices">
                {(['month', 'year'] as const).map((p) => {
                  const web = webPrices[o.plan];
                  const price = storePrices[o.plan]?.[p] ?? web?.[p];
                  const label = !price
                    ? p === 'month'
                      ? t('Monthly')
                      : t('Yearly')
                    : p === 'year' && web?.yearSaves
                      ? t('{price} a year · save {pct}%', { price, pct: web.yearSaves })
                      : t(p === 'month' ? '{price} a month' : '{price} a year', { price });
                  // In the store apps no button without its price: it loads, or the line below says it didn't.
                  const waits = !!store && priceNeeded && !price;
                  return (
                    <PillButton
                      key={p}
                      className={PRICE}
                      // One lime button on the page: the trial, where there is one, else the first plan by the month.
                      variant={!offer && i === 0 && p === 'month' ? 'primary' : 'outline'}
                      onClick={() => void buy(o, p)}
                      loading={buying === `${o.plan}:${p}` || (waits && storeAsk.loading)}
                      disabled={waits || (!!buying && buying !== `${o.plan}:${p}`)}
                    >
                      {label}
                    </PillButton>
                  );
                })}
              </div>
              )}
            </div>
          ))}
          {noPrice && <DidNotLoad testId="plan-prices-failed" text={t('Prices didn’t load.')} onRetry={storeAsk.retry} />}
          {storeTerms}
          {sandboxNoteShown(buyPlans) && <span className="bw-label-sm text-muted-foreground">{t('Test checkout (sandbox)')}</span>}
        </div>
      )}

      {storeTerms && buyPlans.length === 0 && <div className="bg-card text-card-foreground rounded-[24px] p-4">{storeTerms}</div>}

      {buyError && (
        <p role="alert" className="bw-body-sm text-destructive px-1">
          {buyError}
        </p>
      )}

      {canManage && (
        <button
          type="button"
          data-testid="plan-manage"
          onClick={() => void manage()}
          className="bg-card text-card-foreground rounded-[24px] p-4 flex items-center gap-3 w-full text-left transition-colors hover:bg-foreground/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="bw-label-md flex-1 min-w-0">{door === 'portal' ? t('Manage billing') : t('Manage subscription')}</span>
          <ArrowUpRight aria-hidden className="w-[18px] h-[18px] shrink-0" />
        </button>
      )}

      {buyNote && (
        <p role="status" className="bw-body-sm text-muted-foreground px-1 break-words">
          {buyNote}
        </p>
      )}

      {/* Before the start a card that advises against Bandleader next to its buttons only confuses. */}
      {leader && advice && band && !(notice && !leader.account) && (
        <BandleaderCard
          offer={leader}
          advice={advice}
          currentBandId={String(band.id)}
          steps={!held && leaderOffer?.reason === 'pro_running' ? bandleaderSteps(founderStatus?.bandleaderFounder === true) : null}
        />
      )}

      <OtherSubscriptions bandId={String(band.id)} standing={`${billing?.id ?? ''}:${billing?.state ?? ''}`} />

      {rows.length > 0 && (
        <ul className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-4" aria-label={t('What your band uses')}>
          {rows.map((r) => (
            <li key={r.key} className="flex flex-col gap-2">
              <span className="flex items-baseline gap-3">
                <span className="bw-label-md flex-1 min-w-0 truncate">{r.label}</span>
                <span className={cn('bw-label-sm shrink-0 inline-flex items-center gap-1.5', r.over ? 'text-foreground' : 'text-muted-foreground')}>
                  {r.over && <AlertTriangle aria-hidden className="w-4 h-4 shrink-0" />}
                  {r.value}
                </span>
              </span>
              <span aria-hidden className="h-1.5 rounded-full bg-foreground/[0.08] overflow-hidden">
                <span
                  className="block h-full rounded-full bg-foreground"
                  style={{ width: `${Math.round(r.fill * 100)}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}

      {canLinkOut && (
        <button
          type="button"
          onClick={() => void openExternal(PLAN_SITE_URL)}
          className="bg-card text-card-foreground rounded-[24px] p-4 flex items-center gap-3 w-full text-left transition-colors hover:bg-foreground/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="bw-label-md flex-1 min-w-0">{t('See the plans on the web')}</span>
          <ArrowUpRight aria-hidden className="w-[18px] h-[18px] shrink-0" />
        </button>
      )}

      <LegalSheet doc={legal} onClose={() => setLegal(null)} />
    </div>
  );
};

export default PlanSection;
