/**
 * Track: the song on its bars. Tempo, Sections, Lyrics, each confirmed once, and Sound for who wants it; one timeline
 * over them all. On the song's file, or with none: then only the bars at the song's tempo.
 */
import React from 'react';
import { Loader2, Pause, Play, Repeat, RotateCcw } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw';
import { IconButton } from '@/app/components/bw/Screen';
import { SegmentedTabs, type SegmentedTab } from '@/app/components/bw/SegmentedTabs';
import { FullScreenSheet } from '@/app/components/bw/Sheets';
import { cn } from '@/app/components/ui/utils';
import { useMediaQuery } from '@/app/hooks/useMediaQuery';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { sectionLabel } from '@/lib/songFormat';
import { ticksOfMs } from '@/lib/syncLines';
import { clockOf, linesStay, placeText } from '@/lib/track/plan';
import { Label } from './parts';
import { TrackLyrics } from './TrackLyrics';
import { sectionsNamed, TrackSections } from './TrackSections';
import { TrackSound } from './TrackSound';
import { TrackTempo } from './TrackTempo';
import { TrackTimeline } from './TrackTimeline';
import { useTrack, type Track, type TrackArgs, type TrackTab } from './useTrack';

export const TrackScreen: React.FC<TrackArgs & { onClose: () => void }> = ({ onClose, ...args }) => {
  const t = useT();
  // A phone on its side: held on top, the timeline, Play and the tabs left no room for anything under them.
  const short = useMediaQuery('(max-height: 500px)');
  const track = useTrack(args);
  const { plan, tab, ear, playing, busy, hasFile } = track;
  const back = () => {
    track.stop();
    if (ear) track.setEar(null);
    else onClose();
  };

  // Space: Play and Pause; marking by ear, the tap.
  const marking = useMarking(track);
  const space = React.useRef(marking.hit);
  space.current = ear ? () => marking.hit() : () => (playing ? track.stop() : track.go());
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== ' ' || e.repeat || (e.target as HTMLElement).closest('button,input,select')) return;
      e.preventDefault();
      space.current();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  /** A dot: still to check. */
  const step = (value: TrackTab, name: string, check: boolean): SegmentedTab<TrackTab> => ({
    value,
    label: (
      <span data-step={value} className="relative">
        {name}
        {check && (
          <>
            <span aria-hidden className="absolute -top-0.5 -right-2 w-1.5 h-1.5 rounded-full bg-current" />
            <span className="sr-only">, {t('to check')}</span>
          </>
        )}
      </span>
    ),
  });
  const tabs = [
    step('tempo', t('Tempo'), !plan.ok.grid),
    step('sections', t('Sections'), !plan.ok.sections),
    step('lyrics', t('Lyrics'), !plan.ok.lyrics && track.lines.length > 0),
    ...(hasFile ? [step('sound', t('Sound'), false)] : []),
  ];
  const where = track.keyFailed ? t('Play is off until the key is chosen below.') : busy ? (track.shift ? t('Preparing…') : t('Loading…')) : track.tick < -0.25 ? t('Before bar 1') : track.section ? sectionLabel(track.section.name, t) : t('After the last section');
  const looped = plan.sections[track.sel];
  /** The song on its bars, Play and the tabs: held on top, or on a short screen scrolled with the rest. */
  const head = (
    <>
      <TrackTimeline track={track} />
      {!ear && (
        <div className="px-4 py-2 flex items-center gap-2 border-b border-border">
          <IconButton
            label={playing ? t('Pause') : t('Play')}
            variant="accent"
            className="w-12 h-12"
            icon={busy && !track.keyFailed ? <Loader2 className="animate-spin" /> : playing ? <Pause /> : <Play />}
            disabled={busy}
            onClick={() => (playing ? track.stop() : track.go())}
          />
          <span className="flex-1 min-w-0 flex flex-col pl-1">
            <span data-place className="bw-body-lg font-semibold tabular-nums truncate">{placeText(track.tick, track.meter, t)}</span>
            <span className="bw-label-xs normal-case text-muted-foreground truncate">{where}</span>
          </span>
          <Selector size="md" selected={track.clickOn} onClick={() => track.setClickOn(!track.clickOn)}>{t('Click')}</Selector>
          <Selector size="md" selected={track.loop} onClick={() => track.setLoop(!track.loop)} ariaLabel={t('Loop {section}', { section: looped ? sectionLabel(looped.name, t) : '' })} icon={<Repeat className="w-3.5 h-3.5" />}>
            {t('Loop')}
          </Selector>
        </div>
      )}
      {!ear && track.keyFailed && (
        <div role="alert" className="px-4 pt-3 flex flex-wrap items-center gap-3">
          <p className="flex-1 min-w-[16ch] bw-body-md">{track.keyFailed === 'long' ? t('Longer than 7 minutes: its key can’t be changed. Use a file already in the key you play.') : track.keyFailed === 'unsupported' ? t('This device can’t change a track’s key.') : t('The key couldn’t be changed.')}</p>
          <PillButton size="md" variant="outline" fullWidth={false} onClick={track.playAsItIs}>{t('Play in {key}', { key: plan.key })}</PillButton>
        </div>
      )}
      {!ear && (
        <div className="px-4 pt-3 pb-2 flex justify-center">
          <SegmentedTabs variant="fit" label={t('Track')} tabs={tabs} value={tab} onChange={track.setTab} />
        </div>
      )}
    </>
  );

  return (
    <FullScreenSheet
      open
      onClose={back}
      zIndex={150}
      title={t('Track')}
      overline={track.draft.title || t('New song')}
      closeLabel={ear ? t('Stop marking') : t('Back to the song')}
      headerAction={<IconButton label={t('Undo')} icon={<RotateCcw />} disabled={!track.canUndo || !!ear} onClick={track.undo} />}
      // Marking by ear on a short screen: the words and what is tapped, without the timeline.
      top={short ? undefined : head}
      footer={ear ? <MarkingTap track={track} marking={marking} onCancel={back} /> : undefined}
    >
      {short && !ear && <div className="-mx-4">{head}</div>}
      <div data-track={tab} className={cn('w-full max-w-[720px] mx-auto', ear ? 'min-h-full flex flex-col justify-center' : 'pt-3 pb-10 flex flex-col gap-5')}>
        {ear ? (
          <MarkingWords track={track} />
        ) : (
          <>
            {tab === 'tempo' && <TrackTempo track={track} />}
            {tab === 'sections' && <TrackSections track={track} onDone={back} />}
            {tab === 'lyrics' && <TrackLyrics track={track} onDone={back} />}
            {tab === 'sound' && <TrackSound track={track} />}
          </>
        )}
      </div>
    </FullScreenSheet>
  );
};

/** Marking by ear: what a tap says, and what is done with all of them. */
export function useMarking(track: Track) {
  const { ear, plan, starts, num, perBeat } = track;
  const tickNow = () => ticksOfMs(track.deckNow(), clockOf(plan, track.meter));
  const endSections = (at: number[], names: string[]) => {
    const got = sectionsNamed(plan.sections, at, names, Math.max(track.len, 1), num);
    // Lines in place stay at their instant; where the parts heard don't allow it, the lyrics are looked at again.
    const kept = plan.ok.lyrics && !got.skip.length ? linesStay(plan.sections, got.sections, track.meter) : null;
    track.put({ sections: kept ?? got.sections, skip: got.skip.length ? got.skip : undefined, ...(plan.ok.lyrics && !kept ? { ok: { ...plan.ok, lyrics: false } } : {}) });
    track.setEar(null);
    track.stop();
    track.setSel(0);
  };
  const hit = (name?: string) => {
    if (!ear) return;
    if (ear.kind === 'sections' && !name) return;
    haptic.tap();
    const last = ear.at[ear.at.length - 1];
    if (ear.kind === 'sections') {
      // On the nearest bar.
      const at = [...ear.at, Math.max((last ?? -1) + 1, Math.round(tickNow() / num))];
      track.setEar({ ...ear, at, names: [...(ear.names ?? []), name!] });
      return;
    }
    // On the nearest beat; a line can come in before its section.
    const s = plan.sections[ear.k];
    const heard = Math.round((tickNow() - starts[ear.k] * num) / perBeat) * perBeat;
    const at = [...ear.at, Math.max(last ?? -num, heard)];
    if (at.length < s.lines.length) {
      track.setEar({ ...ear, at });
      return;
    }
    track.put({ sections: plan.sections.map((x, k) => (k === ear.k ? { ...x, lines: x.lines.map((l, i) => ({ ...l, t: at[i] })) } : x)) });
    const next = ear.all ? plan.sections.findIndex((x, k) => k > ear.k && x.lines.length > 0) : -1;
    if (next >= 0) {
      track.setSel(next);
      track.setEar({ ...ear, k: next, at: [] });
      return;
    }
    track.setEar(null);
    if (ear.all) return track.stop();
    track.go(Math.max(0, track.msAt((starts[ear.k] - 0.5) * num)));
  };
  /** The last tap taken back, and played again from the one before it. */
  const oneBack = () => {
    if (!ear) return;
    const at = ear.at.slice(0, -1);
    const last = at[at.length - 1];
    track.setEar({ ...ear, at, names: ear.names?.slice(0, -1) });
    track.go(Math.max(0, track.msAt(ear.kind === 'sections' ? (last ?? 0) * num : starts[ear.k] * num + (last ?? -num))));
  };
  return { hit, oneBack, endSections };
}

/** What comes next, to be marked. */
const MarkingWords: React.FC<{ track: Track }> = ({ track }) => {
  const t = useT();
  const { plan, lines } = track;
  const ear = track.ear!;
  const n = ear.at.length;
  const bySection = ear.kind === 'sections';
  const s = plan.sections[ear.k];
  const nameOf = (k: number) => (plan.sections[k] ? sectionLabel(plan.sections[k].name, t) : '');
  const lineOf = (i: number) => (s.lines[i] ? lines[s.lines[i].i]?.text || t('Chords only') : '');
  return (
    <div className="w-full max-w-[560px] mx-auto py-4 flex flex-col gap-3" aria-live="polite">
      {bySection ? (
        <>
          <p className="text-[32px] leading-[1.15] font-bold">{t('Which part starts now?')}</p>
          <p className="bw-body-lg text-muted-foreground min-h-7">{ear.names?.length ? ear.names.map((x) => sectionLabel(x, t)).join(', ') : t('Tap its name as it starts. Repeats too.')}</p>
        </>
      ) : (
        <>
          <Label>{t('{section}, line {n} of {total}', { section: nameOf(ear.k), n: n + 1, total: s.lines.length })}</Label>
          <p className="text-[32px] leading-[1.15] font-bold [overflow-wrap:anywhere]">{lineOf(n)}</p>
          <p className="bw-body-lg text-muted-foreground min-h-7">{lineOf(n + 1)}</p>
        </>
      )}
    </div>
  );
};

const MarkingTap: React.FC<{ track: Track; marking: ReturnType<typeof useMarking>; onCancel: () => void }> = ({ track, marking, onCancel }) => {
  const t = useT();
  const ear = track.ear!;
  const n = ear.at.length;
  const bySection = ear.kind === 'sections';
  return (
    <div className="w-full max-w-[560px] mx-auto flex flex-col gap-2">
      {bySection ? (
        <div data-names className="grid grid-cols-3 gap-2">
          {['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Solo', 'Instrumental', 'Break', 'Outro'].map((name) => (
            <button
              key={name}
              type="button"
              onPointerDown={(e) => {
                if (e.button) return;
                e.preventDefault();
                marking.hit(name);
              }}
              onClick={(e) => {
                if (e.detail === 0) marking.hit(name);
              }}
              className="h-14 rounded-[16px] bg-foreground text-background bw-body-lg font-semibold select-none touch-none active:scale-[0.97] transition-transform"
            >
              {sectionLabel(name, t)}
            </button>
          ))}
        </div>
      ) : (
      <button
        type="button"
        data-tap
        onPointerDown={(e) => {
          if (e.button) return;
          e.preventDefault();
          marking.hit();
        }}
        onClick={(e) => {
          if (e.detail === 0) marking.hit();
        }}
        className="w-full h-28 short:h-20 rounded-[28px] bg-foreground text-background flex flex-col items-center justify-center gap-1 select-none touch-none active:scale-[0.98] transition-transform"
      >
        <span className="bw-h2">{t('Tap')}</span>
        <span className="bw-body-sm">{t('when the line starts. It lands on the beat')}</span>
      </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <PillButton size="md" variant="outline" icon={<RotateCcw className="w-4 h-4" />} onClick={marking.oneBack}>{n ? t('One back') : t('Start again')}</PillButton>
        {bySection && n > 0 ? (
          <PillButton size="md" onClick={() => marking.endSections(ear.at, ear.names ?? [])}>{t('Done')}</PillButton>
        ) : (
          <PillButton size="md" variant="outline" onClick={onCancel}>{t('Cancel')}</PillButton>
        )}
      </div>
    </div>
  );
};
