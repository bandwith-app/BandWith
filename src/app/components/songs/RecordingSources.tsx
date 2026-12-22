/**
 * Add a recording (case 50): the four ways, each saying what it does in
 * Practice. "Upload a file" and a Dropbox, Drive or OneDrive link play in
 * the app and the lyrics follow them; YouTube stays visible as a small
 * video; Spotify plays in its own player. The song editor's Recording field
 * shows this list (builder B) and handles the pick.
 */
import React from 'react';
import { Link, SpotifyBrandIcon, Upload, Youtube } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { RECORDING_SOURCES, type RecordingSource } from '@/lib/recordingLinks';

const ICON: Record<RecordingSource, React.ReactNode> = {
  file: <Upload className="w-5 h-5" aria-hidden />,
  link: <Link className="w-5 h-5" aria-hidden />,
  youtube: <Youtube className="w-5 h-5" aria-hidden />,
  spotify: <SpotifyBrandIcon className="w-5 h-5" aria-hidden />,
};

export const RecordingSources: React.FC<{ onPick: (source: RecordingSource) => void; picked?: RecordingSource | null }> = ({ onPick, picked }) => {
  const t = useT();
  return (
    <div role="group" aria-label={t('Add a recording')} className="flex flex-col" data-testid="recording-sources">
      {RECORDING_SOURCES.map((s) => (
        <button
          key={s.key}
          type="button"
          aria-pressed={picked === s.key}
          onClick={() => onPick(s.key)}
          className="flex items-center gap-3 min-h-14 w-full text-left border-b border-border last:border-b-0 aria-pressed:text-primary"
        >
          <span className="shrink-0 text-muted-foreground">{ICON[s.key]}</span>
          <span className="flex flex-col flex-1 min-w-0">
            <span className="bw-label-sm">{t(s.label)}</span>
            {s.hint && <span className="bw-body-sm text-muted-foreground">{t(s.hint)}</span>}
          </span>
        </button>
      ))}
    </div>
  );
};
