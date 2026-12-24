import React from 'react';
import { useOptionalBand } from '@/lib/BandContext';
import { useScorePhotoOn } from '@/lib/scorePhoto/available';
import { isDemoMode } from '@/lib/supabase';
import { ScorePhotoFlow, type ScorePhotoResult } from './ScorePhotoFlow';

const wanted = () => isDemoMode && new URLSearchParams(window.location.search).get('score-photo') === '1';

/**
 * Development only (AuthenticatedApp leaves it out of real builds): opens the
 * flow over the demo with `?score-photo=1`, when its band may. What was
 * accepted is left on `window.__bwScorePhoto` for the end-to-end test.
 */
const ScorePhotoDemo: React.FC = () => {
  const band = useOptionalBand()?.selectedBand?.id;
  const on = useScorePhotoOn(band);
  const [open, setOpen] = React.useState(wanted);
  // The answer opens the way in. Losing it later (no signal, off the list) doesn't close what is being checked.
  const [began, setBegan] = React.useState<string | null>(null);
  React.useEffect(() => void (on && band && setBegan((b) => b ?? band)), [on, band]);
  if (!began || !open) return null;
  const accept = async (r: ScorePhotoResult) => {
    (window as unknown as { __bwScorePhoto?: ScorePhotoResult }).__bwScorePhoto = r;
    setOpen(false);
  };
  // `&song=` opens it for another song: its pages are its own.
  const song = new URLSearchParams(window.location.search).get('song') ?? 'Porch Light';
  return <ScorePhotoFlow songTitle={song} bandId={began} onCancel={() => setOpen(false)} onAccept={accept} />;
};

export default ScorePhotoDemo;
