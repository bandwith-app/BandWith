import React from 'react';
import { Activity, Mic, Play, Square } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { DotText } from '@/app/components/bw/DotText';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { cantCountText, changesText, minutes, moment, tempoLines, type RecordingTime } from '@/lib/songClock';
import { scaleBpm } from '@/lib/songFields';
import { listenPlan } from '@/lib/songSound';
import { keepTaps, tapBpm } from '@/lib/tempo';
import { notHeardText } from '@/lib/tempoFinder/listen';
import type { Choice, useFindTempo } from './useFindTempo';
import type { SongClock } from './useSongClock';
import type { SongSound } from './useSongSound';

export const Small: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => <p className={cn('bw-body-sm text-muted-foreground', className)}>{children}</p>;
export const ROUND = 'w-11 h-11 flex items-center justify-center rounded-full border shrink-0 border-border text-foreground bw-label-sm active:scale-[var(--press-scale,0.97)] transition-transform disabled:opacity-40';

/** The recording with its click, from `from`; or what stops it. */
export const ListenButton: React.FC<{ sound: SongSound; name: string; label: string; plan: Parameters<SongSound['play']>[1]; variant?: 'outline' | 'dark'; spoken?: string }> = ({ sound, name, label, plan, variant = 'outline', spoken }) => {
  const t = useT();
  const on = sound.playing === name;
  return (
    <PillButton
      size="md"
      variant={variant}
      fullWidth={false}
      loading={on && sound.opening}
      icon={on ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
      aria-label={on ? undefined : spoken}
      onClick={() => (on ? sound.stop() : sound.play(name, plan))}
    >
      {on ? t('Stop') : label}
    </PillButton>
  );
};

/** The song says one BPM, its recording another: said, with the two ways out. */
export const OtherTempo: React.FC<{ clock: SongClock; className?: string }> = ({ clock, className }) => {
  const t = useT();
  const { bpm, recordingBpm, time } = clock;
  if (recordingBpm == null) return null;
  return (
    <div className={cn('flex flex-col gap-2', className)} data-other-tempo>
      <p className="bw-body-md">{t('The song says {now}, the recording goes at {bpm}. The words follow the recording.', { now: bpm ?? 0, bpm: recordingBpm })}</p>
      <span className="flex flex-wrap gap-2">
        <PillButton size="md" variant="outline" fullWidth={false} onClick={() => clock.setBpm(String(recordingBpm))}>
          {t('Change to {bpm}', { bpm: recordingBpm })}
        </PillButton>
        <PillButton size="md" variant="outline" fullWidth={false} onClick={() => clock.setTime({ ...time, segments: [], source: 'tap' })}>
          {t('Follow {bpm}', { bpm: bpm ?? 0 })}
        </PillButton>
      </span>
    </div>
  );
};

/** The first thing of the section: the song's tempo, found in its recording, heard with a click, tapped. */
export const TempoCard: React.FC<{
  clock: SongClock;
  sound: SongSound;
  finder: ReturnType<typeof useFindTempo>;
  /** No recording to listen to: the way to add one. */
  onAdd?: () => void;
  /** Shows bar 1 on the recording and plays it. */
  onBar1?: () => void;
}> = ({ clock, sound, finder, onAdd, onBar1 }) => {
  const t = useT();
  const [taps, setTaps] = React.useState<number[]>([]);
  const { bpm, lines, time, meter, hearable, placed } = clock;
  const { state } = finder;
  const tap = () => {
    haptic.tap();
    const next = keepTaps(taps, performance.now());
    setTaps(next);
    const value = tapBpm(next);
    if (value) clock.setBpm(String(value));
  };
  const shown = bpm ?? lines[0]?.bpm ?? null;
  const finding = state.is === 'finding';
  const why = state.is === 'failed' ? state.why : sound.why ?? (clock.source && !hearable ? 'link' : null);
  const listen = (of: RecordingTime, own: number | null, duration: number) => {
    const from = Math.max(0, (of.bar1 ?? 0) - 1500);
    return listenPlan({ segments: of.segments, bpm: own, meter, bar1: of.bar1 ?? of.segments[0]?.at ?? null }, from, duration);
  };
  const listening = sound.playing === 'song';
  // Half, Double or a tap while it plays: the click changes there and then.
  const heard = React.useRef(clock.beats);
  React.useEffect(() => {
    if (heard.current === clock.beats) return;
    heard.current = clock.beats;
    const now = sound.at();
    if (listening && now != null) sound.play('song', (d) => listenPlan({ ...clock.beats, bar1: time.bar1 ?? time.segments[0]?.at ?? null }, now, d));
  });

  const tapButton = (
    <PillButton size="md" variant="outline" fullWidth={false} onClick={tap} aria-label={t('Tap the tempo')} className="touch-manipulation">
      {t('Tap')}
      {taps.length > 1 && <span className="opacity-60 ml-1">{taps.length}</span>}
    </PillButton>
  );
  const scale = (by: number, text: string, label: string) => (
    <PillButton size="md" variant="outline" fullWidth={false} aria-label={label} disabled={scaleBpm(String(bpm), by) === String(bpm)} onClick={() => (haptic.tap(), clock.scale(by))}>
      {text}
    </PillButton>
  );
  const findButton = (variant: 'dark' | 'outline') => (
    <PillButton size="md" variant={variant} fullWidth={false} className="self-start" icon={<Activity className="w-4 h-4" />} onClick={finder.find}>
      {t('Find the tempo')}
    </PillButton>
  );
  const factsOf = (of: RecordingTime) => {
    const its = tempoLines(of.segments, of.bar1 ?? 0);
    return [its.length > 1 && changesText(its, t), of.bar1 != null && t('Bar 1 at {time}', { time: moment(of.bar1) })].filter(Boolean).join(' · ');
  };

  return (
    <div data-tempo-card className="flex flex-col gap-4 p-4 rounded-[24px] bg-card text-card-foreground">
      {state.is === 'choose' ? null : shown ? (
        <div className="flex flex-col gap-3">
          <span className="flex items-end gap-2">
            <DotText text={shown} size={56} air={1.6} label={`${shown} BPM`} />
            <span className="bw-label-sm" aria-hidden>
              BPM
            </span>
          </span>
          <p className="bw-body-md" data-tempo-facts>
            {[lines.length === 2 ? t('{bpm} from {time}', { bpm: lines[1].bpm, time: minutes(lines[1].at) }) : lines.length > 2 ? changesText(lines, t) : lines.length ? t('Steady') : null, meter.time].filter(Boolean).join(' · ')}
          </p>
        </div>
      ) : (
        !finding && (
          <div className="flex flex-col gap-1">
            <p className="bw-h3">{t('No tempo yet')}</p>
            <Small>{hearable ? t('The app listens to the recording and finds its BPM, bar 1 and any tempo changes.') : t('Tap along with the song, or add its recording and the app finds the tempo.')}</Small>
          </div>
        )
      )}

      {finding ? (
        <div className="flex flex-col gap-3" data-finding>
          <p role="status" className="bw-body-lg">
            {t('Listening to the recording…')}
          </p>
          <span className="h-1.5 rounded-full bg-border overflow-hidden" aria-hidden>
            <span className="block h-full w-full origin-left bg-foreground transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `scaleX(${Math.max(0.04, state.part)})` }} />
          </span>
          <PillButton size="md" variant="outline" fullWidth={false} className="self-start" onClick={finder.cancel}>
            {t('Cancel')}
          </PillButton>
        </div>
      ) : (
        state.is !== 'choose' && (
          <div className="flex flex-col items-start gap-3">
            {hearable && shown && !placed && <Small>{t('The app finds where its beats and bar 1 fall in the recording.')}</Small>}
            {hearable && (shown && placed ? <ListenButton sound={sound} name="song" variant={why ? 'outline' : 'dark'} label={t('Listen')} spoken={t('Listen to the recording with a click')} plan={(d) => listen(time, shown, d)} /> : findButton('dark'))}
            {/* Tap stays where it is while it is tapped: what comes with the first number comes after it. */}
            <div className="flex flex-wrap items-center gap-2">
              {tapButton}
              {bpm != null && scale(0.5, t('Half'), t('Half tempo'))}
              {bpm != null && scale(2, t('Double'), t('Double tempo'))}
              {!clock.source && onAdd && (
                <PillButton size="md" variant="outline" fullWidth={false} icon={<Mic className="w-4 h-4" />} onClick={onAdd}>
                  {t('Add the recording')}
                </PillButton>
              )}
            </div>
            {clock.cant && (
              <p role="status" className="bw-body-md" data-cant-count>
                {cantCountText(clock.cant, t)}
              </p>
            )}
          </div>
        )
      )}
      {state.is === 'found' && !listening && (
        <div className="flex flex-col items-start gap-3" data-found>
          <p role="status" className="bw-body-md">
            {state.bar1Sure || !onBar1 ? t('Found in the recording. Listen to check it.') : t('Found in the recording. Listen to check it, then hear bar 1: it can be a beat off.')}
          </p>
          {time.bar1 != null && onBar1 && (
            <PillButton size="md" variant="outline" fullWidth={false} icon={<Play className="w-4 h-4" />} onClick={onBar1}>
              {t('Hear bar 1')}
            </PillButton>
          )}
        </div>
      )}
      {listening && !finding && <Small>{t('Do the clicks fall on the beat? If not, try Half, Double or Tap.')}</Small>}

      {state.is === 'choose' && (
        <div className="flex flex-col gap-2" data-choose>
          <p className="bw-h3">{t('Which one is it?')}</p>
          <p role="status" className="bw-body-md">
            {state.now ? t('Nothing is changed yet. Listen, then choose.') : t('It can be counted in more than one way. Listen, then choose.')}
          </p>
          <ul className="flex flex-col">
            {state.now && (
              <ChoiceRow
                sound={sound}
                name="now"
                title={shown ? `${shown} BPM` : t('No tempo')}
                facts={[t('As the song is now'), factsOf(time)].filter(Boolean).join(' · ')}
                plan={(d) => listen(time, shown, d)}
                use={t('Keep')}
                spoken={t('Keep what the song has')}
                onUse={finder.cancel}
              />
            )}
            {state.choices.map((c: Choice) => (
              <ChoiceRow
                key={c.bpm}
                sound={sound}
                name={`choice-${c.bpm}`}
                title={`${c.bpm} BPM`}
                facts={state.now ? t('Heard in the recording') : undefined}
                more={c === state.choices[0] ? c.time : undefined}
                factsOf={factsOf}
                plan={async (d) => listen(await c.time(), c.bpm, d)}
                use={t('Use')}
                spoken={t('Use {bpm} BPM', { bpm: c.bpm })}
                onUse={() => (haptic.confirm(), finder.pick(c))}
              />
            ))}
          </ul>
        </div>
      )}

      {why && !finding && (
        <p role="status" className="bw-body-md" data-not-heard={why}>
          {notHeardText(why, t)}
        </p>
      )}
      {state.is !== 'choose' && !finding && (
        <OtherTempo clock={clock} className="pt-3 border-t border-border" />
      )}
      {shown && placed && hearable && (state.is === 'idle' || state.is === 'failed') && findButton('outline')}
    </div>
  );
};

const ChoiceRow: React.FC<{
  sound: SongSound;
  name: string;
  title: string;
  facts?: string;
  /** Its bar 1 and changes, once worked out. */
  more?: () => Promise<RecordingTime>;
  factsOf?: (time: RecordingTime) => string;
  plan: React.ComponentProps<typeof ListenButton>['plan'];
  use: string;
  spoken: string;
  onUse: () => void;
}> = ({ sound, name, title, facts, more, factsOf, plan, use, spoken, onUse }) => {
  const t = useT();
  const on = sound.playing === name;
  const [extra, setExtra] = React.useState('');
  React.useEffect(() => {
    let live = true;
    void more?.().then((time) => live && setExtra(factsOf?.(time) ?? ''));
    return () => {
      live = false;
    };
    // Worked out once a choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  return (
    <li data-choice={name} className="flex items-center gap-3 min-h-16 py-2 border-t border-border">
      <button type="button" className={cn(ROUND, on && 'bg-foreground text-background')} aria-label={on ? t('Stop') : t('Listen to {name}', { name: title })} onClick={() => (on ? sound.stop() : sound.play(name, plan))}>
        {on ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
      </button>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="bw-body-lg font-semibold">{title}</span>
        {(facts || extra) && <span className="bw-body-sm text-muted-foreground">{[facts, extra].filter(Boolean).join(' · ')}</span>}
      </span>
      <PillButton size="md" variant="outline" fullWidth={false} aria-label={spoken} onClick={onUse}>
        {use}
      </PillButton>
    </li>
  );
};
