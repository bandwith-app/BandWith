import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Calendar, Check, RefreshCw, Send, User } from '@/app/components/icons';
import { useAuth } from '@/lib/AuthContext';
import { useOnboarding } from '@/lib/OnboardingContext';
import { supabase } from '@/lib/supabase';
import { SITE_URL } from '@/lib/appUrl';
import { InviteError, joinRequestStatus } from '@/lib/services/invitations';
import { askByBandLink, lookBandLink, type BandLinkLook } from '@/lib/services/bandLink';
import { confirmReturnNoted, markInviteAccepted, markInviteLink } from '@/lib/pendingInvite';
import { shareText } from '@/lib/shareText';
import { AuthScreen, BackButton, FormError, PillButton, PINNED_FOOT, WholeTitle } from '@/app/components/bw/Form';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { Card } from '@/app/components/bw/Screen';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { useT } from '@/lib/i18n';
import AccountCreation from './AccountCreation';
import ProfileSetup from './ProfileSetup';
import { CLOCK_CLEAR_END } from './OnboardingChrome';
import { deadLinkWords, LinkBand, newLinkPlease, turnedDownWords } from './bandLinkWords';

export interface BandLinkFlowProps {
  look: BandLinkLook;
  /** Let in: the app opens on the band. */
  onIn: () => void;
  /** Off this link: the first page, or how to start. `over`: there is nothing to come back to. */
  onLeave: (over?: boolean) => void;
  /** Into the app meanwhile, with one's own songs and dates. */
  onMeanwhile: () => void;
  onForgotPassword: (email?: string) => void;
  onSignIn: () => void;
}

/** No way back from here, but the band stays where it was on the page before. */
const NO_BACK = <span aria-hidden />;

/** The person waits here, often with the admin in the same room: soon at first, then less often. */
const nextLook = (waited: number) => (waited < 3 * 60_000 ? 6_000 : waited < 10 * 60_000 ? 20_000 : 60_000);

/**
 * The band's link opened by somebody with no band yet (349): who the band is, an account with any address, a name and an
 * instrument, and the request. Nothing of the band is here but its name, its logo and who shared the link; an admin's yes
 * opens it.
 */
export const BandLinkFlow: React.FC<BandLinkFlowProps> = ({ look: opened, onIn, onLeave, onMeanwhile, onForgotPassword, onSignIn }) => {
  const t = useT();
  const { isAuthenticated, user, profile, refreshProfile } = useAuth();
  const { currentStep, goToStep, finishApprovedJoin } = useOnboarding();
  const [look, setLook] = useState(opened);
  const [request, setRequest] = useState<{ id: string | null; status: 'pending' | 'declined' | 'expired' } | null>(
    opened.me === 'pending' || opened.me === 'declined' ? { id: opened.requestId, status: opened.me } : null,
  );
  const [asking, setAsking] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const band = look.bandName;
  const who = look.inviterName;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const letIn = useCallback(async () => {
    await finishApprovedJoin();
    if (alive.current) onIn();
  }, [finishApprovedJoin, onIn]);

  // Signed in on the way: this account may have asked already, or be in the band.
  const me = user?.id;
  const token = opened.token;
  useEffect(() => {
    if (!me || !token) return;
    let mine = true;
    void lookBandLink(token)
      .then((now) => {
        if (!mine || !now) return;
        setLook(now);
        if (now.me === 'member') void letIn();
        else if (now.me) setRequest({ id: now.requestId, status: now.me });
      })
      .catch(() => {});
    return () => {
      mine = false;
    };
    // Once for each account.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, token]);

  const ask = async () => {
    if (asking) return;
    setAsking(true);
    setError(null);
    try {
      const r = await askByBandLink(token);
      if (r.status === 'member') await letIn();
      else setRequest({ id: r.requestId, status: r.status });
    } catch (e) {
      const code = e instanceof InviteError ? e.code : null;
      if (code === 'invite_not_found' || code === 'invite_expired') setLook((l) => ({ ...l, state: code === 'invite_expired' ? 'expired' : 'off' }));
      else setError(e instanceof InviteError ? e.message : t('We couldn’t send your request. Try again.'));
    } finally {
      if (alive.current) setAsking(false);
    }
  };

  /** Saved before asking: the admins read them in the request. */
  const sayWhoAndAsk = async (you: { fullName: string; instruments: string[] }) => {
    if (!me || asking) return;
    setAsking(true);
    setError(null);
    const { error: notSaved } = await supabase
      .from('profiles')
      .update({ ...(you.fullName ? { full_name: you.fullName } : {}), instrument: you.instruments.join(', ') })
      .eq('id', me);
    if (notSaved) {
      setAsking(false);
      setError(t('We couldn’t send your request. Try again.'));
      return;
    }
    void refreshProfile();
    setAsking(false);
    await ask();
  };

  const pendingId = request?.status === 'pending' ? request.id : null;
  const check = useCallback(async (quiet: boolean) => {
    if (!pendingId) return;
    if (!quiet) setChecking(true);
    const status = await joinRequestStatus(pendingId).catch(() => null);
    if (!alive.current) return;
    if (!quiet) setChecking(false);
    if (status === 'approved') await letIn();
    else if (status === 'declined') setRequest({ id: pendingId, status: 'declined' });
    else if (status === 'expired' || status === 'cancelled') setRequest({ id: pendingId, status: 'expired' });
  }, [pendingId, letIn]);
  useEffect(() => {
    if (!pendingId) return;
    const since = Date.now();
    let timer: number;
    const again = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') void check(true);
        again();
      }, nextLook(Date.now() - since));
    };
    again();
    const back = () => {
      if (document.visibilityState === 'visible') void check(true);
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [pendingId, check]);

  const head = (overline: string, title: string, faces = true) => (
    <div className="flex flex-col gap-4">
      {faces && <LinkBand name={band} logoUrl={look.bandLogoUrl} />}
      <div className={`flex flex-col gap-1 ${CLOCK_CLEAR_END}`}>
        <p className="bw-label-md text-muted-foreground">{overline}</p>
        <WholeTitle title={title} />
      </div>
    </div>
  );

  // ─── Asked: waiting for the band ───
  if (request?.status === 'pending') {
    const web = !Capacitor.isNativePlatform();
    return (
      <AuthScreen
        className={PINNED_FOOT}
        top={NO_BACK}
        head={head(band, t('Request sent'))}
        bodyClassName="pt-6 gap-6"
        footer={
          web ? (
            <BottomAction words={t('Get the app')} about={t('The band’s gigs on your phone or tablet')} onClick={() => window.open(`${SITE_URL}/get`, '_blank', 'noopener')} />
          ) : undefined
        }
      >
        <Card className="gap-3" role="status">
          <p className="bw-h3">{t('Waiting for an admin')}</p>
          <p className="bw-body-md text-muted-foreground">
            {t('As soon as they say yes, the band opens here. You can also close this page and come back later with {email}.', { email: user?.email ?? '' })}
          </p>
          {web && <p className="bw-body-md text-muted-foreground">{t('Have BandWith on your phone? The band appears there too once an admin says yes.')}</p>}
          <PillButton variant="outline" size="sm" fullWidth={false} className="self-start" loading={checking} icon={<RefreshCw className="w-4 h-4" />} onClick={() => void check(false)}>
            {t('Check again')}
          </PillButton>
        </Card>
        <HubGroup title={t('In the meantime')}>
          <HubRow icon={<Calendar />} title={t('Open your own Home')} line={t('Your own songs and dates')} onClick={onMeanwhile} />
        </HubGroup>
      </AuthScreen>
    );
  }

  // ─── The ends of the road: turned down, the link off or expired ───
  const dead = !request && look.state !== 'on';
  if (request || dead) {
    const words = request?.status === 'declined' ? turnedDownWords(band, t) : request ? { title: t('This request has expired'), body: t('Nobody answered it. You can ask again.') } : deadLinkWords(look, t);
    const again = request?.status === 'expired' && look.state === 'on';
    return (
      <AuthScreen
        className={PINNED_FOOT}
        top={NO_BACK}
        head={band ? head(band, words.title) : head(t('Band invite'), words.title, false)}
        bodyClassName="pt-4 gap-4"
        footer={
          <>
            {request?.status !== 'declined' && <PillButton variant="outline" onClick={() => onLeave(true)}>{t('Continue without the band')}</PillButton>}
            {again ? (
              <BottomAction tells words={t('Ask', { context: 'for' })} about={t('To join {band}', { band })} loading={asking} onClick={() => void ask()} />
            ) : request?.status === 'declined' ? (
              <BottomAction words={t('Continue')} about={t('Without the band')} onClick={() => onLeave(true)} />
            ) : (
              <BottomAction
                words={copied ? t('Copied') : t('Ask', { context: 'for' })}
                about={copied ? t('Paste it in a chat with them') : t('For a new link')}
                icon={copied ? <Check className="w-4 h-4 shrink-0" /> : <Send className="w-4 h-4 shrink-0" />}
                onClick={() => void shareText('BandWith', newLinkPlease(band, t)).then((r) => setCopied(r === 'copied'))}
              />
            )}
          </>
        }
      >
        <p className="bw-body-lg text-muted-foreground">{words.body}</p>
        {error && <FormError>{error}</FormError>}
      </AuthScreen>
    );
  }

  // ─── The way in ───
  const known = !!profile?.full_name?.trim() && !!profile?.instrument?.trim();
  if (currentStep >= 1 && !isAuthenticated) {
    return <AccountCreation onBack={() => goToStep(0)} onComplete={() => goToStep(2)} onForgotPassword={onForgotPassword} onSignIn={onSignIn} />;
  }
  if (currentStep >= 1 && isAuthenticated) {
    return (
      <ProfileSetup
        onBack={() => goToStep(0)}
        onComplete={(you) => void sayWhoAndAsk(you)}
        send={{ words: t('Send'), about: t('Your request to {band}', { band }), busy: asking }}
        note={
          <>
            {error && <FormError>{error}</FormError>}
            <p className="bw-body-sm text-muted-foreground">
              {t('The admins of {band} see your name, what you play and {email}.', { band, email: user?.email ?? '' })}
            </p>
          </>
        }
      />
    );
  }

  const steps = [
    isAuthenticated ? t('You’re signed in as {account}.', { account: user?.email ?? '' }) : t('Create your account or sign in, with any email.'),
    ...(isAuthenticated && known ? [] : [t('Say your name and what you play.')]),
    who ? t('{name} lets you in.', { name: who }) : t('An admin lets you in.'),
  ];
  const taken = () => {
    markInviteAccepted(token);
    markInviteLink(token);
  };
  // Back from the confirmation email: the account is there, so the main button signs in.
  const confirmed = !isAuthenticated && confirmReturnNoted();
  const signIn = () => {
    taken();
    onSignIn();
  };
  const create = () => {
    taken();
    goToStep(1);
  };
  return (
    <AuthScreen
      className={PINNED_FOOT}
      top={<BackButton onClick={() => onLeave()} className="bw-lone-back" />}
      head={head(t("You're invited"), band)}
      bodyClassName="pt-4 gap-6"
      footer={
        <>
          {error && <FormError>{error}</FormError>}
          {isAuthenticated && known ? (
            <BottomAction tells words={t('Ask', { context: 'for' })} about={t('To join {band}', { band })} loading={asking} onClick={() => void ask()} />
          ) : isAuthenticated ? (
            <BottomAction
              words={t('Join')}
              onClick={() => {
                taken();
                goToStep(1);
              }}
            />
          ) : (
            <>
              <PillButton variant="outline" onClick={confirmed ? create : signIn}>
                {confirmed ? t('Create account') : t('Sign in')}
              </PillButton>
              <BottomAction words={confirmed ? t('Sign in') : t('Create account')} about={t('To join {band}', { band })} onClick={confirmed ? signIn : create} />
            </>
          )}
        </>
      }
    >
      {!isAuthenticated && (
        <p className="bw-h3" role={confirmed ? 'status' : undefined}>
          {confirmed
            ? t('Your email is confirmed. Go back to the page where you started, or sign in here.')
            : t('Already on BandWith? Sign in with the same email.')}
        </p>
      )}
      <p className="bw-body-lg">
        {who ? t('{name} invited you to the band on BandWith: gigs, rehearsals and setlists in one app.', { name: who }) : t('You’re invited to the band on BandWith: gigs, rehearsals and setlists in one app.')}
      </p>
      <section className="flex flex-col gap-3" aria-label={t('How you get in')}>
        <p className="bw-label-sm text-muted-foreground">{t('How you get in')}</p>
        <ol className="flex flex-col gap-3">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-3">
              <span aria-hidden className="w-9 h-9 rounded-full bg-card flex items-center justify-center shrink-0 bw-label-md">
                {isAuthenticated && i === 0 ? <User className="w-4 h-4" /> : i + 1}
              </span>
              <span className="bw-body-lg min-w-0 [overflow-wrap:anywhere]">{s}</span>
            </li>
          ))}
        </ol>
      </section>
    </AuthScreen>
  );
};

export default BandLinkFlow;
