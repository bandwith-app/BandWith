#!/usr/bin/env node
/**
 * Captures Academy screenshots from the web demo with Playwright's own Chromium, headless, over the
 * DevTools protocol (Node's built-in WebSocket is enough).
 *
 *   VITE_DEMO_MODE=true npx vite --port 5185 --strictPort   # in another shell
 *   node academy/scripts/capture.mjs <shot-id>[,<shot-id>…] [--devices phone,tablet,web] [--base http://localhost:5185] [--out <folder>] [--lang de] [--theme light]
 *   (<shot-id>@<device> takes it on that device only; academy/scripts/retake.sh does the whole round, with the server and the lists)
 *   (--lang: the app in that language, for checks; the Academy's shots stay English)
 *   node academy/scripts/capture.mjs --published [--shard 2/6] [--out <folder>]   # every picture the Academy has, again; prints BROKEN for the ones it can't take
 *   On GitHub: the "Academy screenshots" workflow does this in parallel and leaves one artifact to unzip in academy/public/shots.
 *   The venue's page (a 'venue:' step) reads its rider from the server: start vite with
 *   VITE_SUPABASE_URL=http://localhost:5185 VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_demo too,
 *   and the capture answers that one request from the demo data.
 *   node academy/scripts/capture.mjs --explore "<step>;<step>" --devices phone   # prints the buttons on screen (and what js: steps return), saves out/explore@phone.png
 *
 * Each capture starts from empty site data: demo session on, role tours seen,
 * song view on Lyrics & chords, the page's clock at 9:41 of the capture day, then the late urgent alert is dismissed. The steps for a
 * shot live in RECIPES below (click by visible text or aria-label, scroll, wait).
 * Run one capture job at a time (two-phone shots share one browser's storage).
 * A recipe named <id>@wide replaces <id> on tablet and web; <id>@tablet or <id>@web on that device only.
 * Output: academy/public/shots/<id>@<device>.webp at the Academy widths
 * (phone and Duo closed 780, tablet and Duo book 1600, web 1800, Duo Laptop 900). Then run `node academy/scripts/shot-files.mjs`.
 *
 * Duo: --devices duoClosed,duoBook,duoLaptop emulates the iPhone Duo as the e2e's Duo profiles do
 * (e2e/support/devices.ts): the screen size and the display regions the native shell would send
 * (status column, fold, hinge), so the app lays itself out as on the device. The phone's own clock
 * and camera block aren't drawn: that corner stays empty. duoClosed takes the phone's recipe,
 * duoBook the wide one (<id>@duoBook or <id>@duoLaptop override them).
 *
 * Google Play listing: --devices playPhone,playTablet7,playTablet10 --out <folder> writes PNGs at Play's sizes
 * (1080×1920, 1920×1200, 2560×1600) with the same recipes (the tablets take the wide ones).
 */
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.resolve(HERE, '../public/shots');
const OUT = path.resolve(HERE, '../../docs/handbook/out');
/** Playwright's own browser (npx playwright install chromium), never Google Chrome.app: a hidden copy of that one keeps the person at the Mac from opening theirs. */
const CHROME = process.env.CHROME || chromium.executablePath();

const DEVICES = {
  phone: { width: 390, height: 844, mobile: true, webp: 780 },
  tablet: { width: 1180, height: 820, mobile: true, webp: 1600 },
  web: { width: 1440, height: 900, mobile: false, webp: 1800 },
  // The Duo's postures, with the regions of e2e/support/devices.ts (DUO_CLOSED_P, DUO_BOOK, DUO_LAPTOP).
  duoClosed: { width: 466, height: 678, mobile: true, webp: 780,
    regions: { status: { x: 382, y: 0, w: 84, h: 82, edge: 'right' }, division: null, hinge: { status: 'closed', angle: 0 } } },
  duoBook: { width: 951, height: 669, mobile: true, webp: 1600, wide: true,
    regions: { status: { x: 881, y: 0, w: 70, h: 669, edge: 'right' }, division: { x: 455, y: 0, w: 40, h: 669 }, hinge: { status: 'partial', angle: 110 } } },
  duoLaptop: { width: 669, height: 951, mobile: true, webp: 900,
    regions: { status: { x: 525, y: 0, w: 144, h: 82, edge: 'right' }, division: { x: 0, y: 455, w: 669, h: 40 }, hinge: { status: 'partial', angle: 100 } } },
  // Google Play store listing (PlayStore/graphics/screenshots): PNG at the exact pixel size Play asks for,
  // no .webp. Phone 1080×1920 (9:16), 7-inch tablet 1920×1200, 10-inch tablet 2560×1600.
  playPhone: { width: 405, height: 720, mobile: true, dpr: 1080 / 405, png: true },
  playTablet7: { width: 960, height: 600, mobile: true, dpr: 2, png: true, wide: true },
  playTablet10: { width: 1280, height: 800, mobile: true, dpr: 2, png: true, wide: true },
};
for (const k of ['tablet', 'web']) DEVICES[k].wide = true;

/** The native shell's bootstrap (as e2e/support/devices.ts duoInitScript): the regions, before the app's first line. */
const duoScript = (regions) => `(() => {
  const arg = ${JSON.stringify(regions)};
  function apply(r) {
    window.__bwRegions = r;
    const el = document.documentElement;
    if (!el) return;
    const vw = (r.viewport && r.viewport.w) || window.innerWidth, s = r.status, edge = s ? s.edge || 'right' : null;
    el.style.setProperty('--bw-status-clear-x', s && edge === 'right' ? Math.max(0, vw - s.x) + 'px' : '0px');
    el.style.setProperty('--bw-status-clear-left', s && edge === 'left' ? Math.max(0, s.x + s.w) + 'px' : '0px');
    el.style.setProperty('--bw-status-clear-y', s && edge !== 'bottom' ? s.y + s.h + 'px' : '0px');
    el.toggleAttribute('data-bw-status-column', !!s);
    if (edge) el.setAttribute('data-bw-status-edge', edge); else el.removeAttribute('data-bw-status-edge');
    el.toggleAttribute('data-bw-fold', !!r.division);
    window.dispatchEvent(new CustomEvent('bwregions', { detail: r }));
  }
  const regions = () => ({ ...arg, viewport: { w: window.innerWidth, h: window.innerHeight } });
  window.__bwApplyRegions = apply;
  window.__bwRegions = regions();
  document.addEventListener('DOMContentLoaded', () => apply(regions()));
})()`;
const duoScripts = new Map();

/**
 * Steps: 'click:<text>' (button/link/role=button whose aria-label or text starts
 * with it, case-insensitive), 'clickin:<css>|<text>' (same inside a selector),
 * 'scroll:<text>' (bring the element with that text to the top third),
 * 'top:<text>[|<px>]' (the label with exactly that text, {year} being the page's year, goes to the top of its scroll area, <px> below it: 16, or more under a fixed header),
 * 'wait:<ms>', 'js:<expression>', 'until:<expression>' (waits until it is true),
 * 'fill:<css>|<text>' (types into the last visible match), 'offline' / 'online' (the network),
 * 'push:<event|live-pack|hold>|<event title>' (what tapping that event's push does: the gig opens,
 * with the offline question for live-pack; hold opens the hold card),
 * 'now' (last step: capture at once, for a screen that moves in time),
 * 'member' (the demo user becomes a member of the band, as the e2e's setRole does),
 * 'venue:<event title>[|ask]' (the venue's page, /rider.html, of that gig's rider: what bw_rider_view
 * and bw_rider_answer_view return, built from the demo data; '|ask': the venue has not answered yet),
 * 'seed:<name>' (changes the demo data with SEEDS[name], then reloads; one or more, first in a recipe),
 * 'lead:<step>' (runs the step on a second tab that stays the admin: the leader's phone,
 * for screens a member only sees while the leader drives; the two tabs share the demo data).
 */
const ME = '10000001-0000-4000-8000-000000000001';
const DB = 'bw-demo-db-v7';
/** A seed written as a function of the demo database (it runs in the page). */
const dbSeed = (fn) => `(() => { const db = JSON.parse(localStorage.getItem('${DB}') || '{}');
  const ok = (${fn})(db, '${ME}'); localStorage.setItem('${DB}', JSON.stringify(db)); return ok !== false; })()`;
/**
 * Three and a half minutes of silence (4 kHz, 8-bit WAV): what the songs' audio links give (https://media.example/…,
 * answered by the browser itself, as the e2e does: the app plays only an https link that gives an audio file).
 */
const SILENT_WAV = (() => {
  const rate = 4000, n = rate * 210, b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(n, 40);
  return b.toString('base64');
})();
const AUDIO = 'https://media.example/academy-audio/';
const SEEDS = {
  // As e2e/support/live.ts: Weekly rehearsal gets Paper Boats, Harbor Lights and Superstition as its songs.
  focus: `(() => {
    const k = 'bw-demo-db-v7';
    const db = JSON.parse(localStorage.getItem(k) || '{}');
    const reh = db.events.find((e) => e.title === 'Weekly rehearsal');
    const list = '20000000-0000-4000-8000-000000000990';
    if (!db.setlists.some((l) => l.id === list)) {
      db.setlists.push({ id: list, band_id: reh.band_id, name: 'Weekly focus', description: null, is_template: false, song_count: 3,
        total_duration_seconds: 660, created_by: reh.created_by, created_at: reh.created_at, updated_at: reh.created_at });
      ['Paper Boats', 'Harbor Lights', 'Superstition'].forEach((title, i) => db.setlist_songs.push({
        id: '20000000-0000-4000-8000-00000000099' + (i + 1), setlist_id: list, song_id: db.songs.find((s) => s.title === title).id,
        position: i + 1, set_number: 1, notes: null, created_at: reh.created_at }));
    }
    reh.setlist_id = list;
    localStorage.setItem(k, JSON.stringify(db));
    return !!reh;
  })()`,
  // Tonight's gig for the live shots: a New York venue, Paper Boats and Harbor Lights open the set.
  // Harbor Lights' chart: Verse (4 bars, played once) then Chorus, so Follow the tempo says
  // "Next: Chorus in 2 bars" on bar 3.
  live: dbSeed(`(db) => {
    const gig = db.events.find((e) => e.title === 'Rooftop Session');
    Object.assign(gig, { venue_name: 'The Loft', venue_address: null, venue_city: 'Brooklyn', venue_country: 'United States', currency: 'USD' });
    const song = (title) => db.songs.find((x) => x.title === title);
    const rows = db.setlist_songs.filter((r) => r.setlist_id === gig.setlist_id).sort((a, b) => a.set_number - b.set_number || a.position - b.position);
    rows[0].song_id = song('Paper Boats').id;
    rows[1].song_id = song('Harbor Lights').id;
    const chart = song('Harbor Lights').chord_chart;
    chart.sections[0].label = 'Verse';
    chart.sections[1].label = 'Chorus';
    for (const bar of chart.sections[0].bars) for (const k of ['repeatStart', 'repeatEnd', 'text']) delete bar[k];
  }`),
  // Paper Boats with voice parts (made-up lyrics) and who sings them: Lena P. the lead,
  // Marta C. the second voice, Sam O. and the demo user (Leo M.) the backing vocals.
  voices: dbSeed(`(db, me) => {
    const who = (name) => db.profiles.find((p) => String(p.full_name).startsWith(name)).id;
    Object.assign(db.songs.find((x) => x.title === 'Paper Boats'), {
      lyrics: [
        '# Verse 1',
        '[C]Paper boats on the [G]river',
        '{bv}(ooh, [Am]down the river){/bv}',
        '{v2}[C]Every light is a [G]letter{/v2}',
        '[F]Nobody signs their [G]name',
        '',
        '# Chorus',
        '{all}[F]Hold the [G]line, hold the [C]line{/all}',
        '{bv}(hold the [G]line){/bv}',
        '[F]Morning comes in [G]time',
        '{bv}(right on [C]time){/bv}',
      ].join('\\n'),
      vocal_parts: { lead: [who('Lena')], v2: [who('Marta')], bv: [who('Sam'), me] },
    });
  }`),
  // The wedding's client has paid in full: the musicians' shares are unlocked (M1, 221), so "Mark as sent" is on.
  settled: dbSeed(`(db) => {
    db.events.find((e) => e.title === 'Hudson Valley Wedding').payment_status = 'paid';
  }`),
  // Four of the five members have tonight's setlist on their phone (Lena P. hasn't).
  ready: dbSeed(`(db, me) => {
    const gig = db.events.find((e) => e.title === 'Rooftop Session');
    const lena = db.profiles.find((p) => String(p.full_name).startsWith('Lena')).id;
    db.live_pack_status = db.event_members
      .filter((m) => m.event_id === gig.id && m.status !== 'declined' && m.user_id !== lena && m.user_id !== me)
      .map((m, i) => ({ event_id: gig.id, user_id: m.user_id, device_id: 'device-' + i, version: 'v1', downloaded_at: new Date().toISOString() }));
  }`),
  // The quote on hold (Jazz Club Night) in New York, with the members' answers.
  hold: dbSeed(`(db) => {
    const ev = db.events.find((e) => e.title === 'Jazz Club Night');
    Object.assign(ev, { venue_name: 'The Blue Room', venue_address: null, venue_city: 'New York', venue_country: 'United States', currency: 'USD' });
    const who = (name) => db.profiles.find((p) => String(p.full_name).startsWith(name)).id;
    const at = new Date(Date.now() - 3600000).toISOString();
    db.event_hold_answers = [['Marta', 'free'], ['Sam', 'free'], ['Lena', 'busy']]
      .map(([name, answer]) => ({ event_id: ev.id, user_id: who(name), answer, answered_at: at }));
  }`),
  // Jazz Club Night booked: Find a sub waits for that.
  confirmed: dbSeed(`(db) => { db.events.find((e) => e.title === 'Jazz Club Night').status = 'confirmed'; }`),
  // The calendar without the open rehearsal poll.
  nopoll: dbSeed(`(db) => { for (const t of ['rehearsal_polls', 'rehearsal_poll_options', 'rehearsal_poll_votes', 'rehearsal_poll_sub_answers', 'rehearsal_poll_unavailable']) db[t] = []; }`),
  // Someone on BandWith who isn't in the band yet, for the search in One person by email.
  invitee: dbSeed(`(db, me) => {
    db.profiles.push({ ...db.profiles.find((p) => p.id !== me), id: '10000001-0000-4000-8000-000000000901', email: 'marcus@example.com', full_name: 'Marcus T.', instrument: 'Trumpet', bio: null });
  }`),
  // The new Live (band flag live_v2, on for every band since the live-ready release): this device's own switch.
  v2: `(localStorage.setItem('bw-live-v2', 'on'), true)`,
  // Live-ready songs: "Ferry Lights" (chord rows, its track with bar 1 and a tempo map, lines tapped along)
  // opens tonight's set, and "Paper Boats" has a track whose bar 1 isn't set yet.
  ferry: dbSeed(`(db) => {
    const gig = db.events.find((e) => e.title === 'Rooftop Session');
    const song = (title) => db.songs.find((x) => x.title === title);
    const rows = db.setlist_songs.filter((r) => r.setlist_id === gig.setlist_id).sort((a, b) => a.set_number - b.set_number || a.position - b.position);
    rows[0].song_id = song('Ferry Lights').id;
    rows[1].song_id = song('Paper Boats').id;
    Object.assign(song('Paper Boats'), { audio_url: '${AUDIO}paper-boats.wav', first_downbeat_ms: null });
  }`),
  // Ferry Lights' bar 1 and tempo map taken away: the tempo map sheet finds bar 1 in the track.
  nobar1: dbSeed(`(db) => { Object.assign(db.songs.find((x) => x.title === 'Ferry Lights'), { bpm: null, first_downbeat_ms: null, tempo_map: null, line_timing: null }); }`),
  // Every song with an audio file, for the stage manager (the e2e serves a silent WAV instead).
  audio: dbSeed(`(db) => { db.songs.forEach((s, i) => { s.audio_url = '${AUDIO}' + i + '.wav'; }); }`),
  // Open notes from the Weekly rehearsal a week back (as e2e/specs/to-practise.spec.ts):
  // Paper Boats' ending for the band, Harbor Lights' tempo for me, from another member.
  practise: dbSeed(`(db, me) => {
    const reh = db.events.find((e) => e.title === 'Weekly rehearsal');
    const song = (title) => db.songs.find((s) => s.title === title);
    const other = db.band_members.find((m) => m.band_id === reh.band_id && m.user_id !== me).user_id;
    const at = new Date(Date.now() - 3600000).toISOString();
    const day = new Date(Date.parse(String(reh.event_date).slice(0, 10) + 'T12:00:00Z') - 7 * 86400000).toISOString().slice(0, 10);
    const note = (id, title, preset, body, forMe) => ({ id, band_id: reh.band_id, event_id: reh.id, occurrence_date: day, session_id: null,
      song_id: song(title).id, song_title: title, preset, section: null, body, scope: forMe ? 'members' : 'band', status: 'open',
      marked_at_s: null, created_by: forMe ? other : me, ok_by: null, ok_at: null, created_at: at, updated_at: at });
    db.rehearsal_notes = [note('20000000-0000-4000-8000-000000000a01', 'Paper Boats', 'ending', null, false),
      note('20000000-0000-4000-8000-000000000a02', 'Harbor Lights', 'tempo', 'Tempo: 96', true)];
    db.rehearsal_note_assignees = [{ note_id: '20000000-0000-4000-8000-000000000a02', user_id: me, practised_at: null, created_at: at }];
  }`),
  // Paid plans on, with the trial and the web checkout (L8): the demo's plan rows are the public figures (src/lib/demo/planRows.ts).
  plans: dbSeed(`(db) => {
    db.platform_switches = [...(db.platform_switches || []).filter((r) => !String(r.key).startsWith('plans_')),
      { key: 'plans_enforced', enabled: true }, { key: 'plans_trial', enabled: true }, { key: 'plans_checkout', enabled: true }];
    // One client event this month on any day of capture: the other sends happened last month.
    const now = new Date(), old = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12).toISOString();
    [...(db.quote_links || []), ...(db.contracts || []).filter((c) => c.type !== 'rider')].filter((r) => r.sent_at).slice(1).forEach((r) => { r.sent_at = old; });
  }`),
  // A second band the demo user runs, on Free, so Plan shows the Bandleader card.
  leader: dbSeed(`(db, me) => {
    const id = '10000065-0000-4000-8000-000000000101';
    if (db.bands.some((b) => b.id === id)) return;
    const first = db.bands[0], at = first.created_at;
    db.bands.push({ ...first, id, name: 'Harbor Horns', slug: 'harbor-horns', genre: 'Brass / Second line', tagline: null, logo_url: null, cover_url: null, created_by: me });
    db.band_members.push({ id: '10000066-0000-4000-8000-000000000102', band_id: id, user_id: me, role: 'admin', instrument: 'Trumpet', is_active: true, joined_at: at, created_at: at, updated_at: at });
  }`),
  // Money in dollars, for the screens around a US example (admins read the currency from the pricing sheet).
  usd: dbSeed(`(db) => {
    for (const b of db.bands) Object.assign(b, { pricing_currency: 'USD', pricing_settings: { ...b.pricing_settings, currency: 'USD' } });
    for (const k of Object.keys(localStorage)) if (k.startsWith('bandwith_pricing_settings_')) localStorage.removeItem(k);
    for (const e of db.events) e.currency = 'USD';
    for (const q of db.quotes) q.currency = 'USD';
  }`),
};
// Live on tonight's gig: Home's Live button goes straight in (on tablet and web, beside the calendar).
const STAGE = ['click:Live', 'wait:1500'];
const STAGE_WIDE = STAGE;
/** A song's page: its row in Repertoire (Part U · U2.4; the rows of Home behind don't count). */
const SONG = (title) => `js:(() => { const r = [...document.querySelectorAll('[data-testid=rep-song-row]')].filter((e) => e.getBoundingClientRect().width > 0 && e.innerText.toLowerCase().includes(${JSON.stringify(title.toLowerCase())}))[0]; r.scrollIntoView({ block: 'center' }); r.click(); return true; })()`;
/**
 * Opens a band tool on a phone (Members, Repertoire, Analytics, …): its own tap on the last one on the page, because the row can lie
 * under the tab bar, and Home stays behind the Band page with the same words.
 */
const TOOL = (name) => `js:(() => { const e = [...document.querySelectorAll('button,a,[role=button]')].filter((x) => new RegExp('^${name}\\\\b').test((x.getAttribute('aria-label') || x.innerText || '').trim()) && x.getBoundingClientRect().width > 0).pop(); e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`;
/** The Band page's second half (a tap that does nothing where it is already there). */
const YOU = [`js:(() => { [...document.querySelectorAll('[role=tab]')].find((e) => /^You & settings/i.test(e.innerText.trim()) && e.getBoundingClientRect().width > 0)?.click(); return true; })()`, 'wait:1000'];
/** Suggestions from members: the lyrics correction for Paper Boats (its row names the artist too, and there is a second one for the song). */
const PAPER_BOATS_LYRICS = `js:(() => { const e = [...document.querySelectorAll('button')].filter((x) => /^Paper Boats[^]*lyrics correction/i.test(x.innerText.trim()) && x.getBoundingClientRect().width > 0).pop(); if (!e) throw new Error('no lyrics correction for Paper Boats'); e.click(); return true; })()`;
/** A song's editor: the song's page, its menu (a tap; always there on a big screen), Options, Edit song, then one of its three parts (Details, Lyrics & chords, Chart). */
const SONG_MENU = `js:(() => { [...document.querySelectorAll('[data-way-in][aria-expanded=false]')].find((e) => e.getBoundingClientRect().width > 0)?.click(); return true; })()`;
const SONG_EDITOR = (title, part) => [TOOL('Repertoire'), 'wait:1500', SONG(title), 'wait:1200', SONG_MENU, 'wait:600', 'clickin:[data-testid=song-reading]|Options', 'wait:800', 'click:Edit song',
  `until:!!document.querySelector('[data-testid="song-editor"]')`, 'wait:600', `clickin:[role=tablist][aria-label="Editor"]|${part}`, 'wait:800'];
/** A song's Options at Ready to play: a row of its own while something is missing, under More when the song is ready. */
const SONG_READY = [SONG_MENU, 'wait:600', 'clickin:[data-testid=song-reading]|Options', 'wait:800', `js:(() => { const d = [...document.querySelectorAll('[role=dialog]')].pop(), of = (w) => [...d.querySelectorAll('button')].find((b) => b.innerText.trim().toLowerCase().startsWith(w));
  if (!of('ready to play')) of('more')?.click(); return true; })()`, 'wait:600', 'click:Ready to play'];
/** Track: the row under the song's file in Details ("Make the words follow"); it listens to the file, then opens its page. */
const TRACK = [`js:(() => { const b = document.querySelector('[data-testid="song-editor"] [data-editor-step=parts] button'); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`,
  `until:!!document.querySelector('[data-track]')`, 'wait:800'];
/** One of Track's tabs: tempo, sections, lyrics, sound. */
const TRACK_TAB = (tab) => [`js:(() => { document.querySelector('[role=dialog] [data-step=${tab}]').closest('button,[role=tab]').click(); return true; })()`, `until:!!document.querySelector('[data-track=${tab}]')`, 'wait:600'];
/** A word of the lyrics, selected as a finger would: the voices go on it. */
const SELECT_WORDS = (text) => `js:(() => { const a = document.querySelector('[data-testid="song-editor"] textarea[aria-label="Lyrics"]'), i = a.value.indexOf(${JSON.stringify(text)});
  a.scrollIntoView({ block: 'center' }); a.focus(); a.setSelectionRange(i, i + ${text.length}); document.dispatchEvent(new Event('selectionchange')); return i >= 0; })()`;
/** The button with that aria-label that is on top at its own center (a layer's, not the screen's under it). */
const TOP_CLICK = (label) => `js:(() => { const b = [...document.querySelectorAll('[aria-label=${JSON.stringify(label)}]')].find((e) => { const r = e.getBoundingClientRect();
  return r.width > 0 && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }); b.click(); return true; })()`;
/** On a phone held upright the stage manager's setlist opens from the strip with the song (nothing to do on wider screens). */
const OPEN_SETLIST = `js:(() => { [...document.querySelectorAll('button[aria-label$="Open the setlist"]')].filter((e) => e.getBoundingClientRect().width > 0).pop()?.click(); return true; })()`;
/** Ferry Lights' editor, Details: the one demo song with a backing track and its bars. */
const FERRY_FORM = ['seed:v2', 'seed:ferry', ...SONG_EDITOR('Ferry Lights', 'Details')];
/** The count is 1 2 3 4: taken on beat 3, in the middle button's place. */
const COUNT_3 = ['click:Play', `until:document.querySelector('[data-testid="countin-number"]')?.textContent === '3'`, 'wait:120', 'now'];
/** Live's Options sheet: pick a song view, then close it. */
const LIVE_VIEW = (view) => [TOP_CLICK('Options'), 'wait:800', `clickin:[data-v2-options-sheet]|${view}`, 'wait:400', TOP_CLICK('Close'), 'wait:800'];
/** Live's setlist: a tap on the strip (or the top deck); on a wide screen the rail already shows it. */
const LIVE_SETLIST = `js:(() => { const b = [...document.querySelectorAll('button[aria-label$="Open the setlist"]')].find((e) => e.getBoundingClientRect().width > 0); b?.click(); return true; })()`;
// The leader (second tab) goes to Harbor Lights, the member opens the chord chart, the leader taps Play:
// after the count-in the highlight moves on both. Taken on the third bar of the Verse.
const follow = (stage) => ['seed:v2', 'seed:live', 'member', ...stage.map((s) => `lead:${s}`), 'lead:click:Next song', 'lead:wait:800', ...stage, ...LIVE_VIEW('Chord chart'), 'lead:click:Play',
  `until:/^\\s*Gm/.test(document.querySelector('[data-cell][data-follow-now]')?.innerText || '')`, 'wait:300', 'now'];
// With no signal, in Stage mode: a note of mine on Paper Boats and a note for the band, both waiting on the phone.
const offlineNotes = (openStage) => ['seed:v2', 'seed:live', 'member', 'push:event|Rooftop Session', 'offline', ...openStage, TOP_CLICK('Options'), 'wait:800',
  'click:Add note', 'wait:800', 'click:Continue', 'wait:800', 'click:Whole song', 'wait:800', 'fill:[role=dialog] textarea|Capo 2 on the last chorus', 'click:Save note', 'wait:1500',
  TOP_CLICK('Options'), 'wait:800', 'click:Add note', 'wait:800', 'click:Whole song', 'wait:800', 'fill:[role=dialog] textarea|Count in 4 before the bridge', 'click:Suggest to the band', 'wait:1000', 'click:Send suggestion', 'wait:2500'];
// Ferry Lights' editor, Details: the BPM and the time, then Track with a two-bar count-in.
const SONG_FORM = [...FERRY_FORM, 'click:2 bars', 'wait:500'];
// Tablet and web keep the song list beside the song: clicking a row lower down leaves the list scrolled
// to it, its header cut. This puts the list back at its top (its title folds away while a song is open, so no label to look for).
const LIST_TOP = `js:(() => { const h = document.querySelector('[data-testid=repertoire-hub]') || document.querySelector('.bw-pane-hub'); if (!h) return false;
  for (const e of [h, ...h.querySelectorAll('*')]) if (e.scrollTop) e.scrollTop = 0; return true; })()`;
/** An empty date field: opens the calendar, goes to the next month and takes its second Saturday. */
const PICK_SATURDAY = ['click:Pick a date', 'wait:1000', 'click:Next month', 'wait:500',
  `js:(() => { const now = new Date(); const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const b = [...document.querySelectorAll('button[aria-label^="Saturday, "]')].filter((x) => new Date(x.ariaLabel.split(', ').slice(1, 3).join(', ')) >= next && x.getBoundingClientRect().width > 0)[1]; if (!b) return false; b.click(); return true; })()`, 'wait:800'];
/** A day six days from now in a date picker (run twice: the first run may only turn the month). */
const NEXT_WEEK_DAY = `js:(() => { const d = new Date(Date.now() + 6 * 864e5);
  const label = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const day = [...document.querySelectorAll('[aria-label]')].find((e) => e.getAttribute('aria-label').startsWith(label) && e.getBoundingClientRect().width > 0);
  if (day) { if (day.getAttribute('aria-pressed') !== 'true' && !day.dataset.picked) { day.click(); day.dataset.picked = '1'; } return label; }
  [...document.querySelectorAll('[aria-label="Next month"]')].find((e) => e.getBoundingClientRect().width > 0)?.click(); return 'next month'; })()`;
/** Every scroll area back at its top (a click scrolls its target into view). */
const SCROLL_TOP = `js:(() => { for (const e of document.querySelectorAll('*')) if (e.scrollTop) e.scrollTop = 0; window.scrollTo(0, 0); return true; })()`;
/** New gig's one page: a day six days from now and one of the band's places. */
const NEW_GIG = ['click:Create', 'wait:800', 'clickin:[role=dialog]|New gig', 'wait:1800', NEXT_WEEK_DAY, 'wait:600', NEXT_WEEK_DAY, 'wait:600',
  'clickin:[data-testid=gig-one-page]|Glenwood Manor', 'wait:800', SCROLL_TOP];
/** The same on tablet and web, where the page and its live preview share the screen: the place is one of the buttons under Place. */
const NEW_GIG_WIDE = [...NEW_GIG.slice(0, -3),
  "js:(() => { const b = [...document.querySelectorAll('button')].filter((e) => e.getBoundingClientRect().width > 0 && e.innerText.trim().toLowerCase() === 'glenwood manor').pop(); if (!b) throw new Error('no Glenwood Manor under Place'); b.click(); return true })()",
  'wait:800', SCROLL_TOP];
const CENTER = (css) => `js:[...document.querySelectorAll('${css}')].filter((e) => e.getBoundingClientRect().width > 0)[0].scrollIntoView({ block: 'center' })`;
/** 120 in the first number field of the open sheet (Miles in Add expense). */
const MILES_120 = "js:(() => { const d = [...document.querySelectorAll('[role=dialog]')].pop(), i = d.querySelector('input[inputmode=decimal]'), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '120'); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()";
/** The wedding's Rider & stage (a tab of the gig on tablet and web). */
const RIDER = ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Open: Rider & stage', 'wait:1500'];
const RIDER_WIDE = ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Rider & stage', 'wait:1500'];
/** "Mark as sent" for Lena P. (M1): her own method on top (PayPal, from the demo), and a note. */
const PAY_LENA = ['click:Mark as sent: Lena P.', 'wait:1000', 'fill:[role=dialog] textarea, [role=dialog] input[maxlength="120"]|Sent after the show', 'wait:400'];
/** The band rider (plan R6): the avatar, Prices & quotes, Travel & sound, OPEN BAND RIDER. */
const BAND_RIDER = ['click:Band', 'wait:1200', 'click:Riders & stage', 'wait:1500', 'clickin:[data-testid=band-riders]|Band rider', 'wait:2000'];
/** The new contract page, from "No contract yet" on Rooftop Session: on the day the checks are behind "3 things still open". */
const GIG_CONTRACT = ['click:Calendar', 'wait:800', 'click:Rooftop Session', 'wait:1500',
  `js:(() => { const b = [...document.querySelectorAll('[data-testid=readiness-folded][aria-expanded=false]')].find((e) => e.getBoundingClientRect().width > 0); b?.click(); return true; })()`, 'wait:600', 'clickin:[aria-label="Show readiness"]|No contract yet', 'wait:2000'];
/** Headless Chrome has no clipboard: Copy link gets one that always works. */
const NO_CLIPBOARD = "js:(Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true }), true)";
/** The open sheet back at its top. */
const SHEET_TOP = "js:(() => { const d = [...document.querySelectorAll('[role=dialog]')].pop(); for (const e of [d, ...d.querySelectorAll('*')]) if (e.scrollTop) e.scrollTop = 0; return true })()";
const RECIPES = {
  'gig-workspace-admin': ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200'],
  // Plan R2: the wedding's input list (stands, 48V, notes), CSV and EDIT LIST in its bar.
  'rider-input-list': ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Open: Rider & stage', 'wait:1500', 'top:Input list|150', 'wait:400'],
  'rider-input-list@wide': ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Rider & stage', 'wait:1500', 'top:Input list|90', 'wait:400'],
  // Plan R4: the wedding's plot with the drum riser, two power drops, the IEM pack, channel numbers, SR and SL.
  'rider-stage-plot-extras': [...RIDER, 'top:Stage plot|150', 'wait:400'],
  'rider-stage-plot-extras@wide': [...RIDER_WIDE, 'top:Stage plot|90', 'wait:400'],
  // Plan R3: the Day of show sheet (contact, doors, curfew).
  'rider-day-of-show': [...RIDER, 'click:Edit day of show', 'wait:1000'],
  'rider-day-of-show@wide': [...RIDER_WIDE, 'click:Edit day of show', 'wait:1000'],
  // Plan R5: what the venue opens from the rider link.
  'rider-venue-page': ['venue:Hudson Valley Wedding'],
  // Plan F3 + M1: paying Lena P. on a gig the client has paid in full: how she gets paid, the method, the date, a note.
  'payout-how-paid': ['seed:settled', 'click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Money', 'wait:1200', ...PAY_LENA, 'top:How it was sent|16', 'wait:400'],
  'payout-how-paid@wide': ['seed:settled', 'click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Money', 'wait:1200', ...PAY_LENA, 'top:How it was sent|16', 'wait:400'],
  // Plan F4: the demo user's own year (one gig paid by Zelle, one due, three coming up).
  'payouts-fee-sheet': ['seed:settled', 'click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Money', 'wait:1500'],
  'payouts-fee-sheet@wide': ['seed:settled', 'click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Money', 'wait:1500', 'top:Band fee|130', 'wait:500'],
  'gig-setlist-preview': ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1500', "js:(() => { const h = [...document.querySelectorAll('h2,h3')].find((e) => /^SETLIST\\b/i.test(e.innerText.trim()) && e.getBoundingClientRect().width > 0); h.scrollIntoView({ block: 'start' }); let p = h.parentElement; while (p && p.scrollHeight <= p.clientHeight) p = p.parentElement; if (p) p.scrollTop -= 120; return true; })()", 'wait:600'],
  'my-money': [TOOL('Members'), 'wait:2000', 'click:Open Leo M.', 'wait:1500', 'click:My money', 'wait:1800'],
  'my-money@wide': ['click:Members', 'wait:1000', 'click:Open Leo M.', 'wait:1200', 'click:My money', 'wait:1500'],
  // ── Wave 3: band rider, monitor mixes, the venue's answer, invoice, money overview, exports ──
  // Plan R6: Velvet Static's band rider, from Band › Riders & stage.
  'band-rider': BAND_RIDER,
  // With two columns the row shows the band rider beside the list: Open brings its page.
  'band-rider@wide': [...BAND_RIDER, 'clickin:[data-testid=rider-pane]|Open', 'wait:2000'],
  // Plan R7: the wedding's four mixes (three wedges, one in-ear).
  'rider-monitor-mixes': [...RIDER, 'top:Monitor mixes|150', 'wait:400'],
  'rider-monitor-mixes@wide': [...RIDER_WIDE, 'top:Monitor mixes|90', 'wait:400'],
  // Plan R8: the venue's page, not answered yet, at "Your answer".
  'rider-venue-answer': ['venue:Hudson Valley Wedding|ask', "js:(document.querySelector('.stack button[aria-pressed]').scrollIntoView({ block: 'center' }), true)", 'wait:400'],
  // Plan F5: the wedding's final balance right after its first send (Copy link): the invoice number and Invoice PDF.
  'balance-invoice': ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Final balance', 'wait:2500', NO_CLIPBOARD, 'click:Copy link', 'wait:3000', SHEET_TOP],
  'balance-invoice@wide': ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Money', 'wait:1200', 'click:Final balance', 'wait:2500', NO_CLIPBOARD, 'click:Copy link', 'wait:3000', SHEET_TOP],
  // Plan F6: money in and out by payment date, and the clients who owe (Montauk is late).
  // Under the two lists the Analytics picture shows: the year's six numbers, open.
  'money-overview': [TOOL('Analytics'), 'wait:2500', 'click:This year', 'wait:800', 'top:This year · {year}|90', 'wait:400'],
  // Money in two columns: This year is a page beside the list.
  'money-overview@wide': ['click:Analytics', 'wait:2500', 'clickin:[data-testid=money-page]|This year', 'wait:1200'],
  // Plan F7: the exports sheet, with the year-end totals and W-9 on file.
  'exports-year-end': [TOOL('Analytics'), 'wait:2000', 'click:Exports & year-end', 'wait:2000', 'click:W-9 on file · Jonah R.', 'wait:800', SCROLL_TOP, 'wait:300'],
  'exports-year-end@wide': ['click:Analytics', 'wait:2000', 'clickin:[data-testid=money-page]|Exports & year-end', 'wait:800', 'click:Open exports', 'wait:2000', 'click:W-9 on file · Jonah R.', 'wait:800', SCROLL_TOP, 'wait:300'],
  // Plan F2: 120 miles at the IRS rate in the Add expense sheet.
  'gig-expense-mileage': ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Money', 'wait:1200', 'click:Add expense', 'wait:1000',
    MILES_120, 'wait:600'],
  'gig-expense-mileage@wide': ['click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200', 'click:Money', 'wait:1200', 'click:Add expense', 'wait:1000', MILES_120, 'wait:600'],
  // A member's page: their fee is one of its tiles.
  'gig-workspace-member': ['member', 'click:Calendar', 'click:Hudson Valley Wedding', 'wait:1200'],
  // The song's page is the reader: Harbor Lights, its words and nothing else.
  'music-reader': [TOOL('Repertoire'), 'wait:1500', SONG('Harbor Lights'), 'wait:1500'],
  // Weekly rehearsal (tomorrow) with songs, in Live mode on the current song.
  // Tomorrow's Weekly rehearsal from Upcoming (a tap on tomorrow's day cell misses it on the last day of a month).
  // The day before, the page's button is Practice: the rehearsal itself opens from Options.
  'music-rehearsal-live': ['seed:v2', 'seed:focus', 'click:Calendar', 'wait:800', 'click:Weekly rehearsal', 'wait:1500', 'click:Options', 'wait:800', 'click:Rehearse', 'wait:1500'],
  'music-song-only': ['seed:v2', 'seed:live', ...STAGE],
  // The lyrics correction on Paper Boats, with Changes selected.
  // Scrolled to the review buttons (phone and foldable).
  'music-suggestions': [TOOL('Repertoire'), 'wait:1500', 'click:Suggestions from members', 'wait:1200', PAPER_BOATS_LYRICS, 'wait:1200', 'top:Changes|16', 'wait:400'],
    'music-suggestions@wide': ['click:Repertoire', 'wait:800', 'click:Suggestions from members', 'wait:1200', PAPER_BOATS_LYRICS, 'wait:1200'],
  'music-suggestions@duoBook': [TOOL('Repertoire'), 'wait:1500', 'click:Suggestions from members', 'wait:1200', PAPER_BOATS_LYRICS, 'wait:1200', 'top:Changes|16', 'wait:400'],
  'music-stage': ['seed:v2', 'seed:ferry', ...STAGE, LIVE_SETLIST, 'wait:1000'],
  'people-band-members': [TOOL('Members'), 'wait:2000'],
  'people-band-members@wide': ['click:Members', 'wait:1000'],
  // The open foldable: a person beside the list, as the tablet does by itself (the other half would only say to pick one).
  'people-band-members@duoBook': [TOOL('Members'), 'wait:2000', 'click:Leo M.', 'wait:1200'],
  // Jazz Club Night, confirmed (a sub is asked once the gig is): Lena P. declined, so the lineup's sheet offers Find a sub.
  'people-find-deputy': ['seed:confirmed', 'click:Calendar', 'wait:800', 'click:Jazz Club Night', 'wait:1500', 'click:Open lineup details', 'wait:1200', 'click:Find a sub', 'wait:1500'],
  'people-invite': ['seed:invitee', TOOL('Members'), 'wait:1500', 'click:Invite the band', 'wait:1200', 'click:One person by email', 'wait:800',
    "js:(() => { const i = [...document.querySelectorAll('[role=dialog]')].filter((d) => d.getBoundingClientRect().width > 0 && d.querySelector('input')).pop().querySelector('input'), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'mar'), i.dispatchEvent(new Event('input', { bubbles: true })), i.focus() })()", 'wait:1200'],
  // ── Live release: voice parts, the count-in, Follow the tempo, offline, date on hold ──
  // A member who sings the backing vocals, My part on (the default; the first-time hint closed).
  'voice-parts-stage': ['seed:v2', 'seed:live', 'seed:voices', 'member', ...STAGE, 'click:Close'],
  'voice-parts-stage@wide': ['seed:v2', 'seed:live', 'seed:voices', 'member', ...STAGE_WIDE, 'click:Close'],
  'who-sings-what': ['seed:v2', 'seed:live', 'seed:voices', ...STAGE, 'click:Close', 'click:Who sings what', 'wait:1000', 'click:This gig only', 'wait:800'],
  'who-sings-what@wide': ['seed:v2', 'seed:live', 'seed:voices', ...STAGE_WIDE, 'click:Close', 'click:Who sings what', 'wait:1000', 'click:This gig only', 'wait:800'],
  // The editor's words with a backing line selected: Voice, with Backing pressed.
  'voice-picker': ['seed:voices', ...SONG_EDITOR('Paper Boats', 'Lyrics & chords'), 'wait:300', SELECT_WORDS('(ooh, down the river)'), 'wait:1000'],
  'voice-picker@wide': ['seed:voices', ...SONG_EDITOR('Paper Boats', 'Lyrics & chords'), 'wait:300', SELECT_WORDS('(ooh, down the river)'), 'wait:1000', LIST_TOP],
  // The Track section (the backing track, the count-in): on phone and tablet it sits below the form's top.
  'song-live-fields': [...SONG_FORM, 'top:Track'],
  'song-live-fields@web': [...SONG_FORM, 'top:BPM', LIST_TOP],
  'song-live-fields@tablet': [...SONG_FORM, 'top:Track', LIST_TOP],
  // The leader's Count in on Paper Boats (96 BPM, 4/4), caught on beat 2.
  'stage-count-in': ['seed:v2', 'seed:live', ...STAGE, ...COUNT_3],
  'stage-count-in@wide': ['seed:v2', 'seed:live', ...STAGE_WIDE, ...COUNT_3],
  'stage-follow-tempo': follow(STAGE),
  'stage-follow-tempo@wide': follow(STAGE_WIDE),
  // The "setlist ready without signal" push, tapped by a member who was never asked.
  'live-pack-consent': ['seed:live', 'member', 'push:live-pack|Rooftop Session', 'wait:800'],
  'live-offline-ready': ['seed:live', 'seed:ready', 'seed:usd', 'push:event|Rooftop Session', 'click:Offline: 4 of 5 members ready', 'wait:600', CENTER('[role=group][aria-label=Offline]')],
  // Two setlists kept (tonight's gig and tomorrow's rehearsal), then Band › App settings › Offline & sync with Automatic download on.
  'settings-offline-live': ['seed:live', 'seed:focus', 'member', 'push:event|Rooftop Session', 'click:Back', 'wait:800', 'push:event|Weekly rehearsal', 'click:Back', 'wait:800',
    'click:Band', 'wait:1200', ...YOU, 'click:App settings', 'wait:1200', 'click:Offline & sync', 'wait:1000', 'click:Automatic download', 'wait:800'],
  'stage-offline-banner': offlineNotes(['click:Open Live', 'wait:1500']),
  // Jazz Club Night is still a quote: the member's question on Home, answered; the admin's Who's free on the quote's event.
  // The question sits in Home's Your turn and is answered there: "You said you're free", with Undo and Add a note.
  'quote-hold-card': ['seed:hold', 'seed:live', 'seed:usd', 'member', 'wait:800', 'scroll:Possible gig', 'wait:400'],
  'quote-hold-answers': ['seed:hold', 'seed:live', 'seed:usd', 'push:event|Jazz Club Night', CENTER('[aria-label="Lineup availability"]')],
  // ── The basics, gigs, people, money and chat screens (Part U, 11-29) ──
  'basics-welcome': ["js:(localStorage.removeItem('bw-demo-session'), location.reload(), true)", 'wait:3500'],
  'basics-home-admin': ['wait:300'],
  'basics-menu': ['click:Band', 'wait:1200'],
  'basics-menu@duoClosed': ['click:LM, Open Band', 'wait:1200'],
  'basics-menu@duoBook': ['click:LM, Open Band', 'wait:1200'],
  'basics-menu@duoLaptop': ['click:LM, Open Band', 'wait:1200'],
  // Paid plans (docs switch plans): the plan's card in Band, then Plan for an admin on Free, with the trial, the checkout and the meters.
  'plans-screen': ['seed:plans', 'click:Band', 'wait:1200', 'clickin:[data-testid=plan-row]|Plan', 'wait:1500'],
  // The limit sheet, as a refused send opens it (bw:plan-limit, src/lib/planLimit.ts).
  'plans-limit': ['seed:plans', 'wait:1500', "js:(window.dispatchEvent(new CustomEvent('bw:plan-limit', { detail: { key: 'client_events_month' } })), true)", 'wait:1500'],
  'plans-bandleader': ['seed:plans', 'seed:leader', 'click:Band', 'wait:1200', 'clickin:[data-testid=plan-row]|Plan', 'wait:1500', 'top:Bandleader|16'],
  // On the Duo Band opens from the rail's profile button (the demo user's initials).
  'plans-screen@duoClosed': ['seed:plans', 'click:LM, Open Band', 'wait:1200', 'clickin:[data-testid=plan-row]|Plan', 'wait:1500'],
  'plans-screen@duoBook': ['seed:plans', 'click:LM, Open Band', 'wait:1200', 'clickin:[data-testid=plan-row]|Plan', 'wait:1500'],
  'plans-bandleader@duoClosed': ['seed:plans', 'seed:leader', 'click:LM, Open Band', 'wait:1200', 'clickin:[data-testid=plan-row]|Plan', 'wait:1500', 'top:Bandleader|16'],
  'plans-bandleader@duoBook': ['seed:plans', 'seed:leader', 'click:LM, Open Band', 'wait:1200', 'clickin:[data-testid=plan-row]|Plan', 'wait:1500', 'top:Bandleader|16'],
  'basics-settings-privacy': ['click:Band', 'wait:1200', ...YOU, 'click:Privacy & account', 'wait:1000', 'top:Personal gigs stay private|120'],
  'basics-settings-privacy@duoClosed': ['click:LM, Open Band', 'wait:1200', ...YOU, 'click:Privacy & account', 'wait:1000', 'top:Personal gigs stay private|92'],
  'basics-settings-privacy@duoBook': ['click:LM, Open Band', 'wait:1200', ...YOU, 'click:Privacy & account', 'wait:1000', 'top:Personal gigs stay private|92'],
  'basics-tablet-home': ['click:Calendar', 'wait:1000', 'click:Rooftop Session', 'wait:1500'],
  // With no open poll above it, the month and the first cards (or the day's agenda) fit the screen.
  'calendar-month': ['seed:nopoll', 'click:Calendar', 'wait:1200'],
  'analytics': [TOOL('Analytics'), 'wait:1500'],
  'contracts-list': ['click:Contracts', 'wait:1200'],
  'contracts-list@duoBook': ['click:Contracts', 'wait:1200', 'click:Spring gala agreement', 'wait:1200', SCROLL_TOP, 'wait:400'],
  // The gig's checks › No contract yet: the new contract, filled in for the gig. It opens at its top.
  'contracts-new-for-gig': GIG_CONTRACT,
  // One page on every device: a day next week and a place, the rest only if needed.
  'gig-wizard-step1': NEW_GIG,
  'gig-wizard-step1@tablet': NEW_GIG_WIDE,
  'gig-wizard-step1@web': NEW_GIG_WIDE,
  // The iPad composer: Club, a day next week (the month turns when it has to), Full band.
  'ipad-gig-composer': ['click:Create', 'wait:800', 'clickin:[role=dialog]|New gig', 'wait:1800', 'click:Club', NEXT_WEEK_DAY, 'wait:600', NEXT_WEEK_DAY, 'wait:600', 'click:Full band', 'wait:800', SCROLL_TOP],
  // The open foldable has the one page beside the live preview.
  'ipad-gig-composer@duoBook': NEW_GIG,
  'music-repertoire': [TOOL('Repertoire'), 'wait:1500'],
  'music-repertoire@duoBook': [TOOL('Repertoire'), 'wait:1500', SONG('Harbor Lights'), 'wait:1500', SCROLL_TOP, 'wait:400'],
  // Rooftop set's two sets as blocks, each with its own Add songs (12-11, simpler sets).
  'music-setlist-editor': [TOOL('Repertoire'), 'wait:1500', 'click:Setlists', 'wait:1200', 'click:Rooftop set', 'wait:1800', 'click:Edit', 'wait:1200', 'top:Add songs to Set 1|22', 'wait:800'],
  'music-setlist-editor@wide': ['click:Repertoire', 'wait:800', 'click:Setlists', 'wait:800', 'click:Rooftop set', 'wait:1500', 'click:Edit', 'wait:1000', 'scroll:Add songs to Set 1', 'wait:800'],
  'people-deputy-gigs': ['click:Band', 'wait:1200', ...YOU, 'click:Sub gigs', 'wait:1200'],
  'people-deputy-gigs@duoClosed': ['click:LM, Open Band', 'wait:1200', ...YOU, 'click:Sub gigs', 'wait:1200'],
  'people-deputy-gigs@duoBook': ['click:LM, Open Band', 'wait:1200', ...YOU, 'click:Sub gigs', 'wait:1200'],
  'people-gear': ['click:Band', 'wait:1200', 'click:Gear', 'wait:1500', 'click:Items', 'wait:800'],
  'people-gear@duoClosed': ['click:LM, Open Band', 'wait:1200', 'click:Gear', 'wait:1500', 'click:Items', 'wait:800'],
  'people-gear@duoBook': ['click:LM, Open Band', 'wait:1200', 'click:Gear', 'wait:1500', 'click:Items', 'wait:800', 'click:Edit Acoustic guitar', 'wait:1200', SCROLL_TOP, 'wait:400'],
  // The quote's own page: what the client asked and what happened. Its card is in Your turn (Home, under it, names the quote too).
  'quote-client-confirmation': ['click:Active quotes', 'wait:1200', 'clickin:[data-testid=quotes-turn]|Spring gala', 'wait:1800'],
  'quote-share': ['click:Active quotes', 'wait:1200', 'clickin:[data-testid=quotes-drafts]|40th birthday party', 'wait:1800', `js:([...document.querySelectorAll('button')].filter((b) => b.innerText.trim().toLowerCase() === 'send' && b.getBoundingClientRect().width > 0).pop().click(), true)`, 'wait:4000'],
  // Rachel Kim, a Saturday of next month (no day is held until one is picked): the one page, with its total.
  'quote-wizard-review': ['click:Create', 'wait:800', 'clickin:[role=dialog]|New quote', `until:!!document.querySelector('input[placeholder="Client full name"]')`, 'wait:800', 'fill:input[placeholder="Client full name"]|Rachel Kim', ...PICK_SATURDAY, 'wait:800', SCROLL_TOP],
  // Tablet and web keep the composer, with everything beside its preview.
  'quote-wizard-review@wide': ['click:Create', 'wait:800', 'clickin:[role=dialog]|New quote', `until:!!document.querySelector('input[placeholder="Client full name"]')`, 'wait:800', 'fill:input[placeholder="Client full name"]|Rachel Kim', 'click:Next', 'wait:1500', ...PICK_SATURDAY, 'click:Next', 'wait:1500', SCROLL_TOP],
  'shot-chat-inbox': ['click:Chat', 'wait:1200'],
  'shot-event-chat': ['click:Chat', 'wait:1000', 'click:Rooftop Session', 'wait:1500'],
  'shot-poll-builder': ['click:Create', 'wait:800', 'clickin:[role=dialog]|New rehearsal', 'wait:1500', 'click:Not sure of the day?', 'wait:1000'],
  'shot-poll-card': ['click:Calendar', 'wait:800', 'click:Vote: ', 'wait:1500'],
  'shot-rehearsal-wizard': ['click:Create', 'wait:800', 'clickin:[role=dialog]|New rehearsal', 'wait:1500'],
  // Home's Your turn with the songs to practise from last week's rehearsal.
  'home-to-practise': ['seed:focus', 'seed:practise', 'wait:800', `js:([...document.querySelectorAll('button')].find((b) => /^\\d+ more$/i.test(b.innerText.trim()))?.click(), true)`, 'wait:800', 'scroll:To practice', 'wait:400'],
  // The stage manager on tonight's gig: every song's audio loaded, September playing.
  // ── Live-ready release (Dec 6): the new Live, Ready for Live, Sync lines, Sections, bar 1, the full-screen stage manager ──
  // The stage manager's full screen (#457): every song's audio loaded, Paper Boats cued (not sent yet).
  'stage-manager': ['seed:v2', 'seed:ferry', 'seed:audio', ...STAGE, TOP_CLICK('Options'), 'wait:800', 'click:Playback: run the tracks from here',
    'until:/Audio ready (\\d+)\\/\\1\\b/i.test(document.body.innerText)', 'wait:600', OPEN_SETLIST, 'wait:800', 'click:Cue Paper Boats', 'wait:1200'],
  'live-v2-screen': ['seed:v2', 'seed:ferry', ...STAGE],
  // Ferry Lights played by the leader: the second line of the verse sung, G lit in the chord row.
  'live-v2-chords-lit': ['seed:v2', 'seed:ferry', ...STAGE, 'click:Play', `until:/Staten/.test(document.querySelector('[data-line][data-follow-now]')?.innerText || '')`, 'wait:900', 'now'],
  'live-v2-ready-song': ['seed:v2', 'seed:ferry', TOOL('Repertoire'), 'wait:1500', SONG('Paper Boats'), 'wait:1200', ...SONG_READY, 'wait:1000'],
  'live-v2-ready-song@wide': ['seed:v2', 'seed:ferry', 'click:Repertoire', 'wait:800', SONG('Paper Boats'), 'wait:1200', LIST_TOP, ...SONG_READY, 'wait:1000'],
  'live-v2-ready-setlist': ['seed:v2', 'seed:ferry', 'click:Calendar', 'wait:800', 'click:Rooftop Session', 'wait:1500', CENTER('[data-testid=setlist-live-readiness]'), 'wait:600'],
  'live-v2-ready-setlist@wide': ['seed:v2', 'seed:ferry', 'click:Calendar', 'wait:800', 'click:Rooftop Session', 'wait:1500', 'click:Setlist', 'wait:1200', CENTER('[data-testid=setlist-live-readiness]'), 'wait:600'],
  // Track on Ferry Lights: the lines on their bars, the sections, and the tempo found in a file with nothing written yet.
  'live-v2-sync-lines': [...FERRY_FORM, ...TRACK, ...TRACK_TAB('lyrics')],
  'live-v2-track-sections': [...FERRY_FORM, ...TRACK, ...TRACK_TAB('sections')],
  'live-v2-bar1-found': ['seed:nobar1', ...FERRY_FORM, ...TRACK, ...TRACK_TAB('tempo')],
};

// Under "Wi-Fi only" the phone and tablet apps say one thing and a browser another (OfflineLiveSection):
// the demo runs in a browser, so those two pictures get the apps' sentence.
const APP_WIFI_HINT = `js:(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (w.currentNode.data.startsWith('In a browser nothing is downloaded')) { w.currentNode.data = 'Automatic downloads wait for Wi-Fi on this device'; return true; }
  return false; })()`;
for (const d of ['phone', 'tablet']) RECIPES[`settings-offline-live@${d}`] = [...RECIPES['settings-offline-live'], APP_WIFI_HINT, 'wait:300'];

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : def;
};
const base = opt('--base', 'http://localhost:5185');
const lang = opt('--lang', null);
// --theme light: the app in its light look (the site's home); without it the pictures are the dark ones of the Academy.
const theme = opt('--theme', null);
const devices = opt('--devices', 'phone,tablet,web').split(',');
const explore = opt('--explore', null);
// Another folder for the .webp files: look at a new capture beside the old one before replacing it.
const shotsDir = path.resolve(opt('--out', SHOTS));
// --day 2026-12-22 (or CAPTURE_DAY): the day the pictures are taken on, when only some of them are taken again and the others keep their dates.
const day = opt('--day', process.env.CAPTURE_DAY || null);
if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`--day wants YYYY-MM-DD, not "${day}"`);
// --published: every picture the Academy has (and has a recipe for), on its own devices; --shard 2/6: the second sixth of them.
const published = args.includes('--published');
const shard = (opt('--shard', '1/1')).split('/').map(Number);
const ids = explore !== null ? ['explore'] : published ? ['published'] : (args[0] || '').split(',').filter(Boolean);
if (!ids.length) {
  console.error('usage: capture.mjs <shot-id>[,…] [--devices phone,tablet,web] | --explore "<steps>"');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch() {
  const dir = mkdtempSync(path.join(tmpdir(), 'bw-capture-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  // Stopped half way (Ctrl+C, a time limit), it leaves no browser behind.
  const gone = () => proc.kill();
  process.once('exit', gone);
  proc.once('exit', () => process.off('exit', gone));
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) resolve(m[1]);
    });
    proc.on('exit', () => reject(new Error('Chrome exited')));
  });
  const port = new URL(wsUrl).port;
  const sockets = [];
  /** A DevTools session on one page target: its `send`. */
  const attach = async (target) => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    sockets.push(ws);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    let id = 0;
    const pending = new Map();
    const handlers = new Map();
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.method && handlers.has(msg.method)) handlers.get(msg.method)(msg.params);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      }
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const n = ++id;
      pending.set(n, { resolve, reject });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
    /** An event of this page's session (one handler per event). */
    send.on = (method, fn) => handlers.set(method, fn);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    return send;
  };
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const send = await attach(targets.find((t) => t.type === 'page'));
  /** A second tab of the same browser (same site data): another phone of the band. */
  const newTab = async () => {
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    return { send: await attach(target), close: () => fetch(`http://127.0.0.1:${port}/json/close/${target.id}`) };
  };
  const close = async () => {
    for (const ws of sockets) ws.close();
    const exited = new Promise((r) => proc.once('exit', r));
    proc.kill();
    // A Chrome left offline can be slow to quit: don't wait for it forever.
    if (!(await Promise.race([exited.then(() => true), sleep(5000)]))) proc.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  return { send, newTab, close };
}

async function evaluate(send, expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

const FIND = `(scope, text) => {
  const want = text.toLowerCase();
  const els = [...scope.querySelectorAll('button, a, [role=button], [role=tab], [role=link], li, [tabindex]')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  const label = (el) => (el.getAttribute('aria-label') || el.innerText || '').trim().toLowerCase().replace(/\\s+/g, ' ');
  // The most specific match: the innermost one (a list row or a scroll area whose text starts
  // with a button's isn't that button), then the shortest label.
  const innermost = (xs) => xs.filter((x) => !xs.some((o) => o !== x && x.contains(o)));
  const hit = innermost(els.filter((el) => label(el) === want))[0]
    || innermost(els.filter((el) => label(el).startsWith(want))).sort((a, b) => label(a).length - label(b).length)[0];
  if (hit) return hit;
  // Cards without a role: the smallest visible element whose text starts with it.
  const any = [...scope.querySelectorAll('*')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && (el.innerText || '').trim().toLowerCase().replace(/\\s+/g, ' ').startsWith(want);
  });
  return any.sort((a, b) => a.innerText.length - b.innerText.length)[0] || els.find((el) => label(el).includes(want));
}`;

async function step(send, s) {
  const [kind, ...rest] = s.split(':');
  const arg = rest.join(':');
  if (kind === 'wait') return sleep(Number(arg));
  if (kind === 'js') {
    const value = await evaluate(send, arg);
    if (explore !== null && value !== undefined) console.log(`js → ${JSON.stringify(value)}`);
    return value;
  }
  if (kind === 'now') return undefined;
  if (kind === 'push') {
    // What tapping a push does (src/lib/notificationRouting.ts): the app's own push-navigate event.
    const [what, title] = [arg.slice(0, arg.indexOf('|')), arg.slice(arg.indexOf('|') + 1)];
    const detail = { event: `{ screen: 'event', eventId: id }`, 'live-pack': `{ screen: 'event', eventId: id, livePack: true }`, hold: `{ screen: 'home', holdEventId: id }` }[what];
    if (!detail) throw new Error(`unknown push: ${s}`);
    const ok = await evaluate(send, `(() => {
      const id = JSON.parse(localStorage.getItem('${DB}') || '{}').events?.find((e) => e.title === ${JSON.stringify(title)})?.id;
      if (id) window.dispatchEvent(new CustomEvent('push-navigate', { detail: ${detail} }));
      return !!id; })()`);
    if (!ok) throw new Error(`no such event: ${s}`);
    return sleep(3000);
  }
  if (kind === 'venue') {
    // What bw_rider_view returns for the gig's rider (migrations 206 and 209) and what
    // bw_rider_answer_view returns for it (210), from the demo data. '|ask': not answered yet.
    const [title, mode] = arg.split('|');
    const data = await evaluate(send, `(() => {
      const db = JSON.parse(localStorage.getItem('${DB}') || '{}');
      const e = db.events?.find((x) => x.title === ${JSON.stringify(title)});
      if (!e) return null;
      const c = (db.contracts || []).find((x) => x.event_id === e.id && x.type === 'rider');
      const s = (db.event_stage || []).find((x) => x.event_id === e.id);
      const band = db.bands.find((b) => b.id === e.band_id);
      const a = (db.rider_answers || []).filter((x) => x.contract_id === c?.id && x.version === c?.version).pop();
      const version = c?.version ?? 1;
      return JSON.stringify({ view: { title: c?.title ?? 'Rider', version, notes: c?.content ?? null,
        band_name: band?.name, event_title: e.title, event_date: e.event_date ?? e.date,
        start_time: e.start_time ?? e.time, end_time: e.end_time, load_in_time: e.load_in_time, soundcheck_time: e.soundcheck_time,
        venue_name: e.venue_name ?? e.venue, venue_city: e.venue_city,
        stage_units: band?.pricing_currency === 'USD' ? 'imperial' : 'metric',
        stage: s ? { plots: s.plots, inputs: s.inputs, input_details: s.input_details, plot_extras: s.plot_extras, show_info: s.show_info,
          monitor_mixes: s.monitor_mixes, mixer: s.mixer, band_brings: s.band_brings, venue_provides: s.venue_provides, venue_agreed: s.venue_agreed } : null },
        answer: { version, open: true, answered_version: null,
          answer: a ? { answer: a.answer, name: a.name, role: a.role, note: a.note, version: a.version, at: a.created_at } : null } }); })()`);
    if (!data) throw new Error(`no such event: ${s}`);
    const { view, answer } = JSON.parse(data);
    if (mode === 'ask') answer.answer = null;
    send.on('Fetch.requestPaused', ({ requestId, request }) => send('Fetch.fulfillRequest', { requestId, responseCode: 200,
      body: Buffer.from(JSON.stringify(/bw_rider_answer_view/.test(request.url) ? answer : view)).toString('base64'),
      responseHeaders: [{ name: 'content-type', value: 'application/json' }] }));
    await send('Fetch.enable', { patterns: [{ urlPattern: '*/rest/v1/rpc/bw_rider_view*' }, { urlPattern: '*/rest/v1/rpc/bw_rider_answer_view*' }] });
    await send('Page.navigate', { url: `${base}/rider.html?t=${'a'.repeat(64)}&l=en` });
    return sleep(2500);
  }
  if (kind === 'offline' || kind === 'online') {
    await send('Network.emulateNetworkConditions', { offline: kind === 'offline', latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    return sleep(800);
  }
  if (kind === 'top') {
    // The label with exactly this text (in the layer on top, when there are several) goes to the top of its scroll area.
    const [text, gap = '16'] = arg.split('|');
    const ok = await evaluate(send, `(() => {
      const want = ${JSON.stringify(text.toLowerCase())}.replace('{year}', new Date().getFullYear());
      // A section's heading can carry its detail on a line of its own (Input list, 13 ch · XR18): its first line counts.
      const said = (el) => { const t = (el.innerText || '').trim().toLowerCase(); return /^H[1-6]$/.test(el.tagName) ? t.split('\\n')[0].trim() : t; };
      const hits = [...document.querySelectorAll('body *')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && said(el) === want;
      });
      const layer = [...document.querySelectorAll('[role=dialog]')].filter((d) => hits.some((h) => d.contains(h))).pop();
      const el = hits.filter((h) => !layer || layer.contains(h)).pop();
      if (!el) return false;
      el.scrollIntoView({ block: 'start' });
      let p = el.parentElement;
      while (p) { if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) { p.scrollTop -= (${Number(gap)}); break; } p = p.parentElement; }
      if (!p) window.scrollBy(0, -(${Number(gap)}));
      return true; })()`);
    if (!ok) throw new Error(`not found: ${s}`);
    return sleep(500);
  }
  if (kind === 'until') {
    for (let tries = 0; tries < 750; tries++) {
      if (await evaluate(send, `!!(${arg})`)) return undefined;
      await sleep(40);
    }
    throw new Error(`never true: ${s}`);
  }
  if (kind === 'fill') {
    const [sel, text] = [arg.slice(0, arg.indexOf('|')), arg.slice(arg.indexOf('|') + 1)];
    for (let tries = 0; tries < 20; tries++) {
      const ok = await evaluate(send, `(() => {
        const el = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getBoundingClientRect().width > 0).pop();
        if (!el) return false;
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(text)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true; })()`);
      if (ok) return sleep(300);
      await sleep(300);
    }
    throw new Error(`not found: ${s}`);
  }
  if (kind === 'click' || kind === 'clickin' || kind === 'scroll') {
    const [sel, text] = kind === 'clickin' ? arg.split('|') : ['body', arg];
    for (let tries = 0; tries < 20; tries++) {
      const ok = await evaluate(send, `(() => { const root = document.querySelector(${JSON.stringify(sel)}); if (!root) return false; const el = (${FIND})(root, ${JSON.stringify(text)});
        if (!el) return false;
        ${kind === 'scroll'
          ? `el.scrollIntoView({ block: 'start' }); let p = el.parentElement; while (p) { if (p.scrollHeight > p.clientHeight) { p.scrollTop -= p.clientHeight / 4; break; } p = p.parentElement; }`
          : `el.scrollIntoView({ block: 'center' }); el.click();`}
        return true; })()`);
      if (ok) return sleep(500);
      await sleep(300);
    }
    throw new Error(`not found: ${s}`);
  }
  throw new Error(`unknown step: ${s}`);
}

/**
 * The page's clock, set to 9:41 in the morning of the capture day and running from there: what a
 * screen shows no longer depends on the hour of the capture (Stage mode fades the times already
 * past, "updated 18:31"…). One offset for every tab and reload of a capture, so two phones agree.
 */
const clockScript = (offset) => `(() => {
  const Real = Date;
  class Clock extends Real {
    constructor(...args) { if (args.length) super(...args); else super(Real.now() + ${offset}); }
    static now() { return Real.now() + ${offset}; }
  }
  window.Date = Clock;
})()`;
/** Live's line about Do Not Disturb is already closed: this browser is a computer, whatever screen it draws, and the line would say so on a phone's picture. */
const QUIET = `;try { localStorage.setItem('bw:quiet-live:row', 'closed'); } catch { /* the blank page */ }`;
const clocks = new Map();
async function setClock(send, offset) {
  if (clocks.has(send)) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: clocks.get(send) });
  clocks.set(send, (await send('Page.addScriptToEvaluateOnNewDocument', { source: clockScript(offset) + QUIET })).identifier);
}

/** The device's screen, in the dark theme (the app follows the system setting; Academy shots are dark). */
async function emulate(send, d) {
  if (duoScripts.has(send)) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: duoScripts.get(send) });
  duoScripts.delete(send);
  if (d.regions) duoScripts.set(send, (await send('Page.addScriptToEvaluateOnNewDocument', { source: duoScript(d.regions) })).identifier);
  await send('Emulation.setDeviceMetricsOverride', { width: d.width, height: d.height, deviceScaleFactor: d.dpr || 2, mobile: d.mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: d.mobile });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
}

/** The demo raises an urgent alert a moment after load: wait for it and close it. */
async function dismissAlert(send) {
  for (let i = 0; i < 16; i++) {
    const closed = await evaluate(send, `(() => { const b = document.querySelector('[aria-label="Dismiss alert"]'); if (b) { b.click(); return true; } return false; })()`);
    if (closed) break;
    await sleep(500);
  }
  await sleep(600);
}

async function capture({ send, newTab }, device, shotId, steps) {
  const d = DEVICES[device];
  const today = day ? new Date(`${day}T00:00:00`) : new Date();
  const clock = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 41, 0).getTime() - Date.now();
  await emulate(send, d);
  if (theme) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
  await setClock(send, clock);
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await send('Storage.clearDataForOrigin', { origin: new URL(base).origin, storageTypes: 'all' });
  if (steps.some((s) => s === 'seed:audio' || s === 'seed:ferry')) {
    // The songs' audio links: a silent WAV, answered here.
    send.on('Fetch.requestPaused', ({ requestId }) => send('Fetch.fulfillRequest', { requestId, responseCode: 200, body: SILENT_WAV,
      responseHeaders: [{ name: 'content-type', value: 'audio/wav' }, { name: 'access-control-allow-origin', value: '*' }] }));
    await send('Fetch.enable', { patterns: [{ urlPattern: `${AUDIO}*` }] });
  }
  await send('Page.navigate', { url: base });
  await sleep(1500);
  await evaluate(send, `(() => {
    localStorage.setItem('bw-demo-session', '1');
    for (const r of ['admin', 'member', 'deputy']) localStorage.setItem('bw-role-tour-seen:' + r, '1');
    localStorage.setItem('bw-song-view', 'chords');
    ${lang ? `localStorage.setItem('bw-locale-v1', ${JSON.stringify(lang)});` : ''}
  })()`);
  await send('Page.reload', {});
  await sleep(3500);
  const seeds = steps.filter((s) => s.startsWith('seed:'));
  for (const seed of seeds) {
    if (!SEEDS[seed.slice(5)]) throw new Error(`unknown seed: ${seed}`);
    if (!(await evaluate(send, SEEDS[seed.slice(5)]))) throw new Error(`seed failed: ${seed}`);
  }
  // The leader's phone: a second tab, opened while the demo user is still the admin.
  let lead = null;
  if (steps.some((s) => s.startsWith('lead:'))) {
    lead = await newTab();
    await emulate(lead.send, d);
    await setClock(lead.send, clock);
    await lead.send('Page.navigate', { url: base });
    await sleep(3500);
    await dismissAlert(lead.send);
  }
  // A member's phone: the role in the demo data, read at load (a tab already open keeps its own).
  if (steps.includes('member')) {
    await evaluate(send, dbSeed(`(db, me) => { for (const m of db.band_members) if (m.user_id === me) m.role = 'member'; }`));
    // Like a fresh install of that member's phone: nothing cached from the admin's session
    // (with the leader's tab open the cache stays: deleting a database in use would block the reload).
    if (!lead) await evaluate(send, `(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('bw:')) localStorage.removeItem(k); indexedDB.deleteDatabase('bandwith_offline_db'); })()`);
  }
  // Only the tab in front draws: each step first brings its own tab forward.
  let front = lead ? lead.send : send;
  const on = async (tab) => {
    if (front !== tab) {
      await tab('Page.bringToFront');
      await sleep(200);
    }
    return (front = tab);
  };
  await on(send);
  if (seeds.length || steps.includes('member')) {
    await send('Page.reload', {});
    await sleep(3500);
  }
  await dismissAlert(send);
  for (const s of steps) {
    if (s === 'member' || s.startsWith('seed:')) continue;
    if (s.startsWith('lead:')) await step(await on(lead.send), s.slice(5));
    else await step(await on(send), s);
  }
  await on(send);
  if (steps.at(-1) !== 'now') {
    // The forecast comes from the network: not a picture of its placeholder (at most thirty seconds).
    for (let i = 0; i < 120 && await evaluate(send, `!!document.querySelector('[aria-label="Loading forecast"]')`); i++) await sleep(250);
    await sleep(800);
  }
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  if (lead) await lead.close();
  mkdirSync(OUT, { recursive: true });
  const png = path.join(OUT, `${shotId}@${device}.png`);
  writeFileSync(png, Buffer.from(data, 'base64'));
  if (shotId === 'explore') {
    const labels = await evaluate(send, `[...document.querySelectorAll('button, a, [role=button], [role=tab]')]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; })
      .map((el) => (el.getAttribute('aria-label') || el.innerText || '').trim().replace(/\\s+/g, ' ')).filter(Boolean)`);
    console.log(labels.join(' | '));
    console.log(png);
    return;
  }
  mkdirSync(shotsDir, { recursive: true });
  if (d.png) {
    writeFileSync(path.join(shotsDir, `${shotId}@${device}.png`), Buffer.from(data, 'base64'));
    console.log(`${shotId}@${device}`);
    return;
  }
  const webp = path.join(shotsDir, `${shotId}@${device}.webp`);
  execFileSync('cwebp', ['-quiet', '-q', '82', '-resize', String(d.webp), '0', png, '-o', webp]);
  console.log(`${shotId}@${device}`);
}

const recipeOf = (shotId, device) => RECIPES[`${shotId}@${device}`] || (DEVICES[device].wide && RECIPES[`${shotId}@wide`]) || RECIPES[shotId];
/** [picture, device] pairs to take. */
// An id written <id>@<device> is taken on that device only.
let jobs = ids.some((id) => id.includes('@')) ? ids.flatMap((id) => (id.includes('@') ? [id.split('@')] : devices.map((device) => [id, device])))
  : devices.flatMap((device) => ids.map((shotId) => [shotId, device]));
if (published) {
  const all = readdirSync(SHOTS).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5).split('@')).sort();
  for (const [shotId, device] of all) if (!DEVICES[device] || !recipeOf(shotId, device)) console.log(`NO RECIPE ${shotId}@${device}`);
  jobs = all.filter(([shotId, device]) => DEVICES[device] && recipeOf(shotId, device)).filter((_, i) => i % shard[1] === shard[0] - 1);
  console.log(`${jobs.length} pictures`);
}
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => process.exit(code));
let browser = await launch();
try {
  for (const [shotId, device] of jobs) {
    // Steps are split at ';' before a step name, so a js: step may hold semicolons.
    const steps = shotId === 'explore' ? (explore || '').split(/;(?=(?:lead:)?(?:click|clickin|scroll|top|push|wait|js|until|fill|offline|online|now|member|seed|venue)(?::|;|$))/).filter(Boolean)
      : recipeOf(shotId, device);
    if (!steps) throw new Error(`no recipe for ${shotId}`);
    if (!published && jobs.length < 2) { await capture(browser, device, shotId, steps); continue; }
    // A long run goes on after a picture that fails: once more in a new browser, then it is listed.
    for (const last of [false, true]) {
      try { await capture(browser, device, shotId, steps); break; } catch (e) {
        await browser.close();
        browser = await launch();
        if (last) { console.log(`BROKEN ${shotId}@${device}: ${e.message}`); process.exitCode = 1; }
      }
    }
  }
} finally {
  await browser.close();
}
// Sockets closing behind a killed Chrome must not keep the script alive.
process.exit(process.exitCode ?? 0);
