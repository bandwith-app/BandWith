import React from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { BwSheet, SearchField } from '@/app/components/bw/Screen';
import { FormError, PillButton, Selector } from '@/app/components/bw/Form';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { Check, Loader2 } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { SONG_TITLE, SongFactsRow } from '@/app/components/strong/SongRows';
import { useBand } from '@/lib/BandContext';
import { useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { getSetlists, getSongs, type Setlist, type Song } from '@/lib/services/songs';
import { bringSongs, type SongLink } from '@/lib/services/mySongs';
import { EmptyState, NoMatch } from '@/app/components/ui/EmptyState';
import { tickWords } from '@/lib/tickWords';

/** Songs, or a whole setlist, from a band I play in to My songs. */
export const BringSheet: React.FC<{ open: boolean; onClose: () => void; links: SongLink[]; onBrought: (r: { added: number; there: number; setlistId: string | null }) => void }> = ({ open, onClose, links, onBrought }) => {
  const t = useT();
  const { bands } = useBand();
  const [bandId, setBandId] = React.useState<string | null>(null);
  const [what, setWhat] = React.useState<'songs' | 'setlists'>('songs');
  const [query, setQuery] = React.useState('');
  const [lists, setLists] = React.useState<{ bandId: string; songs: Song[]; setlists: Setlist[] } | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [setlist, setSetlist] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const band = bandId ?? bands[0]?.id ?? null;
  React.useEffect(() => {
    if (!open) return;
    setPicked(new Set());
    setSetlist(null);
    setQuery('');
    setError(null);
  }, [open, band]);
  React.useEffect(() => {
    if (!open || !band) return;
    let alive = true;
    setFailed(false);
    void Promise.all([getSongs(band), getSetlists(band)]).then(([a, b]) => {
      if (!alive) return;
      if (!a.data || !b.data) setFailed(true);
      else setLists({ bandId: band, songs: a.data.filter((s) => s.status !== 'suggested'), setlists: b.data });
    });
    return () => {
      alive = false;
    };
  }, [open, band, tries]);
  const here = lists?.bandId === band ? lists : null;
  const have = React.useMemo(() => new Set(links.map((l) => l.source_song_id)), [links]);
  const q = query.trim().toLowerCase();
  const songs = (here?.songs ?? []).filter((s) => !q || s.title.toLowerCase().includes(q) || (s.artist ?? '').toLowerCase().includes(q));
  const setlists = (here?.setlists ?? []).filter((s) => !q || s.name.toLowerCase().includes(q));
  const none = (what === 'songs' ? songs : setlists).length === 0;
  const n = picked.size;
  const run = async () => {
    if (!band || busy) return;
    setBusy(true);
    setError(null);
    const { data, error: e } = await bringSongs(band, what === 'songs' ? { songIds: [...picked] } : { setlistId: setlist ?? undefined }, links);
    setBusy(false);
    if (e || !data) return setError(userMessage(e, t('Couldn’t bring them. Try again.')));
    onBrought({ added: data.added, there: data.there, setlistId: data.setlist_id });
  };
  const row = (id: string, on: boolean, title: string, detail: React.ReactNode, had: boolean, kind: 'checkbox' | 'radio', tap: () => void) => (
    <li key={id}>
      <button type="button" role={kind} aria-checked={on} disabled={had || busy} onClick={tap} className={cn('w-full min-h-14 px-3 py-2 rounded-2xl text-left flex items-center gap-3 active:bg-foreground/[0.08]', had && 'opacity-60')}>
        <span aria-hidden className={cn('w-6 h-6 shrink-0 border-2 flex items-center justify-center', kind === 'radio' ? 'rounded-full' : 'rounded-[8px]', on ? 'bg-foreground border-foreground text-background' : 'border-foreground/40')}>
          {on && <Check className="w-4 h-4" />}
        </span>
        <span className={cn('flex-1 min-w-0 flex flex-col gap-1.5', kind === 'checkbox' && tickWords(on || had))}>
          <span className={SONG_TITLE}>{title}</span>
          {typeof detail === 'string' ? <span className="bw-label-xs text-muted-foreground">{detail}</span> : detail}
        </span>
      </button>
    </li>
  );
  return (
    <BwSheet
      open={open}
      onClose={() => !busy && onClose()}
      overline={t('My songs')}
      title={t('Bring from a band')}
      tone="light"
      zIndex={160}
      portal
      footer={
        <BottomAction words={t('Bring')} about={what === 'setlists' ? (setlist ? null : t('Choose a setlist')) : n === 0 ? t('Choose the songs') : n === 1 ? t('1 song') : t('{count} songs', { count: n })} spoken={what === 'setlists' ? (setlist ? t('Bring the setlist') : undefined) : n === 0 ? undefined : n === 1 ? t('Bring 1 song') : t('Bring {count} songs', { count: n })} onClick={() => void run()} loading={busy} disabled={what === 'songs' ? n === 0 : !setlist} />
      }
    >
      <div className="flex flex-col gap-4" data-testid="bring-sheet">
        {/* On one row on a phone in landscape: the songs stay in sight. */}
        <div className="bw-bring-find flex flex-col gap-4">
          {bands.length > 1 && (
            <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4" role="group" aria-label={t('Your bands')}>
              {bands.map((b) => (
                <Selector key={b.id} size="md" selected={b.id === band} onClick={() => setBandId(b.id)}>{b.name}</Selector>
              ))}
            </div>
          )}
          <div className="bw-rep-kind flex gap-2">
            <Selector size="md" selected={what === 'songs'} onClick={() => setWhat('songs')} count={here?.songs.length}>{t('Songs')}</Selector>
            <Selector size="md" selected={what === 'setlists'} onClick={() => setWhat('setlists')} count={here?.setlists.length}>{t('Setlists')}</Selector>
          </div>
          <SearchField value={query} onChange={setQuery} label={what === 'songs' ? t('Search songs') : t('Search setlists')} placeholder={what === 'songs' ? t('Search songs, artists…') : t('Search setlists…')} />
        </div>
        {error && <FormError>{error}</FormError>}
        {failed ? (
          <LoadFailed message={t('Could not load your songs and setlists')} noSignal={t('No signal. You can bring songs when it’s back.')} onRetry={() => setTries((x) => x + 1)} />
        ) : !here ? (
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground mx-auto my-8" />
        ) : what === 'songs' ? (
          <ul className="flex flex-col gap-1 -mx-2" aria-label={t('Songs')}>
            {songs.map((s) =>
              row(s.id, picked.has(s.id), s.title, <SongFactsRow on artist={s.artist} songKey={s.key} state={have.has(s.id) ? t('You already have it') : null} />, have.has(s.id), 'checkbox', () =>
                setPicked((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(s.id)) next.add(s.id);
                  return next;
                }),
              ),
            )}
          </ul>
        ) : (
          <ul role="radiogroup" className="flex flex-col gap-1 -mx-2" aria-label={t('Setlists')}>
            {setlists.map((s) => row(s.id, setlist === s.id, s.name, (s.song_count ?? 0) === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: s.song_count ?? 0 }), false, 'radio', () => setSetlist(s.id)))}
          </ul>
        )}
        <NoMatch read={!!here && !failed} when={!!q && none} query={query} onClear={() => setQuery('')} />
        {here && !failed && !q && none && <EmptyState>{what === 'songs' ? t('No songs in library') : t('No setlists yet')}</EmptyState>}
        {what === 'setlists' && setlists.length > 0 && <p className="bw-body-sm text-muted-foreground">{t('Songs you already have stay as yours.')}</p>}
      </div>
    </BwSheet>
  );
};
