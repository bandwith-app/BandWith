// BandWith · contatore del proprietario (widget iPhone, app Scriptable).
//
// Incolla tutto questo file in un nuovo script di Scriptable (nome:
// "BandWith"). Al primo avvio chiede l'indirizzo della funzione e il token:
// restano nel Portachiavi (Keychain) del telefono, mai in questo file.
// Misure: piccolo, medio, grande ed extra large (iOS 27, 4 × 6).
// Guida: scripts/owner-widget/GUIDA.md
// v4 (30 novembre): totali, utenti attivi, chi torna, errori dell'app.
// v4.1 (30 novembre): disegno per la misura extra large.
// v4.2 (30 novembre): email del mese (Resend Pro, 50.000 al mese) al posto
// delle email delle 24 ore.
// v4.3 (30 novembre): utenti 30 giorni contro Supabase Pro (10.000, non più
// 85). Il limite arriva dalla funzione: incollare di nuovo non è necessario.
// v5 (8 dicembre): persone su iOS e Android, paganti e free, piani e MRR,
// band con i loro membri, eventi cliente, pagine gig (nel dettaglio); nel
// widget grande "iOS · Android" al posto di "Utenti 30 g", nell'extra large
// una riga in più.
//
// Font Geist se installato sul telefono (altrimenti il font di sistema).
const USE_GEIST = false;
// Ogni quanto il widget chiede numeri nuovi (iOS decide il momento esatto).
const REFRESH_MINUTES = 15;

const KEY_URL = 'bw_owner_stats_url';
const KEY_TOKEN = 'bw_owner_stats_token';
const CACHE_FILE = 'bw-owner-stats-cache.json';

// B · Ink: fondo ink, numeri bianchi, dettagli lime.
const INK = {
  bg: '#050505',
  text: '#ffffff',
  muted: '#9b9b9b',
  lime: '#d5fb46',
  down: '#ff8a7a',
  line: '#262626',
  card: '#141414',
};
const LEVEL_HEX = { ok: '#2fbf71', warn: '#ff9f1a', alert: '#ff4d3d', unknown: '#8a8a8a' };
// One padding and one gap everywhere (points).
const PAD = 16;
const GAP = 8;

// ── Helpers (also used by the repo's tests) ──────────────────────────────────

function fmt(n) {
  return typeof n === 'number' && isFinite(n) ? String(n) : '–';
}

/** 50000 → "50.000" (Italian thousands); '–' when unknown. */
function num(n) {
  return typeof n === 'number' && isFinite(n) ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '–';
}

/** Resend's plan (Pro): 50.000 emails a month, renewing on the 27th. Used only if the answer has no limit. */
const EMAIL_MONTH_LIMIT = 50000;

/** Supabase Pro: about 10.000 monthly users fit in its 250 GB of egress. Used only if the answer has no limit. */
const MAU_LIMIT = 10000;

/** "412 su 50.000"; "almeno 2.000 su 50.000" when the server could not count them all. */
function emailMonthWords(em) {
  em = em || {};
  const limit = typeof em.limit === 'number' ? em.limit : EMAIL_MONTH_LIMIT;
  return (em.source === 'list_capped' ? 'almeno ' : '') + num(em.used) + ' su ' + num(limit);
}

/** "1 iscritto", "4 iscritti", "– iscritti". */
function plural(n, one, many) {
  return fmt(n) + ' ' + (n === 1 ? one : many);
}

/** Today against yesterday at the same hour, in words. */
function delta(today, ref) {
  if (typeof today !== 'number' || typeof ref !== 'number') return null;
  const d = today - ref;
  if (d > 0) return { text: '+' + d + ' vs ieri', dir: 1 };
  if (d < 0) return { text: '−' + -d + ' vs ieri', dir: -1 };
  return { text: 'come ieri', dir: 0 };
}

function levelHex(level) {
  return LEVEL_HEX[level] || LEVEL_HEX.unknown;
}

function limitWords(level) {
  return { ok: 'limiti ok', warn: 'limiti oltre 70%', alert: 'limiti oltre 90%' }[level] || 'limiti n/d';
}

/** One bar per day inside w × h; a zero day has no bar (only the baseline). */
function sparkBars(series, w, h) {
  const s = Array.isArray(series) ? series : [];
  const max = Math.max.apply(null, s.concat([0]));
  if (!s.length || max <= 0) return [];
  const gap = 4;
  const bw = Math.floor(((w - gap * (s.length - 1)) / s.length) * 100) / 100;
  const out = [];
  s.forEach((v, i) => {
    if (!(v > 0)) return;
    const bh = Math.max(Math.round(h / 5), Math.round((v / max) * h));
    out.push({ x: Math.round(i * (bw + gap) * 100) / 100, y: h - bh, w: bw, h: bh, today: i === s.length - 1 });
  });
  return out;
}

function ratio(x, limit) {
  x = x || {};
  return num(x.used) + ' su ' + num(typeof x.limit === 'number' ? x.limit : limit);
}

function levelNote(level) {
  return { ok: 'ok', warn: 'oltre 70%', alert: 'oltre 90%' }[level] || 'n/d';
}

/** Everything, by section, for the detail shown when the widget is tapped. */
function detailLines(s) {
  const su = s.signups || {};
  const b = s.bands || {};
  const beta = s.beta || {};
  const live = s.live_week || {};
  const lim = s.limits || {};
  const act = s.activation_48h || {};
  const risk = s.at_risk || {};
  const src = s.sources_7d || {};
  const em = lim.email_month || {};
  const mau = lim.mau_30d || {};
  const tot = s.totals || {};
  const users = s.active_users || {};
  const back = s.returning || {};
  const err = s.app_errors_24h || {};
  const tally = (o) => {
    const keys = Object.keys(o || {}).sort((x, y) => o[y] - o[x] || x.localeCompare(y));
    return keys.length ? keys.map((k) => k + ' ' + o[k]).join(' · ') : '–';
  };
  const lines = [
    'OGGI',
    'Iscritti: ' + fmt(su.today) + " (ieri a quest'ora " + fmt(su.yesterday_by_now) + ', ieri in tutto ' + fmt(su.yesterday) + ')',
    'Band nuove: ' + fmt(b.today) + " (ieri a quest'ora " + fmt(b.yesterday_by_now) + ')',
    (su.record_today ? '★ Record: ' + plural(su.today, 'iscritto', 'iscritti') + ' oggi. ' : '') +
      'Giorno migliore: ' + (su.best_day ? fmt(su.best_day.count) + ' (' + su.best_day.day + ')' : '–'),
    '',
    'ULTIMI 7 GIORNI',
    plural(su.d7, 'iscritto', 'iscritti') + ' · ' + plural(b.d7, 'band nuova', 'band nuove'),
    'Attivati in 48 h: ' + fmt(act.activated) + ' su ' + fmt(act.signups) + ' nuovi iscritti',
    'Band attive: ' + fmt(s.active_bands_7d),
    'Live da lunedì: ' + fmt(live.total) + ' (prove ' + fmt(live.rehearsals) + ', concerti ' + fmt(live.gigs) + ')',
    '',
    'ULTIMI 30 GIORNI',
    plural(su.d30, 'iscritto', 'iscritti') + ' · ' + plural(b.d30, 'band nuova', 'band nuove'),
    '',
    'TOTALI',
    'Iscritti in totale: ' + fmt(tot.accounts) + ' (' + fmt(tot.accounts_in_band) + ' in almeno una band)',
    'Band in totale: ' + fmt(tot.bands) + ' (' + fmt(tot.bands_active_7d) + ' attive negli ultimi 7 giorni)',
    '',
    'UTENTI ATTIVI',
    'Ultimi 7 giorni: ' + fmt(users.d7) + ' · ultimi 30 giorni: ' + fmt(users.d30),
    '',
    'CHI TORNA',
    'Tornati: ' + fmt(back.active) + ' su ' + fmt(back.signups) + ' iscritti della settimana scorsa',
    '',
    'SALUTE DELLE BAND',
    'A rischio (ferme da 14 giorni): ' + fmt(risk.count),
  ];
  if (risk.names && risk.names.length) lines.push('  ' + risk.names.join(', '));
  lines.push(
    'Inviti alle band in attesa: ' + fmt(s.invites_pending),
    '',
    'PROVENIENZA (ISCRITTI 7 GIORNI)',
    'Lingue: ' + tally(src.languages),
    'Piattaforme: ' + tally(src.platforms),
    '',
    "ERRORI DELL'APP (24 ORE)",
    'Segnalati: ' + fmt(err.count) + ' (nelle 24 ore prima: ' + fmt(err.prev_24h) + ')',
  );
  if (err.top_screen) lines.push('Schermata con più errori: ' + err.top_screen.name + ' (' + fmt(err.top_screen.count) + ')');
  if (err.top_version) lines.push('Versione con più errori: ' + err.top_version.name + ' (' + fmt(err.top_version.count) + ')');
  if (err.count > 0) lines.push('Per piattaforma: ' + tally(err.platforms));
  lines.push(
    '',
    'BETA E LIMITI',
    'Posti beta: ' + fmt(beta.taken) + ' su ' + fmt(beta.cap) + " · lista d'attesa " + fmt(beta.waitlist),
    'Email del mese: ' + emailMonthWords(em) + ', ' + levelNote(em.level) +
      (shortDay(em.since) ? ' (dal ' + shortDay(em.since) + (shortDay(em.renews) ? ', rinnovo ' + shortDay(em.renews) : '') + ')' : ''),
    'Email ultime 24 ore: ' + fmt(s.emails_24h) + ' (nessun limite giornaliero)',
    'Utenti 30 giorni (MAU): ' + ratio(mau, MAU_LIMIT) + ', ' + levelNote(mau.level),
  );
  lines.push(...extraLines(s));
  if (s.excluded) lines.push('Esclusi (test): ' + fmt(s.excluded.bands) + ' band, ' + fmt(s.excluded.accounts) + ' account');
  if (s.errors && s.errors.length) lines.push('Fonti non lette: ' + s.errors.join(', '));
  return lines;
}

/** "$64,72": dollars with the Italian decimal comma. */
function usd(n) {
  return typeof n === 'number' && isFinite(n) ? '$' + n.toFixed(2).replace('.', ',') : '–';
}

/** The sections added on 12-08; none of them when the answer is older. */
function extraLines(s) {
  const out = [];
  const pf = s.platforms;
  if (pf && typeof pf === 'object') {
    const p = pf.people || {};
    out.push('', 'PIATTAFORME',
      'Persone: iOS ' + fmt(p.ios) + ' · Android ' + fmt(p.android) + ' · solo web ' + fmt(p.web) + ' · non noto ' + fmt(p.unknown) +
        (pf.exact ? '' : ' (stima)'));
    if (pf.d30) out.push("Hanno aperto l'app in 30 giorni: iOS " + fmt(pf.d30.ios) + ' · Android ' + fmt(pf.d30.android) + ' · web ' + fmt(pf.d30.web));
    const v = pf.versions || {};
    const ver = (name, x) => (x ? name + ' ' + x.name + ' (' + fmt(x.count) + ')' : '');
    const vers = [ver('iOS', v.ios), ver('Android', v.android)].filter(Boolean);
    if (vers.length) out.push('Ultima versione: ' + vers.join(' · '));
  }
  const u = s.users;
  const pl = s.plans;
  if (u || pl) {
    out.push('', 'PAGANTI E PIANI');
    if (u) {
      out.push('Persone paganti: ' + fmt(u.paying) + ' (Pro ' + fmt(u.pro) + ', Bandleader ' + fmt(u.bandleader) + ') · free ' + fmt(u.free));
      out.push('In una band con piano: ' + fmt(u.in_paid_band));
    }
    if (pl) {
      out.push('Band paganti: ' + fmt(pl.paying) + ' (' + fmt(pl.past_due) + ' in ritardo) · in prova ' + fmt(pl.trialing) + ' · omaggio ' + fmt(pl.granted));
      out.push('MRR: ' + usd(pl.mrr_usd));
    }
  }
  const mm = s.multi_member_bands;
  const fd = s.founding;
  const sizes = s.band_sizes;
  if (mm || fd || Array.isArray(sizes)) {
    out.push('', 'BAND E MEMBRI');
    if (mm) out.push('Con 2 o più persone: ' + fmt(mm.count) + ' su ' + fmt(mm.of));
    if (fd) out.push('Fondatrici (almeno un evento): ' + fmt(fd.candidates) + ' · con piano fondatore ' + fmt(fd.granted));
    if (Array.isArray(sizes) && sizes.length) {
      out.push('Membri per band:');
      for (const b of sizes) out.push('  ' + b.name + ': ' + fmt(b.members));
    }
  }
  const ce = s.client_events;
  if (ce) {
    out.push('', 'CLIENTI (QUESTO MESE)',
      'Eventi cliente: ' + fmt(ce.events) + ' in ' + fmt(ce.bands) + ' band · band free oltre il limite (' + fmt(ce.free_limit) + '): ' + fmt(ce.over_free));
  }
  const pg = s.public_gigs;
  if (pg) {
    out.push('', 'PAGINE GIG',
      'Pagine: ' + fmt(pg.pages) + ' (pubbliche ' + fmt(pg.public) + ', nuove in 7 giorni ' + fmt(pg.new_7d) + ') · visite 24 ore: ' + fmt(pg.views_24h));
  }
  return out;
}

/** How full a bar is, from 0 to 1; an unknown number is an empty bar. */
function share(used, limit) {
  if (typeof used !== 'number' || typeof limit !== 'number' || !(limit > 0) || !(used > 0)) return 0;
  return Math.min(1, used / limit);
}

/** "2026-11-27" → "27 nov". */
function shortDay(day) {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(typeof day === 'string' ? day : '');
  const name = m && ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'][Number(m[1]) - 1];
  return name ? Number(m[2]) + ' ' + name : '';
}

/**
 * Which drawing fits the size iOS gives the widget. iOS 27 added an extra
 * large size: 4 × 6 and tall on the iPhone, wide (and as high as the large
 * one) on the iPad. A word in the widget's Parameter field wins over iOS:
 * piccolo, medio, grande, alto.
 */
function layoutFor(family, isPad, parameter) {
  const asked = { piccolo: 'small', medio: 'medium', grande: 'large', alto: 'tall' }[String(parameter || '').trim().toLowerCase()];
  if (asked) return asked;
  if (family === 'small' || family === 'medium' || family === 'large') return family;
  if (typeof family !== 'string' || !family || family.indexOf('accessory') === 0) return 'medium';
  if (family === 'extraLarge' && isPad) return 'large';
  return 'tall';
}

function validUrl(url) {
  return typeof url === 'string' && /^https:\/\/[^\s/]+\/\S*$/.test(url.trim());
}

// ── Scriptable only from here ────────────────────────────────────────────────

const col = (hex, a) => new Color(hex, a === undefined ? 1 : a);

function font(kind, size) {
  if (USE_GEIST) {
    const name = { bold: 'Geist-Bold', semibold: 'Geist-SemiBold', regular: 'Geist-Regular' }[kind];
    if (name) return new Font(name, size);
  }
  if (kind === 'bold') return Font.boldSystemFont(size);
  if (kind === 'semibold') return Font.semiboldSystemFont(size);
  return Font.systemFont(size);
}

function addText(stack, value, kind, size, hex) {
  const t = stack.addText(value);
  t.font = font(kind, size);
  t.textColor = col(hex || INK.text);
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

const muted = (stack, value, size) => addText(stack, value, 'regular', size || 12, INK.muted);

/** A horizontal row; text sits on a shared baseline. */
function row(stack) {
  const r = stack.addStack();
  r.layoutHorizontally();
  r.bottomAlignContent();
  return r;
}

function column(stack) {
  const c = stack.addStack();
  c.layoutVertically();
  return c;
}

/** The BandWith mark: 3 × 3 cells, the top middle one empty, a tall middle pill. */
function markImage(size) {
  const dc = new DrawContext();
  dc.size = new Size(size, size);
  dc.opaque = false;
  dc.respectScreenScale = true;
  dc.setFillColor(col(INK.lime));
  const c = size / 3.25;
  const g = (size - 3 * c) / 2;
  const r = c * 0.34;
  const cell = (x, y, h) => {
    const p = new Path();
    p.addRoundedRect(new Rect(x * (c + g), y * (c + g), c, h), r, r);
    dc.addPath(p);
    dc.fillPath();
  };
  for (const y of [0, 1, 2]) {
    cell(0, y, c);
    cell(2, y, c);
  }
  cell(1, 1, 2 * c + g);
  return dc.getImage();
}

function dotImage(hex) {
  const dc = new DrawContext();
  dc.size = new Size(10, 10);
  dc.opaque = false;
  dc.respectScreenScale = true;
  dc.setFillColor(col(hex));
  dc.fillEllipse(new Rect(1, 1, 8, 8));
  return dc.getImage();
}

/** A wide image that fits the row's width: no fixed width, it follows the widget. */
function fitWide(stack, img) {
  const i = stack.addImage(img);
  i.resizable = true;
  i.applyFittingContentMode();
  return i;
}

/** Bars of the last 14 days on a thin baseline; today in full lime. */
function sparkImage(series, h) {
  const w = 300;
  const dc = new DrawContext();
  dc.size = new Size(w, h + 1);
  dc.opaque = false;
  dc.respectScreenScale = true;
  dc.setFillColor(col(INK.line));
  dc.fillRect(new Rect(0, h, w, 1));
  for (const b of sparkBars(series, w, h)) {
    const p = new Path();
    p.addRoundedRect(new Rect(b.x, b.y, b.w, b.h), 2, 2);
    dc.addPath(p);
    dc.setFillColor(col(INK.lime, b.today ? 1 : 0.45));
    dc.fillPath();
  }
  return dc.getImage();
}

/** A thin track with its filled part; it fits the row's width like the 14 days. */
function meterImage(part, hex) {
  const w = 300;
  const h = 4;
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const bar = (len, c) => {
    const p = new Path();
    p.addRoundedRect(new Rect(0, 0, len, h), 2, 2);
    dc.addPath(p);
    dc.setFillColor(c);
    dc.fillPath();
  };
  bar(w, col(INK.line));
  if (part > 0) bar(Math.max(h, Math.round(part * w)), col(hex));
  return dc.getImage();
}

function hhmm(iso) {
  const d = iso ? new Date(iso) : new Date();
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}

function newWidget() {
  const w = new ListWidget();
  w.backgroundColor = col(INK.bg);
  w.setPadding(PAD, PAD, PAD, PAD);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);
  return w;
}

/** Mark + title on the left; time, limit dot and its words on the right. */
function header(stack, title, s, stale, compact) {
  const lim = (s && s.limits) || {};
  const h = stack.addStack();
  h.layoutHorizontally();
  h.centerAlignContent();
  const m = h.addImage(markImage(15));
  m.imageSize = new Size(15, 15);
  h.addSpacer(6);
  addText(h, title, 'semibold', 13);
  h.addSpacer();
  if (!s) return h;
  if (!compact) {
    muted(h, stale ? 'offline' : hhmm(s.generated_at));
    h.addSpacer(6);
  }
  const d = h.addImage(dotImage(stale ? LEVEL_HEX.unknown : levelHex(lim.level)));
  d.imageSize = new Size(8, 8);
  if (!compact) {
    h.addSpacer(5);
    muted(h, stale ? 'dati vecchi' : limitWords(lim.level));
  }
  return h;
}

/** Label, big number (★ on a record day), the change in words. */
function todayNumber(stack, name, c, big, star) {
  const k = column(stack);
  muted(k, name);
  const n = row(k);
  addText(n, fmt(c.today), 'bold', big);
  if (star) {
    n.addSpacer(3);
    addText(n, '★', 'bold', Math.round(big * 0.45), INK.lime);
  }
  const d = delta(c.today, c.yesterday_by_now);
  if (d) addText(k, d.text, d.dir ? 'semibold' : 'regular', 12, d.dir > 0 ? INK.lime : d.dir < 0 ? INK.down : INK.muted);
  else muted(k, ' ');
  return k;
}

function todayPair(stack, s, labels, big) {
  const su = s.signups || {};
  const b = s.bands || {};
  const p = stack.addStack();
  p.layoutHorizontally();
  p.topAlignContent();
  todayNumber(p, labels[0], su, big, su.record_today === true);
  p.addSpacer(GAP * 2);
  todayNumber(p, labels[1], b, big, false);
  return p;
}

/** A 1 pt line as tall as the numbers beside it (an empty stack needs a height). */
function divider(stack) {
  const v = stack.addStack();
  v.size = new Size(1, 64);
  v.backgroundColor = col(INK.line);
  return v;
}

function weekWords(su, b, bandWords) {
  return plural(su.d7, 'iscritto', 'iscritti') + ' · ' + plural(b.d7, bandWords[0], bandWords[1]);
}

/** "31 iscritti · 12 band": everyone and every band since the start. */
function totalWords(t) {
  return plural(t.accounts, 'iscritto', 'iscritti') + ' · ' + fmt(t.bands) + ' band';
}

/** Today's two numbers, a line, then the week and the total since the start. */
function overview(stack, s) {
  const top = stack.addStack();
  top.layoutHorizontally();
  top.topAlignContent();
  todayPair(top, s, ['Iscritti', 'Band'], 38);
  top.addSpacer();
  divider(top);
  top.addSpacer(GAP + 6);
  const side = column(top);
  muted(side, 'Ultimi 7 giorni');
  addText(side, weekWords(s.signups || {}, s.bands || {}, ['band', 'band']), 'semibold', 14);
  side.addSpacer(GAP);
  muted(side, 'Totale');
  addText(side, totalWords(s.totals || {}), 'semibold', 14);
  return top;
}

function small(s, stale) {
  const su = s.signups || {};
  const b = s.bands || {};
  const w = newWidget();
  header(w, stale ? 'offline' : 'Oggi', s, stale, true);
  w.addSpacer(GAP);
  todayPair(w, s, ['Iscritti', 'Band'], 34);
  w.addSpacer();
  muted(w, 'Ultimi 7 giorni', 11);
  addText(w, weekWords(su, b, ['band', 'band']), 'semibold', 13);
  return w;
}

function medium(s, stale) {
  const act = s.activation_48h || {};
  const risk = s.at_risk || {};
  const w = newWidget();
  header(w, 'BandWith · oggi', s, stale, false);
  w.addSpacer(GAP + 2);
  overview(w, s);
  w.addSpacer();
  const f = row(w);
  muted(f, 'Attivati in 48 h: ');
  addText(f, fmt(act.activated) + ' su ' + fmt(act.signups), 'semibold', 12);
  muted(f, ' · Band a rischio: ');
  addText(f, fmt(risk.count), 'semibold', 12);
  return w;
}

/** A card of the large grid: label, number, unit. It stretches to an equal share of the row. */
function cell(stack, c) {
  const [name, value, unit, hex] = c;
  const k = stack.addStack();
  k.layoutVertically();
  k.backgroundColor = col(INK.card);
  k.cornerRadius = 10;
  k.setPadding(5, 9, 5, 9);
  const l = row(k);
  muted(l, name, 11);
  l.addSpacer();
  const v = row(k);
  addText(v, value, 'bold', 18, hex);
  if (unit) addText(v, unit, 'semibold', 12, INK.muted);
  v.addSpacer();
  return k;
}

/** The 14 days: a label with the 30-day sign-ups, then one bar per day. */
function days14(w, s, h) {
  const su = s.signups || {};
  const lab = row(w);
  muted(lab, 'Iscritti al giorno · 14 giorni', 11);
  lab.addSpacer();
  muted(lab, fmt(su.d30) + ' in 30 giorni', 11);
  w.addSpacer(4);
  fitWide(w, sparkImage(su.series14, h));
}

/**
 * Nine cards: people, new people, bands, one row each; the third card of
 * the first row is the people on iOS and Android (the 30-day users, far
 * from their limit, are in the detail and the header dot, 12-08). The tall
 * size shows them as a bar below, so its third card is the open
 * invitations, and it gets a fourth row: phones, paying people, bands of 2+.
 */
function cards(s, tall) {
  const act = s.activation_48h || {};
  const risk = s.at_risk || {};
  const live = s.live_week || {};
  const tot = s.totals || {};
  const users = s.active_users || {};
  const back = s.returning || {};
  const err = s.app_errors_24h || {};
  const people = (s.platforms || {}).people || {};
  const phones = ['iOS · Android', fmt(people.ios) + ' · ' + fmt(people.android), ''];
  const grid = [
    [
      ['In una band', fmt(tot.accounts_in_band), ' su ' + fmt(tot.accounts)],
      ['Attivi 7 g', fmt(users.d7), ''],
      tall ? ['Inviti in attesa', fmt(s.invites_pending), ''] : phones,
    ],
    [
      ['Attivati 48 h', fmt(act.activated), ' su ' + fmt(act.signups)],
      ['Tornati', fmt(back.active), ' su ' + fmt(back.signups)],
      ['Errori 24 h', fmt(err.count), '', err.count > 0 ? INK.down : INK.text],
    ],
    [
      ['Band attive', fmt(s.active_bands_7d), ' su ' + fmt(tot.bands)],
      ['A rischio', fmt(risk.count), ''],
      ['Live sett.', fmt(live.total), ''],
    ],
  ];
  if (tall) {
    const mm = s.multi_member_bands || {};
    grid.push([phones, ['Paganti', fmt((s.users || {}).paying), ''], ['Band 2+', fmt(mm.count), ' su ' + fmt(mm.of)]]);
  }
  return grid;
}

function addGrid(w, grid) {
  grid.forEach((cells, i) => {
    if (i) w.addSpacer(6);
    const r = w.addStack();
    r.layoutHorizontally();
    cells.forEach((c, j) => {
      if (j) r.addSpacer(6);
      cell(r, c);
    });
  });
}

/** White while a limit is fine; its colour from 70%. */
function warnHex(level) {
  return level === 'warn' || level === 'alert' ? levelHex(level) : INK.text;
}

/** A limit as a line: name, "18 su 85" (or the words given), and a bar that fills up. */
function meter(w, name, used, limit, level, words) {
  const r = row(w);
  muted(r, name);
  r.addSpacer();
  addText(r, words || num(used) + ' su ' + num(limit), 'semibold', 12, warnHex(level));
  w.addSpacer(3);
  fitWide(w, meterImage(share(used, limit), level === 'warn' || level === 'alert' ? levelHex(level) : INK.lime));
}

function large(s, stale) {
  const w = newWidget();
  header(w, 'BandWith · oggi', s, stale, false);
  w.addSpacer(GAP + 2);
  overview(w, s);
  w.addSpacer(GAP + 2);
  days14(w, s, 27);
  w.addSpacer();
  addGrid(w, cards(s, false));
  return w;
}

/**
 * The extra-large size of iOS 27 (4 × 6): the large one with room to
 * breathe, then the beta seats and the plan limits as bars, then the
 * best day. Every block is separated by a spacer that takes its share of
 * the height, so it fits a small iPhone and fills the open Duo.
 */
function tall(s, stale) {
  const beta = s.beta || {};
  const lim = s.limits || {};
  const mau = lim.mau_30d || {};
  const em = lim.email_month || {};
  const best = (s.signups || {}).best_day;
  const w = newWidget();
  header(w, 'BandWith · oggi', s, stale, false);
  w.addSpacer(GAP + 2);
  overview(w, s);
  w.addSpacer();
  days14(w, s, 40);
  w.addSpacer();
  addGrid(w, cards(s, true));
  w.addSpacer();
  muted(w, 'Posti beta e limiti', 11);
  w.addSpacer(6);
  meter(w, 'Posti beta', beta.taken, beta.cap, 'ok');
  w.addSpacer(7);
  meter(w, 'Utenti 30 giorni', mau.used, typeof mau.limit === 'number' ? mau.limit : MAU_LIMIT, mau.level);
  w.addSpacer(7);
  meter(w, 'Email del mese', em.used, typeof em.limit === 'number' ? em.limit : EMAIL_MONTH_LIMIT, em.level, emailMonthWords(em));
  w.addSpacer();
  const f = row(w);
  muted(f, 'Giorno migliore: ');
  addText(f, best ? plural(best.count, 'iscritto', 'iscritti') : '–', 'semibold', 12);
  if (best && shortDay(best.day)) muted(f, ' · ' + shortDay(best.day));
  return w;
}

function buildWidget(s, family, stale) {
  s = s || {};
  if (family === 'small') return small(s, stale);
  if (family === 'large') return large(s, stale);
  if (family === 'tall') return tall(s, stale);
  return medium(s, stale);
}

function messageWidget(text) {
  const w = newWidget();
  header(w, 'BandWith', null, false, true);
  w.addSpacer();
  const t = addText(w, text, 'semibold', 13);
  t.lineLimit = 4;
  w.addSpacer();
  return w;
}

async function askSettings() {
  const a = new Alert();
  a.title = 'Contatore BandWith';
  a.message = 'Indirizzo della funzione owner-stats e token. Restano solo nel Portachiavi di questo iPhone.';
  a.addTextField('https://…supabase.co/functions/v1/owner-stats', Keychain.contains(KEY_URL) ? Keychain.get(KEY_URL) : '');
  a.addSecureTextField('token', '');
  a.addAction('Salva');
  a.addCancelAction('Annulla');
  if ((await a.presentAlert()) === -1) return false;
  const url = a.textFieldValue(0).trim();
  const token = a.textFieldValue(1).trim();
  if (!validUrl(url)) {
    const e = new Alert();
    e.title = 'Indirizzo non valido';
    e.message = 'Deve iniziare con https:// (lo trovi nella guida).';
    e.addAction('OK');
    await e.presentAlert();
    return false;
  }
  Keychain.set(KEY_URL, url);
  if (token) Keychain.set(KEY_TOKEN, token);
  return true;
}

async function fetchStats() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
  try {
    const req = new Request(Keychain.get(KEY_URL));
    req.headers = { 'x-owner-token': Keychain.get(KEY_TOKEN), Accept: 'application/json' };
    req.timeoutInterval = 15;
    const body = await req.loadString();
    const status = req.response && req.response.statusCode;
    if (status !== 200) return { error: status === 404 ? 'Token o indirizzo sbagliato (404).' : 'Il server ha risposto ' + status + '.' };
    const stats = JSON.parse(body);
    fm.writeString(cache, body);
    return { stats, stale: false };
  } catch (e) {
    if (fm.fileExists(cache)) return { stats: JSON.parse(fm.readString(cache)), stale: true };
    return { error: 'Nessuna connessione.' };
  }
}

async function main() {
  const configured = Keychain.contains(KEY_URL) && Keychain.contains(KEY_TOKEN);
  if (config.runsInWidget) {
    if (!configured) {
      Script.setWidget(messageWidget('Apri lo script in Scriptable per inserire indirizzo e token.'));
      return Script.complete();
    }
    const r = await fetchStats();
    const family = layoutFor(config.widgetFamily, Device.isPad(), args.widgetParameter);
    Script.setWidget(r.error ? messageWidget(r.error) : buildWidget(r.stats, family, r.stale));
    return Script.complete();
  }

  // In the app: set up once, then the detail and the previews.
  if (!configured && !(await askSettings())) return Script.complete();
  for (;;) {
    const r = await fetchStats();
    const a = new Alert();
    a.title = r.error ? 'Contatore BandWith' : 'BandWith · ' + (r.stale ? 'offline, ' : '') + hhmm(r.stats.generated_at);
    a.message = r.error || detailLines(r.stats).join('\n');
    a.addAction('Anteprima piccolo');
    a.addAction('Anteprima medio');
    a.addAction('Anteprima grande');
    a.addAction('Cambia indirizzo o token');
    a.addDestructiveAction('Cancella dal telefono');
    a.addCancelAction('Chiudi');
    const i = await a.presentSheet();
    if (i === 0 && r.stats) await buildWidget(r.stats, 'small', r.stale).presentSmall();
    else if (i === 1 && r.stats) await buildWidget(r.stats, 'medium', r.stale).presentMedium();
    else if (i === 2 && r.stats) await buildWidget(r.stats, 'large', r.stale).presentLarge();
    else if (i === 3) await askSettings();
    else if (i === 4) {
      if (Keychain.contains(KEY_URL)) Keychain.remove(KEY_URL);
      if (Keychain.contains(KEY_TOKEN)) Keychain.remove(KEY_TOKEN);
      return Script.complete();
    } else return Script.complete();
  }
}

if (typeof Script === 'undefined') {
  // Not in Scriptable (the repo's tests): hand over the helpers only.
  globalThis.__bwOwnerWidget = { fmt, num, emailMonthWords, plural, delta, levelHex, limitWords, sparkBars, detailLines, validUrl, share, shortDay, layoutFor, INK, buildWidget, messageWidget };
} else {
  await main();
}
