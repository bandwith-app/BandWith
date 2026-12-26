import React from 'react';
import { Capacitor } from '@capacitor/core';
import { Mail, MessageCircle, MessageSquare } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { openExternal } from '@/lib/nativeFiles';
import { emailUrl, smsUrl } from '@/lib/services/deputies';
import { whatsappUrl } from '@/lib/whatsapp';
import { useT } from '@/lib/i18n';

/**
 * A sub with no BandWith account hears from the band only by message
 * (cases 193, 194, 195): the text is ready, the admin picks Email, WhatsApp
 * or Text and sends it from their own phone. Only the ways the sub can be
 * reached are offered.
 */
export const TellSubButtons: React.FC<{
  name: string;
  phone?: string | null;
  email?: string | null;
  subject: string;
  text: string;
  /** The sub's band; left out, the one on screen. */
  bandId?: string | null;
  /** Dark sheet (default) or the page. */
  tone?: 'sheet' | 'page';
}> = ({ name, phone, email, subject, text, bandId, tone = 'sheet' }) => {
  const t = useT();
  const send = (via: 'email' | 'whatsapp' | 'sms') => {
    const url =
      via === 'whatsapp' ? whatsappUrl(phone, text, bandId) : via === 'sms' ? smsUrl(phone || '', text) : emailUrl(email || '', subject, text);
    // A browser opens WhatsApp in a new tab; the rest hand over to the device.
    if (!Capacitor.isNativePlatform() && via === 'whatsapp') window.open(url, '_blank');
    else void openExternal(url);
  };
  if (!phone && !email) {
    return <p className="bw-body-sm opacity-80">{t('No phone or email saved for {name}: tell them yourself.', { name })}</p>;
  }
  const other = tone === 'sheet' ? 'white' : 'outline';
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t('Message {name}', { name })}>
      {email && (
        <PillButton size="sm" variant={phone ? other : 'primary'} fullWidth={false} icon={<Mail className="w-4 h-4" />} onClick={() => send('email')}>
          {t('Email')}
        </PillButton>
      )}
      {phone && (
        <PillButton size="sm" variant="primary" fullWidth={false} icon={<MessageCircle className="w-4 h-4" />} onClick={() => send('whatsapp')}>
          WhatsApp
        </PillButton>
      )}
      {phone && (
        <PillButton size="sm" variant={other} fullWidth={false} icon={<MessageSquare className="w-4 h-4" />} onClick={() => send('sms')}>
          {t('Text message')}
        </PillButton>
      )}
    </div>
  );
};
