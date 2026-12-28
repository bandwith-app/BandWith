import React from 'react';
import { AuthScreen, BackButton, FormError, Kicker, PillButton } from '@/app/components/bw/Form';
import { CLOCK_CLEAR_END } from './OnboardingChrome';
import { useT } from '@/lib/i18n';

interface InviteDeclinedProps {
  /** Null when the server didn't say. */
  bandName: string | null;
  /** Said no just now: who invited them hears it. False: the link was opened again later. */
  justNow: boolean;
  /** It can still be opened again. */
  canUndo: boolean;
  onUndo: () => void;
  undoing: boolean;
  error?: string | null;
  onDone: () => void;
}

/** After "Decline invitation": what happened, and the way back while there is one. It was one tap, and then the first page with not a word. */
export const InviteDeclined: React.FC<InviteDeclinedProps> = ({ bandName, justNow, canUndo, onUndo, undoing, error, onDone }) => {
  const t = useT();
  return (
    <AuthScreen
      bodyClassName="pt-3 gap-5"
      top={<BackButton onClick={onDone} className="bw-lone-back" />}
      footer={
        <>
          {error && <FormError>{error}</FormError>}
          {canUndo && (
            <PillButton variant="outline" onClick={onUndo} loading={undoing}>
              {t('Open it again')}
            </PillButton>
          )}
          <PillButton onClick={onDone} disabled={undoing}>
            {t('Continue')}
          </PillButton>
        </>
      }
    >
      <Kicker overline={bandName ?? t('Band invite')} title={t('Invite declined')} className={CLOCK_CLEAR_END} />
      <p role="status" className="bw-auth-lede text-[16px] leading-[1.45] tracking-[-0.003em] text-muted-foreground max-w-[340px] break-words">
        {justNow && t('The band knows you said no.')} {canUndo ? t('Changed your mind? You can open the invite again.') : t('To join later you need a new invite.')}
      </p>
    </AuthScreen>
  );
};

export default InviteDeclined;
