import React, { useEffect, useState } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { Capacitor } from '@capacitor/core';
import { motion } from 'motion/react';
import { AlertCircle, Check, RefreshCw } from '@/app/components/icons';
import { AuthScreen, Kicker, PillButton } from '@/app/components/bw/Form';
import { useOnboarding } from '@/lib/OnboardingContext';
import { personName } from '@/lib/personName';
import { useT } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';

interface JoinerWelcomeBandProps {
  inviteData: any;
  /** Joins the band (server-side) and opens the app. */
  onComplete: () => void;
  joining?: boolean;
  error?: string | null;
  /**
   * UX audit E-14: signed in with another address than the invite's (Google,
   * Apple "Hide My Email"). "Try again" can only fail again: offer to switch
   * account, or to ask the admin to invite this address.
   */
  mismatch?: { invited: string; current: string } | null;
  onSwitchAccount?: () => void;
  /**
   * E-14 with migration 256: ask the band's admins to let this account in.
   * `request` is that request's state once asked.
   */
  onAskToJoin?: () => void;
  asking?: boolean;
  request?: 'pending' | 'declined' | 'expired' | null;
  onCheckAgain?: () => void;
  checking?: boolean;
}

export const JoinerWelcomeBand: React.FC<JoinerWelcomeBandProps> = ({
  inviteData,
  onComplete,
  joining = false,
  error = null,
  mismatch = null,
  onSwitchAccount,
  onAskToJoin,
  asking = false,
  request = null,
  onCheckAgain,
  checking = false,
}) => {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const { profileData } = useOnboarding();
  // For who is joining, not for "wrong address" or an error.
  const [showConfetti, setShowConfetti] = useState(!mismatch);

  useEffect(() => {
    const timer = setTimeout(() => setShowConfetti(false), 3000);
    return () => clearTimeout(timer);
  }, []);

  const bandName = inviteData?.band?.name || t('Your Band');
  const bandLogo = inviteData?.band?.logo_url;

  // Only what we actually know before joining: who invited you and how many
  // people are in the band. (The member list is visible once you're in.)
  const inviterName =
    personName(inviteData?.inviter, '') || undefined;
  const memberCount: number = inviteData?.member_count ?? 0;
  const bandmates = inviterName
    ? [{ id: 'inviter', name: inviterName, role: t('Invited you'), isAdmin: true }]
    : [];

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((word) => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const youName = profileData?.fullName || t('You');
  const youMeta = profileData?.instruments?.length ? profileData.instruments.map(instrumentText).join(' · ') : t('Musician');
  // Avatars we can show before joining: the inviter, then a "+N" chip for the rest.
  const othersCount = Math.max(0, memberCount - bandmates.length);

  const askAdmin = async () => {
    if (!mismatch) return;
    const text = t('Hi! Invite me to {band} on BandWith with this email: {email}', { band: bandName, email: mismatch.current });
    try {
      if (Capacitor.isNativePlatform()) {
        const { Share } = await import('@capacitor/share');
        await Share.share({ title: t('Invite me to the band'), text });
      } else if (navigator.share) {
        await navigator.share({ title: t('Invite me to the band'), text });
      } else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Share sheet closed.
    }
  };

  return (
    <AuthScreen
      className="relative overflow-hidden"
      bodyClassName="pt-10 gap-5 relative z-10"
      footer={mismatch ? (
        <div className="flex flex-col gap-2">
          {request === 'pending' ? (
            <PillButton onClick={onCheckAgain} loading={checking} aria-busy={checking} icon={<RefreshCw className="w-5 h-5" />}>
              {t('Check again')}
            </PillButton>
          ) : request === null && onAskToJoin ? (
            <BottomAction tells words={t('Ask to join')} about={t('As {email}', { email: mismatch.current })} spoken={t('Ask to join as {email}', { email: mismatch.current })} onClick={onAskToJoin} loading={asking} aria-busy={asking} />
          ) : null}
          {request === 'pending' || (request === null && onAskToJoin) ? (
            // The address is whole in the text above, never cut in the button.
            <PillButton variant="outline" onClick={onSwitchAccount} spoken={t('Sign out and use {email}', { email: mismatch.invited })}>
              {t('Switch account')}
            </PillButton>
          ) : (
            <BottomAction tells words={t('Switch account')} about={t('To {name}', { name: mismatch.invited })} spoken={t('Sign out and use {email}', { email: mismatch.invited })} onClick={onSwitchAccount} />
          )}
          {request !== 'pending' && !(request === null && onAskToJoin) && (
            <PillButton
              variant="outline"
              onClick={() => void askAdmin()}
              spoken={copied ? undefined : inviterName
                ? t('Ask {admin} to invite {email}', { admin: inviterName, email: mismatch.current })
                : t('Ask an admin to invite {email}', { email: mismatch.current })}
            >
              {copied ? t('Copied') : t('Ask for an invite')}
            </PillButton>
          )}
        </div>
      ) : (
        <PillButton
          spoken={joining || error ? undefined : t('Join {band}', { band: bandName })}
          onClick={onComplete}
          loading={joining}
          aria-busy={joining}
          icon={error ? <RefreshCw className="w-5 h-5" /> : <Check className="w-5 h-5" />}
        >
          {joining ? t('Joining…') : error ? t('Try again') : t('Join')}
        </PillButton>
      )}
    >
      {/* Confetti */}
      {showConfetti && !mismatch && !error && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden>
          {[...Array(40)].map((_, i) => (
            <motion.div
              key={i}
              className="absolute w-3 h-3 rounded-full"
              style={{
                background: ['var(--accent)', 'var(--accent-rehearsal)', 'var(--destructive)', 'var(--secondary)'][i % 4],
                left: `${Math.random() * 100}%`,
                top: '-20px',
              }}
              initial={{ y: 0, x: 0, rotate: 0, opacity: 1 }}
              animate={{
                y: window.innerHeight + 100,
                x: (Math.random() - 0.5) * 200,
                rotate: Math.random() * 720,
                opacity: [1, 1, 0],
              }}
              transition={{
                duration: 2 + Math.random() * 2,
                delay: Math.random() * 0.5,
                ease: 'easeOut',
              }}
            />
          ))}
        </div>
      )}

      {/* Accent pill row */}
      <motion.div
        className="flex items-center gap-1"
        aria-hidden
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.1, duration: 0.35 }}
      >
        {Array.from({ length: 5 }).map((_, i) => (
          <span key={i} className="w-6 h-2.5 rounded-full bg-accent" />
        ))}
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2, duration: 0.35 }}
      >
        <Kicker overline={mismatch ? t('Band invite') : t('You’re joining')} title={bandName} size="xl" className="break-words" />
      </motion.div>

      {/* Bandmates */}
      <motion.div
        className="bg-card rounded-[24px] p-4 flex flex-col gap-3"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.35 }}
      >
        <p className="bw-label-md text-foreground">
          {memberCount > 0
            ? memberCount === 1
              ? t('{count} member + you', { count: memberCount })
              : t('{count} members + you', { count: memberCount })
            : t('Your band')}
        </p>
        {(bandmates.length > 0 || othersCount > 0) && (
          <div data-faces className="flex items-center">
            {bandmates.map((member) => (
              <div
                key={member.id}
                title={`${member.name} · ${instrumentText(member.role)}`}
                className="w-11 h-11 -mr-2 last:mr-0 rounded-full bg-white text-black border-[1.5px] border-border flex items-center justify-center shrink-0"
              >
                <span className="bw-h3" aria-hidden>
                  {getInitials(member.name)}
                </span>
                <span className="sr-only">
                  {member.name}, {member.isAdmin ? `${t('admin')}, ` : ''}
                  {instrumentText(member.role)}
                </span>
              </div>
            ))}
            {othersCount > 0 && (
              <div className="w-11 h-11 rounded-full bg-white text-black border-[1.5px] border-border flex items-center justify-center shrink-0">
                <span className="bw-label-md" aria-label={t('and {count} more', { count: othersCount })}>
                  +{othersCount}
                </span>
              </div>
            )}
          </div>
        )}
        {inviterName && <p className="bw-body-sm text-muted-foreground">{t('{name} invited you', { name: inviterName })}</p>}
      </motion.div>

      {/* You (new member) */}
      <motion.div
        className="dark bg-sheet text-sheet-foreground rounded-[24px] p-4 flex items-center gap-3"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4, duration: 0.35 }}
      >
        <div className="w-11 h-11 rounded-full bg-accent text-accent-foreground flex items-center justify-center shrink-0">
          <span className="bw-h3" aria-hidden>
            {getInitials(youName)}
          </span>
        </div>
        <div className="min-w-0 flex flex-col gap-1">
          <p className="bw-h3 truncate">
            {youName}
            <span className="sr-only">, {t('new member')}</span>
          </p>
          <p className="bw-label-sm truncate">{youMeta}</p>
        </div>
      </motion.div>

      {mismatch && request === null && onAskToJoin && (
        <div role="status" className="bg-muted rounded-[24px] px-4 py-3 flex flex-col gap-1">
          <p className="bw-h3 [overflow-wrap:anywhere]">{t('This invite is for {email}', { email: mismatch.invited })}</p>
          <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
            {t('You’re signed in as {account}. Ask to join {band} with this account, or sign out and open the invite with {email}.', { account: mismatch.current, band: bandName, email: mismatch.invited })}
          </p>
        </div>
      )}

      {mismatch && request === 'pending' && (
        <div role="status" className="bg-muted rounded-[24px] px-4 py-3 flex flex-col gap-1">
          <p className="bw-h3">{t('Waiting for an admin to approve')}</p>
          <p className="bw-body-sm text-muted-foreground">
            {t('{band}’s admins got your request to join with {email}. You’ll get a notification when they answer.', { band: bandName, email: mismatch.current })}
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="bg-muted border border-destructive rounded-[24px] px-4 py-3 flex items-start gap-3"
        >
          <AlertCircle className="w-5 h-5 shrink-0 text-destructive" aria-hidden />
          <p className="bw-body-sm text-foreground">{error}</p>
        </div>
      )}
    </AuthScreen>
  );
};

export default JoinerWelcomeBand;
