import { useEffect, useState } from 'react';
import { alsoOn } from '@/app/components/event/AlsoThatDay';
import { useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

/**
 * What the band is already booked for on a quote's day ("Hudson Valley Wedding · 8:30 PM"), its own gig aside: read
 * from the band's dates as the server does for the leader's notice (352, bw_also_that_day). Undefined: nothing, or
 * not read (offline): a warning only.
 */
export function useAlsoThatDay(bandId?: string | null, date?: string | null, ownEventId?: string | null): string | undefined {
  const t = useT();
  const day = date ? String(date).slice(0, 10) : '';
  const [read, setRead] = useState<{ key: string; rows: { id: string; title: string; date: string; time: string | null; status: string }[] } | null>(null);
  const key = bandId && day ? `${bandId}|${day}` : '';
  useEffect(() => {
    if (!key) return;
    let on = true;
    void (async () => {
      try {
        const { data } = await supabase.from('events').select('id, title, event_date, start_time, status, event_type').eq('band_id', bandId!).eq('event_date', day).order('start_time');
        const rows = ((data ?? []) as { id: string; title: string | null; start_time: string | null; status: string | null; event_type: string | null }[])
          .filter((e) => e.event_type !== 'rehearsal' && ['confirmed', 'completed'].includes(String(e.status || '').toLowerCase()))
          .map((e) => ({ id: e.id, title: e.title || '', date: day, time: e.start_time ?? undefined, status: String(e.status) }));
        if (on) setRead({ key, rows });
      } catch {
        /* the line isn't shown */
      }
    })();
    return () => {
      on = false;
    };
  }, [key, bandId, day]);
  return read && read.key === key ? alsoOn(read.rows, { eventId: ownEventId, date: day }, t('Event')) : undefined;
}
