import React from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown, Mic, Play, Plus, Square } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { COMMON_TIMES, DEFAULT_TIME, meterOf, normalizeTime } from '@/lib/meter';
import { hasTwoFiles } from '@/lib/services/songs';
import type { FileSlot } from '@/lib/songDraft';
import { tempoLines, tempoText } from '@/lib/songClock';
import { startPlan } from '@/lib/songSound';
import { bpmAt, firstBarBpm } from '@/lib/tempoMap';
import { useOnlyMine } from '@/lib/songBand';
import { fileNameOf, type SongEdit } from '../useSongEdit';
import { Bar1Wave, bar1Plan } from './Bar1Wave';
import { LinesTiming, TrackParts } from './TimedWords';
import { TempoCard, ROUND, Small } from './TempoCard';
import { TempoChanges } from './TempoChanges';
import { useFindTempo } from './useFindTempo';
import type { SongClock } from './useSongClock';
import { useSongSound, type SongSound } from './useSongSound';
import { HasRow } from './parts';

const Part: React.FC<{ title: string; id?: string; children: React.ReactNode }> = ({ title, id, children }) => (
  <div role="group" aria-label={title} data-editor-step={id} className="flex flex-col gap-2 scroll-mt-4">
    <span className="bw-label-sm text-muted-foreground">{title}</span>
    {children}
  </div>
);
/** Most songs are in one of these; the others are one tap away. */
const MOST = ['4/4', '3/4', '6/8'];
const holds = (s: FileSlot) => !!s.file || !!s.ref || !!s.link.trim();

/** The count and the first bars, as they will be heard on stage. */
const HearIt: React.FC<{ sound: SongSound; alone: boolean; plan: () => ReturnType<typeof startPlan> | null }> = ({ sound, alone, plan }) => {
  const t = useT();
  const on = sound.playing === 'start';
  return (
    <PillButton size="md" variant="outline" fullWidth={false} className="self-start mt-1" loading={on && sound.opening} icon={on ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />} onClick={() => (on ? sound.stop() : sound.play('start', plan, alone))}>
      {on ? t('Stop') : t('Hear it')}
    </PillButton>
  );
};

/** How the song is counted, and the track the band plays over. Closed, one line says it all. */
export const EditorTempo: React.FC<{
  edit: SongEdit;
  open: boolean;
  onOpen: (open: boolean) => void;
  liveV2: boolean;
  clock: SongClock;
  /** Goes up when "Find the tempo" is tapped beside the BPM. */
  findAsked: number;
}> = ({ edit, open, onOpen, liveV2, clock, findAsked }) => {
  const t = useT();
  const mine = useOnlyMine();
  const noTrack = mine ? t('No track') : t('Band only');
  const { draft, setDraft } = edit;
  const chart = normalizeTime(draft.chart?.time);
  const base = chart ?? DEFAULT_TIME;
  const time = normalizeTime(draft.timeSignature) ?? base;
  const meter = meterOf(time);
  const beatsOf = (x: string) => meterOf(x).beats.length;
  const beats = beatsOf(time);
  const pickup = Math.min(draft.pickupBeats, beats - 1);
  const counts =
    meter.den <= 4
      ? null
      : !normalizeTime(draft.timeSignature)
        ? meter.den === 8
          ? t('The BPM counts every eighth note.')
          : t('The BPM counts every sixteenth note.')
        : meter.compound
          ? t('The BPM counts the dotted beats.')
          : t('The BPM counts quarter notes.');
  /** Live counts in over a track too, unless the count is in it. My own songs are played with the track alone. */
  const counted = !draft.backingTrack || (liveV2 && !mine);
  const inTrack = draft.backingTrack && draft.countInBars === 0;
  const countBars = draft.countInBars === 2 ? 2 : inTrack ? 0 : 1;
  const summary = [
    time,
    !counted ? null : countBars === 2 ? t('2 bars count-in') : inTrack ? t('Count-in in the track') : t('1 bar count-in'),
    draft.backingTrack ? t('With a track') : noTrack,
  ]
    .filter(Boolean)
    .join(' · ');

  const { audio: recording, track } = draft;
  const sound = useSongSound(open ? clock.source : null);
  const finder = useFindTempo(clock, sound);
  const card = React.useRef<HTMLDivElement>(null);
  const wave = React.useRef<HTMLDivElement>(null);
  const [allTimes, setAllTimes] = React.useState(false);
  const times = [...new Set<string>([...MOST, ...(allTimes ? COMMON_TIMES : []), time])];
  const timesRow = React.useRef<HTMLDivElement>(null);
  const answered = React.useRef(findAsked);
  React.useEffect(() => {
    if (!open || answered.current === findAsked) return;
    answered.current = findAsked;
    card.current?.scrollIntoView?.({ block: 'center' });
    finder.find();
  });
  /** Clicks counted in the track before bar 1: the app needs none of its own. */
  const heardCount = finder.state.is === 'found' && draft.backingTrack && !inTrack ? finder.state.countIn : 0;
  const { lines } = clock;
  const facts = [lines.length > 1 && clock.bpm ? tempoText(lines, t, clock.bpm) : clock.bpm ? `${clock.bpm} BPM` : null, summary].filter(Boolean).join(' · ');
  /** As Live gives it: the count, the track where there is one, the first bars. */
  const hearStart = () =>
    clock.bpm
      ? startPlan(
          {
            bpm: clock.bpm,
            meter: clock.meter,
            countInBars: draft.countInBars,
            pickupBeats: pickup,
            countInBpm: bpmAt(clock.time.segments, clock.time.bar1 ?? 0) ?? firstBarBpm({ bpm: clock.bpm, chart: draft.chart }, { marks: liveV2 }),
            ...(draft.backingTrack ? { audio: true, backingTrack: true, firstDownbeatMs: clock.time.bar1 } : {}),
          },
          clock.beats,
        )
      : null;

  return (
    <section data-editor-step="tempo" aria-label={t('Tempo & track')} className="flex flex-col gap-4 scroll-mt-4">
      <h2>
        <button type="button" aria-expanded={open} onClick={() => onOpen(!open)} className="w-full flex items-center gap-3 text-left min-h-11">
          <span className="flex-1 min-w-0 flex flex-col gap-1">
            <span className="bw-h3">{t('Tempo & track')}</span>
            <span className="bw-body-sm text-muted-foreground">{facts}</span>
          </span>
          <ChevronDown className={cn('w-5 h-5 shrink-0 transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
        </button>
      </h2>
      {open && (
        <div className="flex flex-col gap-7">
          <Part title={t('Tempo')} id="find">
            <div ref={card}>
              <TempoCard
                clock={clock}
                sound={sound}
                finder={finder}
                onAdd={() => edit.pick(draft.backingTrack ? 'track' : 'audio')}
                onBar1={
                  liveV2
                    ? () => {
                        wave.current?.scrollIntoView?.({ block: 'center' });
                        sound.play('bar1', bar1Plan(clock));
                      }
                    : undefined
                }
              />
            </div>
          </Part>
          <Part title={t('Time signature')}>
            <div ref={timesRow} className="flex flex-wrap gap-x-2 gap-y-3">
              {times.map((x) => (
                <Selector
                  key={x}
                  size="md"
                  selected={time === x}
                  ariaLabel={t('Time signature {time}', { time: x })}
                  onClick={() => {
                    haptic.selection();
                    // The picked one again, or the chart's own x/4: back to following the chart (LiveTempoFields).
                    const next = (time === x && !!draft.timeSignature) || (x === base && meterOf(x).den <= 4) ? '' : x;
                    setDraft((d) => ({ ...d, timeSignature: next, pickupBeats: Math.min(d.pickupBeats, beatsOf(next || base) - 1) }));
                  }}
                >
                  {x}
                </Selector>
              ))}
              {!allTimes && (
                <Selector
                  size="md"
                  selected={false}
                  action
                  ariaLabel={t('More time signatures')}
                  onClick={() => {
                    flushSync(() => setAllTimes(true));
                    // The button is gone: on to the first of what it opened.
                    timesRow.current?.querySelectorAll<HTMLElement>('button')[times.length]?.focus();
                  }}
                >
                  {t('More')}
                </Selector>
              )}
            </div>
            {chart && !draft.timeSignature && <Small>{t('From the chord chart.')}</Small>}
            {counts && <Small>{counts}</Small>}
          </Part>
          <Part title={t('Where the song starts')} id="start">
            <div role="group" aria-label={t('The first note is on beat')} className="flex flex-col gap-2">
              <span className="bw-body-md" aria-hidden>
                {t('The first note is on beat')}
              </span>
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: beats }, (_, i) => {
                  const its = i === 0 ? 0 : beats - i;
                  const on = its === pickup;
                  return (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={on}
                      aria-label={String(i + 1)}
                      onClick={() => {
                        haptic.selection();
                        edit.set('pickupBeats', its);
                      }}
                      className={cn(ROUND, 'w-12 h-12', on ? 'bg-surface-inverse text-surface-inverse-foreground border-transparent' : pickup > 0 && its > 0 && its < pickup && 'border-foreground')}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
              <Small>
                {pickup === 0 ? t('It starts on the 1, as most songs do.') : pickup === 1 ? t('It starts 1 beat before bar 1.') : t('It starts {n} beats before bar 1.', { n: pickup })}
              </Small>
            </div>
            {liveV2 && clock.hearable && (
              <div ref={wave}>
                {clock.bpm == null && !clock.placed ? (
                  <p className="bw-body-md" data-tempo-first>
                    {t('Bar 1 of the recording comes after the tempo: find it or tap it first.')}
                  </p>
                ) : (
                  <Bar1Wave key={typeof clock.source === 'string' ? clock.source : clock.source?.name} clock={clock} sound={sound} />
                )}
              </div>
            )}
          </Part>
          {liveV2 && (clock.source != null || lines.length > 0) && (
            <Part title={t('Tempo changes')} id="changes">
              <TempoChanges
                clock={clock}
                sound={sound}
                onRead={({ time }) => {
                  const value = clock.bpm ?? Math.round(tempoLines(time.segments, time.bar1 ?? 0)[0]?.bpm ?? time.segments[0].bpm);
                  clock.use(value, { ...time, bar1: time.bar1 ?? clock.time.bar1 });
                }}
              />
            </Part>
          )}
          <Part title={t('How you play it')}>
            <SegmentedTabs
              label={t('How you play it')}
              value={draft.backingTrack ? 'track' : 'band'}
              onChange={(v) => edit.set('backingTrack', v === 'track')}
              tabs={[
                { value: 'band', label: noTrack },
                { value: 'track', label: t('With a track') },
              ]}
            />
            {!draft.backingTrack && holds(track) && <Small>{t('The backing track is kept for when you need it.')}</Small>}
          </Part>
          {draft.backingTrack ? (
            <Part title={t('Backing track')}>
              {holds(track) ? (
                <HasRow
                  testId="slot-track"
                  icon={<Mic />}
                  name={track.file ? track.file.name : track.ref ? fileNameOf(track.ref) : track.link}
                  use={track.file ? t('{size} MB · uploads when you save', { size: (track.file.size / 1024 / 1024).toFixed(1) }) : mine ? t('You play over this one') : t('The band plays over this one')}
                  act={{ text: t('Replace'), label: t('Replace the backing track'), onClick: () => edit.pick('track') }}
                  onRemove={() => edit.set('track', { ref: null, file: null, link: '' })}
                  removeLabel={t('Remove the backing track')}
                />
              ) : (
                <>
                  {holds(recording) ? (
                    <div data-track className="flex items-center gap-3 px-4 py-2 min-h-14 rounded-[16px] bg-card text-card-foreground">
                      <Mic className="w-5 h-5 shrink-0" aria-hidden />
                      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span className="bw-body-lg line-clamp-2 [overflow-wrap:anywhere]">{recording.file ? recording.file.name : recording.link.trim() || fileNameOf(recording.ref ?? '')}</span>
                        <span className="bw-body-sm text-muted-foreground">{t('The recording, until you add a track')}</span>
                      </span>
                    </div>
                  ) : (
                    <Small>{mine ? t('The file you play over.') : t('The file the band plays over on stage.')}</Small>
                  )}
                  {(hasTwoFiles() || !holds(recording)) && (
                    <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<Plus className="w-4 h-4" />} onClick={() => edit.pick('track')}>
                      {t('Add a backing track')}
                    </PillButton>
                  )}
                </>
              )}
              {!counted && <Small>{mine ? t('No count-in: the track starts the song.') : t('No count-in on stage: the track starts the band.')}</Small>}
            </Part>
          ) : null}
          {counted && (
            <Part title={t('Count-in')} id="count">
              <div className="flex flex-wrap gap-2">
                {([1, 2, ...(draft.backingTrack ? [0] : [])]).map((n) => (
                  <Selector key={n} size="md" selected={countBars === n} onClick={() => edit.set('countInBars', n)}>
                    {n === 1 ? t('1 bar') : n === 2 ? t('2 bars') : t('Already in the track')}
                  </Selector>
                ))}
              </div>
              {inTrack && <Small>{t('The app adds no clicks of its own.')}</Small>}
              {inTrack && liveV2 && clock.time.bar1 == null && clock.ready && <p className="bw-body-md">{t('Set bar 1 above, or the words run ahead of the track.')}</p>}
              {countBars === 2 && <Small>{t('For slow songs: the first bar counts in half time.')}</Small>}
              {heardCount > 0 && (
                <span className="flex flex-wrap items-center gap-3" data-heard-count>
                  <p className="bw-body-md flex-1 min-w-[16ch]">{t('The track counts in by itself: {n} clicks before bar 1.', { n: heardCount })}</p>
                  <PillButton size="md" variant="outline" fullWidth={false} onClick={() => edit.set('countInBars', 0)}>
                    {t('Use that count')}
                  </PillButton>
                </span>
              )}
              {clock.bpm != null && <HearIt sound={sound} alone={!draft.backingTrack || !clock.hearable} plan={hearStart} />}
            </Part>
          )}
          {liveV2 && (
            <>
              <TrackParts edit={edit} clock={clock} onTrack={draft.backingTrack} />
              <LinesTiming edit={edit} clock={clock} />
            </>
          )}
          <Small>{t('All of this goes with the song when you save.')}</Small>
        </div>
      )}
    </section>
  );
};
