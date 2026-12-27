import React, { useEffect, useMemo, useState } from 'react';
import { BwSheet, ListRow } from '@/app/components/bw/Screen';
import { PillField } from '@/app/components/bw/Form';
import { Folder, Search } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import type { Setlist } from '@/lib/services/songs';
import { EmptyState, NoMatch } from '@/app/components/ui/EmptyState';

/**
 * "Start from a saved setlist" (12-11, simpler sets): the band's setlists to
 * copy into a gig. The ones made in the Repertoire come first; the copies
 * other gigs keep come after, under "From other gigs", so a long gig history
 * doesn't bury them. A search shows up once the list is long.
 */
export function splitSavedSetlists(setlists: Setlist[], gigSetlistIds: Set<string>, excludeId?: string | null) {
  const usable = setlists.filter((s) => s.id !== excludeId);
  return {
    saved: usable.filter((s) => !gigSetlistIds.has(s.id)),
    fromGigs: usable.filter((s) => gigSetlistIds.has(s.id)),
  };
}

const SEARCH_FROM = 7;

export const SavedSetlistSheet: React.FC<{
  open: boolean;
  setlists: Setlist[];
  bandId?: string | null;
  /** The gig's own setlist: not offered. */
  excludeId?: string | null;
  /** The gig already has songs: loading one replaces them. */
  replacing?: boolean;
  /** A song to add to the one picked (its title), instead of songs to copy. */
  adding?: string;
  onPick: (setlist: Setlist) => void;
  onClose: () => void;
  zIndex?: number;
}> = ({ open, setlists, bandId, excludeId, replacing, adding, onPick, onClose, zIndex = 120 }) => {
  const t = useT();
  const [gigIds, setGigIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open || !bandId) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.from('events').select('setlist_id').eq('band_id', bandId).not('setlist_id', 'is', null);
        if (cancelled || !Array.isArray(data)) return;
        setGigIds(new Set(data.map((r: { setlist_id?: string | null }) => r.setlist_id).filter((id): id is string => !!id)));
      } catch {
        // Without the gigs, every setlist is listed as saved.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, bandId]);
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const { saved, fromGigs } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? setlists.filter((s) => s.name.toLowerCase().includes(q)) : setlists;
    return splitSavedSetlists(list, gigIds, excludeId);
  }, [setlists, gigIds, excludeId, query]);
  const count = setlists.filter((s) => s.id !== excludeId).length;
  const row = (s: Setlist) => (
    <ListRow
      key={s.id}
      icon={<Folder />}
      title={s.name}
      subtitle={s.song_count != null ? (s.song_count === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: s.song_count })) : undefined}
      onClick={() => onPick(s)}
    />
  );

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      overline={adding ? adding : replacing ? t('Replaces the songs of this gig') : t('Setlist')}
      title={adding ? t('Add to a setlist') : replacing ? t('Replace with a saved setlist') : t('Start from a saved setlist')}
      zIndex={zIndex}
      portal
      picker
    >
      <div className="flex flex-col gap-3">
        {count >= SEARCH_FROM && (
          <PillField
            label={t('Search setlists')}
            hideLabel
            icon={<Search className="w-5 h-5" />}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search setlists…')}
          />
        )}
        {saved.length > 0 && (
          <div className="flex flex-col gap-2">
            {fromGigs.length > 0 && <h3 className="bw-label-sm text-sheet-foreground/70">{t('Saved setlists')}</h3>}
            {saved.map(row)}
          </div>
        )}
        {fromGigs.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="bw-label-sm text-sheet-foreground/70">{adding ? t('Gig setlists') : t('From other gigs')}</h3>
            {fromGigs.map(row)}
          </div>
        )}
        <NoMatch read when={saved.length === 0 && fromGigs.length === 0} query={query} onClear={() => setQuery('')} sheet />
        {count === 0 && <EmptyState sheet>{t('No setlists yet')}</EmptyState>}
      </div>
    </BwSheet>
  );
};
