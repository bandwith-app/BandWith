import React from 'react';
import { Activity, ChevronDown, FileMusic, Link as LinkIcon, Mic, Minus, Music2, Plus, StickyNote, Youtube } from '@/app/components/icons';
import { PillButton, PillField, Selector } from '@/app/components/bw';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { useSongScore } from '@/lib/score/store';
import { useFlag } from '@/lib/appFlags';
import { useOnlyMine } from '@/lib/songBand';
import { useT } from '@/lib/i18n';
import { openLinkInApp } from '@/lib/openLink';
import { safeHttpsUrl } from '@/lib/services/songFiles';
import type { Song } from '@/lib/services/songs';
import { songChords } from '@/lib/songFormat';
import { genresOf, parseGenres } from '@/lib/songGenres';
import type { FileSlot } from '@/lib/songDraft';
import type { ImportedSong } from '@/lib/songImport';
import { keyLabel } from '@/lib/ireal';
import { cantCountText } from '@/lib/songClock';
import { sameKey } from '@/lib/songPage/setKeys';
import { MIN_BPM } from '@/lib/tempo';
import { parseKey, semitoneLabel, transposeKey } from '@/lib/transpose';
import { BPM_IN_ROW, BpmField } from '../BpmField';
import { DurationField } from '../DurationField';
import { KeyField } from '../KeyField';
import { drawnKey, KeyTag } from '../reading/SetKey';
import { fileNameOf, type SongEdit } from '../useSongEdit';
import { BackingTrackBox } from '../track/BackingTrackBox';
import { TimeField } from '../track/TimeField';
import { bpmNumber, planWithBpm } from '@/lib/track/plan';
import { planLeads } from '@/lib/track/sections';
import { OtherTempo, TempoCard } from './TempoCard';
import { useFindTempo } from './useFindTempo';
import { useSongClock } from './useSongClock';
import { useSongSound } from './useSongSound';
import { PagesBox } from './PagesBox';
import { FindChords, FindPaste } from './FindPaste';
import { Group, HasRow, OpenRow } from './parts';

/** What a new song's Details have more than a song's: Add song (SongAddPage). */
export interface NewSongParts {
  /** The band has it already. */
  twin: { title: string; artist?: string | null; open?: () => void } | null;
  onTyped: (field: 'title' | 'artist') => void;
  afterTitle?: React.ReactNode;
  afterArtist?: React.ReactNode;
  /** Several songs at once, from iReal Pro. */
  onMany?: () => void;
  autoFocus?: boolean;
}

export interface EditorDetailsProps {
  edit: SongEdit;
  /** A big screen: everything in view, in two columns. */
  /** The Track page open (BackingTrackBox). */
  trackPage: [boolean, (open: boolean) => void];
  wide: boolean;
  /** iPhone Duo standing half folded: the song on the Display, the rest on the Deck. */
  laptop?: boolean;
  /** The phone's More tools, open. */
  more: boolean;
  onMore: () => void;
  /** Save was asked for without a title. */
  asksTitle: boolean;
  onImport: (what: 'all' | 'chords') => void;
  onPaste: (song: ImportedSong) => void;
  onAnalyze?: () => void;
  liveV2: boolean;
  isNew?: NewSongParts;
  /** The digital score, where the band has it. */
  scoreParts?: React.ReactNode;
  /** To the Lyrics & chords tab. */
  onWords?: () => void;
  /** The key was changed and the chords haven't: asked under the key (walk 2-D2). */
  keyQuestion?: React.ReactNode;
}

const hasFile = (s: FileSlot) => !!s.file || !!s.ref;
const ROUND = 'w-11 h-11 flex items-center justify-center rounded-full border shrink-0 border-border text-foreground active:scale-[var(--press-scale,0.97)] transition-transform';

/** The song's facts, its files, how it is counted. Short on a phone, whole on a big screen. */
export const EditorDetails: React.FC<EditorDetailsProps> = ({ edit, wide, laptop, more, onMore, asksTitle, onImport, onPaste, onAnalyze, liveV2, isNew, scoreParts, onWords, keyQuestion, trackPage }) => {
  const t = useT();
  const { draft, set, loaded } = edit;
  const clock = useSongClock(edit, !!isNew);
  /** A song played with its recording: the tempo is found, tapped and heard right under its number. With a Track page, there. */
  const [finding, setFinding] = React.useState(false);
  const sound = useSongSound(finding ? clock.source : null);
  const finder = useFindTempo(clock, sound);
  const looked = React.useRef(false);
  React.useEffect(() => {
    if (!finding || looked.current) return;
    looked.current = true;
    finder.find();
  });
  /** The Track page's bars follow the number written here, when it is the same tempo counted another way. */
  const setBpm = (bpm: string) => {
    if (!draft.plan) return clock.setBpm(bpm);
    edit.setDraft((d) => ({ ...d, bpm, plan: d.plan && Number(bpm) >= MIN_BPM ? (planWithBpm(d.plan, Number(bpm)) ?? d.plan) : d.plan }));
  };
  const trackBpm = planLeads(draft) && Number(draft.bpm) >= MIN_BPM && !planWithBpm(draft.plan!, Number(draft.bpm)) ? bpmNumber(Math.round(draft.plan!.bpm)) : null;
  const [titleSeen, setTitleSeen] = React.useState(false);
  const [ways, setWays] = React.useState<{ youtube?: boolean; spotify?: boolean; recordingLink?: boolean; scoreLink?: boolean }>({});
  const [newGenre, setNewGenre] = React.useState<string | null>(null);
  const mine = useOnlyMine();
  /** The score's pages can be added and ordered (336). */
  const withPages = useFlag('song_pages');
  const noteName = mine ? t('Song note') : t('Band note');
  /** A digital score (320) moves with the key; a PDF or a photo can't. */
  const stored = useSongScore(loaded.band_id, loaded.id || undefined);
  const scored = !!draft.digital?.file || (!!stored && !draft.digital?.gone);
  const root = React.useRef<HTMLDivElement>(null);
  const hasWords = !!draft.lyrics.trim();
  const hasChords = !!draft.chart || songChords(draft.lyrics).length > 0;

  // Moved in this edit: the key it was in. Saved, the new key is the song's own, and this is gone.
  const keyNow = draft.key.trim() || keyLabel(draft.chart?.key) || '';
  const movedFrom = edit.moved && parseKey(keyNow) ? transposeKey(keyNow, -edit.moved) : null;
  /** As the song writes it: "A#" stays "A#". */
  const keyWas = movedFrom && sameKey(movedFrom, loaded.key) ? loaded.key!.trim() : movedFrom;

  const openWay = (way: keyof typeof ways) => {
    setWays((w) => ({ ...w, [way]: true }));
    window.setTimeout(() => {
      const at = root.current?.querySelector<HTMLElement>(`[data-way="${way}"]`);
      at?.querySelector('input')?.focus({ preventScroll: true });
      // Whole, with its label: a focus alone left it half under the parts at the bottom.
      at?.scrollIntoView?.({ block: 'nearest' });
    }, 30);
  };
  const youtube = !!draft.youtubeUrl || !!ways.youtube;
  const spotify = !!draft.spotify || !!ways.spotify;
  // A link opened by mistake, or given up for a file, is no dead end: the file stays next to it until it is written.
  const recordingLink = !!draft.audio.link || (!!ways.recordingLink && !hasFile(draft.audio));
  const scoreLink = !!draft.score.link || (!!ways.scoreLink && !hasFile(draft.score));

  const basics = (
    <div className="flex flex-col gap-5">
      <PillField
        label={t('Title')}
        value={draft.title}
        onChange={(e) => {
          setTitleSeen(true);
          set('title', e.target.value);
          isNew?.onTyped('title');
        }}
        error={!draft.title.trim() && (titleSeen || asksTitle) ? t('A song needs a title.') : undefined}
        autoComplete="off"
        enterKeyHint="next"
        data-editor-title
        autoFocus={isNew?.autoFocus}
      />
      {/* Under the one thing to write, until it is written. */}
      {isNew && !draft.title.trim() && !titleSeen && !asksTitle && <p className="bw-body-sm text-muted-foreground -mt-2">{t('Only the title is needed.')}</p>}
      {isNew?.afterTitle}
      {isNew?.twin && (
        <div role="status" data-twin className="flex items-center gap-3 pl-4 pr-2 py-2 -mt-2 rounded-[20px] bg-card text-card-foreground">
          <span className="flex-1 min-w-0 bw-body-md">
            {isNew.twin.artist
              ? mine
                ? t('You already have {title}, by {artist}.', { title: isNew.twin.title, artist: isNew.twin.artist })
                : t('The band already has {title}, by {artist}.', { title: isNew.twin.title, artist: isNew.twin.artist })
              : mine
                ? t('You already have {title}.', { title: isNew.twin.title })
                : t('The band already has {title}.', { title: isNew.twin.title })}
          </span>
          {isNew.twin.open && (
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={isNew.twin.open}>
              {t('Open it')}
            </PillButton>
          )}
        </div>
      )}
      <PillField
        label={t('Artist')}
        value={draft.artist}
        onChange={(e) => {
          set('artist', e.target.value);
          isNew?.onTyped('artist');
        }}
        autoComplete="off"
      />
      {isNew?.afterArtist}
      {/* The four numbers of a song on one line; Tap, Half and Double sit under the BPM. */}
      <div data-numbers className="grid grid-cols-4 gap-x-2 gap-y-2 items-start [&_select]:!pl-3 [&_select]:!pr-6 [&_select+svg]:!right-2 [&_select+svg]:!w-4 [&_select+svg]:!h-4">
        <KeyField label={t('Key')} value={draft.key} onChange={(v) => set('key', v)} />
        {/* Where "Set the tempo" opens. */}
        <div data-editor-step="bpm" className="contents">
          <BpmField className={BPM_IN_ROW} value={draft.bpm} onChange={setBpm} onScale={draft.plan ? undefined : clock.scale} />
        </div>
        <TimeField edit={edit} />
        <DurationField label={t('Length')} seconds={draft.durationSeconds || undefined} onChange={(v) => set('durationSeconds', v ?? 0)} />
        {keyWas && (
          <p data-key-was className="row-start-2 col-start-1 bw-body-sm text-muted-foreground">
            {t('Was {key}', { key: drawnKey(keyWas) })}
            {' · '}
            <span className="whitespace-nowrap">{semitoneLabel(edit.moved)}</span>
          </p>
        )}
      </div>
      {keyQuestion}
      {clock.cant && (
        <p role="status" className="bw-body-md" data-cant-count>
          {cantCountText(clock.cant, t)}
        </p>
      )}
      {/* Another BPM typed here than the file's: said where it is typed. */}
      {trackBpm ? (
        <div role="status" data-track-bpm className="flex flex-wrap items-center gap-3">
          <p className="bw-body-md flex-1 min-w-[16ch]">{t('The track goes at {bpm} BPM.', { bpm: trackBpm })}</p>
          <PillButton size="md" variant="outline" fullWidth={false} onClick={() => set('bpm', trackBpm)}>
            {t('Use {bpm} BPM', { bpm: trackBpm })}
          </PillButton>
        </div>
      ) : (
        !draft.plan && draft.bpm !== String(loaded.bpm ?? '') && Number(draft.bpm) >= MIN_BPM && <OtherTempo clock={clock} />
      )}
      {clock.hearable && !draft.plan && !draft.backingTrack && (finding || clock.bpm == null) &&
        (finding ? (
          <div data-editor-step="find">
            <TempoCard clock={clock} sound={sound} finder={finder} onAdd={() => edit.pick('audio')} />
          </div>
        ) : (
          <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<Activity className="w-4 h-4" />} onClick={() => setFinding(true)}>
            {t('Find the tempo')}
          </PillButton>
        ))}
    </div>
  );

  const words = (
    <Group title={t('Lyrics')} id="lyrics">
      <FindPaste title={draft.title} artist={draft.artist} has={hasWords} onPaste={onPaste} timesFor={edit.timesFor} />
    </Group>
  );
  const chords = (
    <Group title={t('Chords')}>
      <FindChords title={draft.title} artist={draft.artist} has={hasChords} onImport={() => onImport('chords')}>
        {onAnalyze && (
          <PillButton size="md" variant="outline" fullWidth={false} icon={<Mic className="w-4 h-4" />} onClick={onAnalyze} data-analyze-audio>
            {t('Analyze audio')}
          </PillButton>
        )}
      </FindChords>
    </Group>
  );

  const slotRow = (slot: 'audio' | 'score') => {
    const v = draft[slot];
    const audio = slot === 'audio';
    if (!hasFile(v)) return null;
    return (
      <HasRow
        testId={audio ? 'slot-recording' : 'slot-score'}
        icon={audio ? <Mic /> : <FileMusic />}
        name={v.file ? v.file.name : fileNameOf(v.ref ?? '')}
        use={
          v.file
            ? t('{size} MB · uploads when you save', { size: (v.file.size / 1024 / 1024).toFixed(1) })
            : audio
              ? draft.backingTrack && (hasFile(draft.track) || draft.track.link)
                ? t('To listen and practice')
                : t('Play uses this one')
              : mine
                ? t('Only you')
                : t('For the whole band')
        }
        act={{ text: t('Replace'), label: audio ? t('Replace the recording') : t('Replace the score'), onClick: () => edit.pick(slot) }}
        onRemove={() => set(slot, { ...v, file: null, ref: null })}
        removeLabel={audio ? t('Remove the recording') : t('Remove the score')}
      />
    );
  };
  const replacing = (v: FileSlot) =>
    (v.file && (v.link.trim() || v.ref)) || (v.link.trim() && v.ref) ? (
      <p role="status" className="bw-body-sm text-muted-foreground">
        {v.file ? t('The new file replaces what is there now when you save.') : t('The link replaces the uploaded file when you save.')}
      </p>
    ) : null;
  const linkField = (slot: 'audio' | 'score') => (
    <div data-way={slot === 'audio' ? 'recordingLink' : 'scoreLink'} className="scroll-my-4">
      <PillField
        type="url"
        label={slot === 'audio' ? t('Recording link') : t('Score link')}
        icon={<LinkIcon className="w-5 h-5" />}
        value={draft[slot].link}
        onChange={(e) => set(slot, { ...draft[slot], link: e.target.value })}
        placeholder="https://"
        autoComplete="off"
      />
    </div>
  );
  const audioThere = hasFile(draft.audio) || !!draft.audio.link.trim();
  const scoreLinkToAdd = more && !scoreLink && !hasFile(draft.score);
  const add = (label: string, icon: React.ReactElement, onClick: () => void) => (
    <PillButton size="md" variant="outline" fullWidth={false} icon={icon} onClick={onClick}>
      {label}
    </PillButton>
  );
  const files = (
    <Group title={t('Files')} id="files">
      <div data-editor-step="recording" className="contents">
        {slotRow('audio')}
        {recordingLink && linkField('audio')}
        {replacing(draft.audio)}
      </div>
      {youtube && (
        <div data-way="youtube" className="scroll-my-4">
          <PillField label={t('YouTube video')} icon={<Youtube className="w-5 h-5" />} type="url" value={draft.youtubeUrl} onChange={(e) => set('youtubeUrl', e.target.value)} placeholder="https://" autoComplete="off" />
        </div>
      )}
      {spotify && (
        <div data-way="spotify" className="scroll-my-4">
          <PillField label={t('Spotify')} icon={<Music2 className="w-5 h-5" />} type="url" value={draft.spotify} onChange={(e) => set('spotify', e.target.value)} placeholder="https://" autoComplete="off" />
        </div>
      )}
      {/* No new ones: Find and Import bring the chords in. A song that has one keeps it. */}
      {draft.chordsUrl.trim() && (
        <HasRow
          icon={<LinkIcon />}
          name={t('Chords link')}
          use={draft.chordsUrl.replace(/^https?:\/\//, '')}
          act={safeHttpsUrl(draft.chordsUrl) ? { text: t('Open', { context: 'verb' }), label: t('Open the chords link'), onClick: () => void openLinkInApp(safeHttpsUrl(draft.chordsUrl)!) } : undefined}
          onRemove={() => set('chordsUrl', '')}
          removeLabel={t('Remove the chords link')}
          testId="chords-link"
        />
      )}
      {(!audioThere || !youtube || !spotify || scoreLinkToAdd) && (
        <div role="group" aria-label={t('Add')} className="flex flex-wrap items-center gap-2">
          <span className="basis-full bw-label-sm text-muted-foreground">{t('Add')}</span>
          {!audioThere && add(t('Recording'), <Mic className="w-4 h-4" />, () => edit.pick('audio'))}
          {!audioThere && more && !recordingLink && add(t('Recording link'), <LinkIcon className="w-4 h-4" />, () => openWay('recordingLink'))}
          {!youtube && add('YouTube', <Youtube className="w-4 h-4" />, () => openWay('youtube'))}
          {!spotify && add('Spotify', <Music2 className="w-4 h-4" />, () => openWay('spotify'))}
          {scoreLinkToAdd && add(t('Score link'), <LinkIcon className="w-4 h-4" />, () => openWay('scoreLink'))}
        </div>
      )}
      {withPages && !draft.score.link.trim() ? <PagesBox edit={edit} onWords={onWords} /> : (slotRow('score') ?? (!draft.score.link.trim() && <OpenRow icon={<FileMusic />} label={t('Score', { context: 'song' })} hint={t('PDF or photo · max 20 MB')} onClick={() => edit.pick('score')} />))}
      {scoreLink && linkField('score')}
      {replacing(draft.score)}
      {scoreParts}
      {edit.fileError && (
        <p role="alert" className="bw-body-sm text-destructive">
          {edit.fileError}
        </p>
      )}
    </Group>
  );

  const note = (
    <Group title={noteName} id="notes">
      <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground">
        <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
          <StickyNote className="w-4 h-4" aria-hidden />
          {mine ? t('Only you read it') : t('Everyone in the band reads it')}
        </span>
        <textarea
          aria-label={noteName}
          rows={Math.min(8, Math.max(3, draft.bandNotes.split('\n').length))}
          value={draft.bandNotes}
          onChange={(e) => set('bandNotes', e.target.value)}
          placeholder={t('Arrangement ideas, key changes…')}
          className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 resize-none"
        />
      </label>
    </Group>
  );

  const inGenres = (g: string) => draft.genres.some((x) => x.toLowerCase() === g.toLowerCase());
  const addGenre = () => {
    const typed = parseGenres(newGenre ?? '');
    if (typed.length) set('genres', parseGenres([...draft.genres, ...typed].join(',')));
    setNewGenre(null);
  };
  const status = (
    <Group title={t('Status & genre')} id="status">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Status')}>
        {(['ready', 'learning', ...(loaded.status === 'suggested' ? (['suggested'] as const) : [])] as Song['status'][]).map((s) => (
          <Selector key={s} size="md" selected={draft.status === s} onClick={() => set('status', s)}>
            {s === 'ready' ? t('Ready') : s === 'learning' ? t('Learning') : t('Suggested')}
          </Selector>
        ))}
      </div>
      <div className="flex flex-col gap-2" role="group" aria-label={t('Genre')}>
        <span className="bw-label-sm text-muted-foreground">{t('Genre')}</span>
        {edit.genresFailed && <ActionError message={mine ? t('Couldn’t load your genres.') : t('Couldn’t load the band’s genres.')} onRetry={edit.retryGenres} />}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
          {genresOf([{ genre: [...edit.bandGenres, ...draft.genres].join(',') }]).map((g) => (
            <Selector key={g} size="md" selected={inGenres(g)} onClick={() => set('genres', inGenres(g) ? draft.genres.filter((x) => x.toLowerCase() !== g.toLowerCase()) : [...draft.genres, g])}>
              {g}
            </Selector>
          ))}
          {newGenre === null && (
            <PillButton size="sm" variant="outline" fullWidth={false} icon={<Plus className="w-4 h-4" />} aria-label={t('New genre')} onClick={() => setNewGenre('')}>
              {t('New', { context: 'genre' })}
            </PillButton>
          )}
        </div>
        {newGenre !== null && (
          <PillField
            label={t('New genre')}
            hideLabel
            autoFocus
            value={newGenre}
            onChange={(e) => setNewGenre(e.target.value)}
            onBlur={addGenre}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addGenre();
            }}
            placeholder={t('e.g. Funk, Soul')}
          />
        )}
      </div>
    </Group>
  );

  const transpose = edit.canTranspose && (
    <Group title={t('Transpose')} id="transpose">
      <div data-transpose-band className="flex items-center gap-3 min-h-14 px-4 py-2 rounded-[16px] bg-card text-card-foreground">
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="bw-body-lg">{scored ? t('Key, chords and score') : t('Key and chords')}</span>
          <span className="bw-body-sm text-muted-foreground">{mine ? t('They move together') : t('They move together, for everyone')}</span>
          {keyWas && <span className="bw-body-sm text-muted-foreground">{t('Was {key}', { key: drawnKey(keyWas) })}</span>}
        </span>
        <button type="button" aria-label={mine ? t('Transpose down') : t('Transpose the band down')} className={ROUND} onClick={() => edit.transpose(-1)}>
          <Minus className="w-5 h-5" />
        </button>
        <span className="bw-label-sm min-w-8 text-center" aria-live="polite">
          {keyWas ? <KeyTag own={keyWas} inSet={keyNow} /> : semitoneLabel(edit.moved)}
        </span>
        <button type="button" aria-label={mine ? t('Transpose up') : t('Transpose the band up')} className={ROUND} onClick={() => edit.transpose(1)}>
          <Plus className="w-5 h-5" />
        </button>
      </div>
    </Group>
  );

  const tempo = <BackingTrackBox edit={edit} clock={clock} liveV2={liveV2} page={trackPage} />;
  const many = isNew?.onMany && <OpenRow icon={<Music2 />} label={t('Several songs from iReal Pro')} hint={t('A whole playlist, with chords, key and tempo')} onClick={isNew.onMany} />;

  if (wide)
    return (
      <div ref={root} data-editor-columns className="grid grid-cols-1 @min-[680px]:grid-cols-2 gap-x-8 gap-y-10 items-start">
        <div data-editor-left className="flex flex-col gap-10 min-w-0">
          {basics}
          {/* With the words in, they are one tab away. */}
          {!hasWords && !draft.chart && words}
          {!hasWords && !draft.chart && chords}
          {many}
          {note}
          {status}
          {transpose}
        </div>
        <div data-editor-right className="flex flex-col gap-10 min-w-0">
          {files}
          {tempo}
        </div>
      </div>
    );
  const rest = more ? (
    <>
      {status}
      {transpose}
    </>
  ) : (
        <button type="button" data-more onClick={onMore} className="shrink-0 w-full min-h-14 flex items-center gap-3 px-4 py-3 rounded-[16px] border border-border text-left">
          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className="bw-body-lg">{t('More tools')}</span>
            <span className="bw-body-sm text-muted-foreground">
              {t('Status, genre, transpose, links')}
            </span>
          </span>
          <ChevronDown className="w-5 h-5 shrink-0" aria-hidden />
        </button>
  );
  if (laptop)
    return (
      <div ref={root} data-editor-columns>
        <div data-editor-left className="flex flex-col gap-10 min-w-0">
          {basics}
          {words}
          {chords}
          {many}
        </div>
        <div data-editor-right className="flex flex-col gap-10 min-w-0">
          {files}
          {note}
          {tempo}
          {rest}
        </div>
      </div>
    );
  return (
    <div ref={root} data-editor-columns className="flex flex-col gap-10">
      {basics}
      {words}
      {chords}
      {many}
      {files}
      {tempo}
      {note}
      {rest}
    </div>
  );
};
