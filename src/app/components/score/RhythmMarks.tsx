import React from 'react';
import { useT } from '@/lib/i18n';
import { layRhythm, readRhythm, sayRhythm } from '@/lib/rhythm';

const HEAD = 17, TOP = 4;
/** Figures on one line, in the text colour. As wide as they need, narrower where there is less room. `onPick`: each one can be tapped (the editor). */
export const RhythmMarks: React.FC<{ rhythm: string; beat?: number; height?: number; decorative?: boolean; picked?: number; onPick?: (i: number) => void; className?: string }> = ({ rhythm, beat, height = 21, decorative, picked, onPick, className }) => {
  const t = useT(), l = React.useMemo(() => readRhythm(rhythm), [rhythm]), { at, width, triplets } = React.useMemo(() => layRhythm(l, beat), [l, beat]), k = height / 21;
  return (
    <svg {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': t('Rhythm: {figures}', { figures: sayRhythm(l, t) }) })} data-rhythm={rhythm} viewBox={`0 0 ${width} 21`} width={width * k} height={height} preserveAspectRatio="xMinYMax meet" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" className={className} style={{ maxWidth: '100%', overflow: 'visible', display: 'block' }}>
      {at.map(({ x, h, beam, joined, hook }, i) => {
        const s = x + 2.7, nx = at[i + 1]?.x ?? x + 8, dot = h.dot && <circle cx={x + (h.rest ? 5 : 5.4)} cy={HEAD - (h.rest ? 5 : 0.4)} r="0.95" fill="currentColor" stroke="none" />;
        const body = h.rest ? (
          h.n === 1 ? <rect x={x - 3} y="9.5" width="6" height="2.8" fill="currentColor" stroke="none" /> : h.n === 2 ? <rect x={x - 3} y="10.7" width="6" height="2.8" fill="currentColor" stroke="none" />
            : h.n === 4 ? <path d={`M${x - 1.4} 5.6l2.7 3.3-1.9 2 2.4 2.8c-2-.8-3.2.6-1.4 2.6`} strokeWidth="1.5" strokeLinejoin="round" />
              : <path d={`M${x - 2.4} 9.2c.6 1.8 3.4 1.6 4.6-.9l-2.6 9${h.n === 16 ? `M${x - 3.2} 12.4c.6 1.8 3.4 1.6 4.4-.6` : ''}`} />
        ) : (<>
          <ellipse cx={x} cy={HEAD} rx={h.n === 1 ? 3.5 : 2.9} ry="2.1" transform={`rotate(-20 ${x} ${HEAD})`} fill={h.n >= 4 ? 'currentColor' : 'none'} />
          {h.n > 1 && <path d={`M${s} ${HEAD - 0.8}V${TOP}`} />}
          {h.n >= 8 && !joined && <path d={`M${s} ${TOP}c.3 2.4 3.1 2.8 2.4 6${h.n === 16 ? `M${s} ${TOP + 3.2}c.3 2.4 3.1 2.8 2.4 6` : ''}`} />}
          {beam > 0 && <path d={`M${s} ${TOP + 0.6}H${nx + 2.7}${beam > 1 ? `M${s} ${TOP + 3.8}H${nx + 2.7}` : ''}`} strokeWidth="1.9" strokeLinecap="butt" />}
          {hook && <path d={`M${s} ${TOP + 3.8}h${hook * 4}`} strokeWidth="1.9" strokeLinecap="butt" />}
          {h.tie && <path d={`M${x + 1} ${HEAD + 2.6}q${(nx - x) / 2 - 1} 2.8 ${nx - x - 2} 0`} strokeWidth="1" />}
        </>);
        return <g key={i} data-hit={i}>{onPick && <rect x={x - 5} y="0" width={nx - x} height="21" rx="2.5" stroke="none" fill="currentColor" fillOpacity={picked === i ? 0.18 : 0} style={{ cursor: 'pointer', pointerEvents: 'all' }} onClick={() => onPick(i)} />}<g style={{ pointerEvents: 'none' }}>{body}{dot}</g></g>;
      })}
      {triplets.map(([a, b]) => <text key={a} x={(a + b) / 2 + 2.6} y="2.6" textAnchor="middle" fontSize="6.5" fontWeight="700" fontStyle="italic" fill="currentColor" stroke="none">3</text>)}
    </svg>
  );
};
