/** Try-out builds only (lib/trackStatus): small lines at the top of Live, read off a screenshot. Takes no touch. */
import React from 'react';
import { createPortal } from 'react-dom';
import { declaredDelayMs } from '@/lib/liveAudio';
import { currentAudioOutput, onAudioOutputChange } from '@/lib/audioOutput';
import { noteOutput, sample, STATUS_MS, statusLines } from '@/lib/trackStatus';

export default function TrackStatusLine() {
  const [lines, setLines] = React.useState(() => statusLines(declaredDelayMs()));
  React.useEffect(() => {
    void currentAudioOutput()
      .then((o) => o && noteOutput(o.kind))
      .catch(() => {});
    return onAudioOutputChange((o) => noteOutput(o.kind));
  }, []);
  React.useEffect(() => {
    const timer = setInterval(() => {
      sample();
      setLines(statusLines(declaredDelayMs()));
    }, STATUS_MS);
    return () => clearInterval(timer);
  }, []);
  return createPortal(
    <div
      data-testid="bw-track-status"
      aria-hidden
      style={{ position: 'fixed', top: 'env(safe-area-inset-top, 0px)', left: 0, right: 0, zIndex: 9999, pointerEvents: 'none', background: 'rgba(0,0,0,0.85)', color: '#fff', font: '10px/1.35 monospace', padding: '2px 6px' }}
    >
      {lines.map((line, i) => (
        <div key={i}>{line}</div>
      ))}
    </div>,
    document.body,
  );
}
