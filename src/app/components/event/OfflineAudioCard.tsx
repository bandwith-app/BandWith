import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, RotateCw } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import type { AudioFailure } from '@/lib/regiaAudio';
import { onConnectionChange } from '@/lib/connection';
import { readChoice, waitsForWifi } from '@/lib/livePackConsent';
import { SAVED_AUDIO_CHANGED } from '@/lib/savedAudioEvent';
import { audioReasonText } from './audioReason';
import { useAudioDownloads } from './useAudioDownloads';

const isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

/**
 * "Audio on this device x/y" on a setlist. For whoever can be the stage
 * manager: Download brings the songs' files onto this device ahead of time, so
 * Stage mode plays them with no internet; `auto` does it by itself (the days
 * before, with internet; with this `userId`'s "Wi-Fi only" on, not on mobile
 * data). `personal`: every other member, and a setlist in
 * Repertoire, to rehearse with no signal (partner, 12-11).
 */
export const OfflineAudioCard: React.FC<{ songs: { title: string; audio?: string }[]; /** Whose songs they are. */ bandId?: string | null; auto?: boolean; userId?: string | null; rehearsal?: boolean; personal?: boolean; /** One line, no card: how many are missing and Download; nothing once they are all here. */ line?: boolean; className?: string }> = ({
  songs,
  bandId,
  auto = false,
  userId,
  rehearsal = false,
  personal = false,
  line = false,
  className,
}) => {
  const t = useT();
  const refs = useMemo(() => [...new Set(songs.map((s) => s.audio).filter((a): a is string => !!a))], [songs]);
  const key = refs.join('|');
  const dl = useAudioDownloads(refs, bandId);
  const { check, prepare } = dl;
  const started = useRef<'auto' | 'hand' | null>(null);
  /** This device was looked at: before, nothing is known to be missing. */
  const [looked, setLooked] = useState('');
  const may = useCallback(() => !waitsForWifi(userId), [userId]);

  useEffect(() => {
    if (!refs.length) return;
    if (auto && isOnline() && may()) {
      started.current = 'auto';
      void prepare(may);
    } else void check().then(() => setLooked(key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, auto]);

  // "Wi-Fi only": what waited comes down when the Wi-Fi is back.
  useEffect(() => {
    if (!auto) return;
    return onConnectionChange(() => {
      if (!readChoice(userId).wifiOnly || !isOnline() || !may()) return;
      started.current ??= 'auto';
      void prepare(may);
    });
  }, [auto, userId, may, prepare]);

  // Saved or taken off somewhere else (a song's Audio tab, Settings).
  useEffect(() => {
    const changed = () => void check();
    window.addEventListener(SAVED_AUDIO_CHANGED, changed);
    return () => window.removeEventListener(SAVED_AUDIO_CHANGED, changed);
  }, [check]);

  // Back online: try again the songs that failed for want of internet.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const back = () => {
      if (started.current && Object.values(dl.audioRef.current).some((a) => a.state === 'failed' && a.reason === 'offline')) void prepare(started.current === 'hand' ? undefined : may);
    };
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [prepare, may, dl.audioRef]);

  if (!refs.length) return null;

  const total = refs.length;
  const ready = refs.filter((r) => dl.cached.has(r)).length;
  const allReady = ready === total;
  const failed: { title: string; reason: AudioFailure }[] = [];
  for (const s of songs) {
    const a = s.audio ? dl.audio[s.audio] : undefined;
    if (a?.state === 'failed' && !dl.cached.has(s.audio!)) failed.push({ title: s.title, reason: a.reason });
  }
  const downloading = dl.downloading;
  const pct = downloading ? Math.round(downloading.progress * 100) : 0;

  if (line && ((allReady && !downloading) || looked !== key)) return null;
  const missing = total - ready;

  const start = () => {
    haptic.tap();
    started.current = 'hand';
    void prepare();
  };

  return (
    <div className={cn('flex flex-col gap-3', line ? '' : 'bg-card rounded-[16px] p-4', className)} aria-label={personal ? t('Audio on this device') : t('Audio for the stage manager')} role="group">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className={cn('flex gap-3 flex-1', line ? 'items-center min-w-0' : 'items-start min-w-[200px] [&>svg]:mt-0.5')}>
          {allReady ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-success" aria-hidden />
          ) : failed.length > 0 && !downloading ? (
            <AlertTriangle className="w-5 h-5 shrink-0 text-foreground" aria-hidden />
          ) : (
            <Download className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <span className="flex flex-col gap-1 min-w-0">
            <span className={cn(line ? 'bw-body-sm' : 'bw-body-md', 'tabular-nums')}>
              {line
                ? missing === 1
                  ? t('1 recording not on this device')
                  : t('{count} recordings not on this device', { count: missing })
                : t('Audio on this device {ready}/{total}', { ready, total })}
            </span>
            <span className={cn('bw-body-sm text-muted-foreground', line && !downloading && 'sr-only')}>
              {downloading
                ? t('Downloading {done}/{total} · {pct}%', { done: downloading.done, total: downloading.total, pct })
                : personal
                  ? allReady
                    ? t('Ready: the songs play with no internet.')
                    : t('Download it now: the songs play with no internet.')
                : allReady
                  ? t('Ready: the stage manager plays it without internet.')
                  : rehearsal
                    ? t('Download it now: at the rehearsal the stage manager plays it without internet.')
                    : t('Download it now: at the gig the stage manager plays it without internet.')}
            </span>
          </span>
        </span>
        {!allReady && !downloading && (
          <PillButton
            variant={failed.length || line ? 'outline' : 'dark'}
            size="sm"
            fullWidth={false}
            onClick={start}
            icon={failed.length ? <RotateCw className="w-4 h-4" /> : <Download className="w-4 h-4" />}
            className="shrink-0"
          >
            {failed.length ? t('Try again') : line ? t('Download') : t('Download audio')}
          </PillButton>
        )}
      </div>
      {downloading && (
        <div
          role="progressbar"
          aria-label={t('Download progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="h-1.5 rounded-full bg-foreground/[0.08] overflow-hidden"
        >
          <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
      )}
      {failed.length > 0 && !downloading && (
        <ul className="flex flex-col gap-2 border-t border-border pt-3">
          {failed.map((f, i) => (
            <li key={`${f.title}-${i}`} className="flex flex-col gap-0.5">
              <span className="bw-body-sm">{f.title}</span>
              <span className="bw-label-xs normal-case tracking-normal text-muted-foreground">{audioReasonText(f.reason, t)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
