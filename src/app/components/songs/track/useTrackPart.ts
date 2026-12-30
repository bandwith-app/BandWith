/** At the gig and in rehearsal: the part a song with a set-up track is in, and what comes after it. */
import React from 'react';
import { playheadAt, sectionOf, type PlayheadState, type Timeline } from '@/lib/playhead';
import { useT } from '@/lib/i18n';
import { sectionLabel } from '@/lib/songFormat';
import { nowMs } from '@/lib/stageClick';
import { planOf } from '@/lib/track/plan';

export function useTrackPart(trackPlan: unknown, timeline: Timeline | null | undefined, head: PlayheadState | null | undefined, offset: number): string[] | null {
  const t = useT();
  const has = !!planOf({ track_plan: trackPlan });
  const [said, setSaid] = React.useState<string | null>(null);
  React.useEffect(() => {
    const read = () => {
      if (!has || !timeline || !head?.on) return setSaid(null);
      const { bar, before } = playheadAt(timeline, head, nowMs(), offset);
      // Counting in: the count and the tempo stay.
      if (before) return setSaid(null);
      const k = sectionOf(timeline, bar);
      const its = timeline.sections[k];
      if (!its) return setSaid(null);
      const next = timeline.sections[k + 1];
      const left = Math.max(1, Math.ceil(its.start + its.length - bar));
      const now = sectionLabel(its.label ?? '', t);
      const then = next ? sectionLabel(next.label ?? '', t) : t('End');
      const comes = left === 1 ? t('{next} in 1 bar', { next: then }) : t('{next} in {n} bars', { next: then, n: left });
      // One string: the same words don't draw the screen again.
      setSaid(`${now}\n${comes}`);
    };
    const id = window.setInterval(read, 200);
    return () => window.clearInterval(id);
  });
  return React.useMemo(() => said?.split('\n') ?? null, [said]);
}

/** Everything useTrackPart can say of this song, the longest wording of each: its room is kept from the start, so nothing under it moves. */
export function useTrackPartRoom(trackPlan: unknown, timeline: Timeline | null | undefined): string[][] | null {
  const t = useT();
  if (!planOf({ track_plan: trackPlan }) || !timeline) return null;
  return timeline.sections.flatMap((its, k) => {
    const next = timeline.sections[k + 1];
    const then = next ? sectionLabel(next.label ?? '', t) : t('End');
    const now = sectionLabel(its.label ?? '', t);
    const bars = Math.ceil(its.length);
    return [t('{next} in 1 bar', { next: then }), ...(bars > 1 ? [t('{next} in {n} bars', { next: then, n: bars })] : [])].map((comes) => [now, comes]);
  });
}
