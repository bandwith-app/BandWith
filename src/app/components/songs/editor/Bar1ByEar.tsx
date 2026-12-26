import React from 'react';
import { Minus, Play, Plus, Square } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { useHoldSound } from '@/lib/liveMode';
import { onOutsideStop } from '@/lib/outsideSound';
import { moment } from '@/lib/songClock';
import { playableUrl } from '@/lib/tempoFinder/listen';
import { ROUND, Small } from './TempoCard';
import type { SongClock } from './useSongClock';
import type { SongSound } from './useSongSound';
import '@/styles/song-reading.css';

/** One step of the buttons, ms. */
const STEP = 100;
/** Bar 1 is heard from a little before it, ms. */
const LEAD = 1000;
const MAX_MS = 600_000;

/** Bar 1 of a recording too long to be drawn: the phone's own player reads it a piece at a time, and the 1 is tapped as it goes by. */
export const Bar1ByEar: React.FC<{ clock: SongClock; sound: SongSound }> = ({ clock, sound }) => {
  const t = useT();
  const { time, source } = clock;
  const el = React.useRef<HTMLAudioElement>(null);
  const [url, setUrl] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [now, setNow] = React.useState(0);
  const [end, setEnd] = React.useState(MAX_MS);
  /** Moved along by hand: it is heard from there. */
  const [sought, setSought] = React.useState(false);
  const at = time.bar1;
  useHoldSound(playing && !failed); // no notification over the recording
  React.useEffect(() => {
    let made: string | null = null;
    let gone = false;
    const done = () => made?.startsWith('blob:') && URL.revokeObjectURL(made);
    void (source ? playableUrl(source).catch(() => null) : Promise.resolve(null)).then((u) => {
      made = u;
      if (gone) return done();
      setUrl(u);
      setFailed(!u);
    });
    return () => {
      gone = true;
      done();
    };
  }, [source]);
  const stop = React.useCallback(() => el.current?.pause(), []);
  React.useEffect(() => {
    const player = el.current;
    const forget = onOutsideStop(stop);
    return () => {
      forget();
      player?.pause();
    };
  }, [stop]);
  // One thing at a time.
  const other = sound.playing;
  React.useEffect(() => {
    if (other) stop();
  }, [other, stop]);

  const seek = (ms: number) => {
    if (el.current) el.current.currentTime = ms / 1000;
    setNow(ms);
  };
  const play = (from: number | null) => {
    if (!el.current) return;
    sound.stop();
    if (from != null) seek(from);
    setSought(false);
    void el.current.play()?.catch?.(() => setPlaying(false));
  };
  const move = (ms: number) => clock.setTime({ ...time, bar1: Math.round(Math.min(MAX_MS, end, Math.max(0, ms))) });
  const step = (by: number) => {
    haptic.tap();
    move((at ?? 0) + by);
  };

  const ofBar1 = at != null && !sought;

  return (
    <div data-bar1-by-ear className="flex flex-col gap-3">
      <audio ref={el} src={url ?? undefined} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => url && setFailed(true)} onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setEnd(Math.min(MAX_MS, e.currentTarget.duration * 1000))} onTimeUpdate={(e) => setNow(e.currentTarget.currentTime * 1000)} />
      {at != null ? (
        <div className="flex items-center gap-3">
          <button type="button" className={ROUND} aria-label={t('A little earlier')} disabled={at <= 0} onClick={() => step(-STEP)}>
            <Minus className="w-5 h-5" />
          </button>
          <output className="flex-1 min-w-0 text-center bw-body-lg" aria-live="polite">
            {t('Bar 1 at {time}', { time: moment(at) })}
          </output>
          <button type="button" className={ROUND} aria-label={t('A little later')} onClick={() => step(STEP)}>
            <Plus className="w-5 h-5" />
          </button>
        </div>
      ) : (
        <p className="bw-body-lg">{t('Bar 1 isn’t set')}</p>
      )}
      {failed ? (
        <p role="status" className="bw-body-md">
          {t('The recording didn’t open. Try again.')}
        </p>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <input type="range" data-song-cursor className="flex-1 min-w-0" aria-label={t('Position')} aria-valuetext={moment(now)} min={0} max={Math.round(end)} step={1000} value={Math.min(end, now)} style={{ ['--at' as string]: `${(Math.min(end, now) / end) * 100}%` }} onChange={(e) => {
              seek(Number(e.target.value));
              setSought(true);
            }} />
            <span className="bw-label-sm normal-case tabular-nums text-muted-foreground shrink-0">{moment(now)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <PillButton size="md" variant="outline" fullWidth={false} disabled={!url} icon={playing ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />} onClick={() => (playing ? stop() : play(ofBar1 ? Math.max(0, at - LEAD) : null))}>
              {playing ? t('Stop') : ofBar1 ? t('Hear bar 1') : t('Hear the recording')}
            </PillButton>
            {playing && (
              <PillButton
                size="md"
                variant="dark"
                fullWidth={false}
                className="touch-manipulation"
                onClick={() => {
                  haptic.medium();
                  move((el.current?.currentTime ?? 0) * 1000);
                }}
              >
                {t('This is the 1')}
              </PillButton>
            )}
          </div>
        </>
      )}
      <Small>{t('This recording is longer than 15 minutes, so it isn’t drawn here. Play it and tap on the 1; bar 1 can be in its first 10 minutes.')}</Small>
    </div>
  );
};
