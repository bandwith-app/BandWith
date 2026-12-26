import React, { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { shortDay } from '@/lib/pollDay';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { listPollSubAnswers, type PollSubAnswer } from '@/lib/services/rehearsalSubs';

/**
 * A poll for a gig's rehearsal (285): what its booked subs answered, for the
 * band. Nothing for a poll without a gig. A failed read is said, never "no
 * answer yet".
 */
export const PollSubAnswers: React.FC<{
  pollId: string;
  options: { id: string; proposed_date: string }[];
  className?: string;
}> = ({ pollId, options, className }) => {
  const t = useT();
  const [answers, setAnswers] = useState<PollSubAnswer[]>([]);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    listPollSubAnswers(pollId)
      .then(({ data, error }) => {
        if (!live) return;
        setFailed(!!error);
        setAnswers(error ? [] : data);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [pollId, tick]);
  if (failed) {
    return (
      <p className={className}>
        <span className="bw-body-sm">{t('Couldn’t load the subs’ answers.')}</span>{' '}
        <button type="button" className="bw-label-sm underline" onClick={() => setTick((n) => n + 1)}>
          {t('Try again')}
        </button>
      </p>
    );
  }
  if (answers.length === 0) return null;
  const said = (a: PollSubAnswer) => {
    if (!a.answered) return t('No answer yet');
    const days = options.filter((o) => a.option_ids.includes(o.id)).map((o) => shortDay(o.proposed_date));
    return days.length > 0 ? days.join(', ') : t('None of these dates');
  };
  return (
    <section aria-label={t('Subs')} className={className}>
      <span className="bw-label-sm">{t('Subs')}</span>
      <ul className="flex flex-col gap-1.5 mt-1.5">
        {answers.map((a) => (
          <li key={`${a.name}-${a.role ?? ''}`} className="flex items-center gap-2 flex-wrap">
            <span className={PERSON_NAME}>{a.name}</span>
            <span className="bw-body-sm">{said(a)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
};
