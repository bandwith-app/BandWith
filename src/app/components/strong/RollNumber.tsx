import React, { useEffect, useRef, useState } from 'react';

/**
 * A number that rolls to its new value, once, when it changes (a counter, a
 * countdown). Only a transform; with reduced motion it just changes.
 */
export const RollNumber: React.FC<{ value: number | string; className?: string }> = ({ value, className }) => {
  const [was, setWas] = useState<number | string | null>(null);
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    setWas(last.current);
    last.current = value;
    const id = window.setTimeout(() => setWas(null), 320);
    return () => window.clearTimeout(id);
  }, [value]);
  const down = was != null && Number(value) < Number(was);
  return (
    <span className={className} style={{ display: 'inline-grid', overflow: 'hidden', verticalAlign: 'bottom', lineHeight: 'inherit' }}>
      <span key={String(value)} className={was != null ? 'bw-roll-in' : undefined} style={{ gridArea: '1 / 1', '--from': down ? '-100%' : '100%' } as React.CSSProperties}>
        {value}
      </span>
      {was != null && (
        <span aria-hidden className="bw-roll-out" style={{ gridArea: '1 / 1', '--to': down ? '100%' : '-100%' } as React.CSSProperties}>
          {was}
        </span>
      )}
    </span>
  );
};
