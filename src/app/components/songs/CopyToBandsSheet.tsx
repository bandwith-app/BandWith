import React from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import type { SheetAction } from '@/app/components/bw/Sheets';
import { AlertCircle, Check, Copy, Loader2, RefreshCw } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useOptionalBand } from '@/lib/BandContext';
import { useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { showAppToast } from '@/lib/appToast';
import { bandsWithSong, copySongToBands, type CopyIds, type CopySource } from '@/lib/services/copySong';
import { tickWords } from '@/lib/tickWords';

/**
 * Song options › "Copy to my bands" (Dec 20 feedback, case 55): the other
 * bands I'm an admin of, ticked to copy the song into; one that already has
 * it can't be picked. Everything the band shares is copied, never My notes.
 * A band that failed stays ticked, named in the error, with Try again.
 */
export const CopyToBandsSheet: React.FC<{ open: boolean; song: CopySource; onClose: () => void }> = ({ open, song, onClose }) => {
  const t = useT();
  const bands = useOptionalBand()?.bands;
  const targets = React.useMemo(() => (bands || []).filter((b) => b.user_role === 'admin' && b.id !== song.band_id), [bands, song.band_id]);
  const [has, setHas] = React.useState<Set<string> | null>(null);
  const [checked, setChecked] = React.useState<Set<string>>(new Set());
  const [copied, setCopied] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [checkFailed, setCheckFailed] = React.useState(false);
  const [checkTry, setCheckTry] = React.useState(0);
  /** The copies' ids, one per band: Try again asks for the same copy, never a second one. */
  const copyIds = React.useRef<CopyIds>(new Map());

  const ids = targets.map((b) => b.id).join(',');
  React.useEffect(() => {
    if (!open) return;
    setHas(null);
    setCheckFailed(false);
    let alive = true;
    // Which bands already have it. Until that's known (or when the read failed)
    // no band can be picked: a failed read is never "none has it".
    bandsWithSong(ids ? ids.split(',') : [], song.title, song.artist).then(
      (s) => alive && setHas(s),
      () => alive && setCheckFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [open, ids, song.title, song.artist, checkTry]);
  React.useEffect(() => {
    if (!open) return;
    setChecked(new Set());
    setCopied(new Set());
    setError(null);
    copyIds.current = new Map();
  }, [open]);

  const toggle = (id: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const n = checked.size;

  const run = async (list: string[]) => {
    if (busy || !list.length) return;
    setBusy(true);
    setError(null);
    const res = await copySongToBands(song, list, copyIds.current);
    setBusy(false);
    setCopied((prev) => new Set([...prev, ...res.copied]));
    setChecked(new Set(res.failed));
    if (res.failed.length) {
      const names = targets.filter((b) => res.failed.includes(b.id)).map((b) => b.name);
      setError(userMessage(res.error, t('Couldn’t copy the song to {bands}.', { bands: names.join(', ') })));
      return;
    }
    const total = copied.size + res.copied.length;
    showAppToast(total === 1 ? t('Copied to 1 band.') : t('Copied to {count} bands.', { count: total }), 'success');
    onClose();
  };

  return (
    <BwSheet
      open={open}
      onClose={() => !busy && onClose()}
      overline={song.title}
      title={t('Copy to my bands')}
      tone="light"
      zIndex={160}
      portal
      footer={
        <BottomAction tells words={t('Copy')} about={n === 0 ? t('Choose the bands') : n === 1 ? t('To 1 band') : t('To {count} bands', { count: n })} spoken={n === 0 ? undefined : n === 1 ? t('Copy to 1 band') : t('Copy to {count} bands', { count: n })} icon={<Copy className="w-4 h-4" />} onClick={() => void run([...checked])} disabled={n === 0 || has == null} loading={busy} />
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-md text-muted-foreground">
          {t('The bands where you’re an admin. Lyrics, chords, structure, files and the band’s notes are copied. My notes stay with you, on this song.')}
        </p>
        <ul className="flex flex-col gap-1 -mx-2" aria-label={t('Your bands')}>
          {targets.map((b) => {
            const already = !!has?.has(b.id) && !copied.has(b.id);
            const done = copied.has(b.id);
            const on = checked.has(b.id);
            return (
              <li key={b.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  disabled={already || done || busy || has == null}
                  onClick={() => toggle(b.id)}
                  className={cn(
                    'w-full min-h-14 px-3 py-2 rounded-2xl text-left flex items-center gap-3 hover:bg-foreground/[0.04] active:bg-foreground/[0.08]',
                    (already || done) && 'opacity-60',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'w-6 h-6 shrink-0 rounded-[8px] border-2 flex items-center justify-center',
                      on || done ? 'bg-foreground border-foreground text-background' : 'border-foreground/40',
                    )}
                  >
                    {(on || done) && <Check className="w-4 h-4" />}
                  </span>
                  <span className={cn('flex-1 min-w-0 flex flex-col', tickWords(on || already || done))}>
                    <span className={LIST_TITLE}>{b.name}</span>{' '}
                    <span className="bw-body-sm text-muted-foreground">
                      {done ? t('Copied') : already ? t('Already has this song') : t('Admin')}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {checkFailed && (
          <div role="alert" className="flex flex-col gap-3 p-4 rounded-[20px] border-2 border-destructive">
            <p className="flex gap-3 items-start text-[14px] leading-[1.4] font-medium text-destructive">
              <AlertCircle className="w-5 h-5 shrink-0 mt-px" aria-hidden />
              <span className="min-w-0">{t('Couldn’t check which bands already have this song.')}</span>
            </p>
            <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" icon={<RefreshCw className="w-4 h-4" />} onClick={() => setCheckTry((n) => n + 1)}>
              {t('Try again')}
            </PillButton>
          </div>
        )}
        {has == null && !checkFailed && (
          <p role="status" className="flex items-center gap-2 bw-body-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
            {t('Checking which bands have it…')}
          </p>
        )}
        {error && (
          <div role="alert" className="flex flex-col gap-3 p-4 rounded-[20px] border-2 border-destructive">
            <p className="flex gap-3 items-start text-[14px] leading-[1.4] font-medium text-destructive">
              <AlertCircle className="w-5 h-5 shrink-0 mt-px" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
            </p>
            <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" icon={<RefreshCw className="w-4 h-4" />} onClick={() => void run([...checked])} loading={busy}>
              {t('Try again')}
            </PillButton>
          </div>
        )}
      </div>
    </BwSheet>
  );
};

/**
 * The option for Song options, and its sheet: an admin of this band with
 * another band to copy to (one band only: no option).
 */
export function useCopyToBands(song: CopySource | null | undefined, isAdmin: boolean): { actions: SheetAction[]; sheet: React.ReactNode } {
  const t = useT();
  const bands = useOptionalBand()?.bands;
  const [open, setOpen] = React.useState(false);
  const others = !!song && isAdmin && (bands || []).some((b) => b.user_role === 'admin' && b.id !== song.band_id);
  if (!song || !others) return { actions: [], sheet: null };
  return {
    actions: [{ key: 'copy-to-bands', label: t('Copy to my bands'), icon: <Copy />, more: true, onSelect: () => setOpen(true) }],
    sheet: <CopyToBandsSheet open={open} song={song} onClose={() => setOpen(false)} />,
  };
}
