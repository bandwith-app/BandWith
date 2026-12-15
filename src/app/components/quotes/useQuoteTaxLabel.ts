import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { quoteTaxCountry, quoteTaxNeutralText, quoteTaxText } from '@/lib/quoteTax';
import { cachedBandCountry, getBandPricing } from '@/lib/services/pricing';

type TaxQuote = { vatExempt?: boolean | null; reverseCharge?: boolean | null; vatRate?: number | null; currency?: string | null };

/**
 * The tax row's label on the app's quote screens (the quote's page, the event's
 * line items). The band's country decides the word (Sales tax in the US, VAT
 * elsewhere, quoteTax.ts); until it is known (no cached pricing, a quote not in
 * dollars) the row reads "Tax", never a guessed "VAT" (Codex, 12-14). A dollar
 * quote reads as a US one meanwhile (quoteTaxCountry). The band's
 * pricing is asked for once, and the word follows when its country comes back.
 * Members get no pricing row (077): theirs stays neutral.
 */
export function useQuoteTaxLabel(q: TaxQuote | null, bandId: string | null | undefined): string {
  const t = useT();
  const cached = cachedBandCountry(bandId);
  const [loaded, setLoaded] = useState<{ bandId: string; country: string } | null>(null);
  const loadedCountry = loaded && loaded.bandId === bandId ? loaded.country : null;
  const known = quoteTaxCountry(cached ?? loadedCountry, q?.currency);
  // Asked even for a dollar quote (read as a US one meanwhile): a band in Italy can bill in dollars.
  const ask = !!q && !!bandId && !cached && !loadedCountry;

  useEffect(() => {
    if (!ask || !bandId) return;
    let live = true;
    getBandPricing(bandId)
      .then((settings) => {
        // The defaults carry no country: one here is the band's own.
        if (live && settings?.country) setLoaded({ bandId, country: settings.country });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [ask, bandId]);

  if (!q) return '';
  return known ? quoteTaxText(t, q, known) : quoteTaxNeutralText(t, q);
}
