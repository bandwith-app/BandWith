import React from 'react';
import { Minus, Plus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { foldSemitones, prefersFlats, semitoneLabel, transposeKey, type Spelling } from '@/lib/transpose';
import { useT } from '@/lib/i18n';
import { myKeyOf } from '@/lib/songPage/myKey';
import { setShift } from '@/lib/songPage/setKeys';

/**
 * Transposing what a reader shows (lyrics viewer, Stage mode) on this device
 * only: the song itself stays in its key. Changing the song's key for the
 * whole band is in the song form (Transpose next to Key).
 */
export interface TransposeValue {
  semitones: number;
  /** Spell moved chords with flats (from the song's key). */
  flats: Spelling;
}

const TransposeContext = React.createContext<TransposeValue>({ semitones: 0, flats: true });

export const TransposeProvider: React.FC<{ semitones: number; songKey?: string | null; children: React.ReactNode }> = ({ semitones, songKey, children }) => {
  const value = React.useMemo(() => ({ semitones, flats: prefersFlats(songKey, semitones) }), [semitones, songKey]);
  return <TransposeContext.Provider value={value}>{children}</TransposeContext.Provider>;
};

export const useTranspose = () => React.useContext(TransposeContext);

/** Tells the other readers of the same song (Stage mode under its Laptop pose wedge). */
const CHANGED = 'bw:transpose';

/** A song's transposition on this device (kept per song, between sessions). */
export function useSongTranspose(songId: string | null | undefined): [number, (n: number) => void] {
  const [value, setValue] = React.useState(0);
  React.useEffect(() => {
    if (!songId) return setValue(0);
    try {
      setValue(foldSemitones(parseInt(localStorage.getItem(myKeyOf(songId)) || '0', 10) || 0));
    } catch {
      setValue(0);
    }
    // Another mounted reader changed it (e.g. on the Laptop pose Deck while
    // Stage mode stays mounted underneath): follow it.
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<{ songId: string; value: number }>).detail;
      if (d?.songId === songId) setValue(d.value);
    };
    window.addEventListener(CHANGED, onChange);
    return () => window.removeEventListener(CHANGED, onChange);
  }, [songId]);
  const set = React.useCallback(
    (n: number) => {
      const next = foldSemitones(n);
      setValue(next);
      if (!songId) return;
      try {
        if (next) localStorage.setItem(myKeyOf(songId), String(next));
        else localStorage.removeItem(myKeyOf(songId));
      } catch {
        /* private mode: only for this session */
      }
      window.dispatchEvent(new CustomEvent(CHANGED, { detail: { songId, value: next } }));
    },
    [songId],
  );
  return [value, set];
}

/**
 * The key a setlist's song is read in: the setlist's (330), then mine on top. `semitones` moves what is written
 * (`TransposeProvider` with `songKey`, its own key); `mine` and `setMine` are this reader's, counted from `key`.
 */
export function useKeyInSet(songId: string | null | undefined, key: string | null, ownKey?: string | null) {
  const [mine, setMine] = useSongTranspose(songId);
  const songKey = ownKey || key;
  return { mine, setMine, key, songKey, semitones: foldSemitones(setShift(key, songKey) + mine) };
}

/** − Key +: the key the reader shows, moved a semitone at a time; tap the key to go back. */
export const TransposeControl: React.FC<{
  semitones: number;
  onChange: (n: number) => void;
  songKey?: string | null;
  /** The song's own key, when a setlist plays it in another (`songKey`): the number is counted from it, as everywhere. */
  own?: string | null;
  /** Classes for dark stages. */
  tone?: 'default' | 'stage';
  /** It can't be changed now (the page says why). */
  disabled?: boolean;
  className?: string;
}> = ({ semitones, onChange, songKey, own, tone = 'default', disabled, className }) => {
  const t = useT();
  const stage = tone === 'stage';
  const btn = cn(
    'w-11 h-11 flex items-center justify-center rounded-full border shrink-0 disabled:opacity-40',
    stage ? 'border-white/30 text-white' : 'border-border text-foreground',
  );
  // "Ab" → "A♭": the label style is upper case, so a plain "b" would read as "AB".
  const drawn = (k: string) => k.replace(/^([A-G])b/, '$1♭').replace(/^([A-G])#/, '$1♯');
  const key = songKey ? drawn(transposeKey(songKey, semitones)) : null;
  const inSet = setShift(songKey, own);
  return (
    <div role="group" aria-label={t('Transpose')} className={cn('flex items-center gap-1', className)}>
      <button type="button" className={btn} disabled={disabled} onClick={() => onChange(semitones - 1)} aria-label={t('Transpose down a semitone')}>
        <Minus className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={() => onChange(0)}
        disabled={!semitones || disabled}
        aria-label={inSet ? (semitones ? t('Back to {key}', { key: drawn(songKey!) }) : key!) : semitones ? t('Back to the original key') : t('Original key')}
        className={cn('min-w-[4.5rem] h-11 px-2 flex flex-col items-center justify-center rounded-full leading-none', semitones && (stage ? 'bg-white/10' : 'bg-muted'))}
      >
        <span className="bw-label-sm normal-case whitespace-nowrap">{key ?? t('Key')}</span>
        <span className={cn('bw-label-xs mt-0.5', stage ? 'text-white/60' : 'text-muted-foreground')}>{semitoneLabel(inSet ? foldSemitones(inSet + semitones) : semitones)}</span>
      </button>
      <button type="button" className={btn} disabled={disabled} onClick={() => onChange(semitones + 1)} aria-label={t('Transpose up a semitone')}>
        <Plus className="w-5 h-5" />
      </button>
    </div>
  );
};
