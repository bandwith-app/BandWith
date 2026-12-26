/**
 * Home right after the only band has gone (left, removed, deleted): what stayed and what didn't, in
 * one line. There from the first drawing until the app is opened again; read, never touched.
 */
import React from 'react';
import { useT } from '@/lib/i18n';

export const LeftBandLine: React.FC<{ band: string; songs: boolean }> = ({ band, songs }) => {
  const t = useT();
  return (
    <p role="status" data-testid="left-band" className="px-1 pb-6 bw-body-md text-foreground [overflow-wrap:anywhere]">
      {songs
        ? t('You’re no longer in {band}. Your own songs are still here; the band’s recordings and scores aren’t.', { band })
        : t('You’re no longer in {band}. Its songs and gigs aren’t here anymore.', { band })}
    </p>
  );
};
