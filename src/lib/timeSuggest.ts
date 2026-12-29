/**
 * Where the time picker opens for a gig's time nobody wrote yet: near where it
 * is likely, never 8 PM whatever the gig. Only the wheel: nothing is saved
 * without a tap.
 */
export type SuggestedTime = 'loadIn' | 'soundcheck' | 'doors' | 'end' | 'curfew';

export interface KnownTimes {
  show?: string | null;
  end?: string | null;
  loadIn?: string | null;
  soundcheck?: string | null;
  /** How long the band plays (247), when said. */
  minutes?: number | null;
}

/** A gig with no end and no length said. */
const USUAL = 180;
const DAY = 24 * 60;

const at = (v?: string | null): number | undefined => {
  const m = /^(\d{1,2}):(\d{2})/.exec(v ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
};
/** On the wheel's five minutes, past midnight going round. */
const clock = (minutes: number): string => {
  const x = (((Math.round(minutes / 5) * 5) % DAY) + DAY) % DAY;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

export function suggestTime(field: SuggestedTime, known: KnownTimes): string | undefined {
  const show = at(known.show);
  if (show === undefined) return undefined;
  /** Minutes before the show, for a time written for that day. */
  const before = (v?: string | null) => (at(v) === undefined ? undefined : ((show - at(v)!) % DAY + DAY) % DAY);
  switch (field) {
    case 'doors':
      return clock(show - 60);
    case 'loadIn': {
      const sound = before(known.soundcheck);
      return clock(show - (sound === undefined ? 180 : sound + 60));
    }
    case 'soundcheck': {
      const load = before(known.loadIn);
      // After the load-in and before the show, whatever the room between them.
      return clock(show - (load === undefined || load > 180 ? 120 : load / 2));
    }
    case 'end':
      return clock(show + (known.minutes || USUAL));
    case 'curfew':
      return at(known.end) === undefined ? clock(show + (known.minutes || USUAL)) : clock(at(known.end)!);
  }
}

/** Minutes from the likely time: what comes before the show stays near it, a curfew runs later. */
const AROUND: Record<SuggestedTime, readonly number[]> = {
  loadIn: [-60, -30, 0, 60],
  soundcheck: [-60, -30, 0, 30],
  doors: [-60, -30, 0, 30],
  end: [-30, 0, 30, 60],
  curfew: [-30, 0, 30, 90],
};

/** For a TimePicker: where its wheel opens and its four quick buttons; empty with nothing to go by. */
export function likelyTime(field: SuggestedTime, known: KnownTimes): { opensOn?: string; quickTimes?: string[] } {
  const opensOn = suggestTime(field, known);
  return opensOn ? { opensOn, quickTimes: AROUND[field].map((d) => clock(at(opensOn)! + d)) } : {};
}
