import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { quoteTaxCountry, quoteTaxNeutralText, quoteTaxText } from '@/lib/quoteTax';
import { onDeviceAccountChange } from '@/lib/deviceAccount';
import { cachedBandCountry, getBandPricing } from '@/lib/services/pricing';

// One question per band while the app is open: the quote page, the event's line items
// and a list of quotes share it (members and bands with no country answer null).
const askedCountry = new Map<string, Promise<string | null>>();
// Another account asks for itself (a member gets no country, an admin does).
onDeviceAccountChange(() => askedCountry.clear());
function bandCountry(bandId: string): Promise<string | null> {
  let asked = askedCountry.get(bandId);
  if (!asked) {
    asked = getBandPricing(bandId)
      // The defaults carry no country: one here is the band's own.
      .then((settings) => (typeof settings?.country === 'string' && settings.country ? settings.country : null))
      .catch(() => {
        askedCountry.delete(bandId);
        return null;
      });
    askedCountry.set(bandId, asked);
  }
  return asked;
}

/** Tests: forget the answers. (A band's own new country reaches the cache via saveBandPricing.) */
export function forgetAskedBandCountries(): void {
  askedCountry.clear();
}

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
    void bandCountry(bandId).then((country) => {
      if (live && country) setLoaded({ bandId, country });
    });
    return () => {
      live = false;
    };
  }, [ask, bandId]);

  if (!q) return '';
  return known ? quoteTaxText(t, q, known) : quoteTaxNeutralText(t, q);
}
