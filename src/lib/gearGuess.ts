/**
 * What a typed or pasted line of gear says (owner, Dec 22: type the name, save):
 * "SM58 x4" → SM58, 4, Microphones. A guess never hides: the form shows how it
 * was read, and one tap keeps the line as typed.
 */
import type { InventoryCategory } from '@/lib/services/inventory';

/**
 * In the app's five languages, without accents. Order matters: a "guitar case" is a case,
 * a "mic stand" is a stand, a "bass amp" is an instrument.
 */
const WORDS: ReadonlyArray<readonly [InventoryCategory, RegExp]> = [
  ['Cases', /\b(cases?|bags?|gigbags?|trunks?|flightcases?|custodi[ae]|borsa|borse|koffer|tasche|tragetasche|estuches?|fundas?|housses?|malles?|estojos?|capas?)\b/],
  ['Stands', /\b(stands?|ast[ae]|supporto|supporti|leggio|\w*stander|stative?|soportes?|atril(es)?|pieds?|pupitres?|suportes?|estantes?|tripes?)\b/],
  ['Cables', /\b(xlr|cables?|jacks?|snake|power ?strips?|extension cords?|usb|ethernet|^di|di$|di[- ]?box(es)?|cavo|cavi|ciabatt[ae]|prolung[ae]|\w*kabel|mehrfachsteckdosen?|rallonges?|multiprises?|alargador(es)?|regletas?|cabos?|extensao|extensoes)\b/],
  ['Microphones', /\b(mics?|microphones?|microfon[oi]|microfon(es)?|microfones?|\w*mikrofone?|micros?|sm ?(57|58|7b?)|beta ?\d\d\w?|e ?9\d\d|c ?414|md ?421)\b/],
  ['Speakers', /\b(speakers?|subs?|subwoofers?|monitors?|wedges?|pa|cass[ae]|altoparlant[ei]|lautsprecher|boxen|altavo(z|ces)|enceintes?|haut-parleurs?|colunas?|altifalantes?)\b/],
  ['Lighting', /\b(lights?|lighting|led|par ?(cans?|\d\d)|dmx|strobes?|haz(e|er)|luc[ei]|far[oi]|licht|scheinwerfer|luz|luces|focos?|lumieres?|projecteurs?|luzes|holofotes?)\b/],
  ['Instruments', /\b(guitars?|bass|drums?|drum ?kit|snares?|cymbals?|keyboards?|pianos?|synths?|organ|nord|sax(ophone)?|trumpets?|violins?|cajon|amps?|amplifiers?|combo|chitarr[ae]|basso|batteri[ae]|rullante|piatti|tastier[ae]|amplificator[ei]|gitarren?|schlagzeug|becken|verstarker|guitarras?|bajo|bateria|teclados?|amplificador(es)?|guitares?|basse|claviers?|ampli|amplis|baixo)\b/],
];

export const guessCategory = (name: string): InventoryCategory => {
  const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const found = WORDS.find(([, re]) => re.test(plain))?.[0] ?? 'Other';
  // A DI box in the middle of a name ("Radial DI JDI"), never Italian's "di" ("Microfono di scorta").
  return found === 'Other' && /\bDI\b/.test(name) && /[a-z]/.test(name) ? 'Cables' : found;
};

export interface GearLine {
  name: string;
  quantity: number;
  category: InventoryCategory;
  /** The line as typed, when a quantity was read from it ("Keep as typed" puts it back). */
  typed?: string;
}

/**
 * Only a clear quantity: "x12" or "×12" at the end after a space, or "12x " at the start. A small x,
 * so "Traktor Kontrol X1" and "Behringer X32" keep their names; never part of a size, so
 * "Triton 6x9", "2x12 cabinet", "4 x 10 cab" and "Cab 2 x12" do too.
 */
const AFTER = /^(.*\S)\s[x×]([1-9]\d{0,2})$/;
/** "Cab 2 x12": two 12 inch speakers. Not "Beta 58 x2". */
const isSpeakers = (name: string, n: number) => /(^|\s)[1-8]$/.test(name) && [5, 6, 8, 9, 10, 12, 15, 18].includes(n);
const BEFORE = /^([1-9]\d{0,2})[x×]\s+(\S.*)$/;
/** Mixers and controllers people also write with a small x: "Behringer x32", "Kontrol x1". Not "Behringer B212D x4". */
const isModel = (name: string, n: number) =>
  (/\b(behringer|midas)$|\bx[ -]?air$|\b(behringer|midas) air$/i.test(name) && [12, 16, 18, 32].includes(n)) || (/\b(traktor|kontrol)$/i.test(name) && n === 1);

/** A list's own marks: "- ", "• ", "[ ] ", "1. ", "1) ". */
const unlisted = (line: string) =>
  line
    .replace(/^\s*(?:[-*•–—·\u25aa\u25e6]\s+|•)?(?:\[[ xX\u2713]?\]\s*)?/, '')
    .replace(/^\d{1,3}[.)]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();

export function parseGearLine(line: string): GearLine | null {
  const raw = unlisted(line);
  if (!raw) return null;
  const after = AFTER.exec(raw);
  const before = after ? null : BEFORE.exec(raw);
  const name = (after?.[1] ?? before?.[2] ?? '').trim();
  const quantity = Number(after?.[2] ?? before?.[1] ?? 1);
  if (!name || !/[^\W_]/u.test(name.normalize('NFD')) || (after && (isModel(name, quantity) || isSpeakers(name, quantity)))) return asTyped(raw);
  return { name, quantity, category: guessCategory(name), typed: raw };
}

/** The line kept as it was typed: one item, its whole text the name. */
export const asTyped = (raw: string): GearLine => ({ name: raw, quantity: 1, category: guessCategory(raw) });

/** Longer than this isn't a list of gear: the rest is left out, and the form says so. */
export const GEAR_LIST_MAX = 100;

/** A pasted list, one item per line; empty lines are skipped. */
export const parseGearList = (text: string): GearLine[] =>
  text.split(/\r\n?|\n/).map(parseGearLine).filter((x): x is GearLine => !!x);
