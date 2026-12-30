/** A rhythm over the chord (3.27): each figure tapped goes after the last one. Tap one to change it. */
import React from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { Play, Trash2 } from '@/app/components/icons';
import { RhythmMarks } from '@/app/components/score/RhythmMarks';
import { useT } from '@/lib/i18n';
import { barLen, type Staff } from '@/lib/phrase';
import { playThroughSilentSwitch } from '@/lib/playbackSession';
import { FIGURES, hitLen, readRhythm, rhythmLen, sayRhythm, tooDense, writeRhythm, type Hit } from '@/lib/rhythm';
import { Dot, Glyph, Key, KEYS, RestSign, sound } from './musicKeys';

export const IDEAS = ['8 4', '4. 8', '8 4 8', '8r 8 4', '16 16 8'];
const FIGURE_NAMES = { 1: 'Whole', 2: 'Half', 4: 'Quarter', 8: 'Eighth', 16: 'Sixteenth' } as const;

export const RhythmBox: React.FC<{ value?: string; staff: Staff; bpm?: number; onChange: (x?: string) => void; onPhrase?: () => void }> = ({ value, staff, bpm, onChange, onPhrase }) => {
  const t = useT();
  const l = readRhythm(value), [sel, setSel] = React.useState<number | null>(null), [told, setTold] = React.useState(''), [tri, setTri] = React.useState(false);
  const beat = staff.type === 8 && staff.beats % 3 === 0 ? 18 : 12, B = barLen(staff);
  const i = sel != null && l[sel] ? sel : null, on = l[i ?? l.length - 1], stop = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => stop.current?.(), []);
  const put = (next: Hit[]) => {
    if (rhythmLen(next) > B) return setTold(t('The bar is full.'));
    setTold('');
    onChange(writeRhythm(next));
  };
  const change = (p: Partial<Hit>) => { const k = i ?? l.length - 1; put(l.map((h, j) => (j === k ? { ...h, ...p } : h))); };
  const figure = (n: Hit['n']) => {
    if (i != null) return change({ n, tri: undefined, ...(n === 16 ? { dot: undefined } : {}) });
    // A triplet comes whole.
    put([...l, ...(tri && n >= 4 ? [{ n, tri: true }, { n, tri: true }, { n, tri: true }] : [{ n }])]);
  };
  const drop = () => {
    const k = i ?? l.length - 1;
    let a = k, b = k + 1;
    // A triplet goes whole: the three it is one of, counted from the first of its run.
    if (l[k].tri) {
      let first = k;
      while (first > 0 && l[first - 1].tri) first--;
      a = k - ((k - first) % 3);
      b = a + 3;
    }
    put([...l.slice(0, a), ...l.slice(b)]);
    setSel(null);
  };
  const play = () => {
    stop.current?.();
    const sp = 60 / (bpm || 100), out: { t: number; d: number; m?: number; g?: number }[] = [];
    let at = 0, tied = false;
    for (const h of l) { const d = hitLen(h) / 12; if (!h.rest && !tied) out.push({ t: at * sp, d: d * sp }); tied = !!h.tie; at += d; }
    // The beat, softly, or the rhythm means nothing.
    for (let b = 0; b < B; b += beat) out.push({ t: (b / 12) * sp, d: 0.05, m: 96, g: 0.07 });
    playThroughSilentSwitch();
    stop.current = sound(out, false);
  };
  return (
    <div data-rhythmbox className="flex flex-col gap-2">
      <div className="flex items-center gap-2 min-h-11">
        {l.length ? (
          <div data-rhythm-edit className="flex-1 min-w-0 pl-1"><RhythmMarks rhythm={value!} beat={beat} height={38} picked={i ?? undefined} onPick={(k) => setSel(k === i ? null : k)} /></div>
        ) : (
          <div role="group" aria-label={t('Common rhythms')} className="flex-1 min-w-0 flex gap-2 overflow-x-auto scrollbar-hide -ml-4 pl-4">
            {IDEAS.filter((x) => rhythmLen(readRhythm(x)) <= B).map((x) => (
              <button key={x} type="button" aria-label={sayRhythm(readRhythm(x), t)} onClick={() => put(readRhythm(x))} className="h-11 px-4 rounded-full shrink-0 border-[1.5px] border-foreground inline-flex items-center">
                <RhythmMarks rhythm={x} beat={beat} height={24} decorative />
              </button>
            ))}
          </div>
        )}
        {l.length > 0 && <Key label={t('Play the rhythm')} onClick={play} className="w-11 shrink-0"><Play className="w-5 h-5" aria-hidden /></Key>}
      </div>
      <div role="group" aria-label={t('Figures')} className={KEYS}>
        {FIGURES.map((n) => <Key key={n} label={t(FIGURE_NAMES[n], { context: 'note' })} on={i != null && on?.n === n} onClick={() => figure(n)}><Glyph len={48 / n} /></Key>)}
        <Key label={t('Triplet')} on={tri} off={i != null || beat === 18} onClick={() => setTri(!tri)}><span aria-hidden className="bw-label-md italic">3</span></Key>
      </div>
      <div className={KEYS}>
        <Key label={t('Dotted')} on={!!on?.dot} off={!on || on.n === 16 || !!on.tri} onClick={() => change({ dot: !on.dot || undefined })}><Glyph len={12} /><Dot /></Key>
        <Key label={t('Rest')} on={!!on?.rest} off={!on} onClick={() => change({ rest: !on.rest || undefined, tie: undefined })}><RestSign /></Key>
        <Key label={t('Tie to the next')} on={!!on?.tie} off={!on || !!on.rest || !!on.tri} onClick={() => change({ tie: !on.tie || undefined })}><svg viewBox="0 0 24 12" className="w-6 h-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M3 3q9 9 18 0" /></svg></Key>
        <Key label={t('Delete the figure')} off={!on} onClick={drop}><Trash2 className="w-5 h-5" aria-hidden /></Key>
        {l.length > 0 && <PillButton size="md" variant="ghost" className="col-span-2 -col-end-1 justify-self-end" fullWidth={false} onClick={() => { setSel(null); put([]); }}>{t('Clear')}</PillButton>}
      </div>
      {tooDense(l) ? (
        <div role="status" className="flex items-center flex-wrap gap-3 p-3 pl-4 rounded-[16px] bg-card text-card-foreground">
          <p className="flex-1 min-w-40 bw-body-sm">{t('Too much for a bar on a phone.')}{onPhrase ? ` ${t('A phrase has more room.')}` : ''}</p>
          {onPhrase && <PillButton size="md" variant="outline" fullWidth={false} onClick={onPhrase}>{t('Make it a phrase')}</PillButton>}
        </div>
      ) : (
        <p role="status" className="bw-body-sm text-muted-foreground">{told || (i != null ? t('Change this one, or tap it again to go on.') : l.length ? t('It starts on beat 1. It doesn’t have to fill the bar.') : t('Pick one, or build it with the figures.'))}</p>
      )}
    </div>
  );
};
