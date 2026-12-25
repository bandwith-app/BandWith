import React from 'react';
import { AlertCircle, Check, CheckCircle2, Circle, MessageSquare, Mic } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import type { Song } from '@/lib/services/songs';
import { isStoredSongFile } from '@/lib/services/songFiles';
import { asSongChart } from '@/lib/ireal';
import { songMeter } from '@/lib/meter';
import { readinessOfSong, type ReadinessKey } from '@/lib/liveReadiness';
import type { SongEditPatch } from '@/lib/songEdit';
import { saveSongEditKept } from '@/lib/offline/songEditKept';
import { keptOnPhoneText } from '@/lib/offline/repertoireQueue';
import { showAppToast } from '@/lib/appToast';
import { LIVE_TEMPO_DEFAULTS, LiveTempoFields, type LiveTempoValues } from '@/app/components/rehearsal/LiveTempoFields';
import { TempoKeyTools } from '@/app/components/rehearsal/TempoKeyTools';
import { TempoMapField } from './TempoMapField';
import { TrackSectionsField } from './TrackSectionsField';
import { SyncLinesField } from './SyncLinesField';
import { BpmField } from './BpmField';

/*
 * Get ready for Live (song editor redesign, 12-15): what Live needs to follow
 * a song with the band, as a checklist in the order the steps depend on each
 * other. The old form showed Tempo map, Sections on this track and Sync lines
 * on its step 2, before the recording and the lyrics of step 3, and only for
 * a song already saved, so a new song never saw them.
 *   1 Recording · 2 Tempo · 3 Time signature & count-in · 4 Tempo changes
 *   5 Song parts on the recording · 6 Lyrics timing
 * Every Ready-for-Live warning opens its step (LIVE_STEP_OF_CHECK).
 * Members see where the song stands, and tell the admin what is missing.
 */

export type LiveStep = 'recording' | 'tempo' | 'count' | 'changes' | 'parts' | 'timing';

/** The step that fixes a Ready-for-Live check ('lyrics': the Lyrics & chords section). */
export const LIVE_STEP_OF_CHECK: Record<ReadinessKey, LiveStep | 'lyrics'> = {
  tempo: 'tempo',
  bar1: 'changes',
  chords: 'lyrics',
  lines: 'timing',
  length: 'parts',
};

/** The steps on the recording: the new Live (v2) only. */
const V2_STEPS: LiveStep[] = ['changes', 'parts', 'timing'];

const liveValuesOf = (song: Song): LiveTempoValues => ({
  timeSignature: song.time_signature || '',
  countInBars: song.count_in_bars ?? LIVE_TEMPO_DEFAULTS.countInBars,
  pickupBeats: song.pickup_beats && song.pickup_beats > 0 ? song.pickup_beats : 0,
  backingTrack: !!song.backing_track,
});

export const SongLiveSection: React.FC<{
  song: Song;
  isAdmin: boolean;
  /** Opens where the recording is added (step 1: the editor's Files). */
  onOpenFiles: () => void;
  onSaved: (song: Song) => void;
  /** A step to bring into view (a Ready-for-Live warning). */
  focus?: LiveStep | null;
  /** Members: tell the admin what is missing. */
  onTellAdmin: (note: string) => void;
  /** The new Live (v2): the steps on the recording (tempo changes, song parts, lyrics timing) and the warnings. */
  v2: boolean;
  /** Only these steps (the song editor's Timing tab shows the ones on the recording: block 3, case 36). */
  steps?: LiveStep[];
  /** A tempo found on the recording goes here instead of being saved (the editor's one Save, case 41). */
  onBpm?: (bpm: string) => void;
  /** Line times from a .lrc file wait for the editor's Save. */
  pendingTimes?: boolean;
}> = ({ song, isAdmin, onOpenFiles, onSaved, focus, onTellAdmin, v2, steps: only, onBpm, pendingTimes }) => {
  const t = useT();
  const chart = asSongChart(song.chord_chart);
  const readiness = React.useMemo(() => readinessOfSong(song as never), [song]);
  // Without the new Live there are no warnings: every step reads as plain status.
  const statusOf = (key: ReadinessKey) => (v2 ? readiness.checks.find((c) => c.key === key)?.status ?? 'ok' : 'ok');
  const stored = isStoredSongFile(song.audio_url);
  const [bpm, setBpm] = React.useState(song.bpm ? String(song.bpm) : '');
  const [live, setLive] = React.useState<LiveTempoValues>(liveValuesOf(song));
  const [partsRev, setPartsRev] = React.useState(0);
  const [saving, setSaving] = React.useState<'tempo' | 'count' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setBpm(song.bpm ? String(song.bpm) : '');
    setLive(liveValuesOf(song));
  }, [song]);

  const refs = React.useRef<Partial<Record<LiveStep, HTMLLIElement | null>>>({});
  React.useEffect(() => {
    if (!focus) return;
    const el = refs.current[focus];
    el?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    (el?.querySelector('button, input, select') as HTMLElement | null)?.focus?.({ preventScroll: true });
  }, [focus]);

  const save = async (which: 'tempo' | 'count', patch: SongEditPatch) => {
    setSaving(which);
    setError(null);
    const res = await saveSongEditKept(song, patch);
    setSaving(null);
    if (res.error) setError(userMessage(res.error, t('Could not save the song.')));
    else if (res.saved) onSaved(res.saved);
    if (res.waits) showAppToast(keptOnPhoneText(t, res.waits === 'timedOut'), 'info');
  };

  const bpmNum = Number(bpm) > 0 ? Number(bpm) : null;
  const meter = songMeter({ timeSignature: live.timeSignature || null, chart });
  const liveChanged = JSON.stringify(live) !== JSON.stringify(liveValuesOf(song));
  const needsTrack = <p className="bw-body-sm text-muted-foreground">{t('Needs an uploaded recording: add it in Words, under Files.')}</p>;

  const steps: { key: LiveStep; title: string; done: boolean; problem: boolean; body: React.ReactNode; tell?: string }[] = [
    {
      key: 'recording',
      title: t('Recording'),
      done: stored,
      problem: false,
      tell: t('Please upload the recording of “{title}”, so Live can follow it.', { title: song.title }),
      body: (
        <div className="flex flex-col gap-2">
          <p className="bw-body-sm text-muted-foreground">
            {stored
              ? t('Uploaded: Live follows this track.')
              : song.audio_url
                ? t('A link: Live needs the file itself to follow the track.')
                : t('Upload the recording you rehearse with.')}
          </p>
          {isAdmin && (
            <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<Mic className="w-4 h-4" />} onClick={onOpenFiles}>
              {stored ? t('Change the recording') : t('Add a recording')}
            </PillButton>
          )}
        </div>
      ),
    },
    {
      key: 'tempo',
      title: t('Tempo'),
      done: !!song.bpm,
      problem: statusOf('tempo') === 'fix',
      tell: t('“{title}” has no BPM yet: Live can’t follow it.', { title: song.title }),
      body: isAdmin ? (
        <div className="flex flex-col gap-2">
          <div className="max-w-[220px]">
            <BpmField value={bpm} onChange={setBpm} />
          </div>
          <TempoKeyTools tapless bpm={bpm} onBpm={(v) => setBpm(v.slice(0, 3))} audioFile={null} storedAudio={song.audio_url || undefined} canTranspose={false} moved={0} onTranspose={() => {}} />
          {bpm !== (song.bpm ? String(song.bpm) : '') && (
            <PillButton size="md" fullWidth={false} className="self-start" loading={saving === 'tempo'} onClick={() => void save('tempo', { bpm })}>
              {t('Save the tempo')}
            </PillButton>
          )}
        </div>
      ) : (
        <p className="bw-body-sm text-muted-foreground">{song.bpm ? t('{bpm} BPM', { bpm: song.bpm }) : t('No tempo yet.')}</p>
      ),
    },
    {
      key: 'count',
      title: t('Time signature & count-in'),
      done: !!song.time_signature || !!chart?.time,
      problem: false,
      body: isAdmin ? (
        <div className="flex flex-col gap-3">
          <LiveTempoFields value={live} onChange={setLive} chartTime={chart?.time} />
          {liveChanged && (
            <PillButton size="md" fullWidth={false} className="self-start" loading={saving === 'count'} onClick={() => void save('count', { ...live })}>
              {t('Save')}
            </PillButton>
          )}
        </div>
      ) : (
        <p className="bw-body-sm text-muted-foreground">{song.time_signature || chart?.time || '4/4'}</p>
      ),
    },
    {
      key: 'changes',
      title: t('Tempo changes'),
      done: statusOf('bar1') === 'ok' && stored,
      problem: statusOf('bar1') === 'fix',
      tell: t('“{title}”: the start of the music isn’t marked on the recording yet.', { title: song.title }),
      body: !stored ? (
        needsTrack
      ) : isAdmin ? (
        <>
          <p className="bw-body-sm text-muted-foreground">{t('Where the music starts on the recording, and any speed-ups or slow-downs.')}</p>
          <TempoMapField
            bandId={song.band_id}
            isAdmin={isAdmin}
            songId={song.id}
            songTitle={song.title}
            audio={song.audio_url || undefined}
            pendingAudio={false}
            bpm={bpmNum}
            meter={meter}
            onBpm={(v) => (onBpm ? onBpm(String(v).slice(0, 3)) : void save('tempo', { bpm: String(v).slice(0, 3) }))}
            // Case 39: the step (and Ready for Live) shows done at once, not after a reload.
            // The lines of a .lrc were placed again with it: my own change, never asked about at Save.
            onSaved={(v) => {
              setPartsRev((n) => n + 1);
              onSaved({ ...song, first_downbeat_ms: v.firstDownbeatMs, ...(v.lines ? { line_timing: v.lines } : {}) } as Song);
            }}
          />
        </>
      ) : (
        <p className="bw-body-sm text-muted-foreground">{statusOf('bar1') === 'ok' ? t('Done.') : t('Not done yet.')}</p>
      ),
    },
    {
      key: 'parts',
      title: t('Song parts on the recording'),
      done: statusOf('length') === 'ok' && stored,
      problem: statusOf('length') === 'fix',
      tell: t('“{title}”: the recording plays only some parts of the song; please mark them.', { title: song.title }),
      body: !stored ? (
        needsTrack
      ) : isAdmin ? (
        <>
          <p className="bw-body-sm text-muted-foreground">{t('Only when the recording is a cut version: which verses and choruses it plays.')}</p>
          <TrackSectionsField
            bandId={song.band_id}
            isAdmin={isAdmin}
            songId={song.id}
            songTitle={song.title}
            audio={song.audio_url || undefined}
            pendingAudio={false}
            lyrics={song.lyrics || ''}
            chart={chart}
            timeSignature={live.timeSignature || null}
            onSaved={(value) => {
              setPartsRev((n) => n + 1);
              onSaved({ ...song, track_arrangement: value } as Song);
            }}
          />
        </>
      ) : (
        <p className="bw-body-sm text-muted-foreground">{statusOf('length') === 'fix' ? t('Not done yet.') : t('Done.')}</p>
      ),
    },
    {
      key: 'timing',
      title: t('Lyrics timing'),
      done: statusOf('lines') === 'ok' && !!song.lyrics?.trim(),
      problem: statusOf('lines') === 'fix',
      tell: t('“{title}”: the lyrics need timing again for Live.', { title: song.title }),
      body: !song.lyrics?.trim() ? (
        <p className="bw-body-sm text-muted-foreground">{t('Needs the lyrics: add them in Words.')}</p>
      ) : isAdmin ? (
        <>
          <p className="bw-body-sm text-muted-foreground">{t('When each line starts, so the words light up on time.')}</p>
          <SyncLinesField
            bandId={song.band_id}
            isAdmin={isAdmin}
            songId={song.id}
            songTitle={song.title}
            lyrics={song.lyrics || ''}
            bpm={bpmNum}
            timeSignature={live.timeSignature || null}
            meter={meter}
            audio={song.audio_url || undefined}
            pendingAudio={false}
            pendingTimes={pendingTimes}
            trackSectionsRev={partsRev}
            onSaved={(lineTiming) => onSaved({ ...song, line_timing: lineTiming })}
          />
        </>
      ) : (
        <p className="bw-body-sm text-muted-foreground">{statusOf('lines') === 'fix' ? t('Not done yet.') : t('Done.')}</p>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-3" data-testid="live-section">
      <p className="bw-body-md text-muted-foreground">
        {isAdmin ? t('Go step by step: each one needs the one before.') : t('What Live needs to follow this song. Your admins set it up.')}
      </p>
      <ol className="flex flex-col gap-3">
        {steps.filter((s) => (v2 || !V2_STEPS.includes(s.key)) && (!only || only.includes(s.key))).map((s, i) => (
          <li
            key={s.key}
            ref={(el) => {
              refs.current[s.key] = el;
            }}
            id={`live-step-${s.key}`}
            data-live-step={s.key}
            data-focused={focus === s.key ? '' : undefined}
            className={cn('scroll-mt-24 flex flex-col gap-3 rounded-[20px] bg-card text-card-foreground px-4 py-3', focus === s.key && 'ring-2 ring-foreground')}
          >
            <div className="flex items-center gap-3 min-h-9">
              {s.problem ? (
                <AlertCircle className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
              ) : s.done ? (
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden />
              ) : (
                <Circle className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span className="bw-label-md flex-1 min-w-0">
                <span className="text-muted-foreground mr-1.5">{i + 1}</span>
                {s.title}
              </span>
              {s.done && !s.problem && <Check className="w-4 h-4 text-muted-foreground" aria-label={t('Done')} />}
            </div>
            {s.body}
            {!isAdmin && s.tell && (s.problem || !s.done) && (
              <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" icon={<MessageSquare className="w-4 h-4" />} onClick={() => onTellAdmin(s.tell!)}>
                {t('Tell the admin')}
              </PillButton>
            )}
          </li>
        ))}
      </ol>
      {error && <p className="bw-body-sm text-destructive" role="alert">{error}</p>}
    </div>
  );
};
