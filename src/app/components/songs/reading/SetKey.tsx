import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { AccText } from '@/app/components/ui/Accidentals';
import { TransposeControl } from '@/app/components/ui/Transpose';
import { cn } from '@/app/components/ui/utils';
import { useToastClear } from '@/app/hooks/useToastClear';
import { drawnKey } from '@/lib/accidentalShapes';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { ownKeyOf, setKeyAt, setShift } from '@/lib/songPage/setKeys';
import { semitoneLabel, transposeKey } from '@/lib/transpose';
import { planOf } from '@/lib/track/plan';

export { drawnKey };

/** "D, 2 semitones up from C": the key a setlist plays, said whole. */
export const useSetKeySpoken = () => {
  const t = useT();
  return (own: string, inSet: string | null | undefined) => {
    const n = setShift(inSet, own);
    const v = { key: drawnKey(n ? inSet! : own), n: Math.abs(n), own: drawnKey(own) };
    if (!n) return v.key;
    if (v.n === 1) return n > 0 ? t('{key}, 1 semitone up from {own}', v) : t('{key}, 1 semitone down from {own}', v);
    return n > 0 ? t('{key}, {n} semitones up from {own}', v) : t('{key}, {n} semitones down from {own}', v);
  };
};

/** The song's key; when it is played in another (a setlist's, mine): that one, larger and bold, and by how much right after it, smaller: "D +2", "B♭ −1", in one piece. Framed only where a tap changes it. The band's own ink: never the color of what is only mine. */
export const KeyTag: React.FC<{ own: string; inSet?: string | null; /** It can be tapped: a frame also around the song's own key, a lighter one. */ framed?: boolean; className?: string }> = ({ own, inSet, framed, className }) => {
  const spoken = useSetKeySpoken();
  const n = setShift(inSet, own);
  if (!n)
    return (
      <span className={cn('normal-case whitespace-nowrap', framed && 'inline-flex items-center justify-center rounded-full border border-current/30 px-2 min-w-9 min-h-6', className)}>
        <AccText text={drawnKey(own)} />
      </span>
    );
  return (
    <span data-moved={n} className={cn('inline-flex items-center shrink-0 normal-case whitespace-nowrap text-[1.2em] leading-none font-bold', framed && 'rounded-full border-[1.5px] border-current px-2 min-h-6', className)}>
      <span aria-hidden>
        <AccText text={drawnKey(inSet!)} />
        <span data-by className="inline-block ml-[0.45em] text-[0.75em] font-medium"> {semitoneLabel(n)}</span>
      </span>
      <span className="sr-only">{spoken(own, inSet)}</span>
    </span>
  );
};

/**
 * Facts with a dot between, on two lines when one isn't enough: each goes down whole, and no
 * line starts or ends with a dot (the dot of the first one on a line is under the clipped edge).
 */
export const DotLine: React.FC<{ facts: React.ReactNode[]; className?: string }> = ({ facts, className }) => (
  <span data-song-facts className={cn('block overflow-hidden', className)}>
    <span className="flex flex-wrap -ml-[3ch]">
      {facts.filter(Boolean).map((x, i) => (
        <span key={i} className="flex max-w-full">
          <span className="w-[3ch] shrink-0 text-center whitespace-pre">{i > 0 ? ' · ' : ''}</span>
          <span className="min-w-0 line-clamp-2">{x}</span>
        </span>
      ))}
    </span>
  </span>
);

/** A song's line in a list: "Hudson Line · E♭m · 100", the key as it is written also where the line is in capitals. */
export const SongLine: React.FC<{ artist?: string | null; songKey?: string | null; more?: React.ReactNode[] }> = ({ artist, songKey, more = [] }) => (
  <>
    {[artist || null, songKey ? <KeyTag key="key" own={songKey} /> : null, ...more].filter(Boolean).map((x, i) => (
      <React.Fragment key={i}>
        {i > 0 && ' · '}
        {x}
      </React.Fragment>
    ))}
  </>
);

export interface SetKeySong {
  title: string;
  key?: string | null;
  chord_chart?: unknown;
  audio_url?: string | null;
  other_audio_url?: string | null;
  backing_track?: boolean | null;
  youtube_url?: string | null;
  spotify_id?: string | null;
  chart_url?: string | null;
}

/** The key of a song in this setlist only: it moves at once; the song, and the other setlists, stay as they are. */
/**
 * An app older than 2.0 still shows the song's own key: whoever changes it is told, whatever the
 * others have. Remove it (with its sentence) a few months after 2.0 is out, around April 2027.
 */
const SAY_OLDER_APPS = true;

export const SetKeySheet: React.FC<{ song: SetKeySong | null; inSet: string | null; set: string; /** Somebody else plays in this band. */ others?: boolean; /** Said under the sentence of where it changes. */ note?: string; onChange: (key: string | null) => void; onClose: () => void }> = ({ song, inSet, set, others, note, onChange, onClose }) => {
  const t = useT();
  const online = useOnline();
  // The app's messages stay off the keys.
  const clear = useToastClear(true);
  // The song's name stays there while the sheet goes down.
  const last = React.useRef(song);
  if (song) last.current = song;
  const s = last.current;
  const own = s && ownKeyOf(s);
  const n = own ? setShift(inSet, own) : 0;
  /** What can't follow a new key: it sounds, or is printed, as it is. */
  const stays = s
    ? [
        ...((s.audio_url && (!s.backing_track || s.other_audio_url)) || s.youtube_url || s.spotify_id ? [t('The recording stays in {key}.', { key: drawnKey(own ?? '') })] : []),
        // With its key said on the Track page, it follows.
        ...(s.audio_url && (s.backing_track || s.other_audio_url) && !planOf(s)?.key ? [t('The backing track stays in {key}.', { key: drawnKey(own ?? '') })] : []),
        ...(s.chart_url ? [t('The pages stay in {key}.', { key: drawnKey(own ?? '') })] : []),
      ]
    : [];
  return (
    <BwSheet open={!!song} onClose={onClose} overline={s?.title} title={t('Key in this setlist')} tone="light" zIndex={110} footer={<div ref={clear} className="flex flex-col"><PillButton onClick={onClose}>{t('Done')}</PillButton></div>}>
      {s && (
        <div className="flex flex-col gap-4 pb-2" data-set-key-sheet>
          {own ? (
            <>
              <div className="flex items-center justify-between gap-3 min-h-16 px-4 py-3 rounded-[16px] bg-card text-card-foreground">
                <span className="bw-body-lg">{t('Key')}</span>
                <TransposeControl songKey={own} semitones={n} disabled={!online} onChange={(to) => onChange(setKeyAt(own, to))} />
              </div>
              {/* Said here, before the tap (C-15): the change can't wait for the signal. */}
              {!online && <p role="status" className="bw-body-md">{t('You’re offline. The key of a setlist is changed for the whole band: try again with a connection.')}</p>}
              <p className="bw-body-md">{t('For the whole band, only in {setlist}. The song stays in {key}.', { setlist: set, key: drawnKey(own) })}</p>
              {note && <p className="bw-body-md">{note}</p>}
              <p role="status" className="bw-body-sm text-muted-foreground empty:hidden">{n ? stays.join(' ') : ''}</p>
              {SAY_OLDER_APPS && others && n !== 0 && <p className="bw-body-sm text-muted-foreground">{t('Members need BandWith 2.0 or later to see this key.')}</p>}
              {n !== 0 && (
                <PillButton size="md" variant="outline" fullWidth={false} className="self-start normal-case" disabled={!online} onClick={() => onChange(null)}>
                  {t('Back to {key}', { key: drawnKey(own) })}
                </PillButton>
              )}
            </>
          ) : (
            <p className="bw-body-md">{t('This song has no key yet. Add it in Edit song.')}</p>
          )}
        </div>
      )}
    </BwSheet>
  );
};
