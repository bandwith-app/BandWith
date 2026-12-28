import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Check, Copy, Mail, MessageCircle, MessageSquare } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { openExternal } from '@/lib/nativeFiles';
import { emailUrl, smsUrl } from '@/lib/services/deputies';
import { whatsappUrl } from '@/lib/whatsapp';
import { useT } from '@/lib/i18n';

/**
 * B10: the reply is on the client's page and no email went, so nothing tells them. The message with their link
 * is ready: WhatsApp (with no number saved it asks who), a text, an email, or copied.
 */
export const TellClientSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  name: string;
  phone?: string | null;
  email?: string | null;
  subject: string;
  text: string;
  bandId?: string | null;
}> = ({ open, onClose, name, phone, email, subject, text, bandId }) => {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = (url: string, tab = false) => {
    if (tab && !Capacitor.isNativePlatform()) window.open(url, '_blank');
    else void openExternal(url);
    onClose();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  };
  return (
    <BwSheet open={open} onClose={onClose} overline={t('Reply sent')} title={t('Tell {name}', { name })} zIndex={160}>
      <div className="flex flex-col gap-3">
        <p className="bw-body-md text-muted-foreground">{t('Your reply is on their page, and nothing told them yet. The message with their link is ready.')}</p>
        <PillButton icon={<MessageCircle className="w-5 h-5" />} onClick={() => go(whatsappUrl(phone, text, bandId), true)}>
          WhatsApp
        </PillButton>
        {phone && (
          <PillButton variant="outline" icon={<MessageSquare className="w-5 h-5" />} onClick={() => go(smsUrl(phone, text))}>
            {t('Text message')}
          </PillButton>
        )}
        {email && (
          <PillButton variant="outline" icon={<Mail className="w-5 h-5" />} onClick={() => go(emailUrl(email, subject, text))}>
            {t('Email')}
          </PillButton>
        )}
        <PillButton variant="outline" icon={copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />} onClick={() => void copy()}>
          {copied ? t('Copied!') : t('Copy message')}
        </PillButton>
        {failed && <p role="alert" className="bw-body-sm text-destructive">{t('Could not copy the text.')}</p>}
      </div>
    </BwSheet>
  );
};
