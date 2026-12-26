import React, { useEffect, useMemo, useState } from 'react';
import type { Quote } from '@/app/data/quotes';
import { Card } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { useT } from '@/lib/i18n';
import { acceptedDifferences, readAcceptedVersion, readAcceptedVersions } from '@/lib/services/acceptedVersion';
import { differenceText, factName, type QuoteDifference } from '@/lib/services/quoteVersion';
import { dbQuoteToAppQuote, getQuote } from '@/lib/services/quotes';

/**
 * 2.0: the client accepted a version behind the quote. Said on the quote (QuoteClientLink), on its
 * gig and in the Inbox: which lines are not the same, and the one place to settle it, the quote.
 */
const isAccepted = (q: Partial<Quote> | null | undefined) => String(q?.status || '').toUpperCase() === 'ACCEPTED' && !!q?.id;

/** On the gig's page, admins only. Nothing when the quote says what was accepted, or when it can't be read. */
export const AcceptedEarlierCard: React.FC<{ quote: Partial<Quote> | null; onOpenQuote?: () => void }> = ({ quote, onOpenQuote }) => {
  const t = useT();
  const [lines, setLines] = useState<QuoteDifference[]>([]);
  useEffect(() => {
    let current = true;
    setLines([]);
    if (!quote || !isAccepted(quote)) return;
    void readAcceptedVersion(String(quote.id))
      .then((version) => acceptedDifferences(quote, version))
      .then((d) => current && setLines(d))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [quote]);
  if (!lines.length) return null;
  return (
    <Card role="status" className="gap-3" data-testid="ed-accepted-earlier">
      <h2 className={ROW_TITLE}>{t('The client accepted an earlier version')}</h2>
      <div className="flex flex-col gap-1.5">
        {lines.map((d) => (
          <p key={d.fact} className="bw-body-md [overflow-wrap:anywhere]">{differenceText(d, t, true)}</p>
        ))}
      </div>
      {onOpenQuote && (
        <PillButton size="md" variant="outline" fullWidth={false} className="self-start" onClick={onOpenQuote}>
          {t('Open the quote')}
        </PillButton>
      )}
    </Card>
  );
};

/** For the Inbox: by quote id, the line under "… accepted the quote" when it was an earlier version. */
export function useAcceptedEarlier(quoteIds: readonly string[]): Record<string, string> {
  const t = useT();
  const [found, setFound] = useState<Record<string, QuoteDifference[]>>({});
  const key = [...new Set(quoteIds)].slice(0, 10).join(',');
  useEffect(() => {
    let current = true;
    void (async () => {
      const versions = key ? await readAcceptedVersions(key.split(',')) : {};
      await Promise.all(Object.entries(versions).map(async ([id, version]) => {
        const { data } = await getQuote(id);
        if (!data) return;
        const quote = dbQuoteToAppQuote(data);
        const lines = isAccepted(quote) ? await acceptedDifferences(quote, version) : [];
        if (current) setFound((was) => ({ ...was, [id]: lines }));
      }));
    })().catch(() => undefined);
    return () => {
      current = false;
    };
  }, [key]);
  return useMemo(
    () =>
      Object.fromEntries(
        Object.entries(found)
          .filter(([, lines]) => lines.length > 0)
          .map(([id, lines]) => [id, t('They accepted an earlier version. Not the same now: {parts}.', { parts: lines.map((d) => factName(d.fact, t)).join(', ') })]),
      ),
    [found, t],
  );
}
