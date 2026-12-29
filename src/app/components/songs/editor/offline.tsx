/**
 * A picked file needs a connection, and the signal is gone: said beside the track, and asked at Save. Nothing is ever
 * dropped under "Saved" (walk 8 B1).
 */
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import type { SongDraft } from '@/lib/songDraft';

/** Of the files picked: the backing track alone, or others too (the words differ). */
export const onlyTrack = (d: SongDraft) => !!d.track.file && !d.audio.file && !d.score.file;

/** What the message of a save without them adds. */
export const withoutSays = (d: SongDraft, t: ReturnType<typeof useT>) =>
  onlyTrack(d) ? t('Without the backing track: add it when you’re back online.') : t('Without the new file: add it when you’re back online.');

export const OfflineFileSheet = ({ open, draft, onWait, onWithout }: { open: boolean; draft: SongDraft; onWait: () => void; /** Absent: there is nothing else to save. */ onWithout?: () => void }) => {
  const t = useT();
  const track = onlyTrack(draft);
  return (
    <BwSheet
      open={open}
      onClose={onWait}
      title={t('You’re offline')}
      tone="light"
      zIndex={140}
      footer={
        <div className="flex flex-col gap-2">
          <PillButton onClick={onWait}>{t('Wait')}</PillButton>
          {onWithout && (
            <PillButton variant="outline" onClick={onWithout}>
              {track ? t('Save without the track') : t('Save without the file')}
            </PillButton>
          )}
        </div>
      }
    >
      <p className="bw-body-lg pb-2">
        {track ? t('The backing track needs a connection. Everything else can be saved now.') : t('A new file needs a connection. Everything else can be saved now.')}
      </p>
    </BwSheet>
  );
};
