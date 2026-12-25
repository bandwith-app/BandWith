/**
 * Who plays which part: a first guess from the instrument each member wrote
 * in the band, for an admin to check. Nothing is given out by itself, and a
 * part without a clear player stays empty rather than going to the wrong one.
 */
import type { ScorePart } from './parts';

export interface ScorePlayer {
  userId: string;
  instrument?: string | null;
}

/** Longest names first, so "bass clarinet" is not a bass and "English horn" is not a horn. */
const FAMILIES: [string, RegExp][] = [
  ['double-bass', /\b(double ?bass|contrabass|contrabbasso|contrebasse|kontrabass|contrabajo|contrabaixo|upright bass)\b/],
  // Before "guitar": a bass guitar is the bass player's.
  ['bass', /\b(bass guitar|basso elettrico|bajo electrico|guitare basse|bassgitarre)\b/],
  ['bass-clarinet', /\b(bass clarinet|clarinetto basso|clarinete bajo)\b/],
  ['bass-trombone', /\b(bass trombone|trombone basso)\b/],
  ['english-horn', /\b(english horn|cor anglais|corno inglese)\b/],
  ['sax-soprano', /\b(soprano sax\w*|sax\w* soprano)\b/],
  ['sax-alto', /\b(alto sax\w*|sax\w* (?:contr)?alto)\b/],
  ['sax-tenor', /\b(tenor sax\w*|sax\w* tenore?)\b/],
  ['sax-baritone', /\b(bari(?:tone)? sax\w*|sax\w* baritono)\b/],
  ['sax', /\b(sax\w*|sassofono)\b/],
  ['piccolo', /\b(piccolo|ottavino)\b/],
  ['flute', /\b(flutes?|flauto|flauta|flote)\b/],
  ['oboe', /\b(oboes?|hautbois)\b/],
  ['clarinet', /\b(clarinets?|clarinetto|clarinete|clarinette|klarinette)\b/],
  ['bassoon', /\b(bassoons?|fagotto|fagott|basson)\b/],
  ['flugelhorn', /\b(flugelhorn|flicorno)\b/],
  ['trumpet', /\b(trumpets?|cornets?|tromba|trompeta|trompette|trompete)\b/],
  ['trombone', /\b(trombones?|trombon|posaune)\b/],
  ['tuba', /\b(tubas?|euphonium)\b/],
  ['horn', /\b((?:french )?horns?|corno|trompa|cor)\b/],
  ['violin', /\b(violins?|violino|violon|geige|fiddle)\b/],
  ['viola', /\b(violas?|bratsche)\b/],
  ['cello', /\b(cellos?|violoncell[oe]?|violonchelo)\b/],
  ['harp', /\b(harp|arpa|harpe|harfe)\b/],
  ['guitar', /\b(guitars?|chitarra|guitarra|guitare|gitarre)\b/],
  ['keys', /\b(piano|pianoforte|keys|keyboards?|organ|tastiere|teclado)\b/],
  ['drums', /\b(drums?|drum ?set|drum ?kit|batteria|bateria|batterie|schlagzeug)\b/],
  ['percussion', /\b(percussions?|percussioni|percusion|timpani|vibraphone|marimba)\b/],
  ['vocals', /\b(vocals?|voice|vox|singer|voce|voz|soprano|contralto|alto|tenore?|baritone)\b/],
  ['bass', /\b(bass(?: guitar)?|electric bass|basso|bajo|baixo)\b/],
];

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 };

/** "Violin II" → violin, 2. Null for a name with no instrument in it. */
export function instrumentOf(text: string | null | undefined): { family: string; chair: number | null } | null {
  // "Clarinet in Bb 1": the pitch of the instrument is not its chair.
  const s = fold((text ?? '').replace(/\bin\s+[A-G](?:b|#|♭|♯)?(?![a-z])/gi, ' '));
  const family = FAMILIES.find(([, re]) => re.test(s))?.[0];
  if (!family) return null;
  const chair = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/)?.[1];
  const roman = s.match(/\b(iii|ii|iv|i|v)\b/)?.[1];
  return { family, chair: chair ? Number(chair) : roman ? ROMAN[roman] : null };
}

const wide = (family: string) => family.split('-')[0];

/** Part id → the member it most likely belongs to. One part per person, one person per part. */
export function suggestPlayers(parts: Pick<ScorePart, 'id' | 'name'>[], players: ScorePlayer[]): Record<string, string> {
  const out: Record<string, string> = {};
  const taken = new Set<string>();
  const read = players.map((p) => ({ id: p.userId, plays: (p.instrument ?? '').split(/[·,/;&+|]/).map(instrumentOf).filter((x) => x !== null) }));
  const pass = (fits: (part: NonNullable<ReturnType<typeof instrumentOf>>, plays: NonNullable<ReturnType<typeof instrumentOf>>) => boolean) => {
    for (const part of parts) {
      const want = instrumentOf(part.name);
      if (!want || out[part.id]) continue;
      const who = read.find((r) => !taken.has(r.id) && r.plays.some((p) => fits(want, p)));
      if (!who) continue;
      out[part.id] = who.id;
      taken.add(who.id);
    }
  };
  // The chair someone wrote down first ("Trumpet 2"), then the same instrument, then just "Sax" for an alto sax part.
  pass((part, plays) => part.family === plays.family && plays.chair !== null && part.chair === plays.chair);
  pass((part, plays) => part.family === plays.family && plays.chair === null);
  pass((part, plays) => plays.chair === null && plays.family === 'sax' && wide(part.family) === 'sax');
  return out;
}

/**
 * Who plays what once a corrected file is in: by the part's name, since a
 * notation app numbers the parts again when one is added on top ("P2" is
 * then another instrument). A part only renamed keeps its player when it is
 * still the same instrument; anyone else is left without, to check.
 */
export function carryPlayers(was: { parts: Pick<ScorePart, 'id' | 'name'>[]; players: Record<string, string> }, parts: Pick<ScorePart, 'id' | 'name'>[]): Record<string, string> {
  // Two "Violin": the first is the first.
  const numbered = (list: Pick<ScorePart, 'id' | 'name'>[]) => {
    const seen = new Map<string, number>();
    return list.map((p) => {
      const n = (seen.get(p.name) ?? 0) + 1;
      seen.set(p.name, n);
      return { id: p.id, name: p.name, key: `${n} ${p.name}` };
    });
  };
  const old = numbered(was.parts);
  const now = numbered(parts);
  const to = new Map<string, string>();
  for (const o of old) {
    const same = now.find((p) => p.key === o.key);
    const renamed = now.find((p) => p.id === o.id && !old.some((x) => x.key === p.key));
    const family = instrumentOf(o.name)?.family;
    if (same) to.set(o.id, same.id);
    else if (renamed && family && instrumentOf(renamed.name)?.family === family) to.set(o.id, renamed.id);
  }
  return Object.fromEntries(Object.entries(was.players).flatMap(([user, part]) => (to.has(part) ? [[user, to.get(part)!]] : [])));
}
