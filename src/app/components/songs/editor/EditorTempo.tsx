import React from 'react';
import { ChevronDown, Mic, Minus, Plus } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { TempoKeyTools } from '@/app/components/rehearsal/TempoKeyTools';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { COMMON_TIMES, DEFAULT_TIME, meterOf, normalizeTime, songMeter } from '@/lib/meter';
import { isStoredSongFile } from '@/lib/services/songFiles';
import { hasTwoFiles, type Song } from '@/lib/services/songs';
import { asEdited, type FileSlot } from '@/lib/songDraft';
import { asSongChart } from '@/lib/ireal';
import { SyncLinesField } from '../SyncLinesField';
import { TempoMapField } from '../TempoMapField';
import { TrackSectionsField } from '../TrackSectionsField';
import { useOnlyMine } from '@/lib/songBand';
import { fileNameOf, type SongEdit } from '../useSongEdit';
import { HasRow } from './parts';

const Part: React.FC<{ title: string; id?: string; children: React.ReactNode }> = ({ title, id, children }) => (
  <div role="group" aria-label={title} data-editor-step={id} className="flex flex-col gap-2 scroll-mt-4">
    <span className="bw-label-sm text-muted-foreground">{title}</span>
    {children}
  </div>
);
const Small: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="bw-body-sm text-muted-foreground">{children}</p>;
const holds = (s: FileSlot) => !!s.file || !!s.ref || !!s.link.trim();
const STEP = 'w-11 h-11 flex items-center justify-center rounded-full border shrink-0 border-border text-foreground aria-disabled:opacity-40';

/** How the song is counted, and the track the band plays over. Closed, one line says it all. */
export const EditorTempo: React.FC<{
  edit: SongEdit;
  open: boolean;
  onOpen: (open: boolean) => void;
  /** False: only what a phone corrects, the count and with or without a track. */
  more: boolean;
  liveV2: boolean;
  isNew: boolean;
  /** A step on the recording saves itself: the song on the page follows it. */
  onSaved: (song: Song) => void;
}> = ({ edit, open, onOpen, more, liveV2, isNew, onSaved }) => {
  const t = useT();
  const mine = useOnlyMine();
  const noTrack = mine ? t('No track') : t('Band only');
  const { draft, setDraft, loaded, setLoaded } = edit;
  const [partsRev, setPartsRev] = React.useState(0);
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

  // The steps on the recording save themselves, on the song as stored.
  // They are the file's the band plays the song with: its track, or its recording.
  const { audio: recording, track } = draft;
  const onTrack = draft.backingTrack ? holds(track) : holds(track) && !holds(recording);
  const audio = onTrack ? track : recording;
  const stored = !isNew && !audio.file && !audio.link.trim() && !!audio.ref && audio.ref === loaded.audio_url && isStoredSongFile(loaded.audio_url);
  /** Saved with the song, but not the one in front yet. */
  const turned = !stored && !audio.file && holds(audio);
  const stepSaved = (patch: Partial<Song>) => {
    setPartsRev((n) => n + 1);
    setLoaded((l) => asEdited({ ...l, ...patch } as Song));
    onSaved({ ...loaded, ...patch } as Song);
  };
  const bpm = Number(draft.bpm) > 0 ? Number(draft.bpm) : null;
  const liveMeter = songMeter({ timeSignature: draft.timeSignature || null, chart: asSongChart(loaded.chord_chart) });

  return (
    <section data-editor-step="tempo" aria-label={t('Tempo & track')} className="flex flex-col gap-4 scroll-mt-4">
      <h2>
        <button type="button" aria-expanded={open} onClick={() => onOpen(!open)} className="w-full flex items-center gap-3 text-left min-h-11">
          <span className="flex-1 min-w-0 flex flex-col gap-1">
            <span className="bw-h3">{t('Tempo & track')}</span>
            <span className="bw-body-sm text-muted-foreground">{summary}</span>
          </span>
          <ChevronDown className={cn('w-5 h-5 shrink-0 transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
        </button>
      </h2>
      {open && (
        <div className="flex flex-col gap-7">
          <Part title={t('Time signature')}>
            <div className="flex flex-wrap gap-x-2 gap-y-3">
              {[...new Set<string>([...COMMON_TIMES, time])].map((x) => (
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
            </div>
            {chart && !draft.timeSignature && <Small>{t('From the chord chart.')}</Small>}
            {counts && <Small>{counts}</Small>}
          </Part>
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
              {countBars === 2 && <Small>{t('For slow songs: the first bar counts in half time.')}</Small>}
            </Part>
          )}
          {more && (
            <Part title={t('Where the song starts')}>
              <div className="flex items-center gap-3 min-h-14 px-4 py-2 rounded-[16px] bg-card text-card-foreground">
                <span className="flex-1 min-w-0 bw-body-lg" aria-live="polite">
                  {t('First note on beat {n}', { n: pickup > 0 ? beats - pickup + 1 : 1 })}
                </span>
                <button type="button" className={STEP} aria-disabled={pickup >= beats - 1} onClick={() => pickup < beats - 1 && edit.set('pickupBeats', pickup + 1)} aria-label={t('One beat earlier')}>
                  <Minus className="w-5 h-5" />
                </button>
                <button type="button" className={STEP} aria-disabled={pickup <= 0} onClick={() => pickup > 0 && edit.set('pickupBeats', pickup - 1)} aria-label={t('One beat later')}>
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </Part>
          )}
          {more && !audio.file && isStoredSongFile(audio.ref) && (
            <Part title="BPM">
              <TempoKeyTools tapless bpm={draft.bpm} onBpm={(v) => edit.set('bpm', v.slice(0, 3))} audioFile={null} storedAudio={audio.ref || undefined} canTranspose={false} moved={0} onTranspose={() => {}} />
            </Part>
          )}
          {more && liveV2 && !isNew && (
            <Part title={onTrack ? t('Following the track') : t('Following the recording')}>
              <Small>{t('Tempo changes, song parts and lyrics timing are saved in their own window, right away.')}</Small>
              {stored ? (
                <>
                  <Small>{onTrack ? t('Where the music starts on the track, and any speed-ups or slow-downs.') : t('Where the music starts on the recording, and any speed-ups or slow-downs.')}</Small>
                  <div data-editor-step="changes" className="contents">
                    <TempoMapField
                      bandId={loaded.band_id}
                      isAdmin
                      songId={loaded.id}
                      songTitle={loaded.title}
                      audio={loaded.audio_url || undefined}
                      pendingAudio={false}
                      bpm={bpm}
                      meter={liveMeter}
                      onBpm={(v) => edit.set('bpm', String(v).slice(0, 3))}
                      onSaved={(v) => stepSaved({ first_downbeat_ms: v.firstDownbeatMs, ...(v.lines ? { line_timing: v.lines } : {}) } as Partial<Song>)}
                    />
                  </div>
                  <div data-editor-step="parts" className="contents">
                    <TrackSectionsField
                      onTrack={onTrack}
                      bandId={loaded.band_id}
                      isAdmin
                      songId={loaded.id}
                      songTitle={loaded.title}
                      audio={loaded.audio_url || undefined}
                      pendingAudio={false}
                      lyrics={loaded.lyrics || ''}
                      chart={asSongChart(loaded.chord_chart)}
                      timeSignature={draft.timeSignature || null}
                      onSaved={(value) => stepSaved({ track_arrangement: value } as Partial<Song>)}
                    />
                  </div>
                </>
              ) : (
                <Small>{audio.file ? t('Save the song with its new track first.') : turned && isStoredSongFile(audio.ref) ? t('Save the song first: this follows the file it is played with.') : t('Add the recording to mark where the music starts and its tempo changes.')}</Small>
              )}
              <div data-editor-step="timing" className="contents">
                {loaded.lyrics?.trim() ? (
                  <SyncLinesField
                    bandId={loaded.band_id}
                    isAdmin
                    songId={loaded.id}
                    songTitle={loaded.title}
                    lyrics={loaded.lyrics || ''}
                    bpm={bpm}
                    timeSignature={draft.timeSignature || null}
                    meter={liveMeter}
                    audio={loaded.audio_url || undefined}
                    pendingAudio={!stored}
                    pendingTimes={!!draft.lineTimes}
                    trackSectionsRev={partsRev}
                    onSaved={(lineTiming) => stepSaved({ line_timing: lineTiming } as Partial<Song>)}
                  />
                ) : (
                  <Small>{t('Lyrics timing needs the lyrics: add them and save.')}</Small>
                )}
              </div>
            </Part>
          )}
        </div>
      )}
    </section>
  );
};
