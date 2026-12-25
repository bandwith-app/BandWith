import React from 'react';
import { Capacitor } from '@capacitor/core';
import { ArrowUpRight, FileMusic, FileText, Loader2, Pencil, Search } from '@/app/components/icons';
import { BwSheet, PillButton, PillField } from '@/app/components/bw';
import { chartSummary } from '@/app/components/ui/ChordChart';
import { LyricsText } from '@/app/components/ui/LyricsViewer';
import { cn } from '@/app/components/ui/utils';
import { chartBarCount, type SongChart } from '@/lib/ireal';
import { IREAL_FORUM_URL } from '@/lib/irealForum';
import { pastedLyrics, readSongFile, songFileTooLarge, SONG_FILE_ACCEPT, type ImportedSong, type SongFileError } from '@/lib/songImport';
import { openExternal } from '@/lib/nativeFiles';
import { useOnline } from '@/lib/offline/useOnline';
import { LineTimesNotes, type TimesFor } from './LineTimesNotes';
import { timesFitWords } from '@/lib/lrc';
import { openLinkInApp } from '@/lib/openLink';
import { lyricsSearchUrl } from '@/lib/lyricsSearch';
import { readClipboardText } from '@/lib/clipboardText';
import { takeReceivedChart, receivedChartName } from '@/lib/chartInbox';
import { useOnlyMine } from '@/app/components/songs/SongBand';
import { useT } from '@/lib/i18n';
import { IrealForumImport } from './IrealForumImport';

export type ImportTab = 'forum' | 'file' | 'lyrics';

/** Opened by "Paste lyrics": what the clipboard had, or why it gave nothing. */
export interface PasteStart {
  text?: string;
  problem?: 'empty' | 'blocked';
}

/** The lines left out of a paste, said in one line. */
const LEFT_OUT_SHOWN = 3;

/**
 * "Import chords and lyrics" for a song:
 * - From the forum: the forum opens on its search for the title; tap a song
 *   or a playlist link there (in the app it opens inside it; on the web in a
 *   window beside it, and the link comes back by a drag or a paste). A
 *   playlist opens whole (IrealForumImport); with `onPickMany` several of its
 *   songs come in together.
 * - From file: MusicXML (chords, and lyrics when the score has them),
 *   ChordPro or plain text.
 * - Lyrics: Find lyrics (a web search with the song in it), then paste from
 *   the clipboard. "Paste lyrics" elsewhere (LyricsTools) opens here with
 *   what it read (`start`), straight on the preview.
 * Lyrics always show in a preview, to edit or accept, before they replace the
 * song's own.
 * Nothing is looked up on a site: only what the musician brings in.
 */
export const ChordImportSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  onPick: (song: ImportedSong) => void;
  /** The song's title: the forum opens on its search; adding songs, a playlist's songs named like it come ticked. */
  title: string;
  /** The song's artist, for Find lyrics and to know a page's own title above pasted words. */
  artist?: string;
  /** Adding songs: tick one or more songs of a playlist and import them together (case 44). */
  onPickMany?: (charts: SongChart[]) => void;
  /** The song already has lyrics: the preview says they will be replaced. */
  hasLyrics?: boolean;
  initialTab?: ImportTab;
  /** Lyrics only, from what Paste lyrics read. */
  start?: PasteStart | null;
  /** The song a .lrc's times would land on; without it only the words come in. */
  timesFor?: TimesFor;
  /** Above the song form (z-100). */
  zIndex?: number;
}> = ({ open, onClose, onPick, onPickMany, title, artist, hasLyrics, initialTab = 'forum', start = null, timesFor, zIndex = 120 }) => {
  const t = useT();
  const mine = useOnlyMine();
  const [tab, setTab] = React.useState<ImportTab>(initialTab);
  const [error, setError] = React.useState<string | null>(null);
  /** What the forum opens on: the title, refined here if the forum names it otherwise. */
  const [query, setQuery] = React.useState(title);
  /** Remounts the forum part (a fresh paste box and list) on a tab change. */
  const [forumKey, setForumKey] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [received, setReceived] = React.useState<string | null>(null);
  const [pasted, setPasted] = React.useState('');
  const [preview, setPreview] = React.useState<ImportedSong | null>(null);
  /** The preview's words, being corrected. */
  const [editing, setEditing] = React.useState(false);
  /** …and corrected: Back must not lose it. */
  const [edited, setEdited] = React.useState(false);
  const [noSignal, setNoSignal] = React.useState(false);
  const online = useOnline();
  /** Written here when the song has none: a .lrc's times need it. */
  const [bpm, setBpm] = React.useState('');
  /** Closing with lyrics not used yet: the sheet asks first (partner, 12-11: they were dropped without a word). */
  const [leaving, setLeaving] = React.useState<ImportedSong | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const pasteBox = React.useRef<HTMLTextAreaElement>(null);

  const song = { title: title.trim() || query, artist };
  const names = React.useMemo(() => ({ verse: t('Verse'), chorus: t('Chorus'), bridge: t('Bridge') }), [t]);

  // Reads still running when the sheet closes are dropped (see readFile).
  const session = React.useRef(0);
  React.useEffect(() => {
    session.current += 1;
    if (!open) return;
    setPreview(null);
    setEditing(false);
    setEdited(false);
    setNoSignal(false);
    setBpm('');
    setLeaving(null);
    if (start) {
      setTab('lyrics');
      setQuery(title);
      setPasted(start.text ?? '');
      const song = start.text ? pastedLyrics(start.text, names, { title, artist }) : null;
      setError(
        start.problem === 'empty'
          ? t('The clipboard is empty: copy the lyrics first.')
          : start.problem === 'blocked'
            ? t('Could not read the clipboard: paste into the box below.')
            : song?.lyrics
              ? null
              : t('There is no text to import.'),
      );
      if (song?.lyrics) setPreview(song);
      return;
    }
    const name = receivedChartName();
    setReceived(name);
    setTab(name && initialTab !== 'lyrics' ? 'file' : initialTab);
    setQuery(title);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the title as it is when the sheet opens
  }, [open, initialTab, start]);

  const reset = () => {
    setError(null);
    setForumKey((k) => k + 1);
    setBusy(false);
    setPreview(null);
    setEditing(false);
    setEdited(false);
  };

  const close = () => {
    reset();
    setPasted('');
    setLeaving(null);
    onClose();
  };

  /** Close, the backdrop, a swipe, Back: lyrics pasted or read from a file aren't thrown away silently. */
  const requestClose = () => {
    const unused = preview?.lyrics ? preview : pasted.trim() ? pastedLyrics(pasted, names, song) : null;
    if (unused?.lyrics && !leaving) setLeaving(unused);
    else if (leaving) setLeaving(null);
    else close();
  };

  /**
   * `use`: of a .lrc, the words with their times, the words only, or the times only (the song's own words stay).
   * Not said: with the times, unless they would replace the song's.
   */
  const pick = ({ leftOut: _leftOut, timesLost: _timesLost, times, lyrics, ...rest }: ImportedSong, use: 'all' | 'words' | 'times' = times && timesFor && !timesFor.cut && !timesFor.timed && (timesFor.bpm.trim() || bpm) ? 'all' : 'words') => {
    const song: ImportedSong = {
      ...rest,
      ...(use !== 'times' && lyrics ? { lyrics } : {}),
      ...(use !== 'words' && times ? { times, ...(bpm ? { bpm: Number(bpm) } : {}) } : {}),
    };
    // Searched here under a title the form doesn't have yet: the song takes it.
    onPick(song.lyrics && !song.title && !title.trim() && tab === 'lyrics' && query.trim() ? { ...song, title: query.trim() } : song);
    close();
  };

  /** Lyrics go through the preview first; a chord chart alone is used straight away. */
  const offer = (song: ImportedSong) => {
    if (song.lyrics) {
      setError(null);
      setEditing(false);
      setEdited(false);
      setPreview(song);
    } else pick(song);
  };

  const fileErrors: Record<SongFileError, string> = {
    unsupported: t('Choose a MusicXML, ChordPro, text or .lrc file.'),
    empty: t('This file has no lyrics.'),
    'not-musicxml': t('This file is not MusicXML.'),
    'no-chords': t('This file has no chords or lyrics.'),
    'too-large': t('This file is too large.'),
  };

  const readFile = async (file: File) => {
    setError(null);
    // Too big: refused before it is read into memory.
    if (songFileTooLarge(file.name, file.size)) return setError(fileErrors['too-large']);
    const mine = session.current;
    setBusy(true);
    try {
      const song = await readSongFile(new Uint8Array(await file.arrayBuffer()), file.name, names);
      // Closed (or closed and reopened) while reading: nothing is applied.
      if (session.current !== mine) return;
      offer(song);
    } catch (e) {
      if (session.current !== mine) return;
      const code = (e as Error).message as SongFileError;
      setError(fileErrors[code] ?? fileErrors.unsupported);
    }
    if (session.current === mine) setBusy(false);
  };

  const useReceived = () => {
    const chart = takeReceivedChart();
    setReceived(null);
    if (chart) pick({ chart });
  };

  const previewPasted = (value: string) => {
    const read = pastedLyrics(value, names, song);
    if (read.lyrics) offer(read);
    else setError(t('There is no text to import.'));
  };

  const pasteFromClipboard = async () => {
    setError(null);
    try {
      const value = await readClipboardText();
      if (!value.trim()) {
        setError(t('The clipboard is empty: copy the lyrics first.'));
        return;
      }
      setPasted(value);
      previewPasted(value);
    } catch {
      // No clipboard access (browser setting): the box below takes a normal paste.
      setError(t('Could not read the clipboard: paste into the box below.'));
      pasteBox.current?.focus();
    }
  };

  /** Back from the preview: words corrected here go in the box to paste into; a file has none (and the box keeps no times), so it asks. */
  const backFromPreview = () => {
    if (edited && preview?.lyrics?.trim()) {
      if (tab !== 'lyrics' || preview.times) return setLeaving(preview);
      setPasted(preview.lyrics);
    }
    setPreview(null);
    setEditing(false);
    setEdited(false);
  };

  const times = timesFor ? preview?.times : undefined;
  const fits = !!times && !edited && !timesFor?.cut && timesFitWords(times, timesFor?.lyrics);
  const canTime = !!times && !timesFor?.cut;
  const noBpm = canTime && !timesFor?.bpm.trim() && !bpm;

  const tabs: { id: ImportTab; label: string }[] = [
    { id: 'forum', label: t('From the forum') },
    { id: 'file', label: t('From file') },
    { id: 'lyrics', label: t('Lyrics') },
  ];

  return (
    <BwSheet open={open} onClose={requestClose} overline={title.trim() || undefined} title={start ? t('Paste lyrics') : t('Import chords and lyrics')} zIndex={zIndex} portal>
      <div className="flex flex-col gap-5 pb-2">
        {leaving ? (
          <div className="flex flex-col gap-4" role="group" aria-label={t('These lyrics are not in the song yet')}>
            <div className="flex flex-col gap-1">
              <span className="bw-label-md">{t('These lyrics are not in the song yet')}</span>
              <span className="bw-body-md text-sheet-foreground/85">{hasLyrics ? t('These lyrics replace the ones the song has now.') : t('Use them, or close without them.')}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <PillButton variant="white" size="md" fullWidth={false} onClick={() => pick(leaving)}>
                {t('Use these lyrics')}
              </PillButton>
              <PillButton variant="ghost" size="md" fullWidth={false} className="text-sheet-foreground" onClick={() => setLeaving(null)}>
                {t('Back')}
              </PillButton>
              <PillButton variant="ghost" size="md" fullWidth={false} className="text-sheet-foreground" onClick={close}>
                {t('Close without them')}
              </PillButton>
            </div>
          </div>
        ) : preview ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="bw-label-md">{t('Preview')}</span>
              {(preview.title || preview.artist) && (
                <span className="bw-body-sm text-sheet-foreground/75 [overflow-wrap:anywhere]">{[preview.title, preview.artist].filter(Boolean).join(' · ')}</span>
              )}
              {preview.chart && (
                <span className="bw-body-sm text-sheet-foreground/75">
                  {[t('Chord chart'), chartSummary(preview.chart), t('{count} bars', { count: chartBarCount(preview.chart) })].filter(Boolean).join(' · ')}
                </span>
              )}
            </div>
            {times && timesFor && <LineTimesNotes times={times} song={timesFor} fits={fits} bpm={bpm} onBpm={setBpm} />}
            {timesFor && preview.timesLost && <p className="bw-body-sm text-sheet-foreground/80">{t('This file’s times can’t be used: only the words come in.')}</p>}
            {editing ? (
              <textarea
                value={preview.lyrics ?? ''}
                onChange={(e) => {
                  setPreview({ ...preview, lyrics: e.target.value });
                  setEdited(true);
                }}
                aria-label={t('Lyrics')}
                rows={12}
                className="w-full rounded-[16px] bg-sheet-foreground/[0.08] px-4 py-3 outline-none focus:ring-2 focus:ring-sheet-foreground/60 text-sheet-foreground font-mono text-[16px] leading-snug min-h-[min(44vh,420px)] resize-y"
              />
            ) : (
              <div className="max-h-[min(44vh,420px)] overflow-y-auto overscroll-contain rounded-[16px] bg-sheet-foreground/[0.08] px-4 py-3" data-lyrics-preview>
                <LyricsText lyrics={preview.lyrics} size={16} muted="text-sheet-foreground/65" className="flex flex-col gap-5" />
              </div>
            )}
            {!!preview.leftOut?.length && (
              <p className="bw-body-sm text-sheet-foreground/80 [overflow-wrap:anywhere]" data-left-out>
                {t('Left out, not part of the words: {lines}', {
                  lines: [
                    ...preview.leftOut.slice(0, LEFT_OUT_SHOWN),
                    ...(preview.leftOut.length > LEFT_OUT_SHOWN ? [`+${preview.leftOut.length - LEFT_OUT_SHOWN}`] : []),
                  ].join(' · '),
                })}
              </p>
            )}
            {/* First and alone: this one leaves the words as they are; the ones under the sentence don't. */}
            {fits && (
              <PillButton variant="white" size="md" fullWidth={false} className="self-start" disabled={noBpm} onClick={() => pick(preview, 'times')}>
                {t('Add only the times')}
              </PillButton>
            )}
            {hasLyrics && <p className="bw-body-sm text-sheet-foreground/80">{t('These lyrics replace the ones the song has now.')}</p>}
            <div className="flex flex-wrap gap-2">
              {canTime && (
                <PillButton
                  variant={fits ? 'outline' : 'white'}
                  size="md"
                  fullWidth={false}
                  className={fits ? 'text-sheet-foreground border-sheet-foreground/40' : undefined}
                  disabled={noBpm}
                  onClick={() => pick(preview, 'all')}
                >
                  {t('Use lyrics and times')}
                </PillButton>
              )}
              <PillButton
                variant={canTime ? 'outline' : 'white'}
                size="md"
                fullWidth={false}
                className={canTime ? 'text-sheet-foreground border-sheet-foreground/40' : undefined}
                disabled={!preview.lyrics?.trim()}
                onClick={() => pick(preview, 'words')}
              >
                {canTime ? t('Use only the words') : t('Use these lyrics')}
              </PillButton>
              <PillButton
                variant="ghost"
                size="md"
                fullWidth={false}
                className="text-sheet-foreground"
                icon={editing ? <FileText className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
                onClick={() => setEditing((v) => !v)}
              >
                {editing ? t('Preview') : t('Edit the words')}
              </PillButton>
              <PillButton variant="ghost" size="md" fullWidth={false} className="text-sheet-foreground" onClick={backFromPreview}>
                {t('Back')}
              </PillButton>
            </div>
          </div>
        ) : (
          <>
            {!start && <div role="tablist" aria-label={t('Import chords and lyrics')} className="flex items-center gap-1 self-start max-w-full overflow-x-auto p-1 rounded-full bg-sheet-foreground/[0.08]">
              {tabs.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === x.id}
                  onClick={() => {
                    reset();
                    setTab(x.id);
                  }}
                  className={cn(
                    'shrink-0 min-h-9 px-4 rounded-full bw-label-sm whitespace-nowrap transition-colors',
                    tab === x.id ? 'bg-sheet-foreground text-sheet' : 'text-sheet-foreground/75',
                  )}
                >
                  {x.label}
                </button>
              ))}
            </div>}

            {tab === 'forum' && (
              <div role="tabpanel" className="flex flex-col gap-4">
                <IrealForumImport
                  key={forumKey}
                  query={query}
                  onQuery={setQuery}
                  editableQuery
                  onPick={(chart) => pick({ chart })}
                  onPickMany={
                    onPickMany
                      ? (charts) => {
                          onPickMany(charts);
                          close();
                        }
                      : undefined
                  }
                />
              </div>
            )}

            {tab === 'file' && (
              <div role="tabpanel" className="flex flex-col gap-4">
                <p className="bw-body-md text-sheet-foreground/85">
                  {t('Choose a MusicXML (.musicxml, .mxl), ChordPro (.cho, .chordpro, .pro), text (.txt) or timed lyrics (.lrc) file. From iReal Pro: Share › Export › MusicXML, then save it to Files.')}
                </p>
                {received && (
                  <button
                    type="button"
                    onClick={useReceived}
                    className="flex items-center gap-3 p-3 rounded-[16px] bg-sheet-foreground/[0.08] text-left hover:bg-sheet-foreground/[0.12]"
                  >
                    <FileMusic className="w-5 h-5 shrink-0" aria-hidden />
                    <span className="flex-1 min-w-0 flex flex-col">
                      <span className="bw-label-sm text-sheet-foreground/75">{t('Received file')}</span>
                      <span className="bw-label-md truncate">{received}</span>
                    </span>
                    <span className="shrink-0 bw-label-sm underline underline-offset-2">{t('Use it')}</span>
                  </button>
                )}
                <input
                  ref={fileInput}
                  type="file"
                  className="hidden"
                  // iOS greys out types it doesn't know, so it gets no filter; the file is checked once read.
                  accept={Capacitor.getPlatform() === 'ios' ? undefined : SONG_FILE_ACCEPT}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void readFile(f);
                  }}
                />
                <PillButton
                  variant="white"
                  size="md"
                  fullWidth={false}
                  className="self-start"
                  loading={busy}
                  icon={busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileMusic className="w-4 h-4" />}
                  onClick={() => fileInput.current?.click()}
                >
                  {t('Choose a file')}
                </PillButton>
              </div>
            )}

            {tab === 'lyrics' && (
              <div role={start ? undefined : 'tabpanel'} className="flex flex-col gap-4">
                {!start && (
                  <>
                    {!title.trim() && <PillField label={t('Song title')} value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />}
                    <PillButton
                      variant="outline"
                      size="md"
                      fullWidth={false}
                      className="self-start text-sheet-foreground border-sheet-foreground/40"
                      icon={<Search className="w-4 h-4" />}
                      disabled={!song.title.trim()}
                      onClick={() => {
                        if (online) void openLinkInApp(lyricsSearchUrl(song.title, artist));
                        else setNoSignal(true);
                      }}
                    >
                      {t('Find lyrics')}
                    </PillButton>
                    {noSignal && !online && (
                      <p role="status" className="bw-body-md text-sheet-foreground/85">
                        {t('No signal: the search needs it. You can still paste lyrics you copied.')}
                      </p>
                    )}
                  </>
                )}
                <p className="bw-body-md text-sheet-foreground/85">
                  {t('Copy the lyrics, then paste them here. Empty lines separate the sections; chords above the words or in [brackets] stay with them.')}
                </p>
                <PillButton
                  variant={pasted.trim() ? 'outline' : 'white'}
                  size="md"
                  fullWidth={false}
                  className={cn('self-start', pasted.trim() && 'text-sheet-foreground border-sheet-foreground/40')}
                  icon={<FileText className="w-4 h-4" />}
                  onClick={() => void pasteFromClipboard()}
                >
                  {t('Paste from clipboard')}
                </PillButton>
                <div role="separator" className="flex items-center gap-3 text-sheet-foreground/60">
                  <span className="flex-1 h-px bg-sheet-foreground/20" />
                  <span className="bw-label-sm">{t('or paste them here')}</span>
                  <span className="flex-1 h-px bg-sheet-foreground/20" />
                </div>
                <textarea
                  ref={pasteBox}
                  value={pasted}
                  onChange={(e) => {
                    setPasted(e.target.value);
                    setError(null);
                  }}
                  aria-label={t('Lyrics')}
                  placeholder={[`${t('Verse')} 1`, t('First line…'), '', t('Chorus'), '…'].join('\n')}
                  rows={6}
                  className="w-full rounded-[16px] bg-sheet-foreground/[0.08] px-4 py-3 outline-none focus:ring-2 focus:ring-sheet-foreground/60 text-sheet-foreground placeholder:text-sheet-foreground/45 font-mono text-[15px] leading-snug min-h-[140px] resize-y"
                />
                {/* The next step once there is text: it stands out. */}
                <PillButton
                  variant={pasted.trim() ? 'white' : 'outline'}
                  size="md"
                  fullWidth={false}
                  className={cn('self-start', !pasted.trim() && 'text-sheet-foreground border-sheet-foreground/40')}
                  disabled={!pasted.trim()}
                  onClick={() => previewPasted(pasted)}
                >
                  {t('Preview')}
                </PillButton>
              </div>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="bw-body-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-1 pt-1 border-t border-sheet-foreground/15">
          <p className="pt-3 bw-body-sm text-sheet-foreground/70">
            {tab === 'forum' && !preview
              ? t('Only chords and form are imported: no melody, no lyrics.')
              : mine
                ? t('Only you see the lyrics and charts you import. Import only what you have the right to use.')
                : t('Only your band sees the lyrics and charts you import. Import only what you have the right to use.')}
          </p>
          {tab === 'forum' && !preview && (
            <button
              type="button"
              onClick={() => void openExternal(IREAL_FORUM_URL)}
              className="self-start min-h-9 flex items-center gap-1 bw-body-sm text-sheet-foreground/70 underline underline-offset-2"
            >
              {t('Chord charts from the iReal Pro community')}
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </BwSheet>
  );
};
