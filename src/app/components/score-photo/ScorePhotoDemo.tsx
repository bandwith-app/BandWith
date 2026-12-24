import React from 'react';
import { useFlag } from '@/lib/appFlags';
import { isDemoMode } from '@/lib/supabase';
import { ScorePhotoFlow, type ScorePhotoResult } from './ScorePhotoFlow';

const wanted = () => isDemoMode && new URLSearchParams(window.location.search).get('score-photo') === '1';

/**
 * Development only (AuthenticatedApp leaves it out of real builds): opens the
 * flow over the demo with `?score-photo=1`, when the switch is on. What was
 * accepted is left on `window.__bwScorePhoto` for the end-to-end test.
 */
const ScorePhotoDemo: React.FC = () => {
  const on = useFlag('score_photo');
  const [open, setOpen] = React.useState(wanted);
  if (!on || !open) return null;
  const accept = async (r: ScorePhotoResult) => {
    (window as unknown as { __bwScorePhoto?: ScorePhotoResult }).__bwScorePhoto = r;
    setOpen(false);
  };
  // `&song=` opens it for another song: its pages are its own.
  const song = new URLSearchParams(window.location.search).get('song') ?? 'Porch Light';
  return <ScorePhotoFlow songTitle={song} onCancel={() => setOpen(false)} onAccept={accept} />;
};

export default ScorePhotoDemo;
