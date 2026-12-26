import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useOptionalBand } from '@/lib/BandContext';
import { personName } from '@/lib/personName';
import { lineupNames } from '@/lib/services/lineupNames';
import { useT } from '@/lib/i18n';
import { listCovers } from '@/lib/services/deputies';
import type { Cover } from '@/lib/covers';
import { lineupSoFar, lineupStatus, type LineupRow, type LineupRosterEntry, type LineupSummary } from '@/lib/lineupSoFar';

/**
 * Who is on a gig and whether they answered (see lineupSoFar). Reads only
 * event_members' user_id / status / role and the band roster: no fee ever
 * leaves the server for this. Null while loading or when it can't be read.
 */
export function useLineupSoFar(
  eventId: string | null | undefined,
  bandId: string | null | undefined,
  viewerId: string | null | undefined,
  /** Bumped after an answer: read again, the lineup on screen staying until it is (review of #734, H2). */
  version = 0,
): LineupSummary | null {
  const t = useT();
  const bandCtx = useOptionalBand();
  const bands = bandCtx?.bands;
  const selectedBand = bandCtx?.selectedBand ?? null;
  const [rows, setRows] = useState<LineupRow[] | null>(null);
  const [extraNames, setExtraNames] = useState<Map<string, string>>(new Map());
  const [covers, setCovers] = useState<Cover[]>([]);

  const band = useMemo(
    () => (bandId ? bands?.find((b) => b.id === bandId) : null) ?? (selectedBand?.id === bandId ? selectedBand : null),
    [bands, selectedBand, bandId],
  );
  const roster = useMemo(() => {
    const map = new Map<string, LineupRosterEntry>();
    for (const m of band?.members || []) {
      if (!m.user_id) continue;
      map.set(m.user_id, { name: personName(m.profile, ''), instrument: m.instrument || null });
    }
    return map;
  }, [band]);

  useEffect(() => {
    setRows(null);
    setExtraNames(new Map());
    setCovers([]);
  }, [eventId]);
  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.from('event_members').select('user_id, status, role').eq('event_id', eventId);
      if (cancelled || error) return;
      const read = (data || []) as LineupRow[];
      setRows(read);
      // Someone can't: a sub may play for them.
      if (!read.some((r) => lineupStatus(r.status) === 'out')) return;
      const subs = await listCovers(eventId).catch(() => null);
      if (!cancelled && subs) setCovers(subs);
    })();
    return () => {
      cancelled = true;
    };
  }, [eventId, version]);

  // People no longer on the roster: look up their name once.
  const missingKey = (rows || [])
    .map((r) => r.user_id)
    .filter((id) => id && !roster.get(id)?.name)
    .sort()
    .join(',');
  useEffect(() => {
    if (!missingKey) return;
    let cancelled = false;
    (async () => {
      // Names only (231: their profile is closed to the band once they left).
      const map = await lineupNames(missingKey.split(','));
      if (cancelled) return;
      setExtraNames(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [missingKey]);

  return useMemo(
    () => (rows ? lineupSoFar({ rows, roster, extraNames, viewerId, unknownName: t('Unknown musician'), covers }) : null),
    [rows, roster, extraNames, viewerId, covers, t],
  );
}
