import React, { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { CheckCircle2, Download, Loader2, RotateCw, Trash2 } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { audioReasonText } from '@/app/components/event/audioReason';
import { useAudioDownloads } from '@/app/components/event/useAudioDownloads';
import { removeSavedAudio } from '@/lib/regiaAudio';
import { SAVED_AUDIO_CHANGED } from '@/lib/savedAudioEvent';
import { googleDriveFileId } from '@/lib/services/songFiles';
import { useT } from '@/lib/i18n';

/**
 * A song's recording on this device (its Audio tab), for every member: save
 * it and the player has it with no internet; take it off again. Not on the
 * web for a Google Drive link: Drive doesn't let other sites fetch its files.
 */
export const SavedAudioRow: React.FC<{ audioUrl: string; /** The song's backing track, saved and taken off with it (335). */ andUrl?: string; /** Whose they are: mine, or the band's that lends them. */ bandId?: string | null; /** Said when the song's two files have a row each. */ what?: string }> = ({ audioUrl, andUrl, bandId, what }) => {
  const t = useT();
  const refs = useMemo(() => [audioUrl, ...(andUrl ? [andUrl] : [])], [audioUrl, andUrl]);
  const { audio, cached, downloading, check, prepare, clear } = useAudioDownloads(refs, bandId);
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    let alive = true;
    const look = () => void check().then(() => alive && setLooked(true));
    look();
    window.addEventListener(SAVED_AUDIO_CHANGED, look);
    return () => {
      alive = false;
      window.removeEventListener(SAVED_AUDIO_CHANGED, look);
    };
  }, [check]);

  if (!looked || (!Capacitor.isNativePlatform() && googleDriveFileId(audioUrl))) return null;
  const here = refs.filter((r) => cached.has(r)).length;
  const saved = here === refs.length;
  const broken = refs.map((r) => (cached.has(r) ? undefined : audio[r])).find((a) => a?.state === 'failed');
  const failed = !saved && !downloading && broken?.state === 'failed' ? broken.reason : null;
  const pct = downloading ? Math.round(downloading.progress * 100) : 0;

  return (
    <div role="group" aria-label={[what, t('On this device')].filter(Boolean).join(' · ')} className="rounded-[20px] bg-card text-card-foreground px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-3">
      <span className="flex items-start gap-3 flex-1 min-w-[180px]">
        {saved ? <CheckCircle2 className="w-5 h-5 shrink-0 text-success mt-0.5" aria-hidden /> : <Download className="w-5 h-5 shrink-0 text-muted-foreground mt-0.5" aria-hidden />}
        <span className="flex flex-col gap-1 min-w-0" role="status">
          <span className="bw-body-md">{[what, saved ? t('Saved on this device') : here ? t('Audio on this device {ready}/{total}', { ready: here, total: refs.length }) : t('Not on this device yet')].filter(Boolean).join(' · ')}</span>
          <span className="bw-body-sm text-muted-foreground">
            {saved
              ? andUrl ? t('They play with no internet.') : t('It plays with no internet.')
              : downloading
                ? t('Downloading · {pct}%', { pct })
                : failed
                  ? audioReasonText(failed, t)
                  : andUrl ? t('Save them to play them with no internet.') : t('Save it to play it with no internet.')}
          </span>
        </span>
      </span>
      {saved ? (
        <PillButton variant="ghost" size="sm" fullWidth={false} icon={<Trash2 className="w-4 h-4" />} onClick={() => void Promise.all(refs.map((r) => removeSavedAudio(r))).then(() => clear())}>
          {t('Remove')}
        </PillButton>
      ) : (
        <PillButton
          variant="outline"
          size="sm"
          fullWidth={false}
          disabled={!!downloading}
          icon={downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : failed ? <RotateCw className="w-4 h-4" /> : <Download className="w-4 h-4" />}
          onClick={() => void prepare()}
        >
          {failed ? t('Try again') : t('Save on this device')}
        </PillButton>
      )}
    </div>
  );
};
