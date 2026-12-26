import React, { useEffect, useRef, useState } from 'react';
import { Lock } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useAuth } from '@/lib/AuthContext';
import { authErrorMessage } from '@/lib/authErrors';
import { useT } from '@/lib/i18n';
import { CARD, IconTile, ROW, RowText } from './rows';

const PROVIDER: Record<string, string> = { google: 'Google', apple: 'Apple' };

/** Who keeps the password: BandWith, or the Google or Apple account they sign in with. */
export function passwordKeeper(user: { app_metadata?: { provider?: string; providers?: string[] } } | null | undefined): string | null {
  const all = user?.app_metadata?.providers ?? (user?.app_metadata?.provider ? [user.app_metadata.provider] : []);
  if (all.length === 0 || all.includes('email')) return null;
  return PROVIDER[all[0]] ?? null;
}

/** After one link, the next one waits: an impatient tap never sends several. */
const AGAIN_MS = 60_000;

/** Settings › Privacy & account: "Password" sends the same link as "Forgot password?", without signing out first (2.0). */
export const PasswordRow: React.FC = () => {
  const t = useT();
  const { user, resetPassword } = useAuth();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => setWaiting(false), AGAIN_MS);
    return () => clearTimeout(id);
  }, [waiting]);
  const keeper = passwordKeeper(user);
  const email = user?.email;
  if (!email) return null;
  const send = async () => {
    if (busy.current || waiting) return;
    busy.current = true;
    setSending(true);
    setError(null);
    try {
      const { error: failed } = await resetPassword(email);
      if (failed) setError(authErrorMessage(failed));
      else {
        setSent(true);
        setWaiting(true);
      }
    } catch (e) {
      setError(authErrorMessage(e));
    }
    busy.current = false;
    setSending(false);
  };
  return (
    <div className={cn(CARD, ROW, 'flex-wrap')}>
      <IconTile>
        <Lock />
      </IconTile>
      <RowText
        title={t('Password')}
        hint={
          <span className="[overflow-wrap:anywhere]">
            {keeper
              ? t('You sign in with {provider}, which keeps your password.', { provider: keeper })
              : sent
                ? <span role="status">{t('Sent to {email}. The link works for 1 hour.', { email })}</span>
                : t('To change it, we send a link to {email}.', { email })}
            {error && <span role="alert" className="block mt-1 text-destructive">{error}</span>}
          </span>
        }
      />
      {!keeper && !waiting && (
        <PillButton size="md" variant="outline" fullWidth={false} loading={sending} onClick={() => void send()}>
          {sent ? t('Send again') : t('Send the link')}
        </PillButton>
      )}
    </div>
  );
};
