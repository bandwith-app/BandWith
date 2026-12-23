/**
 * The BPM a .lrc's times need, asked where the song has none. With a
 * recording it isn't an empty box: the tempo is worked out on the device from
 * it, and said to be an estimate (Tap, ÷2 and ×2 are next to it).
 */
import React from 'react';
import { useT } from '@/lib/i18n';
import { detectBpmFromAudio } from '@/lib/tempo';
import { isStoredSongFile, resolveSongFileUrl } from '@/lib/services/songFiles';
import { BpmField } from './BpmField';

/** The song's recording: a file picked here, or songs.audio_url. */
export type Recording = File | string | null | undefined;

async function bpmOf(recording: File | string): Promise<number | null> {
  if (typeof recording !== 'string') return detectBpmFromAudio(await recording.arrayBuffer());
  const url = await resolveSongFileUrl(recording);
  if (!url) return null;
  const res = await fetch(url);
  return res.ok ? detectBpmFromAudio(await res.arrayBuffer()) : null;
}

export const TimesBpm: React.FC<{ value: string; onChange: (bpm: string) => void; recording?: Recording; tone?: 'default' | 'sheet'; className?: string }> = ({ value, onChange, recording, tone, className }) => {
  const t = useT();
  const [state, setState] = React.useState<'idle' | 'reading' | 'found' | 'none'>('idle');
  /** The estimate, to say so only while it's the one in the box. */
  const [estimate, setEstimate] = React.useState('');
  const latest = React.useRef({ value, onChange });
  latest.current = { value, onChange };
  React.useEffect(() => {
    setState('idle');
    if (!recording || latest.current.value.trim() || (typeof recording === 'string' && !isStoredSongFile(recording))) return;
    let gone = false;
    setState('reading');
    bpmOf(recording)
      .catch(() => null)
      .then((bpm) => {
        if (gone) return;
        // Written meanwhile by the person: theirs stays.
        const free = !latest.current.value.trim();
        setState(!free ? 'idle' : bpm ? 'found' : 'none');
        if (free && bpm) {
          setEstimate(String(bpm));
          latest.current.onChange(String(bpm));
        }
      });
    return () => void (gone = true);
  }, [recording]);
  const note =
    state === 'reading' && !value.trim()
      ? t('Working out the tempo from your recording…')
      : state === 'found' && value.trim() && value === estimate
        ? t('Estimated from the recording: check it by tapping along.')
        : state === 'none' && !value.trim()
          ? t('No clear beat found in the recording.')
          : null;
  return (
    <div className="flex flex-col gap-2">
      <BpmField value={value} onChange={onChange} tone={tone} className={className} />
      {note && (
        <p role="status" className={tone === 'sheet' ? 'bw-body-sm text-sheet-foreground/80' : 'bw-body-sm text-muted-foreground'} data-bpm-from-recording>
          {note}
        </p>
      )}
    </div>
  );
};
