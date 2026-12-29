import React from 'react';
import { Capacitor } from '@capacitor/core';
import { ChevronDown, FileMusic, Upload } from '@/app/components/icons';
import { PillButton, Toggle } from '@/app/components/bw';
import { BwSheet } from '@/app/components/bw/Screen';
import { chartSummary, WrittenForNote } from '@/app/components/ui/ChordChart';
import { LyricsText } from '@/app/components/ui/LyricsViewer';
import { cn } from '@/app/components/ui/utils';
import { IrealForumImport } from '@/app/components/rehearsal/IrealForumImport';
import { LineTimesNotes, type TimesFor } from '@/app/components/rehearsal/LineTimesNotes';
import { receivedChartName, takeReceivedChart } from '@/lib/chartInbox';
import { useOnlyMine } from '@/lib/songBand';
import { useT } from '@/lib/i18n';
import { chartBarCount, parseIrealLink, type SongChart } from '@/lib/ireal';
import { lyricsSummary } from '@/lib/lyrics';
import { timesFitWords } from '@/lib/lrc';
import { classifySongFile, prepareSongFile, songFileAccept } from '@/lib/services/songFiles';
import { normalizeLyrics, songChords } from '@/lib/songFormat';
import { pastedLyrics, readSongFile, SONG_FILE_ACCEPT, songFileTooLarge, taken, type ImportedSong } from '@/lib/songImport';
import { ChordsReadNote } from '@/app/components/songs/ChordsReadNote';
import { followedForm } from '@/lib/score/stage';
import { readScoreFile, type ScoreFile } from '@/lib/services/songScores';
import { hasPhrases, hasSigns } from '@/lib/songPage/charts';
import { useSuggesting } from './suggesting';

/** What the band takes from a file: what the song reads, and what it stores as a file. */
export interface Taken {
  song: ImportedSong;
  score?: File;
  recording?: File;
  /** The same MusicXML file as a score with a part for each player. */
  parts?: ScoreFile;
}
interface Found {
  name: string;
  song: ImportedSong;
  score?: File;
  recording?: File;
  parts?: ScoreFile;
}
type PartKey = 'words' | 'times' | 'chart' | 'score' | 'recording' | 'parts';
const NONE: Record<PartKey, boolean> = { words: false, times: false, chart: false, score: false, recording: false, parts: false };

/** Files with words or chords in them; the rest is a page or a recording. */
const READS = /\.(musicxml|mxl|xml|cho|chordpro|chopro|pro|crd|txt|lrc)$/i;

/** One way in for everything: it says what it found, and each part is taken or left. */
export const ImportSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  /** 'chords': opened from Chords, words alone aren't what was asked. */
  what: 'all' | 'chords';
  title: string;
  artist: string;
  words: string;
  chart: SongChart | null;
  hasScore: boolean;
  hasRecording: boolean;
  timesFor: TimesFor;
  /** The band has digital scores; `has`: the song has one. */
  withParts?: { has: boolean };
  onTake: (taken: Taken) => void;
}> = ({ open, onClose, what, title, artist, words, chart, hasScore, hasRecording, timesFor, withParts, onTake }) => {
  const t = useT();
  const mine = useOnlyMine();
  const suggesting = !!useSuggesting();
  const [found, setFound] = React.useState<Found | null>(null);
  const [on, setOn] = React.useState(NONE);
  const [error, setError] = React.useState<string | null>(null);
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [bpm, setBpm] = React.useState('');
  const [forum, setForum] = React.useState(false);
  const [query, setQuery] = React.useState(title);
  const [received, setReceived] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const names = React.useMemo(() => ({ verse: t('Verse'), chorus: t('Chorus'), bridge: t('Bridge') }), [t]);
  // Reads still running when the sheet closes are dropped.
  const session = React.useRef(0);
  /** Closing with pasted or read words not added: the sheet asks first, as Paste lyrics does (walk L3). */
  const [leaving, setLeaving] = React.useState<ImportedSong | null>(null);
  React.useEffect(() => {
    session.current += 1;
    if (!open) return;
    setFound(null);
    setError(null);
    setText('');
    setBusy(false);
    setBpm('');
    setForum(false);
    setLeaving(null);
    setQuery(title);
    setReceived(receivedChartName());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the title as it is when the sheet opens
  }, [open]);

  const unread = () => (suggesting ? t('Couldn’t read that file. MusicXML, ChordPro or text.') : t('Couldn’t read that file. MusicXML, ChordPro, text, PDF or a photo.'));
  const show = (all: Found) => {
    // When the lines are sung isn't part of a suggestion: nothing is asked, nor said, about it.
    const f: Found = suggesting ? { ...all, song: { ...all.song, times: undefined, timesLost: undefined } } : all;
    const { lyrics, chart: bars, times } = f.song;
    const there = [lyrics, bars, f.score, f.recording].filter(Boolean).length;
    if (!there && !f.parts) return setError(t('Nothing the app can use in there.'));
    if (what === 'chords' && lyrics && there === 1 && !songChords(normalizeLyrics(lyrics)).length) return setError(t('No chords in there, only words. Paste lyrics takes those.'));
    // What the song has already is replaced only when asked, or when it is the one thing brought in.
    const only = there === 1;
    // Times that fit the song's own words come alone: the band's words and chords stay (a .lrc has no chords).
    const fitting = !!times && !timesFor.cut && timesFitWords(times, words);
    const takeWords = !!lyrics && !fitting && (only || !words.trim());
    setError(null);
    setFound(f);
    setOn({
      words: takeWords,
      times: (fitting && (only || !timesFor.timed)) || (takeWords && !!times && !timesFor.cut && !timesFor.timed),
      chart: !!bars && (only || !chart),
      score: !!f.score && (only || !hasScore),
      recording: !!f.recording && (only || !hasRecording),
      // For chords the parts are only offered.
      parts: !!f.parts && (!there || (what === 'all' && !withParts?.has)),
    });
  };

  const readFiles = async (list: File[]) => {
    if (!list.length) return;
    setError(null);
    if (list.length > 1) return setError(t('Choose one file at a time.'));
    const [file] = list;
    const mine = session.current;
    setBusy(true);
    try {
      if (READS.test(file.name)) {
        if (songFileTooLarge(file.name, file.size)) throw new Error('too-large');
        const asScore = withParts && /\.(musicxml|mxl|xml)$/i.test(file.name) ? (await readScoreFile(file)).file : null;
        // A score with no words and no chords still has its parts.
        const song = await readSongFile(new Uint8Array(await file.arrayBuffer()), file.name, names).catch((e) => {
          if (asScore) return {};
          throw e;
        });
        if (session.current === mine) show({ name: file.name, song, ...(asScore ? { parts: asScore } : {}) });
      } else if (suggesting) {
        setError(classifySongFile(file) ? t('A suggestion has words and chords, not pages or recordings. Send this file to the admin in the chat.') : unread());
      } else {
        const p = await prepareSongFile(file);
        if (session.current !== mine) return;
        if (p.error !== null) setError(classifySongFile(file) ? p.error : unread());
        else show({ name: p.file.name, song: {}, ...(classifySongFile(p.file) === 'audio' ? { recording: p.file } : { score: p.file }) });
      }
    } catch (e) {
      if (session.current !== mine) return;
      const why = (e as Error).message;
      setError(why === 'too-large' ? t('This file is too large.') : why === 'empty' || why === 'no-chords' ? t('Nothing the app can use in there.') : unread());
    } finally {
      if (session.current === mine) setBusy(false);
    }
  };
  const readText = () => {
    const link = text.match(/irealb(?:ook)?:\/\/[^\s"<]+/);
    try {
      if (link) {
        const songs = parseIrealLink(link[0]).songs;
        const same = songs.find((s) => s.title.trim().toLowerCase() === title.trim().toLowerCase()) ?? songs[0];
        if (!same) throw new Error('empty');
        show({ name: same.title, song: { chart: same } });
      } else show({ name: '', song: pastedLyrics(text, names, { title, artist }) });
    } catch {
      setError(t('Couldn’t read that. Chords over the words, or an iReal Pro link.'));
    }
  };

  const { lyrics, chart: bars, times, leftOut, timesLost } = found?.song ?? {};
  const hasWords = !!words.trim();
  const fits = !!times && !timesFor.cut && timesFitWords(times, words);
  // Times go with the file's own words, or with the song's when they are the same.
  const canTime = !!times && !timesFor.cut && (on.words || fits);
  const takeTimes = canTime && on.times;
  const needsBpm = takeTimes && !timesFor.bpm.trim() && !(Number(bpm) > 0);
  const some = on.words || takeTimes || on.chart || on.score || on.recording || on.parts;
  const lost = on.chart && !!chart && (hasSigns(chart) || hasPhrases(chart));
  /** With what is taken, the song's bars are not the score's. */
  const still = on.parts && !!found?.parts && !followedForm(found.parts, { chart: on.chart && bars ? bars : chart, lyrics: on.words && lyrics ? lyrics : words });
  const lineCount = lyrics ? lyricsSummary(normalizeLyrics(lyrics)).lines : 0;

  /** Close, the backdrop, a swipe, Back. */
  const requestClose = () => {
    if (leaving) return setLeaving(null);
    let unused = found?.song.lyrics ? found.song : null;
    if (!unused && !found && text.trim()) {
      try {
        const read = pastedLyrics(text, names, { title, artist });
        if (read.lyrics) unused = read;
      } catch {
        /* nothing the sheet could have used */
      }
    }
    if (unused) setLeaving(unused);
    else onClose();
  };

  const row = (k: PartKey, label: string, detail: string, has: boolean) => (
    <label key={k} data-found={k} className="flex items-center gap-3 min-h-14 px-4 py-3 rounded-[16px] bg-card text-card-foreground cursor-pointer">
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="bw-body-lg">{label}</span>
        <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
          {[detail, has ? (on[k] ? t('replaces the song’s') : t('keeps the song’s')) : ''].filter(Boolean).join(' · ')}
        </span>
      </span>
      <Toggle aria-label={label} checked={on[k]} onCheckedChange={(v) => setOn((o) => ({ ...o, [k]: v }))} />
    </label>
  );

  const take = () => {
    if (!found || !some || needsBpm) return;
    const { lyrics: w, chart: c, times: ms, ...rest } = taken(found.song);
    onTake({
      song: {
        // The title, the artist, the key: only what the song lacks is filled (importPatch), and not for a file alone.
        ...(on.words || on.chart ? rest : {}),
        ...(on.words && w ? { lyrics: w } : {}),
        ...(on.chart && c ? { chart: c } : {}),
        ...(takeTimes && ms ? { times: ms, ...(Number(bpm) > 0 ? { bpm: Number(bpm) } : {}) } : {}),
      },
      ...(on.score && found.score ? { score: found.score } : {}),
      ...(on.recording && found.recording ? { recording: found.recording } : {}),
      ...(on.parts && found.parts ? { parts: found.parts } : {}),
    });
  };

  return (
    <BwSheet
      tone="light"
      open={open}
      onClose={requestClose}
      zIndex={120}
      overline={found?.name ? <span className="normal-case [overflow-wrap:anywhere]">{found.name}</span> : mine ? t('Only you') : suggesting ? t('A suggestion for the band') : t('For the band')}
      title={found ? t('What’s inside') : what === 'chords' ? t('Import chords') : t('Import', { context: 'title' })}
      footer={
        found && !leaving ? (
          <PillButton
            spoken={suggesting ? t('Add to the suggestion') : t('Add to the song')}
            aria-disabled={!some || needsBpm || undefined}
            className="aria-disabled:opacity-40"
            onClick={take}
          >
            {t('Add')}
          </PillButton>
        ) : undefined
      }
    >
      <div data-testid="import-sheet" className="flex flex-col gap-4 pb-2">
        <input
          ref={input}
          type="file"
          // iOS greys out types it doesn't know: no filter there, the file is checked once read.
          accept={Capacitor.getPlatform() === 'ios' ? undefined : [suggesting ? '' : songFileAccept(), SONG_FILE_ACCEPT].filter(Boolean).join(',')}
          className="hidden"
          aria-hidden
          tabIndex={-1}
          data-import-file
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            e.target.value = '';
            void readFiles(picked);
          }}
        />
        {leaving ? (
          <div className="flex flex-col gap-4" role="group" aria-label={t('These lyrics are not in the song yet')}>
            <div className="flex flex-col gap-1">
              <span className="bw-label-md">{t('These lyrics are not in the song yet')}</span>
              <span className="bw-body-md text-muted-foreground">{hasWords ? t('These lyrics replace the ones the song has now.') : t('Use them, or close without them.')}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <PillButton variant="dark" size="md" fullWidth={false} onClick={() => onTake({ song: leaving })}>
                {t('Use these lyrics')}
              </PillButton>
              <PillButton variant="ghost" size="md" fullWidth={false} className="text-foreground" onClick={() => setLeaving(null)}>
                {t('Back')}
              </PillButton>
              <PillButton variant="ghost" size="md" fullWidth={false} className="text-foreground" onClick={onClose}>
                {t('Close without them')}
              </PillButton>
            </div>
          </div>
        ) : found ? (
          <>
            {lyrics && row('words', songChords(normalizeLyrics(lyrics)).length ? t('Lyrics and chords') : t('Lyrics'), lineCount === 1 ? t('1 line') : t('{n} lines', { n: lineCount }), hasWords)}
            {times && canTime && row('times', t('Lyrics timing'), t('When each line starts'), !!timesFor.timed)}
            {times && (takeTimes || timesFor.cut) && <LineTimesNotes tone="light" times={times} song={timesFor} fits={fits && !on.words} bpm={bpm} onBpm={setBpm} />}
            {timesLost && <p className="bw-body-sm text-muted-foreground">{t('This file’s times can’t be used: only the words come in.')}</p>}
            {bars && row('chart', t('Chart, by bars'), [chartBarCount(bars) === 1 ? t('1 bar') : t('{count} bars', { count: chartBarCount(bars) }), chartSummary(bars)].filter(Boolean).join(' · '), !!chart)}
            <WrittenForNote chart={bars} />
            {found.score && row('score', t('Score'), mine ? t('A page to read') : t('A page for the whole band'), hasScore)}
            {found.parts && row('parts', t('Digital score'), [found.parts.parts.length === 1 ? t('1 part') : t('{n} parts', { n: found.parts.parts.length }), t('Next, who plays what')].join(' · '), !!withParts?.has)}
            {still && (
              <p role="status" className="bw-body-sm text-muted-foreground">
                {t('This score stays still while you play: its bars aren’t the ones the song follows.')}
                {bars && !on.chart && ` ${t('Take its chart too, and they go together.')}`}
              </p>
            )}
            {found.recording && row('recording', t('Recording'), t('Play uses this one'), hasRecording)}
            {lost && <p role="status" className="bw-body-md">{t('What’s written on the old chart goes with it.')}</p>}
            {on.words && lyrics && (
              <div tabIndex={0} role="group" aria-label={t('Preview')} data-lyrics-preview className="max-h-[min(36vh,340px)] overflow-y-auto overscroll-contain rounded-[16px] border border-border px-4 py-3">
                <LyricsText lyrics={lyrics} size={16} muted="text-muted-foreground" className="flex flex-col gap-5" />
              </div>
            )}
            {!!leftOut?.length && (
              <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-left-out>
                {t('Left out, not part of the words: {lines}', { lines: [...leftOut.slice(0, 6), ...(leftOut.length > 6 ? [`+${leftOut.length - 6}`] : [])].join(' · ') })}
              </p>
            )}
            <ChordsReadNote song={found.song} onChange={(song) => setFound({ ...found, song })} />
            <PillButton variant="outline" size="md" fullWidth={false} className="self-start" onClick={() => setFound(null)}>
              {t('Choose another')}
            </PillButton>
          </>
        ) : (
          <>
            <p className="bw-body-md text-muted-foreground">{suggesting ? t('MusicXML, ChordPro or text. You see what’s inside before anything changes.') : t('MusicXML, ChordPro, text, a PDF or a photo of the page. You see what’s inside before anything changes.')}</p>
            {received && (
              <button
                type="button"
                onClick={() => {
                  const c = takeReceivedChart();
                  setReceived(null);
                  if (c) show({ name: received, song: { chart: c } });
                }}
                className="flex items-center gap-3 min-h-14 px-4 py-2 rounded-[16px] bg-card text-card-foreground text-left"
              >
                <FileMusic className="w-5 h-5 shrink-0" aria-hidden />
                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="bw-body-lg line-clamp-2 [overflow-wrap:anywhere]">{received}</span>
                  <span className="bw-body-sm text-muted-foreground">{t('Opened with BandWith')}</span>
                </span>
              </button>
            )}
            <PillButton variant="dark" size="lg" icon={<Upload className="w-[18px] h-[18px]" />} loading={busy} onClick={() => input.current?.click()}>
              {t('Choose a file')}
            </PillButton>
            <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground">
              <span className="bw-label-sm text-muted-foreground">{t('Or paste what you copied')}</span>
              <textarea
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(null);
                }}
                rows={4}
                placeholder={t('Chords over the words, or an iReal Pro link')}
                className="w-full bg-transparent outline-none text-foreground placeholder:text-muted-foreground/60 text-[16px] leading-snug resize-none"
              />
            </label>
            {text.trim() && (
              <PillButton size="md" fullWidth={false} className="self-start" onClick={readText}>
                {t('Read', { context: 'verb' })}
              </PillButton>
            )}
            {error && (
              <p role="alert" className="bw-body-md text-destructive">
                {error}
              </p>
            )}
            <button type="button" aria-expanded={forum} onClick={() => setForum((f) => !f)} className="min-h-11 flex items-center gap-3 text-left">
              <span className="flex-1 bw-body-lg">{t('Look for it in the iReal Pro forum')}</span>
              <ChevronDown className={cn('w-5 h-5 shrink-0 transition-transform motion-reduce:transition-none', forum && 'rotate-180')} aria-hidden />
            </button>
            {forum && <IrealForumImport tone="light" query={query} onQuery={setQuery} editableQuery onPick={(c) => show({ name: c.title, song: { chart: c } })} />}
          </>
        )}
      </div>
    </BwSheet>
  );
};
