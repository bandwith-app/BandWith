import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import { ArrowUpRight, Check, Send, X } from '@/app/components/icons';
import { useOnboarding } from '@/lib/OnboardingContext';
import { useAuth } from '@/lib/AuthContext';
import { AuthScreen, FormError, Kicker, PillButton, PillField } from '@/app/components/bw/Form';
import { OnboardingSheet } from './OnboardingChrome';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useCloseOnBack } from '@/lib/overlayBack';
import { Metric } from '@/app/components/bw/Metric';
import { setStatusBarTone } from '@/lib/systemBars';
import { useT } from '@/lib/i18n';
import { wizardTotal } from './onboardingSteps';

interface CompletionScreenProps {
  onComplete: () => void;
  /** Saving the band / profile: the button waits (one run only). */
  loading?: boolean;
  /** Saving failed: shown above the button, which then tries again. */
  error?: string | null;
}

export const CompletionScreen: React.FC<CompletionScreenProps> = ({
  onComplete,
  loading = false,
  error = null,
}) => {
  const t = useT();
  const { bandData, bandId, invites, sentInvites, songs, profileData, path, inviteNow } = useOnboarding();
  const { user } = useAuth();
  const [showContent, setShowContent] = useState(false);
  // A band of one (UX review 12-13, #7): the bandmates are what's missing, so
  // inviting them is the main button here; the dashboard stays one tap away.
  const canInvite = path === 'creator' && !!bandId;
  const askToInvite = canInvite && invites.length === 0 && !error;
  const [inviteOpen, setInviteOpen] = useState(false);

  // Full-bleed dark surface → light status-bar icons in both themes.
  useEffect(() => setStatusBarTone('dark'), []);

  useEffect(() => {
    // Delay content reveal for dramatic effect
    const timer = setTimeout(() => setShowContent(true), 500);
    return () => clearTimeout(timer);
  }, []);

  // You plus everyone invited.
  const memberCount = invites.length + 1;
  const songCount = songs.length;
  // Meter = 4×12 dots; one dot per member / song.
  const METER_DOTS = 48;
  const signedInAs = user?.email || profileData?.fullName;

  return (
    // Full-bleed dark screen (Figma "Ready to rock"): scope the dark theme so
    // fg / dot / muted tokens resolve to their on-dark values.
    <AuthScreen
      // `bw-auth-finish`: where the pills sit in a computer window (onboarding-desktop.css).
      className="bw-auth-finish dark bg-sheet text-foreground relative overflow-hidden"
      bodyClassName="pt-16 pb-8 gap-6"
      footer={
        <motion.div
          className="flex flex-col gap-3"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1 }}
        >
          {error && <FormError>{error}</FormError>}
          {askToInvite ? (
            <>
              <PillButton onClick={() => setInviteOpen(true)} disabled={loading} trailingIcon={<Send className="w-5 h-5" />}>
                {t('Invite your bandmates')}
              </PillButton>
              <PillButton variant="outline" onClick={onComplete} loading={loading} aria-busy={loading}>
                {t('Go to Home')}
              </PillButton>
            </>
          ) : (
            <>
              <PillButton onClick={onComplete} loading={loading} aria-busy={loading} trailingIcon={<ArrowUpRight className="w-5 h-5" />}>
                {error ? t('Try again') : t('Go to Home')}
              </PillButton>
              {canInvite && !error && (
                <PillButton variant="ghost" size="sm" onClick={() => setInviteOpen(true)} disabled={loading}>
                  {t('Invite another bandmate')}
                </PillButton>
              )}
            </>
          )}
        </motion.div>
      }
    >
      {/* Lime progress pills: one per step of the path, every one done */}
      <motion.div
        className="flex items-center gap-1"
        aria-hidden="true"
        initial="hidden"
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.08 } } }}
      >
        {Array.from({ length: wizardTotal(path) }).map((_, i) => (
          <motion.span
            key={i}
            className="h-2.5 w-6 rounded-full bg-accent"
            variants={{ hidden: { opacity: 0, scaleX: 0 }, show: { opacity: 1, scaleX: 1 } }}
            transition={{ type: 'spring', damping: 15, stiffness: 200 }}
          />
        ))}
      </motion.div>

      {/* Main Title */}
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: showContent ? 1 : 0, y: showContent ? 0 : 30 }}
        transition={{ duration: 0.6, delay: 0.2 }}
      >
        <Kicker title={t('Ready to rock.')} size="xl" />
      </motion.div>

      {/* Band Name */}
      <motion.p
        className="text-[18px] font-medium leading-[1.35] tracking-[-0.005em] text-muted-foreground"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: showContent ? 1 : 0, y: showContent ? 0 : 20 }}
        transition={{ duration: 0.5, delay: 0.4 }}
      >
        {bandData?.name ? t('{name} is all set up.', { name: bandData.name }) : t('You’re all set up.')}
      </motion.p>

      {/* Stats */}
      <motion.div
        className="flex gap-8"
        initial={{ opacity: 0 }}
        animate={{ opacity: showContent ? 1 : 0 }}
        transition={{ duration: 0.5, delay: 0.6 }}
      >
        <Metric
          className="flex-1"
          label={memberCount === 1 ? t('Member') : t('Members')}
          value={memberCount}
          fill={memberCount / METER_DOTS}
        />
        <Metric
          className="flex-1"
          label={songCount === 1 ? t('Song in repertoire') : t('Songs in repertoire')}
          value={songCount}
          fill={songCount / METER_DOTS}
        />
      </motion.div>

      {/* Who was invited: one row each, with the link to share where there is one */}
      {canInvite && invites.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label={t('Invited ({count})', { count: invites.length })}>
          {invites.map((invite) => (
            <InvitedRow key={invite.email} email={invite.email} sent={!!sentInvites[invite.email]} url={sentInvites[invite.email]?.inviteUrl ?? null} band={bandData?.name} />
          ))}
        </ul>
      )}
      {/* What happens next for the people invited. */}
      {canInvite && invites.length > 0 && (
        <p className="bw-body-sm text-muted-foreground">
          {t('They get an email with a link to join. Until then they show as Invited in Band members.')}
        </p>
      )}

      {/* Signed-in chip */}
      {signedInAs && (
        <motion.div
          className="self-start max-w-full flex items-center gap-2 px-3 py-2 rounded-full bg-muted"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: showContent ? 1 : 0, x: showContent ? 0 : -20 }}
          transition={{ duration: 0.5, delay: 0.8 }}
        >
          <Check className="w-3.5 h-3.5 shrink-0 text-accent" strokeWidth={2.5} />
          <p className="bw-label-sm text-foreground truncate">{t('Signed in as {account}', { account: signedInAs })}</p>
        </motion.div>
      )}
      {canInvite &&
        createPortal(
          <AnimatePresence>
            {inviteOpen && (
              <InviteSheet
                band={bandData?.name}
                onClose={() => setInviteOpen(false)}
                onInvite={(email) => inviteNow({ email, permission: 'member' })}
              />
            )}
          </AnimatePresence>,
          document.body,
        )}
    </AuthScreen>
  );
};

/** Opens the share sheet with the invite (copies it where there is none). True when copied. */
async function shareInvite(text: string, title: string): Promise<boolean> {
  try {
    if (Capacitor.isNativePlatform()) {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text });
    } else if (navigator.share) {
      await navigator.share({ title, text });
    } else {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Share sheet closed.
  }
  return false;
}

const InvitedRow: React.FC<{ email: string; sent: boolean; url: string | null; band?: string }> = ({ email, sent, url, band }) => {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <li className="flex items-center gap-3 rounded-[20px] bg-muted px-4 py-3 min-w-0">
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <p className="text-[15px] leading-[1.4] text-foreground truncate">{email}</p>
        <p className="bw-label-sm text-muted-foreground">{sent ? t('Invite sent') : t('Sending at the end')}</p>
      </div>
      {url && (
        <PillButton
          variant="outline"
          size="sm"
          fullWidth={false}
          onClick={async () => {
            const text = [band ? t('Join {band} on BandWith.', { band }) : t('Join our band on BandWith.'), url].join('\n');
            if (await shareInvite(text, t('BandWith invite'))) {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }
          }}
        >
          {copied ? t('Copied') : t('Share link')}
        </PillButton>
      )}
    </li>
  );
};

/** "Invite your bandmates" on the last screen: an email, sent at once (the band exists). */
const InviteSheet: React.FC<{
  band?: string;
  onClose: () => void;
  onInvite: (email: string) => Promise<{ inviteUrl: string | null; emailSent: boolean }>;
}> = ({ band, onClose, onInvite }) => {
  const t = useT();
  const drag = useSheetDrag(onClose);
  useCloseOnBack(true, onClose);
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ email: string; url: string | null } | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const send = async () => {
    if (!valid || sending) return;
    setSending(true);
    setError(null);
    const address = email.trim().toLowerCase();
    try {
      const result = await onInvite(address);
      setSent({ email: address, url: result.inviteUrl });
      setEmail('');
    } catch {
      setError(t('We couldn’t send the invite. Check your connection and try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <motion.div className="fixed inset-0 z-[200] flex items-end justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <motion.div
        className="relative w-full max-w-md"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 25 }}
        {...drag.sheet}
      >
        <OnboardingSheet
          overline={band}
          title={t('Invite your bandmates')}
          labelledBy="finish-invite-title"
          onClose={onClose}
          handleProps={drag.handle}
          closeIcon={<X className="w-4 h-4" strokeWidth={2} />}
        >
          <div data-keep-keyboard="" className="flex flex-col gap-4">
            {sent && (
              <div role="status" className="flex flex-col gap-3 p-4 rounded-[16px] bg-white/[0.08]">
                <span className="flex items-center gap-2 bw-body-sm">
                  <Check className="w-4 h-4 shrink-0 text-accent" strokeWidth={2.5} />
                  {t('Invite sent to {email}.', { email: sent.email })}
                </span>
                {sent.url && (
                  <PillButton
                    variant="outline"
                    size="md"
                    onClick={() =>
                      void shareInvite(
                        [band ? t('Join {band} on BandWith.', { band }) : t('Join our band on BandWith.'), sent.url].join('\n'),
                        t('BandWith invite'),
                      )
                    }
                  >
                    {t('Share link')}
                  </PillButton>
                )}
              </div>
            )}
            <PillField
              tone="sheet"
              label={sent ? t('Invite another bandmate') : t('Email address')}
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              value={email}
              error={error}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="bandmate@email.com"
              enterKeyHint="send"
              onKeyDown={(e) => {
                if (e.key === 'Enter') void send();
              }}
            />
            <PillButton onClick={() => void send()} disabled={!valid} loading={sending} trailingIcon={<Send className="w-5 h-5" />}>
              {t('Send invite')}
            </PillButton>
            {sent && (
              <PillButton variant="ghost" size="sm" onClick={onClose}>
                {t('Done')}
              </PillButton>
            )}
          </div>
        </OnboardingSheet>
      </motion.div>
    </motion.div>
  );
};

export default CompletionScreen;
