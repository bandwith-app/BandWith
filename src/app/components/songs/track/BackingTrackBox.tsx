/** Details, Track: the file the band plays over, one door to the song on its bars, and the count-in. */
import React from 'react';
import { ListMusic, Mic, Music2, Plus } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw';
import type { SongClock } from '@/app/components/songs/editor/useSongClock';
import { Group, HasRow, OpenRow } from '@/app/components/songs/editor/parts';
import { fileNameOf, type SongEdit } from '@/app/components/songs/useSongEdit';
import { Toggle } from '@/app/components/bw/Toggle';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { useOnlyMine } from '@/lib/songBand';
import { playedFile, type FileSlot, type SongDraft } from '@/lib/songDraft';
import { findGrid, heardOf, type FoundGrid } from '@/lib/track/grid';
import { barsIn, barsOf, tempoLabel, CLICK_LEVEL, holdsLines, meterFor, planStale, shiftFor, type TempoFrom, type TrackPlan } from '@/lib/track/plan';
import { sectionsCut, sectionsFrom, sectionsWithTimes, trackState } from '@/lib/track/sections';
import { useTrackSound, type TrackSound } from '@/lib/track/sound';
import { Label, Small } from './parts';
import { TrackScreen } from './TrackScreen';

const holds = (s: FileSlot) => !!s.file || !!s.ref || !!s.link.trim();
const nameOf = (s: FileSlot) => (s.file ? s.file.name : s.link.trim() || fileNameOf(s.ref ?? ''));

/** Where the song already has its bar 1 in this file: set on it, or what its lines are counted from. */
function bar1Had(clock: SongClock, d: SongDraft): number | null {
  if (typeof clock.source !== 'string' || clock.source !== playedFile(d)?.id) return null;
  return clock.time.bar1 ?? clock.time.segments[0]?.at ?? (clock.timing ? 0 : null);
}

/** Somebody set where bar 1 falls in this file. Lines alone are counted from its start, which nobody checked. */
export const bar1Set = (clock: Pick<SongClock, 'time'>): boolean => clock.time.bar1 != null || clock.time.segments.length > 0;

/** What the song already had of its tempo, in this file. */
function gridHad(clock: SongClock, d: SongDraft): FoundGrid | null {
  const { segments, source } = clock.time;
  const bar1 = bar1Had(clock, d);
  const bpm = segments[0]?.bpm ?? (Number(d.bpm) || 0);
  if (bar1 == null || !bpm) return null;
  const from: TempoFrom = source === 'click' || source === 'midi' ? 'file' : source === 'audio' ? 'audio' : 'hand';
  return { bpm, segments: segments.length ? segments : [{ at: bar1, bpm }], bar1, from };
}

/** A tempo found now, on the song's own bar 1: that one was set by somebody, and its lines are counted from it. */
const onBar1 = (grid: FoundGrid, bar1: number): FoundGrid => {
  const by = bar1 - grid.bar1;
  return { ...grid, bar1, segments: grid.segments.map((s) => ({ ...s, at: s.at + by })) };
};

/** A plan for the song as it is now. Its sections and its lines stay where they still fit. */
export function planFor(d: SongDraft, grid: FoundGrid | null, had: boolean, clock: Pick<SongClock, 'timing' | 'parts' | 'row'>, sound: TrackSound | null): TrackPlan {
  const m = meterFor(d);
  const file = playedFile(d)?.id ?? '';
  // Timed again elsewhere since: its parts are kept, its tempo and lines are read from the song again.
  const stale = !!d.plan && planStale(d.plan, clock.row);
  const was = d.plan ? { ...d.plan, ...(stale ? { made: undefined } : {}) } : null;
  const time = file ? (grid ?? was!) : { bpm: Number(d.bpm) || 120, segments: [], bar1: 0, from: 'song' as const };
  const fresh = sectionsFrom(d, m, time.bpm, sound ? barsIn(time, sound.ms, m) : null);
  const fits = !stale && !!was && holdsLines(was, d.lyrics);
  // A cut version whose parts were marked before: its own order, without the times of the whole song.
  const cut = was || !file ? { sections: fresh } : sectionsCut(fresh, clock.parts);
  const timed = fits || cut.sections !== fresh ? null : sectionsWithTimes(was ? was.sections : fresh, clock.timing, d.lyrics, m);
  const otherFile = !was || was.file !== file;
  return {
    v: 1,
    // Nothing is transposed until somebody says which key this file is in.
    key: '',
    track: 1,
    click: CLICK_LEVEL,
    ...(was ?? {}),
    marks: grid || !file ? undefined : was?.marks,
    ...time,
    segments: file ? time.segments : [{ at: 0, bpm: time.bpm }],
    file,
    sections: fits ? was!.sections : (timed ?? cut.sections),
    skip: fits ? was!.skip : cut.skip,
    tapped: fits && !otherFile ? was!.tapped : undefined,
    partsTapped: fits && !otherFile ? was!.partsTapped : undefined,
    // Said of the file it was: another one is asked about again.
    drums: otherFile ? undefined : was!.drums,
    over: (fits && was!.over) || clock.timing?.over,
    ok: {
      grid: file ? (otherFile || stale ? had : !!was?.ok.grid) : !!Number(d.bpm),
      sections: fits && !otherFile && !!was?.ok.sections,
      lyrics: (fits && !otherFile && !!was?.ok.lyrics) || (!!timed && !!clock.timing && !clock.timing.retap?.length && (had || !file)),
    },
  } as TrackPlan;
}

export const BackingTrackBox: React.FC<{ edit: SongEdit; clock: SongClock; liveV2: boolean; /** The Track page open, kept by the editor: a foldable turned or opened builds this box again. */ page: [boolean, (open: boolean) => void] }> = ({ edit, clock, liveV2, page }) => {
  const t = useT();
  const { draft, setDraft } = edit;
  const mine = useOnlyMine();
  const online = useOnline();
  const [open, setOpen] = page;
  const own = holds(draft.track);
  const rec = holds(draft.audio);
  /** The song is played over a file: its own, or the recording. */
  const there = own || (rec && draft.backingTrack);
  const slot = playedFile(draft);
  const file = slot?.id ?? '';
  // The recording is read only when the Track page is asked for: most songs never need it.
  const [asked, setAsked] = React.useState(false);
  const sound = useTrackSound(slot, there || !!draft.plan || asked);
  const { state, left } = trackState(draft);
  const plan = draft.plan ?? null;

  const had = React.useRef(own);
  React.useEffect(() => {
    if (own && !had.current && !draft.backingTrack) setDraft((d) => ({ ...d, backingTrack: true }));
    had.current = own;
  }, [own, draft.backingTrack, setDraft]);

  // ── In: the file is listened to once, before its page opens ──
  const [part, setPart] = React.useState<number | null>(null);
  const stop = React.useRef<AbortController | null>(null);
  const latest = React.useRef(draft);
  latest.current = draft;
  const leave = () => {
    stop.current?.abort();
    stop.current = null;
    setPart(null);
    setAsked(false);
  };
  React.useEffect(() => leave, [file]);
  /** The times it has are needed to make or check the plan. */
  const toMake = state === 'new' || state === 'otherFile' || state === 'otherLyrics';
  // Words alone changed: the plan keeps its tempo and nothing is measured, so the song's times aren't waited for (offline).
  const measures = toMake && state !== 'otherLyrics';
  const enter = async (tapped = false) => {
    if (stop.current) return;
    // The file and what the song has of its times are both read first.
    if ((file && !sound) || !clock.ready) return setAsked(true);
    // Not read is not the same as no times: nothing is measured over what the song may have.
    if (file && measures && clock.unread) {
      setAsked(tapped);
      if (tapped) clock.reread();
      return;
    }
    setAsked(false);
    const stale = !!draft.plan && planStale(draft.plan, clock.row);
    if (toMake || stale) {
      const before = gridHad(clock, draft);
      // Changed lyrics alone keep the plan's tempo; timed again elsewhere, the song's is read.
      const its = state !== 'otherLyrics' || stale;
      let grid = file && its ? before : null;
      if (file && its && !grid) {
        const run = (stop.current = new AbortController());
        setPart(0);
        try {
          grid = await findGrid(sound!, file, Number(draft.bpm) || null, meterFor(draft), { signal: run.signal, onPart: (x) => stop.current === run && setPart(x) });
        } catch {
          return;
        } finally {
          if (stop.current === run) {
            stop.current = null;
            setPart(null);
          }
        }
        const bar1 = bar1Had(clock, draft);
        if (grid && bar1 != null) grid = onBar1(grid, bar1);
      }
      if (playedFile(latest.current)?.id !== slot?.id) return;
      const next = planFor(latest.current, grid, !!before && bar1Set(clock), clock, sound ?? null);
      setDraft((d) => ({ ...d, plan: next }));
    }
    setOpen(true);
  };
  // Asked for before the file was read: in as soon as it is.
  React.useEffect(() => {
    if (asked && (sound || !file) && clock.ready) void enter();
  });

  const shift = plan && draft.key ? shiftFor(plan.key, draft.key) : 0;
  const names = { tempo: t('Tempo'), sections: t('Sections'), lyrics: t('Lyrics') };
  const listening = part != null;
  const hint = (() => {
    if (listening) return t('Listening for the beat, {n}%', { n: Math.round(part * 100) });
    if (file && sound === null && (there || plan)) return t('This device can’t read the file');
    if (asked) return t('Reading the file…');
    if (file && measures && clock.unread) return t('The song’s tempo didn’t load. Tap to try again.');
    if (state === 'new') return file ? t('3 short checks, by ear') : t('Optional. Needs no file.');
    if (state === 'otherFile') return t('Another file: check the tempo');
    if (state === 'otherLyrics') return t('The lyrics changed: check them');
    if (state === 'toCheck') return t('Still to check: {what}', { what: left.map((x) => names[x]).join(', ') });
    const facts = [tempoLabel(plan!.bpm, meterFor(draft)), t('{n} bars', { n: barsOf(plan!.sections) })];
    if (shift) facts.push(Math.abs(shift) === 1 ? t('{n} semitone', { n: `${shift > 0 ? '+' : '−'}1` }) : t('{n} semitones', { n: `${shift > 0 ? '+' : '−'}${Math.abs(shift)}` }));
    return draft.lyrics.trim() ? t('Ready: the words follow. {facts}', { facts: facts.join(', ') }) : t('Ready. {facts}', { facts: facts.join(', ') });
  })();

  const inTrack = draft.backingTrack && draft.countInBars === 0;
  const count = draft.countInBars === 2 ? 2 : inTrack ? 0 : 1;
  /** Live counts in over a track too, unless the count is in it. My own songs are played with the track alone. */
  const counted = !draft.backingTrack || (liveV2 && !mine);
  const countHeard = draft.backingTrack && !inTrack ? (heardOf(file)?.countIn ?? 0) : 0;
  /** Something plays before bar 1 over this count: only the person knows whether it is drums. */
  const lead = draft.backingTrack && !inTrack && !!plan && plan.file === file && plan.ok.grid && plan.bar1 > 0;
  const use = (on: boolean) => setDraft((d) => ({ ...d, backingTrack: on }));

  return (
    <Group title={t('Track')} id="tempo">
      {there ? (
        <div data-backing className="flex flex-col gap-2">
          <HasRow
            testId="slot-track"
            icon={<Music2 />}
            name={nameOf(own ? draft.track : draft.audio)}
            use={!own ? t('The recording, as the backing track') : sound?.click ? (sound.click.side === 'left' ? t('Backing track, click on the left') : t('Backing track, click on the right')) : t('Backing track')}
            act={online ? { text: own ? t('Replace') : t('Change'), label: own ? t('Replace the backing track') : t('Add a backing track'), onClick: () => edit.pick('track') } : undefined}
            onRemove={() => setDraft((d) => ({ ...d, backingTrack: false, ...(own ? { track: { ref: null, file: null, link: '' } } : {}) }))}
            removeLabel={t('Remove the backing track')}
          />
          {!online && !!draft.track.file && <p role="status" className="bw-body-md">{t('The backing track needs a connection. Everything else can be saved now.')}</p>}
          <label className="flex items-center gap-3 px-4 py-2 min-h-14 rounded-[16px] bg-card text-card-foreground">
            <span className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span className="bw-body-lg">{t('Play over it')}</span>
              <span className="bw-body-sm text-muted-foreground">{draft.backingTrack ? t('Play starts the track.') : t('Off: kept for when you need it.')}</span>
            </span>
            <Toggle checked={draft.backingTrack} onCheckedChange={use} aria-label={t('Play over it')} />
          </label>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <OpenRow icon={<Plus />} label={t('Add a backing track')} hint={!online ? t('The backing track needs a connection. Everything else can be saved now.') : mine ? t('The file you play over.') : t('The file the band plays over on stage.')} onClick={() => edit.pick('track')} disabled={!online} />
          {rec && <OpenRow icon={<Mic />} label={t('Play over the recording')} hint={nameOf(draft.audio)} onClick={() => use(true)} />}
        </div>
      )}
      <div data-editor-step="timing">
        <div data-editor-step="start">
          <div data-editor-step="changes">
            <div data-editor-step="parts" className="flex flex-col gap-2">
              <OpenRow icon={<ListMusic />} label={file ? t('Make the words follow') : t('Count the song in bars')} hint={hint} onClick={() => void enter(true)} />
              {(listening || (asked && sound === undefined)) && (
                <PillButton size="md" variant="ghost" fullWidth={false} className="self-start" onClick={leave}>
                  {t('Cancel')}
                </PillButton>
              )}
              {asked && sound === null && !there && !plan && (
                <p role="status" className="bw-body-sm">{t('This device can’t read the file')}</p>
              )}
            </div>
          </div>
        </div>
      </div>
      {counted && (
        <div role="group" aria-label={t('Count-in')} data-editor-step="count" className="flex flex-col gap-2">
          <Label>{t('Count-in')}</Label>
          <div className="flex flex-wrap gap-2">
            {[1, 2, ...(draft.backingTrack ? [0] : [])].map((n) => (
              <Selector key={n} size="md" selected={count === n} onClick={() => edit.set('countInBars', n)}>
                {n === 1 ? t('1 bar') : n === 2 ? t('2 bars') : t('Already in the track')}
              </Selector>
            ))}
          </div>
          {countHeard > 0 && (
            <span className="flex flex-wrap items-center gap-3" data-heard-count>
              <p className="bw-body-md flex-1 min-w-[16ch]">{t('The track counts in by itself: {n} clicks before bar 1.', { n: countHeard })}</p>
              <PillButton size="md" variant="outline" fullWidth={false} onClick={() => edit.set('countInBars', 0)}>{t('Use that count')}</PillButton>
            </span>
          )}
          {inTrack && <Small>{t('The app adds no clicks of its own.')}</Small>}
          {lead && (
            <label className="flex items-center gap-3 px-4 py-2 min-h-14 rounded-[16px] bg-card text-card-foreground">
              <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span className="bw-body-lg">{t('Drums before bar 1')}</span>
                <span className="bw-body-sm text-muted-foreground">{t('The count shows the numbers, with no click over them.')}</span>
              </span>
              <Toggle checked={!!plan.drums} onCheckedChange={(on) => setDraft((d) => ({ ...d, plan: d.plan && { ...d.plan, drums: on || undefined } }))} aria-label={t('Drums before bar 1')} />
            </label>
          )}
          {draft.pickupBeats > 0 && (
            <span className="flex flex-wrap items-center gap-3" data-pickup>
              <p className="bw-body-md flex-1 min-w-[16ch]">
                {draft.pickupBeats === 1 ? t('The band comes in 1 beat before the 1') : t('The band comes in {n} beats before the 1', { n: draft.pickupBeats })}
              </p>
              <PillButton size="md" variant="outline" fullWidth={false} onClick={() => edit.set('pickupBeats', 0)}>{t('Remove')}</PillButton>
            </span>
          )}
        </div>
      )}
      {open && plan && (!file || sound) && <TrackScreen edit={edit} file={file ? sound! : null} plan={plan} onPlan={(p) => setDraft((d) => ({ ...d, plan: p }))} onClose={() => setOpen(false)} />}
    </Group>
  );
};
