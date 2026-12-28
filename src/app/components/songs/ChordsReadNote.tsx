import React from 'react';
import { PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import { otherChordReading, type ImportedSong } from '@/lib/songImport';

const SHOWN = 8;

/**
 * In a preview of pasted or picked words: the chords written another way and
 * how they were read, the text kept as it was when the person says so, and the
 * lines that look like chords and stayed words (walk D3).
 */
export const ChordsReadNote: React.FC<{ song: ImportedSong; onChange: (next: ImportedSong) => void }> = ({ song, onChange }) => {
  const t = useT();
  const { chat, chordsRead, chordsUnread, asWritten, keptAsWritten } = song;
  const list = (items: string[]) => [...items.slice(0, SHOWN), ...(items.length > SHOWN ? [`+${items.length - SHOWN}`] : [])].join(' · ');
  return (
    <>
      {chat && (
        <p className="bw-body-sm text-muted-foreground" data-chat-removed>
          {t('Chat dates, names and marks were removed.')}
        </p>
      )}
      {!!chordsRead?.length && asWritten != null && (
        <div className="flex flex-col gap-2" data-chords-read>
          <p role="status" className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
            {keptAsWritten ? t('The words stay as they were written.') : t('Read as chords: {list}', { list: list(chordsRead.map((c) => `${c.from} = ${c.to}`)) })}
          </p>
          <PillButton variant="outline" size="md" fullWidth={false} className="self-start text-foreground border-foreground/40" onClick={() => onChange(otherChordReading(song))}>
            {keptAsWritten ? t('Read them as chords') : t('Keep the text as it was')}
          </PillButton>
        </div>
      )}
      {!!chordsUnread?.length && !keptAsWritten && (
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-chords-unread>
          {t('These lines look like chords but were not read: {lines}', { lines: list(chordsUnread) })}
        </p>
      )}
    </>
  );
};
