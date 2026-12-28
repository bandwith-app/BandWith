/** At the gig and in rehearsal: the part a song with a set-up track is in, and what comes after it. */
import React from 'react';
import { playheadAt, sectionOf, type PlayheadState, type Timeline } from '@/lib/playhead';
import { useT } from '@/lib/i18n';
import { sectionLabel } from '@/lib/songFormat';
import { nowMs } from '@/lib/stageClick';
import { planOf } from '@/lib/track/plan';

export function useTrackPart(trackPlan: unknown, timeline: Timeline | null | undefined, head: PlayheadState | null | undefined, offset: number): string | null {
  const t = useT();
  const has = !!planOf({ track_plan: trackPlan });
  const [said, setSaid] = React.useState<string | null>(null);
  React.useEffect(() => {
    const read = () => {
      if (!has || !timeline || !head?.on) return setSaid(null);
      const { bar } = playheadAt(timeline, head, nowMs(), offset);
      const k = sectionOf(timeline, bar);
      const its = timeline.sections[k];
      if (!its) return setSaid(null);
      const next = timeline.sections[k + 1];
      const left = Math.max(1, Math.ceil(its.start + its.length - bar));
      const now = sectionLabel(its.label ?? '', t);
      const then = next ? sectionLabel(next.label ?? '', t) : t('End');
      setSaid(left === 1 ? t('{now} · {next} in 1 bar', { now, next: then }) : t('{now} · {next} in {n} bars', { now, next: then, n: left }));
    };
    const id = window.setInterval(read, 200);
    return () => window.clearInterval(id);
  });
  return said;
}
