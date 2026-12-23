import React from 'react';
import { FileText, RotateCcw, Search, Upload } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import type { TimesFor } from '@/app/components/rehearsal/LineTimesNotes';
import { ChordImportSheet, type PasteStart } from '@/app/components/rehearsal/ChordImportSheet';
import { readClipboardText } from '@/lib/clipboardText';
import { lyricsSearchUrl } from '@/lib/lyricsSearch';
import { openLinkInApp } from '@/lib/openLink';
import { useOnline } from '@/lib/offline/useOnline';
import type { ImportedSong } from '@/lib/songImport';
import { useT } from '@/lib/i18n';

/** What one tap on Paste lyrics finds on the clipboard. */
export async function pasteStart(): Promise<PasteStart> {
  try {
    const text = await readClipboardText();
    return text.trim() ? { text } : { problem: 'empty' };
  } catch {
    return { problem: 'blocked' };
  }
}

/** "Find lyrics": the web search with the song already in it (lyricsSearch.ts). */
export const FindLyricsButton: React.FC<{ title: string; artist?: string; className?: string; onNoSignal: () => void }> = ({ title, artist, className, onNoSignal }) => {
  const t = useT();
  const online = useOnline();
  return (
    <PillButton
      size="md"
      variant="outline"
      fullWidth={false}
      className={className}
      icon={<Search className="w-4 h-4" />}
      disabled={!title.trim()}
      onClick={() => {
        if (online) void openLinkInApp(lyricsSearchUrl(title, artist));
        else onNoSignal();
      }}
    >
      {t('Find lyrics')}
    </PillButton>
  );
};

/**
 * Lyrics in two taps (owner, 12-22): Find lyrics opens a web search with the
 * title and artist in it; the person copies the words, comes back, and Paste
 * lyrics brings them in, cleaned and split into verses and choruses, with a
 * preview to accept or edit. The clipboard is read only on that tap.
 */
export const LyricsTools: React.FC<{
  title: string;
  artist?: string;
  hasLyrics: boolean;
  onImport: (song: ImportedSong) => void;
  /** The song a file's line times (.lrc) would land on. */
  timesFor?: TimesFor;
  zIndex?: number;
}> = ({ title, artist, hasLyrics, onImport, timesFor, zIndex }) => {
  const t = useT();
  const [start, setStart] = React.useState<PasteStart | null>(null);
  const [open, setOpen] = React.useState(false);
  const [noSignal, setNoSignal] = React.useState(false);
  const online = useOnline();
  const paste = async () => {
    setStart(await pasteStart());
    setOpen(true);
  };
  return (
    <div className="flex flex-col gap-2" data-lyrics-tools>
      <div className="flex flex-wrap gap-2">
        <FindLyricsButton title={title} artist={artist} onNoSignal={() => setNoSignal(true)} />
        <PillButton size="md" variant={hasLyrics ? 'outline' : 'dark'} fullWidth={false} icon={<FileText className="w-4 h-4" />} onClick={() => void paste()}>
          {t('Paste lyrics')}
        </PillButton>
        <PillButton
          size="md"
          variant="outline"
          fullWidth={false}
          icon={<Upload className="w-4 h-4" />}
          onClick={() => {
            setStart(null);
            setOpen(true);
          }}
        >
          {t('From a file')}
        </PillButton>
      </div>
      <p className={cn('bw-body-sm text-muted-foreground', hasLyrics && title.trim() && !(noSignal && !online) && 'sr-only')} role={noSignal && !online ? 'status' : undefined}>
        {noSignal && !online
          ? t('No signal: the search needs it. You can still paste lyrics you copied.')
          : title.trim()
            ? t('Find the words on the web, copy them, come back and tap Paste lyrics.')
            : t('Write the title first: the search starts from it.')}
      </p>
      <ChordImportSheet
        open={open}
        onClose={() => setOpen(false)}
        onPick={onImport}
        title={title}
        artist={artist}
        hasLyrics={hasLyrics}
        initialTab={start ? 'lyrics' : 'file'}
        start={start}
        timesFor={timesFor}
        {...(zIndex === undefined ? {} : { zIndex })}
      />
    </div>
  );
};

/** What an import changed can be put back, until the words change again. `times`: a .lrc's times came too, or alone. */
export const LyricsUndo: React.FC<{ onUndo: () => void; times?: 'too' | 'only' }> = ({ onUndo, times }) => {
  const t = useT();
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 rounded-[20px] bg-card text-card-foreground" data-lyrics-undo>
      <span className="bw-body-md flex-1 min-w-[12ch]">{times === 'only' ? t('The line times are in.') : times ? t('The new lyrics are in, with their times.') : t('The new lyrics are in.')}</span>
      <PillButton size="sm" variant="outline" fullWidth={false} icon={<RotateCcw className="w-4 h-4" />} onClick={onUndo}>
        {t('Undo')}
      </PillButton>
    </div>
  );
};
