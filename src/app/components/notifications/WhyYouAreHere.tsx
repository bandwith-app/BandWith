import { LinkedText } from '@/app/components/ui/LinkedText';
import React from 'react';
import { Bell } from '@/app/components/icons';
import { useOpenedNotice } from '@/lib/openedNotice';

/** One line on a gig's or rehearsal's page: the notice that opened it. */
export const WhyYouAreHere: React.FC<{ eventId?: string | null }> = ({ eventId }) => {
  const notice = useOpenedNotice(eventId);
  if (!notice) return null;
  return (
    <section data-testid="why-here" className="rounded-[16px] bg-card p-4 flex items-start gap-3">
      <Bell className="w-5 h-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex flex-col gap-1">
        <p className="bw-label-md text-foreground [overflow-wrap:anywhere]">{notice.title}</p>
        {notice.body && <p className="bw-body-sm text-muted-foreground whitespace-pre-line [overflow-wrap:anywhere]"><LinkedText text={notice.body} /></p>}
      </div>
    </section>
  );
};
