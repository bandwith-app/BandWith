import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Mail, Send } from '@/app/components/icons';
import { useAuth } from '@/lib/AuthContext';
import { AuthScreen, BackButton, FormError, Kicker, PillButton, PillField } from '@/app/components/bw/Form';
import { CLOCK_CLEAR_END } from './OnboardingChrome';
import { useT } from '@/lib/i18n';
import { authErrorMessage } from '@/lib/authErrors';

interface ForgotPasswordScreenProps {
  onBack: () => void;
  /** E-15: the email already typed on Sign in, so nobody types it twice. */
  initialEmail?: string;
}

export const ForgotPasswordScreen: React.FC<ForgotPasswordScreenProps> = ({
  onBack,
  initialEmail = '',
}) => {
  const t = useT();
  const { resetPassword } = useAuth();

  const [email, setEmail] = useState(initialEmail.trim());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError(t('Enter a valid email address.'));
      return;
    }
    setLoading(true);

    try {
      const { error } = await resetPassword(trimmed);
      if (error) {
        setError(authErrorMessage(error));
        setLoading(false);
        return;
      }
      setSuccess(true);
      setLoading(false);
    } catch (err) {
      setError(authErrorMessage(err));
      setLoading(false);
    }
  };

  // The email sits in its own span: split the sentence around it.
  const [sentBefore, sentAfter] = t('We sent a link to {email}. Follow it to create a new password. The link expires in 1 hour.').split('{email}');

  return (
    <AuthScreen top={<BackButton onClick={onBack} className="bw-lone-back" />}>
      <AnimatePresence mode="wait">
        {success ? (
          <motion.div
            key="success"
            className="flex-1 flex flex-col gap-5 pt-6"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="w-24 h-24 rounded-[24px] bg-accent text-accent-foreground flex items-center justify-center"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.1 }}
            >
              <Mail className="w-10 h-10" strokeWidth={1.75} />
            </motion.div>
            <Kicker overline={t('Link sent')} title={t('Check your email')} size="xl" className={CLOCK_CLEAR_END} />
            <p className="bw-auth-lede text-[18px] font-medium leading-[1.35] tracking-[-0.005em] text-muted-foreground max-w-[340px]">
              {sentBefore}<span className="text-foreground">{email}</span>{sentAfter}
            </p>
            {/* E-15: the link only finishes in the browser that asked for it. */}
            <p className="bw-body-md text-muted-foreground max-w-[340px]">
              {t('Open the link on this same phone, tablet or computer.')}
            </p>
            <div className="flex-1" />
            <PillButton icon={<ArrowRight className="w-5 h-5" />} onClick={onBack}>
              {t('Sign in')}
            </PillButton>
          </motion.div>
        ) : (
          <motion.form
            key="form"
            onSubmit={handleSubmit}
            noValidate
            className="flex-1 flex flex-col gap-5"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <Kicker overline={t('Account recovery')} title={t('Reset password')} className={CLOCK_CLEAR_END} />
            <p className="bw-auth-lede text-[16px] leading-[1.45] text-muted-foreground max-w-[340px]">
              {t("Enter the email you signed up with. We'll send you a link to choose a new password.")}
            </p>
            {error && <FormError>{error}</FormError>}
            <PillField
              label={t('Email')}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@yourband.com"
              icon={<Mail className="w-5 h-5" strokeWidth={1.75} />}
              required
              autoFocus
            />
            <div className="flex-1" />
            <PillButton
              type="submit"
              variant="primary"
              loading={loading}
              disabled={!email}
              icon={<Send className="w-5 h-5" />}
            >
              {t('Send link')}
            </PillButton>
          </motion.form>
        )}
      </AnimatePresence>
    </AuthScreen>
  );
};

export default ForgotPasswordScreen;
