/**
 * Demo data for development. Dates are relative to "today" so the demo always
 * has a gig today (Stage mode), rehearsals this week and past gigs for finance.
 */
import { isGigType } from '../gigKind';
import { TEMPO_TEST_AUDIO, TEMPO_TEST_MAP } from './fixtures/tempoTestSong';
import { lyricsHash } from '../lineTiming';
import { withSigns } from '../songPage/bandMarks';
import { transposeKey } from '../transpose';
import { listOf, partsOf } from '../plugIn';
export type Row = Record<string, any>;
export type DemoDB = Record<string, Row[]>;

// Unique first segment too, so demo ids look like real, distinct UUIDs.
const id = (n: number) => `${(0x10000000 + n).toString(16)}-0000-4000-8000-${String(n).padStart(12, '0')}`;

import { demoPlanLimits, demoPlanSettings } from './planRows';
import { springGalaDay } from './springGala';
export const IDS = {
  me: id(1),
  marta: id(2),
  jonah: id(3),
  lena: id(4),
  sam: id(5),
  band: id(100),
} as const;

export const DEMO_USER = {
  id: IDS.me,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'demo@example.com',
  email_confirmed_at: '2026-01-10T10:00:00.000Z',
  phone: '',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Leo M.' } as Record<string, any>,
  identities: [],
  created_at: '2026-01-10T10:00:00.000Z',
  updated_at: '2026-01-10T10:00:00.000Z',
};

const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar date, offset by `days` from today, as YYYY-MM-DD. */
const day = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** ISO timestamp `minutes` ago. */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

export const buildSeed = (): DemoDB => {
  const created = ago(60 * 24 * 120);

  const profiles: Row[] = [
    { id: IDS.me, email: 'demo@example.com', full_name: 'Leo M.', avatar_url: null, role: 'admin', instrument: 'Vocals', phone: '+1 917 555 0101', bio: 'Lead vocals and band leader.', location: 'Brooklyn, NY', timezone: 'America/New_York', preferred_language: 'en', sub_tier: 'unlimited', user_mode: 'band', notification_preferences: {} },
    { id: IDS.marta, email: 'marta@example.com', full_name: 'Marta C.', avatar_url: null, role: 'member', instrument: 'Drums', phone: null, bio: 'Drummer for 12 years, funk and soul. Also plays percussion.', sub_tier: 'free_member', user_mode: 'member' },
    { id: IDS.jonah, email: 'jonah@example.com', full_name: 'Jonah R.', avatar_url: null, role: 'member', instrument: 'Bass', phone: null, sub_tier: 'free_member', user_mode: 'member' },
    { id: IDS.lena, email: 'lena@example.com', full_name: 'Lena P.', avatar_url: null, role: 'member', instrument: 'Keys', phone: null, sub_tier: 'free_member', user_mode: 'member' },
    { id: IDS.sam, email: 'sam@example.com', full_name: 'Sam O.', avatar_url: null, role: 'member', instrument: 'Guitar', phone: null, sub_tier: 'free_member', user_mode: 'member' },
  ].map((p) => ({ created_at: created, updated_at: created, ...p }));

  const bands: Row[] = [
    {
      id: IDS.band, name: 'Velvet Static', slug: 'velvet-static', logo_url: null, cover_url: null,
      // Live mode count-in (350): the app counts, 1 2 3 4.
      count_in_by: 'app',
      // What a new gig needs, by kind (364): nothing changed yet.
      gig_not_needed: {},
      description: 'Five-piece soul & funk cover band for weddings, clubs and corporate nights.',
      genre: 'Soul / Funk', location: 'Brooklyn, NY', plan: 'unlimited', created_by: IDS.me,
      created_at: created, updated_at: created, standard_lineup_size: 5,
      core_musician_fee: 250, additional_musician_fee: 200, ceremony_musician_fee: 150, cocktail_musician_fee: 120,
      dj_hourly_rate: 80, production_standard_fee: 400, production_pro_fee: 900, production_extra_location_fee: 150,
      travel_rate_per_km: 0.45, home_base_address: '48 Ingraham St, Brooklyn, NY', home_base_latitude: 40.7068, home_base_longitude: -73.9339,
      pricing_currency: 'USD', pricing_rules: {}, extra_services: [], contact_email: 'booking@velvetstatic.example',
      signer_name: 'Leo M.', signer_role: 'Band leader', default_payment_terms: '30% deposit, balance on the day',
      // Pricing → Payment (admins only, 077): the final balance offers these (168).
      pricing_settings: {
        // The money the admin sees comes from here (src/lib/services/pricing.ts), not pricing_currency.
        currency: 'USD',
        // A New York band: its quotes say "Sales tax", never VAT (quoteTax.ts).
        country: 'US',
        // No VAT on a US band's quotes (the app's default is 21 %).
        default_vat_rate: 0,
        // Stripe's published test account and routing numbers: not a real account.
        bank_region: 'us', bank_account_holder: 'Velvet Static LLC', bank_account_number: '000123456789',
        bank_routing_number: '110000000', bank_name: 'Demo Bank', stripe_payment_link: 'https://buy.stripe.com/test_velvetstatic',
      },
    },
  ];

  const members = [
    { u: IDS.me, role: 'admin', instrument: 'Vocals', fee: 300 },
    { u: IDS.marta, role: 'member', instrument: 'Drums', fee: 250 },
    { u: IDS.jonah, role: 'member', instrument: 'Bass', fee: 250 },
    { u: IDS.lena, role: 'member', instrument: 'Keys', fee: 250 },
    { u: IDS.sam, role: 'member', instrument: 'Guitar', fee: 250 },
  ];
  const band_members: Row[] = members.map((m, i) => ({
    id: id(200 + i), band_id: IDS.band, user_id: m.u, role: m.role, instrument: m.instrument,
    stage_name: null, default_fee: m.fee, is_active: true, joined_at: created, created_at: created,
  }));

  const songList: [string, string, number, number, string][] = [
    ['Superstition', 'Stevie Wonder', 245, 100, 'Ebm'],
    ['September', 'Earth, Wind & Fire', 215, 126, 'Ab'],
    ['Valerie', 'Amy Winehouse', 233, 112, 'Eb'],
    ['Uptown Funk', 'Mark Ronson ft. Bruno Mars', 270, 115, 'Dm'],
    ['Signed, Sealed, Delivered', 'Stevie Wonder', 160, 108, 'F'],
    ["Ain't No Mountain High Enough", 'Marvin Gaye & Tammi Terrell', 152, 130, 'Eb'],
    ['Get Lucky', 'Daft Punk', 248, 116, 'Bm'],
    ['Respect', 'Aretha Franklin', 148, 115, 'C'],
    ['Treasure', 'Bruno Mars', 178, 116, 'F'],
    ['Le Freak', 'Chic', 215, 120, 'Am'],
    ['I Wish', 'Stevie Wonder', 252, 106, 'Ebm'],
    ['Crazy in Love', 'Beyoncé', 236, 99, 'Dm'],
    ['Rehab', 'Amy Winehouse', 214, 144, 'C'],
    ['Long Train Runnin\'', 'The Doobie Brothers', 210, 115, 'Gm'],
  ];
  const songs: Row[] = songList.map(([title, artist, duration_seconds, bpm, key], i) => ({
    id: id(300 + i), band_id: IDS.band, title, artist, duration_seconds, bpm, key, genre: 'Soul / Funk',
    category: 'repertoire', status: 'ready', priority: 'normal', times_played: 12 - (i % 6), added_by: IDS.me,
    // Live mode (171): defaults; "Crazy in Love" is played with its backing track (no count-in).
    time_signature: null, count_in_bars: 1, pickup_beats: 0, backing_track: title === 'Crazy in Love', line_timing: null,
    created_at: created, updated_at: created,
  }));

  // A made-up song with made-up lyrics (never real lyrics in the demo), and
  // members' suggestions for the admin to review (108). Its sections are in
  // English and its writer is made up too (12-14 store capture: "[Strofa]",
  // "Rit.:" and "The Demo Band" showed in the screenshots).
  const HARBOR_WRITER = 'Nora Whitfield';
  // The other made-up songs get made-up credits too, never "The Demo Band" (12-14 follow-up).
  const PAPER_BOATS_WRITER = 'June Calloway';
  const LANTERN_STREET_WRITER = 'Marlowe & Pine';
  const FERRY_LIGHTS_WRITER = 'Theo Castellan';
  const HARBOR_LIGHTS = [
    '# Verse 1',
    'G              D',
    'Harbor lights are burning low',
    'Em             C',
    'Every boat is coming home',
    '',
    '# Chorus',
    'C          D           G',
    'Sing it slow, sing it clear',
    '',
    '# Verse 2',
    'Salt and silver on the shore',
    'Nobody waits here anymore',
  ].join('\n');
  const HARBOR_CHART = {
    v: 1, source: 'ireal', title: 'Harbor Lights', composer: HARBOR_WRITER, style: 'Soul Ballad', key: 'G', bpm: 88, time: '4/4',
    sections: [
      // Repeats, segno / coda and a D.S.: the chart's symbols (src/lib/musicSymbols.ts) in the demo.
      { label: 'A', bars: [{ chords: ['G'], repeatStart: true, segno: true }, { chords: ['D'] }, { chords: ['E-'] }, { chords: ['C'], repeatEnd: true, text: '2x' }] },
      { label: 'B', bars: [{ chords: ['C'] }, { chords: ['%'], coda: true }, { chords: ['D'], fermata: true, text: 'D.S. al Coda' }, { chords: ['G'], coda: true, final: true }] },
    ],
  };
  const PAPER_BOATS = [
    '# Verse 1',
    '[C]Paper boats on the [G]river',
    '[Am]Lanterns in the [F]rain',
    '[C]Every light is a [G]letter',
    '[F]Nobody signs their [G]name',
    '',
    '# Chorus',
    '[F]Hold the [G]line, hold the [C]line',
    '[F]Morning comes in [G]time',
  ].join('\n');
  // Live-ready songs (docs/plans/live-ready-songs.md): a made-up song in the editor's own format, a chord
  // row at the top of each section, with a track and bar 1 set (the tempo test's track: 8 bars at 120,
  // then 8 at 92 from its tempo map). In Live its chords light bar by bar while the band sings.
  const FERRY_LIGHTS = [
    '# Verse',
    '♪ [C] [F] [G] [C]',
    'Ferry lights across the water',
    'Staten Island fading slow',
    'Every horn a little louder',
    'Calling everyone I know',
    '',
    '# Chorus',
    '♪ [Am] [F] [C] [G]',
    'Hold the rail and sing it',
    'Hold the rail and sing it home',
    'Hold the rail and sing it',
    'All the way back home',
  ].join('\n');
  // A made-up song with made-up words that closes both setlists (12-14 follow-up: no demo setlist had a
  // song with lyrics, so Live only showed covers with an empty Lyrics & chords view). It goes last, so the
  // running order the Academy captures and the e2e suite step through stays the same.
  const BAY_RIDGE = [
    '# Verse 1',
    '[G]Coat on the [D]hook and the [Em]lights turned [C]low',
    '[G]Platform is [D]empty, the [C]last one to [D]go',
    '',
    '# Chorus',
    '[C]Leave the porch [D]light on a [G]little while [Em]more',
    '[C]Last train to [D]Bay Ridge, [G]rolling to your door',
    '',
    '# Verse 2',
    '[G]Fourth Avenue [D]humming a [Em]song of its [C]own',
    '[G]Every stop [D]closer, the [C]city goes [D]slow',
    '',
    '# Bridge',
    '[Em]Nine more [D]stations and a [C]paper [G]cup',
    '[Em]Coffee gone [D]cold while the [C]river comes [D]up',
    '',
    '# Chorus',
    '[C]Leave the porch [D]light on a [G]little while [Em]more',
    '[C]Last train to [D]Bay Ridge, [G]rolling to your door',
  ].join('\n');
  songs.push(
    {
      id: id(354), band_id: IDS.band, title: 'Last Train to Bay Ridge', artist: HARBOR_WRITER, duration_seconds: 222, bpm: 108, key: 'G',
      genre: 'Soul / Funk', category: 'repertoire', status: 'ready', priority: 'normal', times_played: 5, added_by: IDS.me,
      lyrics: BAY_RIDGE, time_signature: '4/4', count_in_bars: 1, pickup_beats: 0, backing_track: false, line_timing: null,
      // What the band wrote on it: soft from the first word, the bridge without drums, a stop on its last one.
      band_marks: withSigns(null, BAY_RIDGE, [{ l: 1, w: 0, t: 'Soft' }, { l: 9, w: -1, t: 'Drums out' }, { l: 11, w: 7, t: 'Stop' }]),
      created_at: created, updated_at: created,
    },
    {
      id: id(353), band_id: IDS.band, title: 'Ferry Lights', artist: FERRY_LIGHTS_WRITER, duration_seconds: 32, bpm: 120, key: 'C',
      genre: 'Soul / Funk', category: 'repertoire', status: 'ready', priority: 'normal', times_played: 1, added_by: IDS.me,
      lyrics: FERRY_LIGHTS, time_signature: '4/4', count_in_bars: 1, pickup_beats: 0, backing_track: true,
      // Its lines tapped along with the track (Sync lines): a line every 2 bars, through the tempo change.
      line_timing: { v: 1, hash: lyricsHash(FERRY_LIGHTS), at: [0, 0, 8, 16, 24, 32, 32, 40, 48, 56], mode: 'tap' },
      audio_url: TEMPO_TEST_AUDIO, first_downbeat_ms: 1000, tempo_map: TEMPO_TEST_MAP, created_at: created, updated_at: created,
    },
    {
      id: id(350), band_id: IDS.band, title: 'Paper Boats', artist: PAPER_BOATS_WRITER, duration_seconds: 214, bpm: 96, key: 'C',
      genre: 'Soul / Funk', category: 'repertoire', status: 'ready', priority: 'normal', times_played: 3, added_by: IDS.me,
      lyrics: PAPER_BOATS, notes: 'Capo 2 on acoustic.', created_at: created, updated_at: created,
    },
    {
      // Made-up song with an iReal-style chart, lyrics pasted as "chords over words" in the wrong key (chord editor checks).
      id: id(352), band_id: IDS.band, title: 'Harbor Lights', artist: HARBOR_WRITER, duration_seconds: 201, bpm: 88, key: 'G',
      genre: 'Soul / Funk', category: 'repertoire', status: 'learning', priority: 'normal', times_played: 0, added_by: IDS.me,
      lyrics: HARBOR_LIGHTS, chord_chart: HARBOR_CHART, created_at: created, updated_at: created,
    },
    {
      id: id(351), band_id: IDS.band, title: 'Lantern Street', artist: LANTERN_STREET_WRITER, duration_seconds: 188, bpm: 104, key: 'G',
      genre: 'Soul / Funk', category: 'repertoire', status: 'suggested', priority: 'medium', times_played: 0, added_by: IDS.sam,
      created_at: ago(60 * 26), updated_at: ago(60 * 26),
    },
  );
  const song_suggestions: Row[] = [
    {
      id: id(3000), band_id: IDS.band, song_id: id(350), song_title: 'Paper Boats', kind: 'lyrics',
      proposed: { lyrics: PAPER_BOATS.replace('[Am]Lanterns in the [F]rain', '[Am]Lanterns in the [F]snow').replace('[F]Nobody signs their [G]name', '[F]Nobody [Dm]signs their [G]name') },
      original: { lyrics: PAPER_BOATS, chord_chart: null }, message: 'We always sing “snow” live, and Lena plays a Dm there.',
      status: 'pending', reason: null, applied: null, created_by: IDS.marta, created_at: ago(60 * 3), reviewed_by: null, reviewed_at: null,
    },
    {
      id: id(3001), band_id: IDS.band, song_id: id(350), song_title: 'Paper Boats', kind: 'note',
      proposed: { note: 'Last chorus twice, then stop on the downbeat.' }, original: { notes: 'Capo 2 on acoustic.' }, message: null,
      status: 'pending', reason: null, applied: null, created_by: IDS.jonah, created_at: ago(60 * 9), reviewed_by: null, reviewed_at: null,
    },
    {
      id: id(3002), band_id: IDS.band, song_id: id(351), song_title: 'Lantern Street', kind: 'new_song', proposed: {}, original: {}, message: null,
      status: 'pending', reason: null, applied: null, created_by: IDS.sam, created_at: ago(60 * 26), reviewed_by: null, reviewed_at: null,
    },
  ];

  const bayRidge = songs.find((s) => s.id === id(354))!;
  const setlist_songs: Row[] = [
    ...[...songs.slice(0, 10), bayRidge].map((s, i) => ({ id: id(500 + i), setlist_id: id(400), song_id: s.id, position: i + 1, set_number: i < 4 ? 1 : i < 8 ? 2 : 3, notes: null, created_at: created,
      // Two of them in a key only this setlist plays: up two semitones, down one (330).
      ...(i === 1 ? { key: 'Bb' } : i === 2 ? { key: 'D' } : {}) })),
    ...[...songs.slice(4, 12), bayRidge].map((s, i) => ({ id: id(520 + i), setlist_id: id(401), song_id: s.id, position: i + 1, set_number: 1, notes: null, created_at: created })),
    // 120: the rehearsals have songs (before: "No songs yet").
    ...[...songs.slice(0, 3), bayRidge].map((s, i) => ({ id: id(540 + i), setlist_id: id(402), song_id: s.id, position: i + 1, set_number: 1, notes: null, created_at: created })),
    ...[...songs.slice(10, 12), bayRidge].map((s, i) => ({ id: id(550 + i), setlist_id: id(403), song_id: s.id, position: i + 1, set_number: 1, notes: null, created_at: created })),
  ];
  // Counters from the rows themselves, so they never drift from what the list holds.
  const listStats = (setlistId: string) => {
    const rows = setlist_songs.filter((r) => r.setlist_id === setlistId);
    const total = rows.reduce((sum, r) => sum + Number(songs.find((s) => s.id === r.song_id)?.duration_seconds ?? 0), 0);
    return { song_count: rows.length, total_duration_seconds: total };
  };
  const setlists: Row[] = [
    { id: id(400), band_id: IDS.band, name: 'Rooftop set', description: 'Two sets, dance-heavy second half', is_template: false, ...listStats(id(400)), created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(401), band_id: IDS.band, name: 'Wedding — dinner + party', description: null, is_template: true, ...listStats(id(401)), created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(402), band_id: IDS.band, name: 'Weekly rehearsal', description: 'Wedding dance block', is_template: false, ...listStats(id(402)), created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(403), band_id: IDS.band, name: 'New songs rehearsal', description: null, is_template: false, ...listStats(id(403)), created_by: IDS.me, created_at: created, updated_at: created },
  ];

  const ev = (n: number, e: Row): Row => ({
    id: id(600 + n), band_id: IDS.band, status: 'confirmed', currency: 'USD', venue_country: 'United States',
    created_by: IDS.me, created_at: created, updated_at: created, payment_status: 'pending',
    deposit_paid: false, attachments: [], is_recurring: false, ...e,
  });
  const events: Row[] = [
    ev(0, { title: 'Rooftop Session', event_type: 'gig', event_date: day(0), load_in_time: '17:00', soundcheck_time: '18:30', start_time: '21:00', end_time: '23:30', venue_name: 'Aurora Rooftop', venue_address: '212 Water St', venue_city: 'Brooklyn', fee: 1800, setlist_id: id(400), dress_code: 'All black', client_name: 'Aurora Events', client_email: 'events@aurora.example', notes: 'Ask for the venue manager at the door.', set_count: 3, performance_minutes: 135, arrival_notes: 'Back courtyard, side door', on_site: ['pa', 'drums'] }),
    ev(1, { title: 'Weekly rehearsal', event_type: 'rehearsal', event_date: day(1), start_time: '19:00', end_time: '22:00', venue_name: 'Blackbox Studios', venue_address: '48 Ingraham St', venue_city: 'Brooklyn', fee: null,
      // 190: a rehearsal for the wedding (its sub is asked to it); 120: songs and a note.
      for_event_id: id(602), setlist_id: id(402), notes: 'Run the dance block twice. Marta counts in September.' }),
    ev(2, { title: 'Hudson Valley Wedding', event_type: 'gig', quote_id: id(902), event_date: day(5), load_in_time: '15:00', soundcheck_time: '16:30', start_time: '20:30', end_time: '00:30', venue_name: 'Glenwood Manor', venue_address: '14 Orchard Rd', venue_city: 'Rhinebeck', fee: 3200, setlist_id: id(401), dress_code: 'Suits', set_count: 3, performance_minutes: 135, meal_included: true, meal_time: '19:00', meal_place: 'Barn kitchen', client_name: 'Emma Parker', deposit_amount: 960, deposit_paid: true, deposit_paid_on: day(-15), payment_status: 'partial' }),
    ev(3, { title: 'New songs rehearsal', event_type: 'rehearsal', event_date: day(8), start_time: '18:30', end_time: '21:30', venue_name: 'Blackbox Studios', venue_city: 'Brooklyn', fee: null,
      setlist_id: id(403), notes: 'Charts for the new songs are in the folder. Bring a pencil.' }),
    ev(4, { title: 'Jazz Club Night', event_type: 'gig', status: 'tentative', event_date: day(14), load_in_time: '19:00', soundcheck_time: '20:00', start_time: '22:00', end_time: '01:00', venue_name: 'Blue Lantern', venue_address: '88 Bleecker St', venue_city: 'New York', fee: 1400 }),
    ev(5, { title: 'Tech Summit Afterparty', event_type: 'gig', event_date: day(27), load_in_time: '16:00', soundcheck_time: '17:30', start_time: '21:00', end_time: '23:00', venue_name: 'Pier 17 Loft', venue_city: 'New York', fee: 4500, client_name: 'Northwind Conferences' }),
    ev(6, { title: 'Uptown Fest Opening', event_type: 'gig', status: 'completed', event_date: day(-6), start_time: '20:00', end_time: '22:00', venue_name: 'Riverside Arts Hall', venue_city: 'Hoboken', fee: 1500, payment_status: 'paid', deposit_paid: true, deposit_paid_on: day(-5), paid_on: day(-5), client_name: 'Hoboken Arts Council' }),
    ev(7, { title: 'Private party — Montauk', event_type: 'gig', status: 'completed', event_date: day(-19), start_time: '21:00', end_time: '00:00', venue_name: 'Dune House', venue_city: 'Montauk', fee: 2200, client_name: 'Alex Rivera',
      // Plan F6: the deposit came in, the rest is late (Analytics → clients who owe).
      deposit_amount: 700, deposit_paid: true, deposit_paid_on: day(-40), payment_status: 'partial' }),
    ev(8, { band_id: null, title: 'Vocal lesson', event_type: 'other', event_date: day(3), start_time: '11:00', end_time: '12:00', venue_name: 'Astoria Voice Studio', venue_city: 'Queens', fee: null }),
    // Block 7 (case 187): an older year in "My money", two years back.
    ev(10, { title: 'Brooklyn Bowl Holiday Show', event_type: 'gig', status: 'completed', event_date: `${new Date().getFullYear() - 2}-12-12`, start_time: '21:00', end_time: '23:30', venue_name: 'Brooklyn Bowl', venue_city: 'Brooklyn', fee: 1200, payment_status: 'paid', paid_on: `${new Date().getFullYear() - 2}-12-14`, client_name: 'Brooklyn Bowl' }),
  ];

  const paidRow = (daysAgo: number, method: string, note: string | null = null) => ({
    paid_at: ago(60 * 24 * daysAgo), paid_method: method, paid_on: day(-daysAgo), paid_note: note,
  });
  const payoutOf = (eventId: string, userId: string) => {
    if (eventId === id(607)) return paidRow(17, userId === IDS.sam ? 'venmo' : 'zelle');
    // Settled long ago: no "Payouts due" for the old show.
    if (eventId === id(610)) return { paid_at: `${new Date().getFullYear() - 2}-12-15T15:00:00.000Z`, paid_method: 'zelle', paid_on: `${new Date().getFullYear() - 2}-12-15`, paid_note: null };
    if (eventId === id(602) && userId === IDS.marta) return paidRow(2, 'zelle', 'Advance from the deposit');
    if (eventId === id(602) && userId === IDS.jonah) return paidRow(1, 'cash');
    return { paid_at: null, paid_method: null, paid_on: null, paid_note: null };
  };
  const event_members: Row[] = [];
  let em = 0;
  for (const e of events) {
    if (!e.band_id) continue;
    for (const m of members) {
      const pendingForMe = e.id === id(604) && m.u === IDS.me;
      const declined = e.id === id(604) && m.u === IDS.lena;
      event_members.push({
        id: id(700 + em++), event_id: e.id, user_id: m.u,
        status: pendingForMe ? 'pending' : declined ? 'declined' : 'confirmed',
        fee: isGigType(e.event_type) ? m.fee : null, role: m.instrument, notes: null,
        responded_at: pendingForMe ? null : created, created_at: created,
        // Montauk is settled; Uptown Fest still shows "Payouts due" on Home.
        // Plan F3: a payout says how and when. The wedding paid two musicians
        // ahead from the deposit (Zelle, cash); the others are still pending.
        ...payoutOf(e.id, m.u),
      });
    }
  }

  // 178: Jazz Club Night is a possible gig: what the members answered about the date.
  const event_hold_answers: Row[] = ([[IDS.marta, 'free'], [IDS.jonah, 'free'], [IDS.lena, 'busy']] as const).map(([user_id, answer]) => ({
    event_id: id(604), user_id, answer, answered_at: created,
  }));

  // M1 (221): how each musician wants to be paid (the demo user has not said yet).
  const member_payout_prefs: Row[] = [
    { user_id: IDS.marta, method: 'venmo', handle: 'marta-c', updated_at: created },
    { user_id: IDS.jonah, method: 'zelle', handle: 'jonah.r@example.com', updated_at: created },
    { user_id: IDS.lena, method: 'paypal', handle: 'lenap', updated_at: created },
    { user_id: IDS.sam, method: 'cash', handle: null, updated_at: created },
  ];

  const rehearsal_setlist: Row[] = songs.slice(10, 14).map((s, i) => ({
    id: id(800 + i), event_id: id(601), song_id: s.id, title: s.title, artist: s.artist, position: i + 1,
    notes: i === 0 ? 'Work on the bridge harmonies' : null, bpm: s.bpm, key: s.key, duration_seconds: s.duration_seconds, created_at: created,
  }));
  const rehearsal_tasks: Row[] = [
    { id: id(820), event_id: id(601), title: 'Learn horn lines for "I Wish"', description: null, task_type: 'practice', assigned_to: IDS.lena, assignee_ids: [IDS.lena], required: false, status: 'pending', is_completed: false, created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(821), event_id: id(601), title: 'Bring the new in-ear mixer', description: null, task_type: 'gear', assigned_to: IDS.me, assignee_ids: [IDS.me], required: false, status: 'pending', is_completed: false, due_date: day(1), created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(822), event_id: id(603), title: 'Print charts for the new songs', description: null, task_type: 'other', assigned_to: IDS.marta, assignee_ids: [IDS.marta], required: false, status: 'pending', is_completed: false, created_by: IDS.me, created_at: created, updated_at: created },
  ];
  const song_proposals: Row[] = [
    { id: id(840), band_id: IDS.band, event_id: null, title: 'Feel It Still', artist: 'Portugal. The Man', proposed_by: IDS.jonah, reason: 'Great for the cocktail hour', status: 'pending', votes_up: 3, votes_down: 0, votes_yes: 3, votes_no: 0, created_at: ago(60 * 30), updated_at: ago(60 * 30) },
    { id: id(841), band_id: IDS.band, event_id: null, title: 'Golden', artist: 'Harry Styles', proposed_by: IDS.lena, reason: null, status: 'pending', votes_up: 1, votes_down: 1, votes_yes: 1, votes_no: 1, created_at: ago(60 * 50), updated_at: ago(60 * 50) },
  ];

  // The wedding quote's story (gate 12-03): sent, opened, accepted 20 days ago (inside the
  // finance card's 30 days), contract signed the day after, deposit paid five days later.
  const weddingSent = ago(60 * 24 * 25);
  const weddingViewed = ago(60 * 24 * 24);
  const weddingAccepted = ago(60 * 24 * 20);
  /** "Q-2027-0013": the year is the one the quote was made in, as the app numbers them. */
  const quoteNo = (n: number, at: string) => `Q-${new Date(at).getFullYear()}-${String(n + 12).padStart(4, '0')}`;
  const GALA_NO = quoteNo(1, ago(60 * 24 * 3)), WEDDING_NO = quoteNo(2, weddingSent);
  const q = (n: number, x: Row): Row => {
    const subtotal = x.base_fee + (x.travel_fee || 0) + (x.sound_fee || 0);
    // A New York band: no VAT on its quotes.
    const vat = 0;
    return {
      id: id(900 + n), band_id: IDS.band, quote_number: quoteNo(n, x.sent_at ?? ago(60 * 24 * (10 - n))), currency: 'USD',
      performance_type: 'full_band', set_duration_minutes: 45, number_of_sets: 3, break_duration_minutes: 15,
      genres: ['Soul', 'Funk'], vat_rate: 0, vat_exempt: true, reverse_charge: false, discount_type: null, discount_value: 0,
      discount_amount: 0, subtotal, net_amount: subtotal, vat_amount: vat, total: subtotal + vat,
      deposit_required: true, deposit_percentage: 30, payment_methods: ['bank_transfer'], custom_items: [],
      created_by: IDS.me, created_at: ago(60 * 24 * (10 - n)), updated_at: ago(60 * 24 * (10 - n)), ...x,
    };
  };
  const quotes: Row[] = [
    q(0, { status: 'draft', client_name: 'Rachel Kim', client_email: 'rachel.kim@example.com', event_name: '40th birthday party', event_type: 'private', event_date: day(40), venue_name: 'Greenpoint Loft', venue_city: 'Brooklyn', guest_count: 80, base_fee: 1600, travel_fee: 0, sound_included: true, sound_fee: 300, valid_until: day(20) }),
    q(1, { status: 'negotiating', client_name: 'Northwind Conferences', client_email: 'ops@northwind.example', event_name: 'Spring gala', event_type: 'corporate', event_date: springGalaDay(), venue_name: 'Liberty Hall', venue_city: 'Jersey City', guest_count: 300, base_fee: 3800, travel_fee: 0, sound_included: true, sound_fee: 900, sent_at: ago(60 * 24 * 3), valid_until: day(14) }),
    q(2, { status: 'accepted', client_name: 'Emma Parker', client_email: 'emma.parker@example.com', event_name: 'Hudson Valley Wedding', event_type: 'wedding', event_date: day(5), venue_name: 'Glenwood Manor', venue_city: 'Rhinebeck', guest_count: 140, base_fee: 2800, travel_fee: 0, sound_included: true, sound_fee: 400, created_at: ago(60 * 24 * 26), updated_at: weddingAccepted, sent_at: weddingSent, responded_at: weddingAccepted, response_type: 'accepted', converted_to_event_id: id(602) }),
  ];

  const transactions: Row[] = [
    { id: id(1000), band_id: IDS.band, title: 'Uptown Fest Opening', amount: 1500, type: 'income', category: 'gig', event_id: id(606), date: day(-5), created_by: IDS.me },
    { id: id(1001), band_id: IDS.band, title: 'Montauk party deposit', amount: 700, type: 'income', category: 'deposit', event_id: id(607), date: day(-40), created_by: IDS.me },
    { id: id(1002), band_id: IDS.band, title: 'Wedding deposit', amount: 960, type: 'income', category: 'deposit', event_id: id(602), date: day(-30), created_by: IDS.me },
    { id: id(1003), band_id: IDS.band, title: 'Rehearsal room (monthly)', amount: 320, type: 'expense', category: 'rehearsal', date: day(-12), created_by: IDS.me },
    { id: id(1004), band_id: IDS.band, title: 'Van rental', amount: 180, type: 'expense', category: 'travel', event_id: id(607), date: day(-19), created_by: IDS.me },
  ].map((t) => ({ created_at: created, updated_at: created, description: null, ...t }));

  const chats: Row[] = [
    { id: id(1100), band_id: IDS.band, event_id: null, type: 'band', name: 'Velvet Static', created_by: IDS.me, created_at: created, updated_at: ago(12) },
    { id: id(1101), band_id: IDS.band, event_id: id(600), type: 'event', name: 'Rooftop Session', created_by: IDS.me, created_at: created, updated_at: ago(45) },
    { id: id(1102), band_id: IDS.band, event_id: null, type: 'direct', name: null, created_by: IDS.marta, created_at: created, updated_at: ago(60 * 4) },
  ];
  const chat_participants: Row[] = [
    ...members.map((m, i) => ({ id: id(1200 + i), chat_id: id(1100), user_id: m.u, last_read_at: m.u === IDS.me ? ago(60) : ago(5), muted: false, joined_at: created })),
    ...members.map((m, i) => ({ id: id(1210 + i), chat_id: id(1101), user_id: m.u, last_read_at: ago(30), muted: false, joined_at: created })),
    { id: id(1220), chat_id: id(1102), user_id: IDS.me, last_read_at: ago(60 * 4), last_delivered_at: ago(60 * 4), muted: false, joined_at: created },
    // Marta's phone got the reply (✓✓ grey) but she hasn't opened it yet.
    { id: id(1221), chat_id: id(1102), user_id: IDS.marta, last_read_at: ago(60 * 5), last_delivered_at: ago(60 * 3), muted: false, joined_at: created },
  ];
  const msg = (n: number, chat: string, sender: string, content: string, minutesAgo: number): Row => ({
    id: id(1300 + n), chat_id: chat, band_id: IDS.band, sender_id: sender, content, message_type: 'text',
    attachments: [], metadata: {}, edited: false, deleted: false, created_at: ago(minutesAgo),
  });
  const messages: Row[] = [
    msg(0, id(1100), IDS.jonah, 'Load-in is at 5 PM today, right?', 180),
    msg(1, id(1100), IDS.me, 'Yes, 5 PM sharp. Soundcheck at 6:30.', 170),
    msg(2, id(1100), IDS.lena, 'I\'ll bring the Nord and the spare stand.', 95),
    msg(3, id(1100), IDS.sam, 'Can we open with Superstition tonight?', 40),
    msg(4, id(1100), IDS.marta, '+1, then straight into September!', 12),
    msg(5, id(1101), IDS.me, 'Setlist is attached to the event, check the second set order.', 45),
    msg(6, id(1102), IDS.marta, 'Do you have the click track for the new arrangement?', 60 * 5),
    msg(7, id(1102), IDS.me, 'Yes, sending it tonight with the stems.', 60 * 4),
  ];

  // A member's hold notice for Jazz Club Night (178): day, time, place only.
  const holdDay = new Date(`${day(14)}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
  const notifications: Row[] = [
    { id: id(1405), user_id: IDS.me, band_id: IDS.band, type: 'date_hold', title: 'Possible gig – keep the date free', body: `${holdDay} · 22:00–01:00 · Blue Lantern, New York. Are you free?`, data: { server: true, kind: 'hold', event_id: id(604), band_id: IDS.band, event_date: day(14), tag: `hold-${id(604)}` }, read: false, priority: 'high', reference_id: id(604), reference_type: 'date_hold', created_at: ago(60 * 2) },
    { id: id(1400), user_id: IDS.me, band_id: IDS.band, type: 'event_invite', title: 'Availability check: Jazz Club Night', body: 'Jazz Club Night is still a quote: the client hasn\'t accepted. Are you available?', data: { event_id: id(604), event_title: 'Jazz Club Night', event_type: 'gig', tentative: true, requires_rsvp: true }, read: false, priority: 'high', reference_id: id(604), reference_type: 'event', created_at: ago(60 * 2) },
    { id: id(1401), user_id: IDS.me, band_id: IDS.band, type: 'chat_message', title: 'Marta C.', body: '+1, then straight into September!', data: { chat_id: id(1100) }, read: false, priority: 'normal', reference_id: id(1100), reference_type: 'chat', created_at: ago(12) },
    { id: id(1402), user_id: IDS.me, band_id: IDS.band, type: 'rehearsal_poll', title: 'Vote on rehearsal dates', body: 'Jonah proposed 3 dates for next week.', data: { poll_id: id(1500) }, read: false, priority: 'normal', reference_id: id(1500), reference_type: 'rehearsal_poll', created_at: ago(60 * 20) },
    { id: id(1404), user_id: IDS.me, band_id: IDS.band, type: 'song_suggestion', title: 'Lyrics correction · Paper Boats', body: 'Marta C. suggests a correction to the lyrics.', data: { suggestion_id: id(3000), song_id: id(350), kind: 'lyrics' }, read: false, priority: 'normal', reference_id: id(3000), reference_type: 'song_suggestion', created_at: ago(60 * 3) },
    { id: id(1403), user_id: IDS.me, band_id: IDS.band, type: 'quote_accepted', title: 'Emma Parker accepted the quote', body: 'Hudson Valley Wedding · $3,200.00', data: { quote_id: id(902), kind: 'accepted', eventTitle: 'Hudson Valley Wedding', ref: WEDDING_NO, accepted_name: 'Emma Parker', total: '$3,200.00' }, read: true, priority: 'normal', reference_id: id(902), reference_type: 'quote', created_at: weddingAccepted },
  ].map((n) => ({ archived: false, read_at: null, ...n }));

  const rehearsal_polls: Row[] = [
    { id: id(1500), band_id: IDS.band, created_by: IDS.jonah, creator_role: 'member', title: 'Extra rehearsal next week', notes: 'Need to tighten the wedding set.', status: 'polling', for_event_id: id(602), confirmed_event_id: null, created_at: ago(60 * 20), updated_at: ago(60 * 20) },
  ];
  const rehearsal_poll_options: Row[] = [
    { id: id(1510), poll_id: id(1500), proposed_date: day(9), start_time: '19:00', end_time: '22:00', created_at: ago(60 * 20) },
    { id: id(1511), poll_id: id(1500), proposed_date: day(10), start_time: '19:00', end_time: '22:00', created_at: ago(60 * 20) },
    { id: id(1512), poll_id: id(1500), proposed_date: day(12), start_time: '15:00', end_time: '18:00', created_at: ago(60 * 20) },
  ];
  // 285: the wedding's booked sub answered too.
  const rehearsal_poll_sub_answers: Row[] = [
    { poll_id: id(1500), request_id: id(2200), option_ids: [id(1510), id(1511)], answered_at: ago(60 * 6) },
  ];
  const rehearsal_poll_votes: Row[] = [
    { id: id(1520), poll_id: id(1500), option_id: id(1510), user_id: IDS.jonah, created_at: ago(60 * 19) },
    { id: id(1521), poll_id: id(1500), option_id: id(1510), user_id: IDS.marta, created_at: ago(60 * 10) },
    { id: id(1522), poll_id: id(1500), option_id: id(1511), user_id: IDS.lena, created_at: ago(60 * 8) },
  ];

  const task_templates: Row[] = [
    { id: id(1600), band_id: IDS.band, name: 'Wedding day checklist', description: 'Contract, deposit, first-dance file, load-in', category: 'wedding', tasks: [{ id: 't1', title: 'Contract signed', dueOffset: -30, required: true }, { id: 't2', title: 'Deposit received', dueOffset: -30, required: true }, { id: 't3', title: 'First-dance file from the couple', dueOffset: -14, required: true }, { id: 't4', title: 'Confirm load-in time', dueOffset: -3, required: true }, { id: 't5', title: 'Charge in-ears', dueOffset: -1, required: true }, { id: 't6', title: 'Send final invoice', dueOffset: 1, required: false }], is_default: true, created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(1601), band_id: IDS.band, name: 'Corporate event prep', description: 'Invoice details, AV check, dress code', category: 'corporate', tasks: [{ id: 't1', title: 'Collect invoice details', dueOffset: -14, required: true }, { id: 't2', title: 'AV check with the venue', dueOffset: -5, required: true }, { id: 't3', title: 'Confirm dress code', dueOffset: -3, required: false }], is_default: false, created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(1602), band_id: IDS.band, name: 'Before every rehearsal', description: 'Charts, click tracks, room booking', category: 'rehearsal', tasks: [{ id: 't1', title: 'Book the room', dueOffset: -7, required: true }, { id: 't2', title: 'Share charts', dueOffset: -2, required: true }, { id: 't3', title: 'Update click tracks', dueOffset: -1, required: false }], is_default: true, created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(1603), band_id: IDS.band, name: 'Festival day', description: 'Backline, passes, stage plot', category: 'festival', tasks: [{ id: 't1', title: 'Send stage plot', dueOffset: -14, required: true }, { id: 't2', title: 'Confirm backline', dueOffset: -7, required: true }, { id: 't3', title: 'Collect artist passes', dueOffset: 0, required: true }], is_default: false, created_by: IDS.me, created_at: created, updated_at: created },
  ];
  /** "Jan 16, 2027": a contract says its date in full. */
  const inFull = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const contracts: Row[] = [
    { id: id(1700), band_id: IDS.band, event_id: id(602), title: 'Wedding performance agreement', type: 'performance', status: 'signed', event_name: 'Hudson Valley Wedding', event_date: day(5), client_name: 'Emma Parker', client_email: 'emma.parker@example.com', content: `When and where: ${inFull(day(5))} · Glenwood Manor.\n\nFee & payment: the fee is $3,200. A deposit of $960 confirms the booking; the balance of $2,240 is due on the event date.\n\nPerformance: three 45-minute sets with 15-minute breaks.`, signed_at: ago(60 * 24 * 19), created_by: IDS.me, created_at: created, updated_at: created },
    // Rider linked to the wedding (093): v3, sent, seen by the venue.
    { id: id(1702), band_id: IDS.band, event_id: id(602), title: 'Stage & tech rider — Wedding', type: 'rider', version: 3, status: 'viewed', event_name: 'Hudson Valley Wedding', event_date: day(5), client_name: 'Glenwood Manor', client_email: 'events@glenwoodmanor.example', content: 'Power: 2 × 20 A circuits within 30 ft of the stage.\nStage: 24 × 16 ft, flat and covered if outdoors.\nGreen room and dinner for 6.', sent_at: ago(60 * 24 * 12), viewed_at: ago(60 * 24 * 11), signed_at: null, created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(1701), band_id: IDS.band, event_id: null, title: 'Spring gala agreement', type: 'performance', status: 'sent', event_name: 'Spring gala', event_date: springGalaDay(), client_name: 'Northwind Conferences', client_email: 'ops@northwind.example', content: `When and where: ${inFull(springGalaDay())} · Liberty Hall.\n\nFee & payment: the fee is $4,700. A deposit of 30% ($1,410) confirms the booking; the balance of $3,290 is due on the event date.\n\nPerformance: three 45-minute sets with 15-minute breaks.`, view_token: 'd'.repeat(64), sent_at: ago(60 * 24 * 3), signed_at: null, created_by: IDS.me, created_at: created, updated_at: created },
  ];
  // The venue answered the wedding's rider v3 on its page (210): "Looks good".
  const rider_answers: Row[] = [
    { id: id(1750), contract_id: id(1702), band_id: IDS.band, event_id: id(602), version: 3, answer: 'ok', name: 'Dana Whitfield', role: 'Venue manager', note: 'Both 20 A circuits are on the back wall. Load-in from 3 PM.', created_at: ago(60 * 24 * 10) },
  ];
  // Rider & stage (092): the wedding has a saved plot (full band + trio);
  // the other gigs start from the lineup suggestion.
  // Where the app itself places this band (src/lib/stageLayout.ts).
  const P = (code: string, instrument: string, label: string, x: number, y: number, sings?: boolean) => ({ id: `p-${code}-${x}`, kind: 'player', code, instrument, label, x, y, ...(sings ? { sings: true } : {}), ...(code === 'VX' ? { lead: true } : {}) });
  const W = (x: number, y: number, of: string) => ({ id: `w-${x}-${y}`, kind: 'wedge', x, y, of });
  // How each one plugs in (349): Sam hasn't answered yet, the app guessed a mic on the amp.
  const band_plug_ins: Row[] = [
    { band_id: IDS.band, user_id: IDS.marta, instrument: 'drums', picks: ['small'], set_by: 'self', updated_at: created },
    { band_id: IDS.band, user_id: IDS.lena, instrument: 'keys', picks: ['stereo'], set_by: 'self', updated_at: created },
  ];
  // The list it makes, with two backing vocals added by hand.
  const CIRCLE: Record<string, string> = { drums: 'p-DR-0.5', bass: 'p-BS-0.82', guitar: 'p-GT-0.18', keys: 'p-KY-0.18', vocals: 'p-VX-0.5' };
  const made = listOf(
    partsOf(
      band_members.map((m) => ({
        id: String(m.user_id),
        name: String(profiles.find((p) => p.id === m.user_id)?.full_name ?? ''),
        instrument: String(m.instrument),
        plugs: Object.fromEntries(band_plug_ins.filter((p) => p.user_id === m.user_id).map((p) => [p.instrument, { picks: p.picks, by: p.set_by }])),
      })),
    ),
    ['tracks', 'spare'],
    (p) => CIRCLE[p.key],
  );
  const idOf = (source: string) => made.inputs.find((c) => c.source === source)?.id ?? source;
  const leadAt = made.inputs.findIndex((c) => c.source === 'Lead vocal') + 1;
  const inputs = [
    ...made.inputs.slice(0, leadAt),
    { id: 'ch-9', source: 'Bvx Sam', mic: 'Vocal mic', kind: 'mic', who: 'Sam', itemId: 'p-GT-0.18' },
    { id: 'ch-10', source: 'Bvx Lena', mic: 'Vocal mic', kind: 'mic', who: 'Lena', itemId: 'p-KY-0.18' },
    ...made.inputs.slice(leadAt),
  ];
  const event_stage: Row[] = [
    {
      event_id: id(602), band_id: IDS.band, mixer: 'XR18', venue_agreed: true, updated_by: IDS.me, created_at: created, updated_at: created,
      plots: [
        { id: 'plot-full', name: 'Full band', width_m: 7.3, depth_m: 4.9, items: [
          P('DR', 'drums', 'Drums', 0.5, 0.24), P('BS', 'bass', 'Bass', 0.82, 0.67), P('GT', 'guitar', 'Guitar', 0.18, 0.67, true),
          P('KY', 'keys', 'Keys', 0.18, 0.24, true), P('VX', 'vocals', 'Vocals', 0.5, 0.67, true),
          W(0.18, 0.49, 'p-KY-0.18'), W(0.5, 0.94, 'p-VX-0.5'), W(0.18, 0.94, 'p-GT-0.18'), W(0.82, 0.94, 'p-BS-0.82'),
        ] },
        { id: 'plot-trio', name: 'Trio', width_m: 4.9, depth_m: 3.7, items: [
          P('KY', 'keys', 'Keys', 0.8, 0.67), P('VX', 'vocals', 'Vocals', 0.5, 0.67, true), P('GT', 'guitar', 'Guitar', 0.2, 0.67),
          W(0.5, 0.94, 'p-VX-0.5'), W(0.2, 0.94, 'p-GT-0.2'), W(0.8, 0.94, 'p-KY-0.8'),
        ] },
      ],
      inputs,
      // Plan R2: what differs from the default stand / 48 V, plus notes for the engineer.
      input_details: {
        ...made.details,
        [idOf('Kick')]: { ...made.details[idOf('Kick')], notes: 'Inside the kick, port side' },
        [idOf('Guitar amp')]: { ...made.details[idOf('Guitar amp')], notes: 'Off-axis, cab on a stand' },
        [idOf('Lead vocal')]: { notes: 'Own mic, wired' },
        [idOf('Tracks L')]: { notes: 'Stereo to mono is fine' },
      },
      // Plan R4: the drum riser, the power drops, an in-ear pack (own column, 206).
      plot_extras: {
        'plot-full': [
          { id: 'riser-dr', kind: 'riser', x: 0.5, y: 0.24, width_m: 2.44, depth_m: 2.44, height_m: 0.3 },
          { id: 'pw-l', kind: 'power', x: 0.34, y: 0.05, count: 2, amps: 20, label: 'Back wall' },
          { id: 'pw-r', kind: 'power', x: 0.88, y: 0.05, count: 2, amps: 20 },
          { id: 'iem-vx', kind: 'iem', x: 0.66, y: 0.8, label: 'Leo' },
        ],
      },
      // Plan R3: who the venue calls on the day, doors and curfew (206).
      show_info: { contact_name: 'Leo M.', contact_phone: '+1 (914) 555-0142', contact_role: 'Band leader', doors: '17:30', curfew: '00:30' },
      // Plan R7: who hears what (own column, 209); the wedges and the IEM pack carry the mix number.
      monitor_mixes: [
        { id: 'mix-1', kind: 'wedge', who: 'Lena', wants: 'Keys, lead vox', items: ['w-0.18-0.49'] },
        { id: 'mix-2', kind: 'wedge', who: 'Leo', wants: 'Vox only, as a backup', items: ['w-0.5-0.94'] },
        { id: 'mix-3', kind: 'wedge', who: 'Sam', wants: 'Guitar, bvx, a little kick', items: ['w-0.18-0.94'] },
        { id: 'mix-4', kind: 'iem', who: 'Leo', wants: 'Full mix, more vox, click', items: ['iem-vx'] },
      ],
      band_brings: ['PA 2× 12" + sub', 'Mixer XR18', 'Backline', 'Lights'],
      venue_provides: ['Power 2× 20A', 'Stage 24 × 16 ft', 'Green room', 'Dinner × 6'],
    },
  ];
  // Plan R6: the band rider (208), the template new gigs start from. The
  // wedding added a Trio layout and lights ("2 differences from the band rider"); the
  // afterparty still has the band rider as copied.
  const weddingStage = event_stage[0];
  const band_stage: Row[] = [
    {
      band_id: IDS.band, mixer: 'XR18', updated_by: IDS.me, created_at: created, updated_at: created,
      plots: [weddingStage.plots[0]],
      inputs: weddingStage.inputs,
      input_details: weddingStage.input_details,
      plot_extras: weddingStage.plot_extras,
      monitor_mixes: weddingStage.monitor_mixes,
      band_brings: ['PA 2× 12" + sub', 'Mixer XR18', 'Backline'],
      venue_provides: weddingStage.venue_provides,
    },
  ];
  // Hospitality & notes: admin-only (like a contract's text), in their own table.
  const band_stage_terms: Row[] = [
    {
      band_id: IDS.band, updated_by: IDS.me, updated_at: created,
      terms: 'Load-in: ground-level access and parking for 2 vehicles near the stage door.\nHospitality: a hot meal and water for 6 after soundcheck.\nGreen room: a lockable room for cases and a change of clothes.',
    },
  ];
  event_stage.push({
    event_id: id(605), band_id: IDS.band, venue_agreed: false, show_info: {}, updated_by: IDS.me, created_at: created, updated_at: created,
    ...JSON.parse(JSON.stringify({
      mixer: band_stage[0].mixer, plots: band_stage[0].plots, inputs: band_stage[0].inputs, input_details: band_stage[0].input_details,
      plot_extras: band_stage[0].plot_extras, monitor_mixes: band_stage[0].monitor_mixes, band_brings: band_stage[0].band_brings, venue_provides: band_stage[0].venue_provides,
    })),
  });
  const inventory: Row[] = [
    { id: id(1800), band_id: IDS.band, name: 'Nord Stage 4', category: 'Keys', quantity: 1, status: 'available', location: 'Lena', owner_id: IDS.lena, created_at: created, updated_at: created },
    { id: id(1801), band_id: IDS.band, name: 'Shure SM58', category: 'microphones', quantity: 4, status: 'available', location: 'Rehearsal room', created_at: created, updated_at: created },
    { id: id(1802), band_id: IDS.band, name: 'In-ear mixer (Behringer P16)', category: 'Other', quantity: 1, status: 'in_use', location: 'Leo', owner_id: IDS.me, created_at: created, updated_at: created },
    { id: id(1803), band_id: IDS.band, name: 'DI boxes', category: 'cables', quantity: 6, status: 'maintenance', location: 'Rehearsal room', created_at: created, updated_at: created },
    ...([
      [1804, 'PA tops 12"', 'Speakers', 2, 'available', 'Case A'],
      [1805, 'Sub 18"', 'Speakers', 1, 'available', 'Case B'],
      [1806, 'XR18 mixer', 'Other', 1, 'available', 'Case C'],
      [1807, 'Mic stands', 'Stands', 5, 'available', 'Case D'],
      [1808, 'XLR 30 ft', 'Cables', 12, 'available', 'Cable bag'],
      [1809, 'Power strips', 'Cables', 4, 'available', 'Cable bag'],
      [1810, 'LED PAR 54×3W', 'Lighting', 4, 'in_use', 'Leo'],
      [1811, 'Speaker cases', 'Cases', 2, 'available', 'Van'],
      [1812, 'Mic case', 'Cases', 1, 'available', 'Van'],
      [1813, 'Cable bag', 'Cases', 1, 'available', 'Van'],
      [1814, 'Acoustic guitar', 'Instruments', 1, 'available', 'Leo'],
      [1815, 'Cajón', 'Instruments', 1, 'available', 'Marta'],
    ] as const).map(([n, name, category, quantity, status, location]) => ({ id: id(n), band_id: IDS.band, name, category, quantity, status, location, created_at: created, updated_at: created })),
  ];
  // Gear kits (094): a full PA for clubs and weddings, a small acoustic set.
  const gear_kits: Row[] = [
    { id: id(1850), band_id: IDS.band, name: 'Club · full PA', notes: 'Loads in the van in this order: cases, sub, tops.', created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(1851), band_id: IDS.band, name: 'Acoustic duo', notes: null, created_by: IDS.me, created_at: created, updated_at: created },
  ];
  const kitLinks = (kit: number, items: number[]): Row[] =>
    items.map((n, position) => ({ kit_id: id(kit), inventory_id: id(n), band_id: IDS.band, position, created_at: created }));
  const gear_kit_items: Row[] = [
    ...kitLinks(1850, [1804, 1805, 1806, 1802, 1801, 1803, 1807, 1808, 1809, 1810, 1811, 1812, 1813]),
    ...kitLinks(1851, [1814, 1815, 1801, 1807, 1808, 1809, 1812]),
  ];
  const event_gear_kits: Row[] = [
    { event_id: id(602), kit_id: id(1850), band_id: IDS.band, assigned_by: IDS.me, created_at: created },
    { event_id: id(605), kit_id: id(1850), band_id: IDS.band, assigned_by: IDS.me, created_at: created },
  ];
  const onboarding_progress: Row[] = [
    { id: id(1900), user_id: IDS.me, path: 'creator', current_step: 6, completed_steps: ['account', 'profile', 'band', 'members', 'songs', 'done'], skipped_steps: [], checklist_dismissed: true, started_at: created, completed_at: created, duration_seconds: 240 },
  ];

  // Fictional session players (no real people or numbers).
  const band_deputies: Row[] = [
    // On BandWith (086): asked in the app.
    { id: id(2000), band_id: IDS.band, name: 'Luca T.', instrument: 'Bass', phone: '+10000000001', email: 'luca@example.com', notes: 'Reads charts', default_fee: 180, user_id: id(2090), created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(2001), band_id: IDS.band, name: 'Noa B.', instrument: 'Drums', phone: '+10000000002', email: null, notes: null, default_fee: 200, created_by: IDS.me, created_at: created, updated_at: created },
    { id: id(2002), band_id: IDS.band, name: 'Ivo M.', instrument: 'Keys', phone: null, email: 'ivo@example.com', notes: 'Own rig', default_fee: null, created_by: IDS.me, created_at: created, updated_at: created },
  ];

  // 189/190: Ivo M. is booked for the wedding and asked to its rehearsal.
  const deputy_requests: Row[] = [
    { id: id(2200), band_id: IDS.band, event_id: id(602), deputy_id: id(2002), deputy_name: 'Ivo M.', replaces_user_id: null, role: 'Keys', fee_offered: null, currency: 'USD',
      token: '1'.repeat(64), status: 'available', reply_note: null, responded_at: ago(60 * 24 * 2), answer_snapshot: null, created_at: ago(60 * 24 * 4), updated_at: ago(60 * 24 * 2) },
    { id: id(2201), band_id: IDS.band, event_id: id(601), deputy_id: id(2002), deputy_name: 'Ivo M.', replaces_user_id: null, role: 'Keys', fee_offered: null, currency: 'USD',
      token: '2'.repeat(64), status: 'pending', reply_note: null, responded_at: null, answer_snapshot: null, created_at: ago(60 * 3), updated_at: ago(60 * 3) },
  ];

  // The demo user plays as a deputy for another (fictional) band: what
  // bw_my_deputy_gigs returns (086). Address kept, shown after a yes.
  const demo_deputy_gigs: Row[] = [
    {
      id: id(2100), token: 'd'.repeat(64), status: 'pending', deputy_name: 'Leo M.', role: 'Vocals', fee: 150, currency: 'USD',
      reply_note: null, responded_at: null, band_name: 'The Late Shift', event_title: 'Jazz Brunch', event_type: 'gig',
      event_date: day(9), start_time: '12:00:00', end_time: '15:00:00', load_in_time: '10:30:00', soundcheck_time: null,
      venue_name: 'Harbor House Hotel', venue_city: 'Jersey City', venue_address: '30 Exchange Pl', event_cancelled: false,
      changes: [], before: {}, closed: false,
    },
    {
      id: id(2101), token: 'e'.repeat(64), status: 'available', deputy_name: 'Leo M.', role: 'Vocals', fee: 220, currency: 'USD',
      reply_note: 'I can bring my own mic', responded_at: ago(60 * 24 * 3), band_name: 'The Late Shift', event_title: 'Nutley Wedding', event_type: 'gig',
      event_date: day(23), start_time: '19:30:00', end_time: '23:30:00', load_in_time: '16:00:00', soundcheck_time: '17:30:00',
      venue_name: 'Willowbrook Estate', venue_city: 'Nutley', venue_address: '1 Willow Ln', event_cancelled: false,
      changes: ['start'], before: { start: '20:00' }, closed: false,
      for_band: { set_count: 3, performance_minutes: 135, dress_code: 'Suits', meal_included: true, meal_time: '18:30:00', arrival_notes: 'Staff lot behind the kitchen', on_site: ['pa', 'drums'] },
      // 285: a poll for the wedding's rehearsal asks the booked sub too.
      polls: [{
        poll_id: id(2300), title: 'Wedding rehearsal', my_option_ids: [], answered: false,
        options: [
          { id: id(2301), date: day(14), start: '19:00:00', end: '21:00:00' },
          { id: id(2302), date: day(16), start: '19:00:00', end: '21:00:00' },
          { id: id(2303), date: day(17), start: '18:00:00', end: '20:00:00' },
        ],
      }],
    },
    // 191: asked to the rehearsal for that wedding.
    {
      id: id(2102), token: 'f'.repeat(64), status: 'pending', deputy_name: 'Leo M.', role: 'Vocals', fee: null, currency: 'USD',
      reply_note: null, responded_at: null, band_name: 'The Late Shift', event_title: 'Rehearsal', event_type: 'rehearsal',
      event_date: day(16), start_time: '19:00:00', end_time: '21:00:00', load_in_time: null, soundcheck_time: null,
      venue_name: 'Blackbox Studios', venue_city: 'Queens', venue_address: '48 Ingraham St', event_cancelled: false,
      changes: [], before: {}, closed: false, for_title: 'Nutley Wedding',
      setlist: [...songs.slice(0, 3), bayRidge].map((x, i) => ({ title: x.title, artist: x.artist, key: x.key, bpm: x.bpm, set: 1, ...(i === 1 && x.key ? { key: transposeKey(x.key as string, -2), own_key: x.key } : {}) })), // 337: one of them two semitones down
    },
  ];

  // Other calendars of the band members (their other bands, personal plans):
  // only the free-slot heatmap (095) reads these, as counts.
  const demo_member_busy: Row[] = [
    { user_id: IDS.marta, event_date: day(2), start_time: '20:00', end_time: '23:00' },
    { user_id: IDS.jonah, event_date: day(2), start_time: '18:00', end_time: '22:00' },
    { user_id: IDS.lena, event_date: day(3), start_time: null, end_time: null },
    { user_id: IDS.sam, event_date: day(4), start_time: '21:00', end_time: '23:30' },
    { user_id: IDS.marta, event_date: day(6), start_time: '19:00', end_time: '22:00' },
    { user_id: IDS.jonah, event_date: day(6), start_time: '20:30', end_time: '23:30' },
    { user_id: IDS.lena, event_date: day(6), start_time: '21:00', end_time: '00:00' },
    { user_id: IDS.sam, event_date: day(9), start_time: '12:00', end_time: '16:00' },
    { user_id: IDS.lena, event_date: day(10), start_time: '20:00', end_time: '23:00' },
    { user_id: IDS.marta, event_date: day(11), start_time: null, end_time: null },
    { user_id: IDS.jonah, event_date: day(11), start_time: null, end_time: null },
    { user_id: IDS.sam, event_date: day(13), start_time: '20:00', end_time: '22:00' },
    { user_id: IDS.marta, event_date: day(16), start_time: '21:00', end_time: '23:00' },
    { user_id: IDS.lena, event_date: day(18), start_time: null, end_time: null },
    { user_id: IDS.jonah, event_date: day(20), start_time: '19:00', end_time: '23:00' },
    { user_id: IDS.sam, event_date: day(20), start_time: '19:00', end_time: '23:00' },
    { user_id: IDS.marta, event_date: day(24), start_time: null, end_time: null },
    { user_id: IDS.lena, event_date: day(30), start_time: '20:00', end_time: '22:00' },
  ];

  // Days members marked busy themselves (248): busy all day in the counts,
  // and shown by name in "who is free when".
  const member_busy_days: Row[] = [
    { user_id: IDS.lena, day: day(5), created_at: ago(60 * 24) },
    { user_id: IDS.sam, day: day(12), created_at: ago(60 * 24 * 2) },
    { user_id: IDS.marta, day: day(19), created_at: ago(60 * 5) },
  ];

  // Quote confirmation link (099): Northwind opened the quote and asked for a change.
  const quote_links: Row[] = [
    {
      id: id(980), quote_id: id(901), band_id: IDS.band, token: 'd'.repeat(64), lang: 'en', version: 1, version_at: ago(60 * 24 * 3),
      snapshot: { v: 1, ref: GALA_NO, title: 'Spring gala' }, pdf_url: null, pdf_version: null, status: 'discussing',
      sent_at: ago(60 * 24 * 3), first_viewed_at: ago(60 * 24 * 2), responded_at: null, accepted_name: null, accepted_version: null,
      decline_reason: null, revoked_at: null, created_at: ago(60 * 24 * 3), updated_at: ago(60 * 5),
      balance: null, balance_version: 0, balance_at: null, balance_sent_at: null, balance_paid_at: null,
    },
    // The wedding quote was accepted on the page.
    {
      id: id(984), quote_id: id(902), band_id: IDS.band, token: 'e'.repeat(64), lang: 'en', version: 1, version_at: weddingSent,
      snapshot: { v: 1, ref: WEDDING_NO, title: 'Hudson Valley Wedding' }, pdf_url: null, pdf_version: null, status: 'accepted',
      sent_at: weddingSent, first_viewed_at: weddingViewed, responded_at: weddingAccepted, accepted_name: 'Emma Parker', accepted_version: 1,
      decline_reason: null, revoked_at: null, created_at: weddingSent, updated_at: weddingAccepted,
      balance: null, balance_version: 0, balance_at: null, balance_sent_at: null, balance_paid_at: null,
    },
  ];
  const quote_activity: Row[] = [
    { id: id(981), quote_id: id(901), band_id: IDS.band, kind: 'sent', channel: 'whatsapp', body: null, version: 1, created_at: ago(60 * 24 * 3) },
    { id: id(982), quote_id: id(901), band_id: IDS.band, kind: 'viewed', channel: null, body: null, version: 1, created_at: ago(60 * 24 * 2) },
    { id: id(985), quote_id: id(902), band_id: IDS.band, kind: 'sent', channel: 'email', body: null, version: 1, created_at: weddingSent },
    { id: id(986), quote_id: id(902), band_id: IDS.band, kind: 'viewed', channel: null, body: null, version: 1, created_at: weddingViewed },
    { id: id(987), quote_id: id(902), band_id: IDS.band, kind: 'accepted', channel: null, body: 'Emma Parker', version: 1, created_at: weddingAccepted },
    { id: id(983), quote_id: id(901), band_id: IDS.band, kind: 'client_message', channel: null, body: 'Could you add a DJ set after the band? We would like music until 1 am.', version: 1, created_at: ago(60 * 5) },
  ];

  return {
    // Paid plans (L8): the public limits, plans off (./planRows.ts).
    // What a server with 336 answers: the pages of a score can be added and ordered.
    app_flags: [{ key: 'song_pages', enabled: true, min_app_version: null }],
    plan_limits: demoPlanLimits(), plan_settings: demoPlanSettings(),
    band_deputies, deputy_requests, event_drafts: [], demo_deputy_gigs, demo_member_busy, member_busy_days,
    profiles, bands, band_members, songs, song_suggestions, song_folders: [], setlists, setlist_songs, events, event_members, event_hold_answers,
    rehearsal_setlist, rehearsal_tasks, song_proposals, proposal_votes: [], quotes, quote_musicians: [], quote_links, quote_activity,
    transactions, chats, chat_participants, messages, notifications, rehearsal_polls, rehearsal_poll_options,
    rehearsal_poll_votes, rehearsal_poll_sub_answers, task_templates, contracts, rider_answers, event_stage, band_stage, band_stage_terms, band_plug_ins, band_plug_asks: [], inventory, gear_kits, gear_kit_items, event_gear_kits, event_gear_packed: [], onboarding_progress, member_invites: [],
    push_tokens: [], avatars: [], member_payout_prefs,
  };
};
