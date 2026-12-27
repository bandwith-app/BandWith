/** The tech rider: who to call, when, what is on stage and who brings it. */
import { DEMO } from '../../content/demoDates';
import { INTL_LOCALE } from '../../i18n/langs';
import { dayText, filled, lines, list, missingIn, str, type Paper, type Values } from './form';
import type { Block, Fact } from './doc';

const CHANNELS: [source: string, mic: string, note: string][] = [
  ['Kick', 'Beta 52', 'Short stand'], ['Snare', 'SM57', ''], ['OH L', 'Condenser', '48V'], ['OH R', 'Condenser', '48V'],
  ['Bass', 'DI', 'From the amp'], ['Guitar', 'SM57', 'On the amp'], ['Keys L', 'DI', ''], ['Keys R', 'DI', ''],
  ['Lead vocal, Sara', 'Beta 58', 'Straight stand'], ['Vocal, Leo', 'SM58', 'Boom stand'],
];
const MIXES: [string, string][] = [['Sara', 'Her voice, keys, a little guitar'], ['Leo', 'His voice, kick, Sara'], ['Tom', 'Snare, Sara, bass'], ['Nico', 'Kick, bass, click from the laptop'], ['Lena P.', 'Keys, Sara, snare']];

export const rider: Paper = {
  id: 'rider', who: 'band', title: 'Technical rider',
  groups: [
    { name: 'The band and the gig', fields: [
      { k: 'band', l: 'Band name', must: true }, { k: 'event', l: 'Gig' }, { k: 'date', l: 'Date', kind: 'date' }, { k: 'venue', l: 'Venue' },
      { k: 'lineup', l: 'On stage', wide: true, max: 160, hint: 'Five people: drums, bass…' },
    ] },
    { name: 'Who to call', rows: { k: 'people', one: 'Contact', add: 'Add a contact', max: 8, cols: [{ k: 'role', l: 'For what' }, { k: 'name', l: 'Name' }, { k: 'phone', l: 'Phone', max: 40 }, { k: 'mail', l: 'Email' }] } },
    { name: 'Times', fields: [
      { k: 'loadin', l: 'Load-in', must: true, max: 40 }, { k: 'setup', l: 'Setup takes', max: 40 }, { k: 'soundcheck', l: 'Soundcheck', must: true, max: 40 }, { k: 'check', l: 'Soundcheck takes', max: 40 },
      { k: 'show', l: 'Show', max: 40 }, { k: 'end', l: 'Load-out', max: 60 }, { k: 'access', l: 'Access and parking', kind: 'area', rows: 2, max: 600 },
    ] },
    { name: 'Input list', note: 'In the order of the desk: drums first, voices last.', rows: { k: 'inputs', one: 'Channel', add: 'Add a channel', max: 48, cols: [{ k: 'source', l: 'Source', max: 60 }, { k: 'mic', l: 'Mic or DI', max: 40 }, { k: 'note', l: 'Notes', max: 80 }] } },
    { name: 'Monitors', rows: { k: 'mixes', one: 'Mix', add: 'Add a mix', max: 16, cols: [{ k: 'who', l: 'Who', max: 60 }, { k: 'wants', l: 'What they want to hear', max: 160 }] } },
    { name: 'Backline', fields: [{ k: 'brings', l: 'The band brings', kind: 'area', rows: 4 }, { k: 'provides', l: 'The venue provides', kind: 'area', rows: 4 }] },
    { name: 'Power and the rest', fields: [{ k: 'power', l: 'Power', kind: 'area', rows: 2 }, { k: 'plot', l: 'The stage plot', wide: true, max: 160 }, { k: 'other', l: 'Anything else', kind: 'area', rows: 3 }] },
  ],
  example: (say) => ({
    band: 'Velvet Static', event: say('Hudson Valley Wedding'), date: DEMO.gig, venue: 'Glenwood Manor, Rhinebeck, NY', lineup: say('Five people: drums, bass, guitar, keys, lead vocal'),
    people: [{ role: say('Band leader'), name: 'Leo M.', phone: '(555) 010-0142', mail: 'leo@example.com' }, { role: say('Venue, sound'), name: 'Dana R.', phone: '(555) 010-0177', mail: 'sound@example.com' }],
    loadin: say('3:00 PM'), setup: say('60 minutes'), soundcheck: say('4:30 PM'), check: say('45 minutes'), show: say('8:30 PM–12:30 AM'), end: say('Right after the show'),
    access: say('One van. Tell us where to unload and where it can stay.'),
    inputs: CHANNELS.map(([source, mic, note]) => ({ source: say(source), mic: say(mic), note: say(note) })),
    mixes: MIXES.map(([who, wants]) => ({ who, wants: say(wants) })),
    brings: lines(say, 'Drum kit with cymbals', 'Bass amp and guitar amp', 'Two keyboards and their stand', 'All our instrument cables'),
    provides: lines(say, 'PA for the room, with a desk of at least 16 channels', 'Five floor monitors on separate mixes', 'The microphones, stands and DI boxes on the list', 'A drum riser, if there is one'),
    power: say('Two separate 20-amp circuits, with outlets at the drums, at the keys and at both sides of the stage.'),
    plot: say('On a separate page, sent with this rider.'),
    other: say('Something on the list you don’t have? Call us before the day: we can almost always work it out.'),
  }),
  missing: (v) => [...missingIn(rider, v), ...(filled(list(v, 'people')).length ? [] : ['Who to call']), ...(filled(list(v, 'inputs')).length ? [] : ['Input list'])],
  doc: (v, { say, lang, blank }) => {
    const f = (k: string, l: string): Fact => ({ l: say(l), s: k === 'date' ? dayText(str(v, k), INTL_LOCALE[lang]) : str(v, k) });
    const has = (...k: string[]) => blank || k.some((x) => str(v, x));
    const pairs = (...rows: [string, string][][]) => rows.map((r) => r.filter(([k]) => blank || str(v, k) || rider.groups.some((g) => g.fields?.some((x) => x.k === k && x.must)))).filter((r) => r.length).map((r) => r.map(([k, l]) => f(k, l)));
    const table = (k: string, head: string[], w: number[], cols: string[], n: number, numbered: boolean): Block => {
      const rows = blank ? Array.from({ length: n }, () => ({}) as Values) : (filled(list(v, k)) as Values[]);
      return { k: 'table', head: [...(numbered ? [''] : []), ...head.map(say)], w: [...(numbered ? [0.32] : []), ...w], rows: rows.map((r, i) => [...(numbered ? [String(i + 1)] : []), ...cols.map((c) => str(r, c))]) };
    };
    const area = (k: string, room: number, l?: string): Block[] => (has(k) ? [{ k: 'text', s: str(v, k), room, ...(l ? { l: say(l) } : {}) }] : []);
    const h = (s: string): Block => ({ k: 'h', s: say(s) });
    const any = (k: string) => blank || filled(list(v, k)).length > 0;
    return { title: say('Technical rider'), blank, blocks: [
      { k: 'title', s: say('Technical rider'), sub: str(v, 'band') },
      { k: 'facts', rows: [...(blank || !str(v, 'band') ? [[f('band', 'Band name')]] : []), ...pairs([['event', 'Gig'], ['date', 'Date']], [['venue', 'Venue']], [['lineup', 'On stage']])] },
      h('Who to call'), ...(any('people') ? [table('people', ['For what', 'Name', 'Phone', 'Email'], [2, 2, 2, 2.6], ['role', 'name', 'phone', 'mail'], 3, false)] : [{ k: 'text', s: '', room: 1 } as Block]),
      h('Times'), { k: 'facts', rows: pairs([['loadin', 'Load-in'], ['setup', 'Setup takes']], [['soundcheck', 'Soundcheck'], ['check', 'Soundcheck takes']], [['show', 'Show'], ['end', 'Load-out']], [['access', 'Access and parking']]) },
      ...(any('inputs') ? [h('Input list'), table('inputs', ['Source', 'Mic or DI', 'Notes'], [2.6, 1.8, 2.6], ['source', 'mic', 'note'], 14, true)] : []),
      ...(any('mixes') ? [h('Monitors'), table('mixes', ['Who', 'What they want to hear'], [2, 5], ['who', 'wants'], 5, true)] : []),
      ...(has('brings', 'provides') ? [h('Backline'), ...area('brings', 3, 'The band brings'), ...area('provides', 3, 'The venue provides')] : []),
      ...(has('power') ? [h('Power'), ...area('power', 2)] : []),
      ...(has('plot') ? [h('The stage plot'), ...area('plot', 1)] : []),
      ...(has('other') ? [h('Anything else'), ...area('other', 2)] : []),
    ] };
  },
};
