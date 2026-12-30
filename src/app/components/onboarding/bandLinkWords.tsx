import React from 'react';
import { BandAvatar } from '@/app/components/bw/BandAvatar';
import type { BandLinkLook } from '@/lib/services/bandLink';
import type { useT } from '@/lib/i18n';

type TFn = ReturnType<typeof useT>;

/** A link that doesn't work any more, said the same on the page and on the card over the app. */
export const deadLinkWords = (look: Pick<BandLinkLook, 'state' | 'bandName' | 'inviterName'>, t: TFn) => ({
  title: look.state === 'expired' ? t('This link has expired') : t('This link no longer works'),
  body: !look.bandName
    ? t('Ask the person who sent it for a new one.')
    : look.inviterName
    ? t('Ask {name} for a new link to {band}.', { name: look.inviterName, band: look.bandName })
    : t('Ask an admin of {band} for a new link.', { band: look.bandName }),
});

export const turnedDownWords = (band: string, t: TFn) => ({
  title: t('Not this time'),
  body: t('{band} didn’t accept your request. If you think it’s a mistake, write to whoever sent you the link.', { band }),
});

/** Goes back to whoever sent the link. */
export const newLinkPlease = (band: string, t: TFn) =>
  band
    ? t('Hi! Your BandWith link for {band} no longer works. Can you send me a new one?', { band })
    : t('Hi! Your BandWith link no longer works. Can you send me a new one?');

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export const LinkBand: React.FC<{ name: string; logoUrl: string | null; className?: string }> = ({ name, logoUrl, className = 'w-24 h-24 bw-h1' }) => (
  <BandAvatar logoUrl={logoUrl} initials={initials(name)} heldSize={32} className={className} />
);
