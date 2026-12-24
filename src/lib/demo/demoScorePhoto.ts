/**
 * The demo's `score-photo` function: a made-up page ("Porch Light", eight
 * bars written for this) and two stored readings of it, with the mistakes a
 * real reading makes. No key, no model, nothing leaves the browser. It answers
 * the same for any picture.
 *
 * What is wrong on purpose: bar 3, the two readings differ and the second is
 * right; bar 5, both miss the dot; bar 7, the readings differ on the chord and
 * the first is right.
 */
import type { BarReading, PageReading } from '@/lib/scorePhoto/format';
import pageUrl from './fixtures/score-page.jpg?url';

export async function demoPageFile(): Promise<File> {
  const blob = await (await fetch(pageUrl)).blob();
  return new File([blob], 'score-page.jpg', { type: 'image/jpeg' });
}

const bar = (notes: string, chords: string[], marks: string[] = []): BarReading => ({ notes: notes.split(' '), voice2: [], chords, lyrics: [], marks, sure: true });

/** Shares of the page: the picture that comes in may have any size. */
const SYSTEMS = [
  { top: 0.164, bottom: 0.201, left: 0.189, barlines: [0.592, 0.926] },
  { top: 0.326, bottom: 0.363, left: 0.073, barlines: [0.426, 0.642, 0.926] },
  { top: 0.487, bottom: 0.524, left: 0.073, barlines: [0.45, 0.742, 0.924] },
];

function reading(second: boolean, width: number, height: number): PageReading {
  return {
    isMusic: true,
    handwritten: false,
    title: 'Porch Light',
    systems: SYSTEMS.map((s) => ({
      top: Math.round(s.top * height),
      bottom: Math.round(s.bottom * height),
      left: Math.round(s.left * width),
      barlines: s.barlines.map((x) => Math.round(x * width)),
    })),
    parts: [
      {
        name: 'Trumpet',
        clef: 'treble',
        key: 1,
        time: '4/4',
        tempo: 'q=96',
        bars: [
          bar('G4:q B4:q D5:h', ['G@1']),
          bar('E5:q D5:e B4:e G4:h', ['Em@1']),
          bar(second ? 'C5:q E5:q D5:q C5:q' : 'C5:q E5:q D5:q B4:q', ['C@1']),
          bar('A4:h. r:q', ['D7@1']),
          bar('B4:q C5:e D5:q G5:q', ['G@1']),
          bar('G5:q E5:q C5:e B4:e A4:q', ['Em@1', 'Am7@3']),
          bar('F#5:q E5:q D5:q C5:q', [second ? 'D@1' : 'D7@1']),
          bar('G4:w', ['G@1'], ['final']),
        ],
      },
    ],
  };
}

interface Job {
  pages: ({ width: number; height: number; asked: number } | null)[];
  closed: boolean;
}

// In this tab only: after a reload the server "forgot" it, as it may.
const jobs = new Map<string, Job>();
let used = 0;
const ALLOWANCE = 20;

const refused = (status: number, code: string) => ({
  data: null,
  error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    name: 'FunctionsHttpError',
    context: new Response(JSON.stringify({ code, left: Math.max(0, ALLOWANCE - used) }), { status }),
  }),
});

/** `fault` as in the real function's answers: 'off', 'allowance', 'failed' (the first look says the page couldn't be read). */
export function demoScorePhoto(body: Record<string, unknown>, uuid: () => string, fault: unknown) {
  const ok = (data: Record<string, unknown>) => ({ data, error: null });
  if (fault === 'off') return ok({ configured: false });
  if (body.op === 'start') {
    const pages = Number(body.pages);
    if (fault === 'allowance' || used + pages > ALLOWANCE) return refused(429, 'allowance');
    used += pages;
    const jobId = uuid();
    jobs.set(jobId, { pages: Array.from({ length: pages }, () => null), closed: false });
    return ok({ jobId, left: ALLOWANCE - used });
  }
  const job = jobs.get(String(body.jobId));
  if (!job || job.closed) return refused(404, 'gone');
  if (body.op === 'read') {
    job.pages[Number(body.page) - 1] = { width: Number(body.width), height: Number(body.height), asked: 0 };
    return ok({ state: 'reading' });
  }
  if (body.op === 'close') {
    job.closed = true;
    return ok({ closed: true });
  }
  return ok({
    left: ALLOWANCE - used,
    pages: job.pages.flatMap((p, i) => {
      if (!p) return [];
      p.asked++;
      if (fault === 'failed') return [{ page: i + 1, state: 'failed', canRetry: true }];
      // One look without an answer, so that the waiting is seen.
      if (p.asked < 2) return [{ page: i + 1, state: 'reading', canRetry: false }];
      return [{ page: i + 1, state: 'done', canRetry: false, first: reading(false, p.width, p.height), second: reading(true, p.width, p.height) }];
    }),
  });
}
