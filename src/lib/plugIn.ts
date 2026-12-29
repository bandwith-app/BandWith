/**
 * How each musician plugs in, and the input list it makes.
 *
 * An instrument's name doesn't say its channels: a guitar may be an amp with
 * a mic, a DI or a stereo pedalboard. So each musician picks their own setup
 * (or an admin does, for who hasn't: migration 349, src/lib/services/plugIns.ts),
 * and the channels come from the picks, in desk order. Where the instrument
 * can't tell (`sure: false`) the app starts from the common one and asks.
 *
 * The list is still edited by hand: a channel made here has an id of its own
 * ("m.<person>.<instrument>.<source>"), so a new pick changes that person's
 * channels and leaves every other edit where it is (afterPick).
 * No mic models: "Mic" and "DI", a model is added by who wants one.
 */
import { instrumentKeys } from './instruments';
import { needsPhantom, defaultStand, type InputDetail, type InputDetails, type MicStand } from './inputDetails';
import type { InputChannel, LineupPlayer } from './stagePlot';

type Tr = (english: string, vars?: Record<string, string | number>) => string;
const plain: Tr = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : s);

type Mic = 'Mic' | 'DI' | 'Condenser' | 'Clip mic' | 'Vocal mic' | 'Own wireless';
type Ch = [source: string, mic: Mic | '', stand?: MicStand];
export interface Setup {
  id: string;
  /** English, read with setupName. */
  label: string;
  channels: Ch[];
}
/** One instrument of one musician (someone who plays and sings has two). */
export interface Part {
  /** Their place in the lineup. */
  at: number;
  /** The person: the end of their account's id, or of their name when they have none. */
  tag: string;
  /** Their account, when they have one. */
  userId?: string;
  who: string;
  key: string;
  /** Several at once (percussion). */
  many: boolean;
  options: Setup[];
  picks: string[];
  /** False: the app can't tell, somebody should say. */
  sure: boolean;
  /** Who picked; absent: nobody yet. */
  by?: PickedBy;
}
export type PickedBy = 'self' | 'admin';
/** What a musician picked, by instrument key. */
export type Plugs = Record<string, { picks: string[]; by: PickedBy }>;

const s = (id: string, label: string, ...channels: Ch[]): Setup => ({ id, label, channels });
const kit = (...toms: string[]): Ch[] => [['Kick', 'Mic', 'short'], ['Snare', 'Mic', 'clip'], ['Hi-hat', 'Mic', 'short'], ...toms.map((x): Ch => [x, 'Mic', 'clip']), ['OH L', 'Condenser'], ['OH R', 'Condenser']];
const horn = (n: string) => [s('stand', 'Mic on a stand', [n, 'Mic']), s('clip', 'Clip mic', [n, 'Clip mic', 'clip']), s('own', 'Own wireless', [n, 'Own wireless', 'none'])];
const bowed = (n: string) => [s('di', 'Pickup, DI', [n, 'DI']), s('clip', 'Clip mic', [n, 'Clip mic', 'clip']), s('stand', 'Mic on a stand', [n, 'Mic'])];
const OPTIONS: Record<string, Setup[]> = {
  drums: [
    s('one', '1 rack tom, 1 floor tom', ...kit('Rack tom', 'Floor tom')),
    s('two', '2 rack toms, 1 floor tom', ...kit('Rack tom 1', 'Rack tom 2', 'Floor tom')),
    s('small', 'Small stage: kick, snare, overhead', ['Kick', 'Mic', 'short'], ['Snare', 'Mic', 'clip'], ['Overhead', 'Condenser']),
    s('pads', 'Electronic kit, stereo', ['Drums L', 'DI'], ['Drums R', 'DI']),
  ],
  percussion: [
    s('cajon', 'Cajon', ['Cajon', 'Mic', 'short']),
    s('congas', 'Congas', ['Conga high', 'Mic'], ['Conga low', 'Mic']),
    s('bongos', 'Bongos', ['Bongos', 'Mic']),
    s('djembe', 'Djembe', ['Djembe', 'Mic', 'short']),
    s('small', 'Shakers and small percussion', ['Small percussion', 'Condenser']),
  ],
  bass: [s('di', 'DI', ['Bass', 'DI']), s('both', 'DI and a mic on the amp', ['Bass DI', 'DI'], ['Bass amp', 'Mic', 'short'])],
  'double-bass': [
    s('di', 'Pickup, DI', ['Double bass', 'DI']),
    s('mic', 'Mic', ['Double bass', 'Mic', 'short']),
    s('both', 'DI and a mic', ['Double bass DI', 'DI'], ['Double bass mic', 'Mic', 'short']),
  ],
  guitar: [
    s('amp', 'Electric, mic on the amp', ['Guitar amp', 'Mic', 'short']),
    s('acoustic', 'Acoustic, DI', ['Acoustic guitar', 'DI']),
    s('mic', 'Acoustic, mic', ['Acoustic guitar', 'Mic', 'short']),
    s('mono', 'Pedalboard or modeler, mono', ['Guitar', 'DI']),
    s('stereo', 'Pedalboard or modeler, stereo', ['Guitar L', 'DI'], ['Guitar R', 'DI']),
    s('swap', 'Electric and acoustic', ['Guitar amp', 'Mic', 'short'], ['Acoustic guitar', 'DI']),
  ],
  keys: [
    s('stereo', 'One keyboard, stereo', ['Keys L', 'DI'], ['Keys R', 'DI']),
    s('mono', 'One keyboard, mono', ['Keys', 'DI']),
    s('two', 'Two keyboards, stereo', ['Keys 1 L', 'DI'], ['Keys 1 R', 'DI'], ['Keys 2 L', 'DI'], ['Keys 2 R', 'DI']),
    s('piano', 'Real piano, 2 mics', ['Piano low', 'Condenser'], ['Piano high', 'Condenser']),
  ],
  dj: [s('stereo', 'Mixer, stereo', ['DJ L', 'DI'], ['DJ R', 'DI']), s('talk', 'Mixer, stereo, and a mic', ['DJ L', 'DI'], ['DJ R', 'DI'], ['DJ mic', 'Mic'])],
  vocals: [s('lead', 'Lead vocal', ['Vocals', 'Vocal mic']), s('back', 'Backing vocal', ['Bvx', 'Vocal mic']), s('own', 'Lead, own wireless mic', ['Vocals', 'Own wireless', 'none'])],
};
const BOWED = ['violin', 'cello', 'viola', 'harp'];
/** One mic in front of them, whoever they are: nothing to ask. */
const HORNS = ['sax', 'trumpet', 'trombone', 'clarinet', 'bass-clarinet', 'flute', 'tuba', 'horn'];

/** "Sax", "Double bass": a channel's name for an instrument with none of its own above. */
const SOURCE: Record<string, string> = { sax: 'Sax', trumpet: 'Trumpet', trombone: 'Trombone', violin: 'Violin', cello: 'Cello', 'bass-clarinet': 'Bass clarinet' };
const sourceOf = (key: string) => SOURCE[key] ?? key.charAt(0).toUpperCase() + key.slice(1);

export const optionsOf = (key: string): Setup[] => OPTIONS[key] ?? (BOWED.includes(key) ? bowed(sourceOf(key)) : horn(sourceOf(key)));

/** What the words say, and whether that is enough. */
function guess(key: string, text: string): { picks: string[]; sure: boolean } {
  const has = (r: RegExp) => r.test(text);
  switch (key) {
    case 'guitar':
      return has(/acoust|acust|akust|classic|clásic|clàssic|nylon/i) ? { picks: ['acoustic'], sure: true } : { picks: ['amp'], sure: has(/electri|elettric|eléctric|elétric|électri|elektr|e-gitarre/i) };
    case 'percussion': {
      const p = (['cajon', 'congas', 'bongos', 'djembe'] as const).filter((x) => has(new RegExp(x.replace(/s$/, '').replace('cajon', 'caj[oó]n'), 'i')));
      return { picks: [...p], sure: p.length > 0 };
    }
    case 'bass':
      return { picks: ['di'], sure: true };
    case 'dj':
      return { picks: ['stereo'], sure: true };
    default:
      return { picks: [optionsOf(key)[0].id], sure: HORNS.includes(key) };
  }
}

/** Short, steady and different for each name: who has no account still keeps their channels apart. */
const hash = (text: string): string => {
  let h = 0x811c9dc5;
  for (const c of text.trim().toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(36).padStart(7, '0').slice(-7);
};
/** The end of an account's id (the database checks a member's channels by it, 349). */
export const personTag = (p: Pick<LineupPlayer, 'id' | 'name'>): string => (p.id ? p.id.slice(-8).toLowerCase() : `n${hash(p.name)}`);
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The words that say someone sings behind the lead. */
const BACKING = /back(ing|ground)|\bbvx?s?\b|\bcori(sta)?\b|\bcoros?\b|chœurs?|choeurs?|vocais de apoio|hintergrund/i;

/** Everybody's instruments with their pick, or the app's guess. */
export function partsOf(lineup: LineupPlayer[]): Part[] {
  const people = lineup.map((p) => ({ ...p, keys: instrumentKeys(p.instrument) }));
  // Someone who only sings leads. With nobody like that, whoever sings may lead, unless they wrote "backing".
  const singer = people.some((p) => p.keys[0] === 'vocals' && !BACKING.test(p.instrument ?? ''));
  const seen = new Map<string, number>();
  // Two "Sam"s say which one: "Sam L.", "Sam R.".
  const firsts = people.map((p) => firstName(p.name).toLowerCase());
  const whoIs = (name: string) => {
    const [first, ...rest] = name.trim().split(/\s+/);
    return rest.length && firsts.indexOf(first.toLowerCase()) !== firsts.lastIndexOf(first.toLowerCase()) ? `${first} ${rest[rest.length - 1].charAt(0).toUpperCase()}.` : firstName(name);
  };
  return people.flatMap((p, at) => {
    const same = personTag(p);
    const n = seen.get(same) ?? 0;
    seen.set(same, n + 1);
    const tag = n ? `${same.slice(0, 7)}${n}` : same;
    return p.keys.map((key): Part => {
      const options = optionsOf(key);
      const kept = p.plugs?.[key];
      const picks = (kept?.picks ?? []).filter((id) => options.some((o) => o.id === id));
      const base = { at, tag, userId: p.id, who: whoIs(p.name), key, many: key === 'percussion', options };
      if (kept && picks.length) return { ...base, picks, sure: true, by: kept.by };
      if (key === 'vocals') return { ...base, picks: [BACKING.test(p.instrument ?? '') || (singer && p.keys[0] !== 'vocals') ? 'back' : 'lead'], sure: true };
      return { ...base, ...guess(key, p.instrument ?? '') };
    });
  });
}

/** With this pick, nothing of theirs is still to choose: their notice has its answer. */
export function allChosen(lineup: LineupPlayer[], part: Part, picks: string[]): boolean {
  const after = lineup.map((p) => (p.id === part.userId ? { ...p, plugs: { ...p.plugs, [part.key]: { picks, by: 'self' as const } } } : p));
  return partsOf(after).filter((p) => p.userId === part.userId).every((p) => p.sure);
}

const ORDER: Record<string, number> = { drums: 0, percussion: 1, bass: 2, 'double-bass': 2, guitar: 4, keys: 5, sax: 6, trumpet: 7, trombone: 8, vocals: 90 };
/** The desk's order: drums, percussion, bass, guitars, keys, the others, lead vocals, the other vocals. */
const deskOrder = (p: Pick<Part, 'key' | 'picks'>) => (ORDER[p.key] ?? 50) + (p.key === 'vocals' && p.picks[0] === 'back' ? 1 : 0);

/** What isn't a person's: one tap each. */
export const EXTRAS = [
  s('tracks', 'Backing tracks', ['Tracks L', 'DI'], ['Tracks R', 'DI']),
  s('click', 'Click', ['Click', 'DI']),
  s('talk', 'Talkback mic', ['Talkback', 'Mic']),
  s('spare', 'Spare', ['Spare', '']),
];

export const channelsOf = (p: Part): Ch[] => {
  const ch = p.options.filter((o) => p.picks.includes(o.id)).flatMap((o) => o.channels);
  return ch.length ? ch : p.many ? [['Percussion', 'Mic']] : [];
};

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
export const partPrefix = (p: Pick<Part, 'tag' | 'key'>) => `m.${p.tag}.${p.key.slice(0, 10)}.`;
const personPrefix = (p: Pick<Part, 'tag'>) => `m.${p.tag}.`;
/** Made here, from how somebody plugs in. */
export const isMade = (id: string) => /^m\.[^.]+\.[^.]*\./.test(id);
export const extrasIn = (inputs: InputChannel[]): string[] => EXTRAS.filter((x) => x.channels.some(([c]) => inputs.some((i) => i.id === `x.${slug(c)}`))).map((x) => x.id);

export interface MadeList {
  inputs: InputChannel[];
  details: InputDetails;
}

/** The list in desk order. `item`: the circle on the stage plot a person's channels belong to. */
export function listOf(parts: Part[], extras: string[] = [], item: (p: Part) => string | undefined = () => undefined, t: Tr = plain): MadeList {
  const rows: { order: number; source: string; c: InputChannel; detail?: InputDetail }[] = [];
  const put = (order: number, id: string, who: string, itemId: string | undefined, [source, mic, stand]: Ch) => {
    const kind = mic === 'DI' ? ('di' as const) : ('mic' as const);
    const c: InputChannel = { id, source: t(source), mic: mic && t(mic), kind, who, ...(itemId ? { itemId } : {}) };
    // Only what the list wouldn't tell by itself, in any language.
    const detail: InputDetail = {
      ...(stand && stand !== defaultStand(c) ? { stand } : {}),
      ...(mic === 'Condenser' && !needsPhantom(c) ? { phantom: true } : {}),
    };
    rows.push({ order, source, c, detail: Object.keys(detail).length ? detail : undefined });
  };
  for (const p of parts) for (const c of channelsOf(p)) put(deskOrder(p), `${partPrefix(p)}${slug(c[0])}`, p.who, item(p), c);
  for (const x of EXTRAS) if (extras.includes(x.id)) for (const c of x.channels) put(95, `x.${slug(c[0])}`, '', undefined, c);
  rows.sort((a, b) => a.order - b.order);
  // Two of the same say whose they are: "Vocals Leo", "Vocals Sam". One alone is the lead.
  const count = new Map<string, number>();
  for (const r of rows) count.set(r.source, (count.get(r.source) ?? 0) + 1);
  for (const r of rows) {
    if (r.c.who && (r.source === 'Bvx' || count.get(r.source)! > 1)) r.c.source = `${r.c.source} ${r.c.who}`.slice(0, 40);
    else if (r.source === 'Vocals') r.c.source = t('Lead vocal');
  }
  return { inputs: rows.map((r) => r.c), details: Object.fromEntries(rows.filter((r) => r.detail).map((r) => [r.c.id, r.detail!])) };
}

/** The list was written before (or without) this page: nothing in it is anybody's setup. */
export const writtenByHand = (inputs: InputChannel[]): boolean => inputs.length > 0 && !inputs.some((c) => isMade(c.id));

/** The English name a made channel started from; null: not one of ours. */
function englishOf(id: string): string | null {
  if (id.startsWith('x.')) return EXTRAS.flatMap((x) => x.channels).find(([c]) => `x.${slug(c)}` === id)?.[0] ?? null;
  const [, , key, name] = id.split('.');
  if (!isMade(id)) return null;
  const full = [...Object.keys(OPTIONS), ...BOWED, ...HORNS].find((k) => k.slice(0, 10) === key);
  return full ? (optionsOf(full).flatMap((o) => o.channels).find(([c]) => slug(c) === name)?.[0] ?? null) : null;
}

/**
 * The words the list is already written in, so a pick from a phone in another
 * language doesn't mix two on the venue's page. `mine` unless another fits better.
 */
export function wordsOf(inputs: InputChannel[], mine: Tr, others: Tr[]): Tr {
  const made = inputs.flatMap((c) => {
    const english = englishOf(c.id);
    return english ? [{ source: c.source, english }] : [];
  });
  const fits = (t: Tr) => made.filter((c) => c.source.startsWith(t(c.english)) || (c.english === 'Vocals' && c.source.startsWith(t('Lead vocal')))).length;
  let best = mine;
  for (const t of others) if (fits(t) > fits(best)) best = t;
  return best;
}

/** The person's circle on the plot: where their channels already point, else a circle with their instrument nobody's channels point to. */
export function circlesFor(parts: Part[], inputs: InputChannel[], players: { id: string; instrument?: string }[]): (p: Part) => string | undefined {
  const of = new Map<string, string | undefined>();
  const people = [...new Set(parts.map((p) => p.tag))];
  for (const tag of people) of.set(tag, inputs.find((c) => c.id.startsWith(`m.${tag}.`) && c.itemId)?.itemId);
  const taken = new Set([...of.values()].filter(Boolean));
  for (const tag of people) {
    if (of.get(tag)) continue;
    const main = parts.find((p) => p.tag === tag)!.key;
    const at = players.find((i) => i.instrument === main && !taken.has(i.id));
    if (at) taken.add(at.id);
    of.set(tag, at?.id);
  }
  return (p) => of.get(p.tag);
}

/** `next` as made now, with everything done by hand on the list kept: changes, order, channels added and removed. */
export function keepHand(old: InputChannel[], oldMade: InputChannel[], next: InputChannel[]): InputChannel[] {
  const made = new Map(oldMade.map((c) => [c.id, c]));
  const now = new Map(old.map((c) => [c.id, c]));
  const fresh = new Map(next.map((c) => [c.id, c]));
  const merge = (c: InputChannel): InputChannel => {
    const was = made.get(c.id);
    const is = now.get(c.id)!;
    // Not known as it was made: as it is on the list.
    if (!was) return is;
    const out: InputChannel = { ...is };
    if (is.source === was.source) out.source = c.source;
    if (is.who === was.who) out.who = c.who;
    if (is.mic === was.mic && is.kind === was.kind) Object.assign(out, { mic: c.mic, kind: c.kind });
    return out;
  };
  const list = old.filter((c) => fresh.has(c.id) || !made.has(c.id)).map((c) => (fresh.has(c.id) ? merge(fresh.get(c.id)!) : c));
  // New ones go right before the first channel that follows them in desk order.
  next.forEach((c, i) => {
    if (now.has(c.id) || made.has(c.id)) return;
    const after = next.slice(i + 1).map((n) => list.findIndex((l) => l.id === n.id)).find((at) => at >= 0);
    list.splice(after ?? list.length, 0, c);
  });
  return list;
}

/** The stand and 48 V of the channels that came in; what was set on the others stays, what left goes. */
const keepDetails = (list: InputChannel[], before: InputChannel[], details: InputDetails | undefined, made: InputDetails): InputDetails => {
  const had = new Set(before.map((c) => c.id));
  const out: InputDetails = {};
  for (const c of list) {
    const d = had.has(c.id) ? details?.[c.id] : made[c.id];
    if (d) out[c.id] = d;
  }
  return out;
};

interface Was {
  inputs: InputChannel[];
  inputDetails?: InputDetails;
  /** The circles on the plot, to point the new channels at. */
  players?: { id: string; instrument?: string }[];
}

/**
 * The list after one person's pick. `own`: made on that person's phone, who
 * may change their channels only (the database refuses anything else, 349).
 * Null: a list written by hand, which no pick rewrites by itself.
 */
export function afterPick(was: Was, lineup: LineupPlayer[], who: Pick<Part, 'tag' | 'key'>, picks: string[], t: Tr = plain, own = false): MadeList | null {
  if (writtenByHand(was.inputs)) return null;
  const parts = partsOf(lineup);
  const nextParts = parts.map((p) => (p.tag === who.tag && p.key === who.key ? { ...p, picks, sure: true } : p));
  const extras = extrasIn(was.inputs);
  const item = circlesFor(parts, was.inputs, was.players ?? []);
  const mine = partPrefix(who);
  const next = listOf(nextParts, extras, item, t);
  // Channels of an earlier pick the list still has, whatever was stored since.
  const base = was.inputs.filter((c) => !c.id.startsWith(mine) || next.inputs.some((n) => n.id === c.id));
  // Nothing of this instrument on the list: it comes in, even if it was taken off before.
  const on = was.inputs.some((c) => c.id.startsWith(mine));
  const made = listOf(parts, extras, item, t).inputs.filter((c) => on || !c.id.startsWith(mine));
  let inputs = keepHand(base, made, next.inputs);
  if (own) {
    const before = new Map(was.inputs.map((c) => [c.id, c]));
    inputs = inputs.filter((c) => c.id.startsWith(mine) || before.has(c.id)).map((c) => (c.id.startsWith(mine) ? c : before.get(c.id)!));
  }
  return { inputs, details: keepDetails(inputs, was.inputs, was.inputDetails, next.details) };
}

/** The whole list again from how everyone plugs in (over one written by hand), keeping its extras. */
export function rewriteList(was: Was, lineup: LineupPlayer[], t: Tr = plain): MadeList {
  const parts = partsOf(lineup);
  return listOf(parts, extrasIn(was.inputs), circlesFor(parts, was.inputs, was.players ?? []), t);
}

export function toggleExtra(was: Was, extra: string, t: Tr = plain): MadeList {
  const x = EXTRAS.find((e) => e.id === extra);
  if (!x) return { inputs: was.inputs, details: was.inputDetails ?? {} };
  const made = listOf([], [extra], undefined, t);
  const on = extrasIn(was.inputs).includes(extra);
  const ids = new Set(made.inputs.map((c) => c.id));
  const inputs = on ? was.inputs.filter((c) => !ids.has(c.id)) : [...was.inputs, ...made.inputs];
  return { inputs, details: keepDetails(inputs, was.inputs, was.inputDetails, made.details) };
}

/** Not on a list the app made: someone who joined since, or was taken off by hand. */
export const notOnList = (inputs: InputChannel[], p: Part): boolean => !writtenByHand(inputs) && inputs.length > 0 && channelsOf(p).length > 0 && !inputs.some((c) => c.id.startsWith(partPrefix(p)));

/** Channels of people no longer in the band. */
export const leftBehind = (inputs: InputChannel[], lineup: LineupPlayer[]): InputChannel[] => {
  const here = partsOf(lineup).map(personPrefix);
  return inputs.filter((c) => isMade(c.id) && !here.some((x) => c.id.startsWith(x)));
};

/** One instrument's usual channels: a musician added on the plot, nobody's yet. */
export function usualChannels(key: string, lead: boolean, t: Tr = plain): MadeList {
  const part: Part = { at: 0, tag: 'x', who: '', key, many: key === 'percussion', options: optionsOf(key), picks: key === 'vocals' ? [lead ? 'lead' : 'back'] : guess(key, '').picks, sure: true };
  return listOf([part], [], undefined, t);
}
