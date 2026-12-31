import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { Calendar, Check, MessageSquare, Music } from '@/app/components/icons';
import { AuthScreen, BackButton, FormError, PillButton } from '@/app/components/bw/Form';
import { setStatusBarTone } from '@/lib/systemBars';
import { parseLocalDate } from '@/lib/dates';
import { FIT, FitText } from '@/app/components/bw/FitText';
import { personName } from '@/lib/personName';
import { dateName, useT } from '@/lib/i18n';

export interface InviteData {
  id: string;
  band_id: string;
  email: string;
  role: 'admin' | 'member';
  status: string;
  created_at: string;
  expires_at: string;
  band: {
    id: string;
    name: string;
    logo_url?: string;
    description?: string;
  };
  member_count?: number;
  /** Confirmed gigs this calendar year (invite preview / lookup). */
  gigs_this_year?: number;
  inviter?: {
    full_name?: string;
    email?: string;
  };
}

interface JoinerInviteLandingProps {
  inviteData: InviteData | null;
  onAccept: () => void;
  onDecline: () => void;
  onBack?: () => void;
  /** Telling the server about the decline. */
  declining?: boolean;
  declineError?: string | null;
}

export const JoinerInviteLanding: React.FC<JoinerInviteLandingProps> = ({
  inviteData,
  onAccept,
  onDecline,
  onBack,
  declining = false,
  declineError = null,
}) => {
  const t = useT();
  const PERKS = [
    { icon: Calendar, label: t('Band events & shared calendar') },
    { icon: Music, label: t('Shared setlists & song library') },
    { icon: MessageSquare, label: t('Team chat & notifications') },
  ];
  const bandName = inviteData?.band?.name || t('Unknown Band');
  const bandLogo = inviteData?.band?.logo_url;
  const inviterName =
    personName(inviteData?.inviter, t('A band admin'));
  const memberRole = inviteData?.role === 'admin' ? 'Admin' : 'Member';
  const memberCount = inviteData?.member_count || 0;
  // "{name} invited you as {role}" with the role highlighted.
  const [invitedAsBefore, invitedAsAfter = ''] = t('{name} invited you as {role}', {
    name: inviterName,
    role: '\u0000',
  }).split('\u0000');

  // The invite landing is a dark screen (Figma frame in Dark mode): light status bar icons.
  useEffect(() => setStatusBarTone('dark'), []);

  // Get initials for avatar
  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((word) => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  // Format date
  const formatDate = (dateString: string) => {
    const date = parseLocalDate(dateString);
    return dateName(date, { month: 'short', day: 'numeric' });
  };

  return (
    <AuthScreen
      className="dark bg-sheet"
      bodyClassName="pt-3 gap-5"
      top={onBack ? <BackButton onClick={onBack} className="bw-lone-back" /> : undefined}
      footer={
        <>
          {declineError && <FormError>{declineError}</FormError>}
          <PillButton variant="outline" size="sm" onClick={onDecline} loading={declining}>
            {t('Decline invitation')}
          </PillButton>
          <PillButton spoken={t('Accept & continue')} onClick={onAccept} icon={<Check className="w-5 h-5" />}>
            {t('Accept')}
          </PillButton>
        </>
      }
    >
      <motion.div
        className="flex flex-col gap-5"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        {/* Lime is for Accept alone. */}
        <p className="bw-label-md text-muted-foreground">{t("You're invited")}</p>

        {/* Band */}
        <div className="flex items-center gap-4">
          <div className="w-24 h-24 rounded-full bg-white text-black flex items-center justify-center overflow-hidden shrink-0">
            {bandLogo ? (
              <img src={bandLogo} alt={bandName} className="w-full h-full object-cover" />
            ) : (
              <span className="bw-h1" aria-hidden>
                {getInitials(bandName)}
              </span>
            )}
          </div>
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <FitText as="h1" text={bandName} sizes={FIT.h1} maxLines={2} className="bw-h1 text-foreground" />
            <p className="bw-label-sm text-muted-foreground">
              {[
                memberCount === 1 ? t('{count} member', { count: memberCount }) : t('{count} members', { count: memberCount }),
                typeof inviteData?.gigs_this_year === 'number' && inviteData.gigs_this_year > 0 && t('{count} gigs this year', { count: inviteData.gigs_this_year }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {inviteData?.band?.description && (
              <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere] whitespace-pre-line">{inviteData.band.description}</p>
            )}
          </div>
        </div>

        {/* Inviter */}
        <div className="bg-card rounded-[24px] p-4 flex items-center gap-3">
          <div className="w-7 h-7 rounded-full bg-white text-black border-[1.5px] border-border flex items-center justify-center shrink-0">
            <span className="bw-label-sm" aria-hidden>
              {getInitials(inviterName)}
            </span>
          </div>
          <p className="bw-body-sm text-muted-foreground min-w-0">
            {memberRole === 'Admin' ? (
              <>
                {invitedAsBefore}
                <span className="text-foreground font-medium">{t('Admin')}</span>
                {invitedAsAfter}
              </>
            ) : (
              t('{name} invited you', { name: inviterName })
            )}
            {inviteData?.created_at && <> · {t('Sent {date}', { date: formatDate(inviteData.created_at) })}</>}
          </p>
        </div>

        {/* What you'll get */}
        <p className="bw-label-sm text-muted-foreground">{t("What you'll get")}</p>
        <ul className="flex flex-col gap-3">
          {PERKS.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-muted text-foreground flex items-center justify-center shrink-0">
                <Icon className="w-[18px] h-[18px]" aria-hidden />
              </span>
              <span className="text-[18px] font-medium leading-[1.35] tracking-[-0.005em] text-foreground">{label}</span>
            </li>
          ))}
        </ul>
      </motion.div>
    </AuthScreen>
  );
};

export default JoinerInviteLanding;
