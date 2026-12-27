// Local development only (/rider.html?t=demo): the venue page without a
// database, to check its layout. `state` picks where the answer stands:
// (none) not answered, ok, changes, changed (a new version since the answer),
// full (a seven-piece with everything on the plot),
// closed (the gig is over), called_off (the gig was cancelled). Never part of the production page: rider.ts loads
// it behind import.meta.env.DEV.

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const view = {
  title: 'Technical rider',
  version: 4,
  notes: 'Two separate 20 A circuits on stage.\nLoad-in through the barn doors, ramp on the left.\nA quiet room for five near the stage.',
  band_name: 'Velvet Static',
  event_title: 'Hudson Valley Wedding',
  event_date: day(11),
  start_time: '19:00:00',
  end_time: '23:00:00',
  load_in_time: '15:00:00',
  soundcheck_time: '16:30:00',
  venue_name: 'Rhinecliff Barn',
  venue_city: 'Rhinecliff, NY',
  stage: {
    plots: [
      {
        id: 'full',
        name: 'Full band',
        width_m: 7.3,
        depth_m: 4.9,
        items: [
          { id: 'dr', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.24 },
          { id: 'bs', kind: 'player', code: 'BS', label: 'Bass', x: 0.26, y: 0.42 },
          { id: 'gt', kind: 'player', code: 'GT', label: 'Guitar', x: 0.76, y: 0.42 },
          { id: 'vx', kind: 'player', code: 'VX', label: 'Vocals', x: 0.5, y: 0.7, lead: true },
          { id: 'w1', kind: 'wedge', x: 0.5, y: 0.9 },
          { id: 'w2', kind: 'wedge', x: 0.26, y: 0.66 },
        ],
      },
    ],
    plot_extras: { full: [{ id: 'r', kind: 'riser', x: 0.5, y: 0.24, width_m: 2.44, depth_m: 2.44, height_m: 0.3 }, { id: 'p', kind: 'power', x: 0.12, y: 0.06, count: 2, amps: 20, label: 'Back wall' }] },
    show_info: { contact_name: 'Leo Marino', contact_role: 'Band leader', contact_phone: '+1 (914) 555-0142', doors: '17:30', curfew: '00:30' },
    inputs: [
      { id: 'c0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta', itemId: 'dr' },
      { id: 'c1', source: 'Snare', mic: 'SM57', kind: 'mic', who: 'Marta', itemId: 'dr' },
      { id: 'c2', source: 'Bass', mic: 'DI', kind: 'di', who: 'Sam', itemId: 'bs' },
      { id: 'c3', source: 'Guitar amp', mic: 'e906', kind: 'mic', who: 'Nico', itemId: 'gt' },
      { id: 'c4', source: 'Lead vocal', mic: 'SM58', kind: 'mic', who: 'Ava', itemId: 'vx' },
    ],
    mixer: 'X32',
    band_brings: ['Backline', 'Vocal mics', 'In-ear rack'],
    venue_provides: ['PA and monitors', 'Two 20 A circuits', 'Drum riser 8 × 8 ft'],
    venue_agreed: false,
  },
};

/** The most a band usually draws: seven players, monitors, packs, stands, power, a riser and 20 channels. */
const fullStage = {
  ...view.stage,
  plots: [
    {
      id: 'full',
      name: 'Full band',
      width_m: 7.3,
      depth_m: 4.9,
      items: [
        { id: 'dr', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.22 },
        { id: 'bs', kind: 'player', code: 'BS', label: 'Bass', x: 0.24, y: 0.3 },
        { id: 'ky', kind: 'player', code: 'KY', label: 'Keys', x: 0.12, y: 0.56 },
        { id: 'gt', kind: 'player', code: 'GT', label: 'Electric guitar', x: 0.76, y: 0.3 },
        { id: 'sx', kind: 'player', code: 'SX', label: 'Sax', x: 0.88, y: 0.56 },
        { id: 'bv', kind: 'player', code: 'BV', label: 'Backing vocals', x: 0.68, y: 0.68 },
        { id: 'vx', kind: 'player', code: 'VX', label: 'Lead vocals', x: 0.42, y: 0.68, lead: true },
        { id: 'w1', kind: 'wedge', x: 0.42, y: 0.92 },
        { id: 'w2', kind: 'wedge', x: 0.68, y: 0.92 },
        { id: 'w3', kind: 'wedge', x: 0.14, y: 0.82 },
        { id: 'di', kind: 'di', x: 0.27, y: 0.6 },
        { id: 's1', kind: 'speaker', x: 0.03, y: 0.9 },
        { id: 's2', kind: 'speaker', x: 0.97, y: 0.9 },
      ],
    },
  ],
  plot_extras: {
    full: [
      { id: 'r', kind: 'riser', x: 0.5, y: 0.22, width_m: 2.44, depth_m: 2.44, height_m: 0.3 },
      { id: 'p1', kind: 'power', x: 0.08, y: 0.08, count: 2, amps: 20 },
      { id: 'p2', kind: 'power', x: 0.92, y: 0.08, count: 2, amps: 20 },
      { id: 'i1', kind: 'iem', x: 0.66, y: 0.14, label: 'Marta' },
      { id: 't1', kind: 'stand', x: 0.55, y: 0.8, label: 'Spare' },
    ],
  },
  inputs: (
    [
      ['Kick', 'dr'], ['Snare', 'dr'], ['Hi-hat', 'dr'], ['Rack tom', 'dr'], ['Floor tom', 'dr'], ['Overhead L', 'dr'], ['Overhead R', 'dr'],
      ['Bass DI', 'bs'], ['Bass amp', 'bs'], ['Guitar L', 'gt'], ['Guitar R', 'gt'], ['Keys L', 'ky'], ['Keys R', 'ky'], ['Sax', 'sx'],
      ['Lead vocal', 'vx'], ['Backing vocal', 'bv'], ['Keys vocal', 'ky'], ['Acoustic', 'di'], ['Tracks', 'di'], ['Click', 'dr'],
    ] as const
  ).map(([source, itemId], i) => ({ id: `c${i}`, source, mic: 'SM58', kind: 'mic' as const, who: '', itemId })),
  monitor_mixes: [
    { id: 'm1', kind: 'wedge', who: 'Ava', wants: 'Voice and keys', itemIds: ['w1'] },
    { id: 'm2', kind: 'wedge', who: 'Jo', wants: 'Voices', itemIds: ['w2'] },
    { id: 'm3', kind: 'wedge', who: 'Kim', wants: 'Keys', itemIds: ['w3'] },
    { id: 'm4', kind: 'iem', who: 'Marta', wants: 'Click and bass', itemIds: ['i1'] },
  ],
};

const given = (answer: 'ok' | 'changes') => ({
  answer,
  name: 'Jane Doyle',
  role: 'Production manager',
  note: answer === 'changes' ? 'We only have two wedges and one 20 A circuit on stage. Can the drums share the back-wall outlet?' : null,
  version: 4,
  at: new Date().toISOString(),
});

let current: ReturnType<typeof given> | null | undefined;

export async function demoRiderRpc(fn: string, body: Record<string, unknown>, state: string): Promise<unknown> {
  if (current === undefined) current = state === 'ok' || state === 'changes' ? given(state) : null;
  const answerState = () => ({ version: 4, open: state !== 'closed', answer: current, answered_version: state === 'changed' && !current ? 3 : null });
  if (fn === 'bw_rider_view') return state === 'closed' ? { ...view, event_date: day(-3) } : state === 'called_off' ? { ...view, called_off: true } : state === 'full' ? { ...view, stage: fullStage } : view;
  if (fn === 'bw_rider_answer_view') return answerState();
  if (fn === 'bw_rider_answer') {
    await new Promise((r) => setTimeout(r, 400));
    current = {
      answer: body.p_answer as 'ok' | 'changes',
      name: String(body.p_name),
      role: String(body.p_role),
      note: (body.p_note as string | null) ?? null,
      version: 4,
      at: new Date().toISOString(),
    };
    return answerState();
  }
  return null;
}
