/**
 * One way to open WhatsApp on a person's number. wa.me wants the country's code in front: "(201) 555-0123"
 * as typed opens a number of another country. SMS and calls keep the number as typed.
 *
 * Typed with + or 00, the number is kept. Otherwise the country's code is added only when it is sure: the
 * band's own country, else the phone's region if the clock agrees with it, and only for a number that is a
 * whole one there. Not sure: WhatsApp opens with the message and no number, and the person picks who.
 *
 * A gig's country is not read: the table fills it with "IT" on its own (recentVenues).
 */
import { activeBand, deviceRegion, deviceZone } from '@/lib/currency';
import { cachedBandCountry } from '@/lib/services/pricing';

interface Dialing {
  code: string;
  /** A whole number as it is dialed inside the country, digits only. */
  whole: RegExp;
  /** The 0 dialed only inside the country. */
  dropsZero?: true;
}
const NANP: Dialing = { code: '1', whole: /^[2-9]\d{2}[2-9]\d{6}$/ };
const DIALING: Record<string, Dialing> = {
  US: NANP,
  CA: NANP,
  // Italy keeps the 0 of its landlines.
  IT: { code: '39', whole: /^(?:3\d{8,9}|0\d{5,10})$/ },
  ES: { code: '34', whole: /^[6-9]\d{8}$/ },
  PT: { code: '351', whole: /^[29]\d{8}$/ },
  GR: { code: '30', whole: /^[26]\d{9}$/ },
  FR: { code: '33', whole: /^0[1-9]\d{8}$/, dropsZero: true },
  DE: { code: '49', whole: /^0[1-9]\d{5,11}$/, dropsZero: true },
  AT: { code: '43', whole: /^0[1-9]\d{5,12}$/, dropsZero: true },
  GB: { code: '44', whole: /^0[1-9]\d{8,9}$/, dropsZero: true },
  IE: { code: '353', whole: /^0[1-9]\d{6,8}$/, dropsZero: true },
  NL: { code: '31', whole: /^0[1-9]\d{8}$/, dropsZero: true },
  BE: { code: '32', whole: /^0[1-9]\d{7,8}$/, dropsZero: true },
  CH: { code: '41', whole: /^0[1-9]\d{8}$/, dropsZero: true },
  // Area code and number, with or without the 0 of a long-distance call.
  BR: { code: '55', whole: /^0?[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/, dropsZero: true },
};

/** The digits for wa.me; null when the country isn't sure. */
export function whatsappNumber(typed: string | null | undefined, country: string | null | undefined): string | null {
  // "ext. 12" is not part of the number.
  const phone = String(typed ?? '').replace(/(?:ext|x|#).*$/i, '').trim();
  const international = /^[^\d+]*(?:\+|00)/.test(phone);
  if (international) {
    // "+44 (0)20…": that 0 is for calls inside the country. Italy's is part of the number.
    const kept = /^[^\d+]*(?:\+|00)\s*39/.test(phone) ? phone : phone.replace(/\(0\)/, '');
    return kept.replace(/\D/g, '').replace(/^00/, '') || null;
  }
  const rule = country ? DIALING[country.toUpperCase()] : undefined;
  const digits = phone.replace(/\D/g, '');
  if (!rule || !digits) return null;
  if (rule.whole.test(digits)) return rule.code + (rule.dropsZero ? digits.replace(/^0/, '') : digits);
  // The code typed without the +: "1 201 555 0123", "39 333 123 4567".
  if (digits.startsWith(rule.code)) {
    const rest = digits.slice(rule.code.length);
    if (rule.whole.test(rest) || (rule.dropsZero && rule.whole.test(`0${rest}`))) return digits;
  }
  return null;
}

/** The phone's region, only where its clock agrees: a phone in English used in Rome says "US". */
export function regionHere(region: string | null | undefined = deviceRegion(), zone: string | null = deviceZone()): string | null {
  if (!region || !zone) return null;
  const america = /^(?:America\/|Pacific\/Honolulu)/.test(zone);
  const europe = /^(?:Europe\/|Atlantic\/(?:Canary|Madeira|Azores)|Africa\/Ceuta)/.test(zone);
  return (['US', 'CA', 'BR'].includes(region) ? america : europe) ? region : null;
}

/** WhatsApp with the message, on the person's number when it is sure whose country it is. */
export function whatsappUrl(phone: string | null | undefined, text: string, bandId?: string | null): string {
  const country = cachedBandCountry(bandId ?? activeBand()) ?? regionHere();
  return `https://wa.me/${whatsappNumber(phone, country) ?? ''}?text=${encodeURIComponent(text)}`;
}
