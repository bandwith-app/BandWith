import React, { useMemo, useState } from 'react';
import { uuidToNumericId } from '@/lib/numericId';
import { motion } from 'motion/react';
import { AlertCircle, Loader2, MapPin } from '@/app/components/icons';
import { Card, SearchField, Tag, type TagStyle } from '@/app/components/bw/Screen';
import { Selector } from '@/app/components/bw/Form';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { EventMark, eventKindOf } from '@/app/components/bw';
import { ExpandedCardWrapper, ExpandedTopBar } from './ExpandedCardWrapper';
import { EVENT_FILTERS } from '@/app/data/events';
import type { Event } from '@/lib/services/events';
import { parseLocalDate } from '@/lib/dates';
import { getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { MapsLink } from '@/app/components/ui/MapsLink';
import { useT, intlLocale } from '@/lib/i18n';
import { clockLabel } from '@/lib/clock';

interface PendingExpandedProps {
  bandId: string;
  onClose: () => void;
  eventFilter: string;
  setEventFilter: (filter: string) => void;
  events?: Event[];
  loading?: boolean;
  /** The events could not be read and there is no kept copy. */
  loadFailed?: boolean;
  onRetry?: () => void;
}

export const PendingExpanded: React.FC<PendingExpandedProps> = ({
  onClose,
  eventFilter,
  setEventFilter,
  events: realEvents,
  loading,
  loadFailed,
  onRetry
}) => {
  const t = useT();
  useCurrency(); // re-render money labels when the band currency changes
  // Convert real events to display format and group by date
  const eventsByDate = useMemo(() => {
    if (!realEvents || realEvents.length === 0) {
      return []; // No mock data - show empty state
    }

    // Group events by date
    const groups: { [key: string]: any[] } = {};
    
    realEvents.forEach(event => {
      const dateKey = event.date || event.event_date;
      if (!groups[dateKey]) groups[dateKey] = [];
      
      groups[dateKey].push({
        id: uuidToNumericId(event.id),
        title: event.title,
        status: (event.status || 'draft').toUpperCase(),
        price: event.fee ? Number(event.fee).toLocaleString(intlLocale()) : '0',
        time: clockLabel(event.time || event.start_time),
        location: event.venue || event.venue_name || 'TBD',
        // Full address for Maps / "Copy address" (the name alone isn't enough).
        mapQuery: [event.venue || event.venue_name, (event as any).venue_address || (event as any).venue_city]
          .filter(Boolean)
          .join(', '),
        rawStatus: event.status || '',
        eventType: (event as any).event_type || '',
        contractSigned: event.contract_signed || false
      });
    });

    return Object.entries(groups)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, events]) => ({
        date: parseLocalDate(date).toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric', year: 'numeric' }),
        label: getDateLabel(date),
        events
      }));
  }, [realEvents, t]);

  function getDateLabel(dateStr: string): string {
    const date = parseLocalDate(dateStr);
    const today = new Date();
    const diffDays = Math.ceil((date.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) return t('Today');
    if (diffDays === 1) return t('Tomorrow');
    if (diffDays <= 7) return t('This Week');
    if (diffDays <= 14) return t('Next Week');
    return t('Upcoming');
  }
  const [query, setQuery] = useState('');
  const unread = !!loadFailed && !realEvents?.length;
  const q = query.trim().toLowerCase();
  const visibleGroups = q
    ? eventsByDate
        .map((g) => ({ ...g, events: g.events.filter((e: any) => `${e.title} ${e.location}`.toLowerCase().includes(q)) }))
        .filter((g) => g.events.length > 0)
    : eventsByDate;

  const tagFor = (status: string): TagStyle => {
    if (status === 'CONFIRMED' || status === 'COMPLETED') return 'gig';
    if (status === 'REHEARSAL') return 'rehearsal';
    if (status === 'CANCELLED') return 'outline';
    return 'quote';
  };

  // Display labels only: the filter ids and statuses stay as they are for the logic.
  const filterLabel = (filter: string) =>
    filter === 'All' ? t('All') : filter === 'Confirmed' ? t('Confirmed') : filter === 'Rehearsal' ? t('Rehearsal') : filter;
  const statusLabel = (status: string) =>
    ({
      CONFIRMED: t('CONFIRMED'),
      PENDING: t('PENDING'),
      DRAFT: t('DRAFT'),
      TENTATIVE: t('TENTATIVE'),
      COMPLETED: t('COMPLETED'),
      CANCELLED: t('CANCELLED'),
      REHEARSAL: t('REHEARSAL'),
    } as Record<string, string>)[status] ?? status;

  return (
    <ExpandedCardWrapper
      backgroundColor="var(--bg)"
      onClose={onClose}
      origin={{ top: '12%', left: '61%', right: '3%', bottom: '62%' }}
    >
      <ExpandedTopBar
        title={t('Pending events')}
        onBack={onClose}
        meta={<span className="bw-label-sm text-muted-foreground">{unread ? '—' : realEvents?.length || 0}</span>}
      />

      <div
        className="flex-1 flex flex-col gap-4 px-4 pt-2 max-w-[700px] w-full mx-auto bg-background text-foreground"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 40px)' }}
      >
        <SearchField value={query} onChange={setQuery} label={t('Search events')} placeholder={t('Search title or venue…')} />

        {/* Filter tabs (Figma Selector MD) */}
        <div className="flex items-center gap-2 shrink-0 overflow-x-auto -mx-4 px-4 [scrollbar-width:none]">
          {EVENT_FILTERS.map((filter) => (
            <Selector key={filter} size="md" selected={eventFilter === filter} onClick={() => setEventFilter(filter)}>
              {filterLabel(filter)}
            </Selector>
          ))}
        </div>

        {unread ? (
          <LoadFailed message={t('Couldn’t load your dates')} onRetry={onRetry} retrying={loading} />
        ) : loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : visibleGroups.length === 0 ? (
          <Card className="items-center text-center py-10">
            <h2 className="bw-h3">{q ? t('No matching events') : t('No pending events')}</h2>
            {q && <p className="bw-body-sm text-muted-foreground">{t('Try another title or venue.')}</p>}
          </Card>
        ) : (
          visibleGroups.map((group, groupIndex) => (
            <motion.section
              key={group.date}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 + groupIndex * 0.08 }}
              className="flex flex-col gap-4 pt-4"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="bw-label-md text-foreground">{group.date}</h2>
                <span className="bw-label-sm text-muted-foreground">{group.label}</span>
              </div>
              {group.events.map((event: any) => {
                const kind = eventKindOf({ event_type: event.eventType, status: event.rawStatus });
                return (
                  <Card key={event.id} className="gap-4">
                    <div className="flex items-start gap-3">
                      <span className="flex-1 min-w-0 flex flex-col gap-2">
                        <span className="flex items-center gap-1.5 flex-wrap">
                          <EventMark kind={kind} size={20} />
                          <Tag variant={tagFor(event.status)}>{statusLabel(event.status)}</Tag>
                          {!event.contractSigned && (
                            <Tag variant="outline" icon={<AlertCircle />} className="text-destructive border-destructive">
                              {t('No contract')}
                            </Tag>
                          )}
                        </span>
                        <h3 className="bw-h3 [overflow-wrap:anywhere]">{event.title}</h3>
                      </span>
                      <span className="bw-num shrink-0 whitespace-nowrap">{sym()}{event.price}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <MapsLink pin query={event.mapQuery || event.location} className="bw-label-md">
                        {event.location === 'TBD' ? t('TBD') : event.location}
                      </MapsLink>
                      <span className="bw-label-md shrink-0">{event.time || t('Time TBD')}</span>
                    </div>
                  </Card>
                );
              })}
            </motion.section>
          ))
        )}
      </div>
    </ExpandedCardWrapper>
  );
};
