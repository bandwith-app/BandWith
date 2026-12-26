import React from 'react';
import { FileText, Search, Upload } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import type { TimesFor } from '@/app/components/rehearsal/LineTimesNotes';
import { ChordImportSheet, type PasteStart } from '@/app/components/rehearsal/ChordImportSheet';
import { webSearchUrl } from '@/lib/lyricsSearch';
import { openLinkInApp } from '@/lib/openLink';
import { useOnline } from '@/lib/offline/useOnline';
import type { ImportedSong } from '@/lib/songImport';
import { useT } from '@/lib/i18n';
import { pasteStart } from '../LyricsTools';
import { OpenRow } from './parts';

/** A web search with the song already in it: found there, copied, pasted here. */
/** The song has it already: looking for another is the smaller thing. */
const QUIET = 'border-border';

const FindButton: React.FC<{ label: string; short?: boolean; quiet?: boolean; url: string | null; onNoSignal: () => void }> = ({ label, short, quiet, url, onNoSignal }) => {
  const t = useT();
  const online = useOnline();
  return (
    <PillButton
      size={short ? 'sm' : 'md'}
      variant="outline"
      fullWidth={false}
      className={quiet ? QUIET : undefined}
      aria-label={label}
      icon={<Search className="w-4 h-4" />}
      disabled={!url}
      onClick={() => {
        if (online && url) void openLinkInApp(url);
        else onNoSignal();
      }}
    >
      {short ? t('Find', { context: 'web' }) : label}
    </PillButton>
  );
};

const Hint: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p role="status" className="bw-body-sm text-muted-foreground">
    {children}
  </p>
);

export interface FindPasteProps {
  title: string;
  artist: string;
  /** The song has words already: pasting replaces them. */
  has: boolean;
  onPaste: (song: ImportedSong) => void;
  timesFor: TimesFor;
  /** Lyrics & chords: the short row, with Import. */
  onImport?: () => void;
  /** Details: to the words the song has. */
  onOpen?: () => void;
}

/** Lyrics without typing them: search, copy, come back, paste. The preview and its cleaning are the import sheet's. */
export const FindPaste: React.FC<FindPasteProps> = ({ title, artist, has, onPaste, timesFor, onImport, onOpen }) => {
  const t = useT();
  const online = useOnline();
  const [start, setStart] = React.useState<PasteStart | null>(null);
  const [open, setOpen] = React.useState(false);
  const [noSignal, setNoSignal] = React.useState(false);
  const short = !!onImport;
  const named = !!title.trim();
  const offline = noSignal && !online;
  return (
    <div data-find-paste className="flex flex-col gap-3">
      {!short && has && onOpen && <OpenRow label={t('Edit the lyrics')} hint={t('This song has its lyrics. Pasting replaces them.')} onClick={onOpen} />}
      <div className="flex flex-wrap gap-2">
        <FindButton
          label={short ? t('Find lyrics and chords') : t('Find lyrics')}
          short={short}
          quiet={has}
          url={named ? webSearchUrl(title, artist, short ? 'lyrics chords' : 'lyrics') : null}
          onNoSignal={() => setNoSignal(true)}
        />
        <PillButton
          aria-label={short ? t('Paste lyrics and chords') : t('Paste lyrics')}
          size={short ? 'sm' : 'md'}
          // With no title yet, the title is the thing to do.
          variant={has || !named ? 'outline' : 'dark'}
          fullWidth={false}
          className={has ? QUIET : undefined}
          icon={<FileText className="w-4 h-4" />}
          onClick={async () => {
            setStart(await pasteStart());
            setOpen(true);
          }}
        >
          {short ? t('Paste', { context: 'verb' }) : t('Paste lyrics')}
        </PillButton>
        {onImport && (
          <PillButton size="sm" variant="outline" fullWidth={false} className={has ? QUIET : undefined} icon={<Upload className="w-4 h-4" />} onClick={onImport}>
            {t('Import', { context: 'verb' })}
          </PillButton>
        )}
      </div>
      {offline ? (
        <Hint>{t('No signal: the search needs it. You can still paste lyrics you copied.')}</Hint>
      ) : (
        !short && !(has && onOpen) && <Hint>{!named ? t('Write the title first: the search starts from it.') : t('Find them on the web, copy, come back and paste.')}</Hint>
      )}
      <ChordImportSheet open={open} onClose={() => setOpen(false)} onPick={onPaste} title={title} artist={artist} hasLyrics={has} initialTab="lyrics" start={start ?? {}} timesFor={timesFor} />
    </div>
  );
};

/** The same two steps for the chords: found on the web, or in a file. */
export const FindChords: React.FC<{ title: string; artist: string; has: boolean; onImport: () => void; onOpen: () => void; children?: React.ReactNode }> = ({ title, artist, has, onImport, onOpen, children }) => {
  const t = useT();
  const online = useOnline();
  const [noSignal, setNoSignal] = React.useState(false);
  const named = !!title.trim();
  return (
    <div data-find-chords className="flex flex-col gap-3">
      {has && <OpenRow label={t('Edit the chords')} hint={t('This song has its chords.')} onClick={onOpen} />}
      <div className="flex flex-wrap gap-2">
        <FindButton label={t('Find chords')} quiet={has} url={named ? webSearchUrl(title, artist, 'chords') : null} onNoSignal={() => setNoSignal(true)} />
        <PillButton size="md" variant="outline" fullWidth={false} className={has ? QUIET : undefined} icon={<Upload className="w-4 h-4" />} onClick={onImport}>
          {t('Import chords')}
        </PillButton>
        {children}
      </div>
      {noSignal && !online ? (
        <Hint>{t('No signal: the search needs it. You can still import a file.')}</Hint>
      ) : (
        !has && <Hint>{t('Copied from the web, an iReal Pro link, or a file.')}</Hint>
      )}
    </div>
  );
};
