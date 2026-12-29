import type { CurrencyCode } from '@/lib/currency';
import { formDraftKey, readFormDraft } from '@/lib/formDraft';

/** What is typed on "Your band", kept on the device until the band is made: a phone that closes the app doesn't start it over. */
export interface YourBandTyped {
  band: string;
  plays: string[];
  name: string;
  currency?: CurrencyCode;
}

export const yourBandKey = (userId: string | null | undefined) => formDraftKey('your-band', userId);

export const yourBandTyped = (userId: string | null | undefined): YourBandTyped | null => readFormDraft<YourBandTyped>(yourBandKey(userId))?.value ?? null;
