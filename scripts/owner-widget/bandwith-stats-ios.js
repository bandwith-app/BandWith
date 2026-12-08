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
  soft: '#c9c9c9',
  warn: '#ffa53d',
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

// ── Direction A (12-08): the health of the bands ────────────────────────────

const sum = (xs) => (Array.isArray(xs) ? xs.reduce((a, x) => a + (typeof x === 'number' && isFinite(x) ? x : 0), 0) : 0);
const isNum = (n) => typeof n === 'number' && isFinite(n);

/** This week's sign-ups (the last 7 days of the 14) against the 7 days before. */
function weekCompare(s) {
  const series = ((s || {}).signups || {}).series14;
  if (!Array.isArray(series) || series.length !== 14) return null;
  const prev = sum(series.slice(0, 7));
  const cur = sum(series.slice(7));
  return { cur, prev, diff: cur - prev };
}

/** "▲ 8 sulla precedente", "▼ 2 sulla precedente", "come la precedente". */
function weekDiffWords(w) {
  if (!w) return '';
  if (w.diff > 0) return '▲ ' + fmt(w.diff) + ' sulla precedente';
  if (w.diff < 0) return '▼ ' + fmt(-w.diff) + ' sulla precedente';
  return 'come la precedente';
}

/** Where bands get lost: created, with an event, 2+ people, 2+ and active, paying. */
function bandFunnel(s) {
  const tot = s.totals || {};
  const mm = s.multi_member_bands || {};
  const fd = s.founding || {};
  const pl = s.plans || {};
  return [
    { n: tot.bands, label: 'create' },
    { n: fd.candidates, label: 'con un evento' },
    { n: mm.count, label: 'con 2+ persone' },
    { n: mm.active_7d, label: '2+ e attive 7 g' },
    { n: pl.paying, label: 'paganti' },
  ].map((r) => ({ n: isNum(r.n) ? r.n : null, label: r.label, share: isNum(r.n) && isNum(tot.bands) && tot.bands > 0 ? Math.min(1, r.n / tot.bands) : 0 }));
}

/** Where people get lost: signed up, in a band, paying. */
function peopleFunnel(s) {
  const tot = s.totals || {};
  const u = s.users || {};
  return [
    { n: tot.accounts, label: 'iscritte' },
    { n: tot.accounts_in_band, label: 'in una band' },
    { n: u.paying, label: 'paganti' },
  ].map((r) => ({ n: isNum(r.n) ? r.n : null, label: r.label, share: isNum(r.n) && isNum(tot.accounts) && tot.accounts > 0 ? Math.min(1, r.n / tot.accounts) : 0 }));
}

/** People by app, for the split bar: iOS, Android, web only, unknown. */
function appSplit(s) {
  const pf = s.platforms || {};
  const p = pf.people || {};
  return {
    parts: [
      { key: 'ios', label: 'iOS', n: isNum(p.ios) ? p.ios : 0, hex: INK.lime },
      { key: 'android', label: 'Android', n: isNum(p.android) ? p.android : 0, hex: '#9fc237' },
      { key: 'web', label: 'web', n: isNum(p.web) ? p.web : 0, hex: '#5b5b5b' },
      { key: 'unknown', label: '?', n: isNum(p.unknown) ? p.unknown : 0, hex: '#333333' },
    ],
    known: !!pf.people,
    exact: pf.exact === true,
  };
}

/** The one warning that matters: bands quiet for 14 days, and how many of them have 2+ people. */
function riskNote(s) {
  const r = s.at_risk || {};
  if (!isNum(r.count)) return { level: 'unknown', strong: 'Band ferme: –', rest: '' };
  if (r.count === 0) return { level: 'ok', strong: 'Nessuna band ferma', rest: ' da 14 giorni' };
  const sizes = Array.isArray(s.band_sizes) ? s.band_sizes : [];
  const multi = sizes.filter((b) => b.state === 'quiet' && b.members >= 2).length;
  return {
    level: 'warn',
    strong: plural(r.count, 'band ferma', 'band ferme'),
    rest: ' da 14 giorni' + (multi ? ', ' + fmt(multi) + ' con 2+ persone' : ''),
  };
}

/** HTML-safe text (band names are typed by people). */
function esc(v) {
  return String(v === null || v === undefined ? '–' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** The short stories worth reading first, built from the numbers (band names only). */
function insights(s) {
  const out = [];
  const sizes = Array.isArray(s.band_sizes) ? s.band_sizes : [];
  const multi = sizes.filter((b) => b.members >= 2);
  const quietMulti = multi.filter((b) => b.state === 'quiet');
  const mm = s.multi_member_bands || {};
  if (quietMulti.length) {
    out.push({
      level: 'warn',
      html: '<b>' + fmt(quietMulti.length) + (quietMulti.length === 1 ? ' band' : ' delle ' + fmt(multi.length) + ' band') + ' con 2+ persone ' +
        (quietMulti.length === 1 ? 'è ferma' : 'sono ferme') + '</b> da 14 giorni: ' +
        quietMulti.map((b) => esc(b.name)).join(', ') + '.' +
        (isNum(mm.active_7d) ? ' Con più membri e attive in 7 giorni: ' + fmt(mm.active_7d) + '.' : ''),
    });
  }
  const err = s.app_errors_24h || {};
  if (isNum(err.count) && err.count > 0) {
    out.push({
      level: 'warn',
      html: '<b>' + plural(err.count, "errore dell'app", "errori dell'app") + '</b> nelle ultime 24 ore' +
        (err.top_screen ? ', soprattutto in ' + esc(err.top_screen.name) : '') + '.',
    });
  }
  const lim = s.limits || {};
  if (lim.level === 'warn' || lim.level === 'alert') out.push({ level: lim.level, html: '<b>' + esc(limitWords(lim.level)) + '</b>: guarda Email del mese e Utenti 30 giorni.' });
  const su = s.signups || {};
  if (su.record_today) out.push({ level: 'ok', html: '<b>Record</b>: ' + plural(su.today, 'iscritto', 'iscritti') + ' oggi, più di ogni altro giorno.' });
  return out;
}

const STATE_WORDS = { active: 'attiva', quiet: 'ferma', new: 'nuova', calm: 'tranquilla' };

/** The full-screen page opened by a tap on the widget (Scriptable WebView): three tabs, insights first. */
function detailPage(s, stale) {
  s = s || {};
  const su = s.signups || {};
  const b = s.bands || {};
  const tot = s.totals || {};
  const au = s.active_users || {};
  const act = s.activation_48h || {};
  const back = s.returning || {};
  const live = s.live_week || {};
  const src = s.sources_7d || {};
  const err = s.app_errors_24h || {};
  const beta = s.beta || {};
  const lim = s.limits || {};
  const em = lim.email_month || {};
  const mau = lim.mau_30d || {};
  const pf = s.platforms || {};
  const ppl = pf.people || {};
  const u = s.users || {};
  const pl = s.plans || {};
  const ce = s.client_events || {};
  const pg = s.public_gigs || {};
  const fd = s.founding || {};
  const mm = s.multi_member_bands || {};
  const kv = (k, v, hex) => '<div class="kv"><span>' + esc(k) + '</span><b' + (hex ? ' style="color:' + hex + '"' : '') + '>' + esc(v) + '</b></div>';
  const sec = (title, body) => '<section><h4>' + esc(title) + '</h4>' + body + '</section>';
  const tally = (o) => {
    const keys = Object.keys(o || {}).sort((x, y) => o[y] - o[x] || x.localeCompare(y));
    return keys.length ? keys.map((k) => k + ' ' + o[k]).join(' · ') : '–';
  };
  const bars = (series) => {
    const xs = Array.isArray(series) ? series : [];
    const max = Math.max.apply(null, xs.concat([1]));
    return '<div class="bars">' + xs.map((v, i) => '<i class="' + (i >= 7 ? 'cur' : '') + '" style="height:' + Math.round(((v > 0 ? v : 0) / max) * 100) + '%"></i>').join('') + '</div>';
  };
  const meterRow = (name, used, limit, level) => {
    const part = share(used, limit);
    const hex = level === 'warn' || level === 'alert' ? levelHex(level) : INK.lime;
    return '<div class="kv"><span>' + esc(name) + '</span><b>' + esc(num(used)) + ' / ' + esc(num(limit)) + '</b></div><div class="meter"><i style="width:' + Math.round(part * 100) + '%;background:' + hex + '"></i></div>';
  };
  const w = weekCompare(s);
  const ins = insights(s);
  const sizes = Array.isArray(s.band_sizes) ? s.band_sizes : [];
  const wk = { ok: '#2fbf71', warn: INK.warn, alert: LEVEL_HEX.alert };

  const today = [
    sec('Iscritti',
      bars(su.series14) + '<div class="sub2"><span>settimana prima · ' + esc(w ? w.prev : '–') + '</span><span>questa · ' + esc(w ? w.cur : '–') + '</span></div>' +
      kv('Oggi', fmt(su.today) + " (ieri a quest'ora " + fmt(su.yesterday_by_now) + ')') +
      kv('Ultimi 7 giorni', fmt(su.d7) + (w ? ' · ' + weekDiffWords(w) : '')) +
      kv('Ultimi 30 giorni', fmt(su.d30)) +
      kv('Giorno migliore', su.best_day ? fmt(su.best_day.count) + ' (' + (shortDay(su.best_day.day) || su.best_day.day) + ')' : '–') +
      kv('Band nuove · oggi / 7 g / 30 g', fmt(b.today) + ' / ' + fmt(b.d7) + ' / ' + fmt(b.d30))),
    sec('Attività',
      kv('Persone attive · 7 / 30 giorni', fmt(au.d7) + ' / ' + fmt(au.d30)) +
      kv('Attivati in 48 h', fmt(act.activated) + ' su ' + fmt(act.signups)) +
      kv('Tornati (settimana scorsa)', fmt(back.active) + ' su ' + fmt(back.signups)) +
      kv('Live da lunedì', fmt(live.total) + ' (prove ' + fmt(live.rehearsals) + ', concerti ' + fmt(live.gigs) + ')')),
    sec('App e provenienza',
      kv('Persone su iOS · Android', fmt(ppl.ios) + ' · ' + fmt(ppl.android)) +
      kv('Solo web · non noto', fmt(ppl.web) + ' · ' + fmt(ppl.unknown) + (pf.people && !pf.exact ? ' (stima)' : '')) +
      (pf.d30 ? kv("Hanno aperto l'app in 30 giorni", 'iOS ' + fmt(pf.d30.ios) + ' · Android ' + fmt(pf.d30.android) + ' · web ' + fmt(pf.d30.web)) : '') +
      ((pf.versions || {}).ios ? kv('Ultima versione iOS', pf.versions.ios.name + ' (' + fmt(pf.versions.ios.count) + ')') : '') +
      ((pf.versions || {}).android ? kv('Ultima versione Android', pf.versions.android.name + ' (' + fmt(pf.versions.android.count) + ')') : '') +
      kv('Lingue (iscritti 7 g)', tally(src.languages)) +
      kv('Piattaforme (iscritti 7 g)', tally(src.platforms))),
    sec("Errori dell'app · 24 ore",
      kv('Segnalati', fmt(err.count) + ' (24 ore prima: ' + fmt(err.prev_24h) + ')', isNum(err.count) && err.count > 0 ? INK.down : '') +
      (err.top_screen ? kv('Schermata', err.top_screen.name + ' (' + fmt(err.top_screen.count) + ')') : '') +
      (err.top_version ? kv('Versione', err.top_version.name + ' (' + fmt(err.top_version.count) + ')') : '')),
    sec('Beta e limiti',
      meterRow('Posti beta', beta.taken, beta.cap, 'ok') +
      kv("Lista d'attesa", fmt(beta.waitlist)) +
      meterRow('Email del mese', em.used, isNum(em.limit) ? em.limit : EMAIL_MONTH_LIMIT, em.level) +
      meterRow('Utenti 30 giorni', mau.used, isNum(mau.limit) ? mau.limit : MAU_LIMIT, mau.level) +
      kv('Email ultime 24 ore', fmt(s.emails_24h))),
  ].join('');

  const list = sizes.map((x) => {
    const dots = Math.min(x.members, 8);
    const st = x.state ? STATE_WORDS[x.state] || '' : '';
    return '<div class="band"><span class="nm">' + esc(x.name) + '</span><span class="dots">' + '<i></i>'.repeat(dots) + (x.members > 8 ? '+' : '') +
      '</span><span class="n">' + esc(fmt(x.members)) + '</span><span class="st ' + esc(x.state || '') + '">' + esc(st) + '</span></div>';
  }).join('');
  const bandsTab = [
    sec('Band · ' + fmt(tot.bands),
      bandFunnel(s).map((r) => '<div class="fun"><b>' + esc(fmt(r.n)) + '</b><span>' + esc(r.label) + '</span><div class="track"><i style="width:' + Math.round(r.share * 100) + '%"></i></div></div>').join('') +
      kv('Attive negli ultimi 7 giorni', fmt(tot.bands_active_7d)) +
      kv('Ferme da 14 giorni', fmt((s.at_risk || {}).count), isNum((s.at_risk || {}).count) && s.at_risk.count > 0 ? INK.warn : '') +
      kv('Con piano fondatore', fmt(fd.granted)) +
      kv('Inviti in attesa', fmt(s.invites_pending))),
    sec('Membri per band', list || '<p class="muted">–</p>'),
  ].join('');

  const moneyTab = [
    sec('Persone',
      peopleFunnel(s).map((r) => '<div class="fun"><b>' + esc(fmt(r.n)) + '</b><span>' + esc(r.label) + '</span><div class="track"><i style="width:' + Math.round(r.share * 100) + '%"></i></div></div>').join('') +
      kv('Paganti · Pro / Bandleader', fmt(u.pro) + ' / ' + fmt(u.bandleader)) +
      kv('Free', fmt(u.free)) +
      kv('In una band con piano', fmt(u.in_paid_band))),
    sec('Band e incassi',
      kv('Band paganti', fmt(pl.paying) + (isNum(pl.past_due) && pl.past_due > 0 ? ' (' + fmt(pl.past_due) + ' in ritardo)' : '')) +
      kv('In prova · in omaggio', fmt(pl.trialing) + ' · ' + fmt(pl.granted)) +
      kv('MRR (prezzi di listino)', usd(pl.mrr_usd))),
    sec('Clienti · questo mese',
      kv('Eventi cliente', fmt(ce.events) + ' in ' + fmt(ce.bands) + ' band') +
      kv('Band free oltre il limite (' + fmt(ce.free_limit) + ')', fmt(ce.over_free))),
    sec('Pagine gig',
      kv('Pagine', fmt(pg.pages) + ' (pubbliche ' + fmt(pg.public) + ')') +
      kv('Nuove in 7 giorni', fmt(pg.new_7d)) +
      kv('Visite ultime 24 ore', fmt(pg.views_24h))),
  ].join('');

  const when = (stale ? 'offline · ' : '') + (s.generated_at ? hhmm(s.generated_at) : '–') + ' · ' + limitWords(lim.level);
  const foot = '<footer>' +
    (s.excluded ? '<p>Esclusi (test): ' + esc(fmt(s.excluded.bands)) + ' band, ' + esc(fmt(s.excluded.accounts)) + ' account.</p>' : '') +
    (Array.isArray(s.errors) && s.errors.length ? '<p class="warn">Fonti non lette: ' + esc(s.errors.join(', ')) + '</p>' : '') +
    '<p><a href="bw://settings">Indirizzo e token</a> · <a href="bw://preview">Anteprime del widget</a> · <a href="bw://forget">Cancella dal telefono</a></p>' +
    '<p id="hint" class="muted"></p></footer>';
  return '<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<style>' +
    ':root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:' + INK.bg + ';color:#fff;font:15px -apple-system,system-ui,sans-serif;padding:max(16px,env(safe-area-inset-top)) 16px 32px}' +
    'h1{font-size:28px;margin:4px 0 0;letter-spacing:-.5px}.when{color:' + INK.muted + ';font-size:13px;margin:2px 0 14px}' +
    '.seg{display:flex;background:#1a1a1a;border-radius:9px;padding:2px;margin-bottom:14px;position:sticky;top:0;z-index:2}' +
    '.seg button{flex:1;border:0;background:none;color:' + INK.soft + ';font:inherit;font-size:14px;padding:7px 0;border-radius:7px}.seg button.on{background:#2e2e2e;color:#fff;font-weight:600}' +
    '.tab{display:none}.tab.on{display:block}' +
    '.ins{border-radius:12px;padding:10px 12px;font-size:14px;line-height:1.45;margin-bottom:10px}.ins.warn{background:rgba(255,165,61,.12);color:#ffd9ad}.ins.warn b{color:' + INK.warn + '}' +
    '.ins.alert{background:rgba(255,77,61,.14);color:#ffc2bb}.ins.ok{background:rgba(213,251,70,.09);color:#e9f7b8}.ins.ok b{color:' + INK.lime + '}' +
    'section{background:' + INK.card + ';border-radius:16px;padding:12px 14px;margin-bottom:12px}h4{margin:0 0 8px;color:' + INK.muted + ';font-size:11px;letter-spacing:.9px;text-transform:uppercase}' +
    '.kv{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid #222}.kv:first-of-type{border-top:0}.kv span{color:' + INK.soft + '}.kv b{font-weight:600;text-align:right}' +
    '.bars{display:flex;align-items:flex-end;gap:3px;height:44px;border-bottom:1px solid ' + INK.line + '}.bars i{flex:1;background:rgba(213,251,70,.38);border-radius:2px 2px 0 0}.bars i.cur{background:' + INK.lime + '}' +
    '.sub2{display:flex;justify-content:space-between;color:' + INK.muted + ';font-size:11px;margin:4px 0 6px}' +
    '.fun{display:grid;grid-template-columns:30px 120px 1fr;align-items:center;gap:8px;padding:4px 0;font-size:14px}.fun b{text-align:right}.fun span{color:' + INK.soft + '}' +
    '.track,.meter{height:8px;border-radius:4px;background:' + INK.line + ';overflow:hidden}.track i,.meter i{display:block;height:100%;background:' + INK.lime + ';border-radius:4px}.meter{height:4px;margin:0 0 6px}' +
    '.band{display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px solid #222}.band:first-of-type{border-top:0}.band .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.dots{display:flex;gap:3px}.dots i{width:8px;height:8px;border-radius:50%;background:' + INK.lime + '}.band .n{width:18px;text-align:right;color:' + INK.muted + ';font-size:13px}' +
    '.st{width:70px;text-align:right;font-size:12px;color:' + INK.muted + '}.st.active{color:' + INK.lime + '}.st.quiet{color:' + INK.warn + '}' +
    'footer{color:' + INK.muted + ';font-size:12px;line-height:1.5;margin-top:6px}footer a{color:' + INK.lime + ';text-decoration:none}.warn{color:' + INK.warn + '}.muted{color:' + INK.muted + '}' +
    '</style></head><body>' +
    '<h1>BandWith</h1><div class="when">' + esc(when) + '</div>' +
    ins.map((x) => '<div class="ins ' + esc(x.level) + '">' + x.html + '</div>').join('') +
    '<div class="seg"><button data-t="oggi" class="on">Oggi</button><button data-t="band">Band</button><button data-t="soldi">Soldi</button></div>' +
    '<div id="oggi" class="tab on">' + today + '</div><div id="band" class="tab">' + bandsTab + '</div><div id="soldi" class="tab">' + moneyTab + '</div>' +
    foot +
    '<script>for(const b of document.querySelectorAll(".seg button"))b.onclick=()=>{for(const x of document.querySelectorAll(".seg button,.tab"))x.classList.remove("on");b.classList.add("on");document.getElementById(b.dataset.t).classList.add("on");scrollTo(0,0)};' +
    'for(const a of document.querySelectorAll("footer a"))a.addEventListener("click",()=>{document.getElementById("hint").textContent="Tocca Fine in alto per continuare."});</script>' +
    '</body></html>';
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
function sparkImage(series, h, weekSplit) {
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
    dc.setFillColor(col(INK.lime, (weekSplit ? b.x >= w / 2 : b.today) ? 1 : 0.45));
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
  // A tap runs this script (the full page), even with "When Interacting" left on "Open App".
  if (typeof URLScheme !== 'undefined') w.url = URLScheme.forRunningScript();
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

/** A small all-caps label above a block. */
function caption(stack, value) {
  addText(stack, value.toUpperCase(), 'semibold', 10, INK.muted);
}

/** A funnel as one picture: number, words, a bar as long as its share; it fits the widget's width. */
function funnelImage(rows, rowH) {
  const w = 306;
  const h = rows.length * rowH;
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const barX = 150;
  const barH = 8;
  rows.forEach((r, i) => {
    const y = i * rowH;
    dc.setFont(font('bold', 13));
    dc.setTextColor(col(INK.text));
    dc.setTextAlignedRight();
    dc.drawTextInRect(fmt(r.n), new Rect(0, y + (rowH - 16) / 2, 26, 16));
    dc.setFont(font('regular', 12));
    dc.setTextColor(col(INK.soft));
    dc.setTextAlignedLeft();
    dc.drawTextInRect(r.label, new Rect(34, y + (rowH - 15) / 2, barX - 40, 15));
    const track = new Path();
    track.addRoundedRect(new Rect(barX, y + (rowH - barH) / 2, w - barX, barH), barH / 2, barH / 2);
    dc.addPath(track);
    dc.setFillColor(col(INK.line));
    dc.fillPath();
    if (r.share > 0) {
      const fill = new Path();
      fill.addRoundedRect(new Rect(barX, y + (rowH - barH) / 2, Math.max(barH, Math.round(r.share * (w - barX))), barH), barH / 2, barH / 2);
      dc.addPath(fill);
      dc.setFillColor(col(INK.lime));
      dc.fillPath();
    }
  });
  return dc.getImage();
}

/** One bar split by app (iOS, Android, web, unknown), 2 pt apart. */
function splitImage(parts) {
  const w = 306;
  const h = 8;
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const shown = parts.filter((p) => p.n > 0);
  const total = sum(shown.map((p) => p.n));
  const gaps = Math.max(0, shown.length - 1) * 2;
  let x = 0;
  const bar = (len, hex) => {
    const p = new Path();
    p.addRoundedRect(new Rect(x, 0, len, h), 2, 2);
    dc.addPath(p);
    dc.setFillColor(col(hex));
    dc.fillPath();
  };
  if (!total) {
    bar(w, INK.line);
    return dc.getImage();
  }
  shown.forEach((p) => {
    const len = Math.max(2, ((w - gaps) * p.n) / total);
    bar(len, p.hex);
    x += len + 2;
  });
  return dc.getImage();
}

/** The number to grow, big, and the active people beside it. */
function hero(w, s) {
  const tot = s.totals || {};
  const au = s.active_users || {};
  const top = w.addStack();
  top.layoutHorizontally();
  top.bottomAlignContent();
  const left = column(top);
  muted(left, 'Band attive · 7 giorni', 11);
  left.addSpacer(2);
  const n = row(left);
  addText(n, fmt(s.active_bands_7d), 'bold', 40);
  n.addSpacer(5);
  addText(n, 'su ' + fmt(tot.bands), 'semibold', 13, INK.muted);
  top.addSpacer();
  const right = column(top);
  const l1 = row(right);
  l1.addSpacer();
  muted(l1, 'Persone attive', 11);
  right.addSpacer(2);
  const l2 = row(right);
  l2.addSpacer();
  addText(l2, fmt(au.d7), 'bold', 22);
  l2.addSpacer(4);
  addText(l2, 'su ' + fmt(tot.accounts), 'semibold', 13, INK.muted);
  return top;
}

/** The warning chip: orange when bands are quiet, a quiet green line when none is. */
function riskChip(w, s) {
  const r = riskNote(s);
  const hex = r.level === 'warn' ? INK.warn : r.level === 'ok' ? INK.lime : INK.muted;
  const c = w.addStack();
  c.layoutHorizontally();
  c.centerAlignContent();
  c.backgroundColor = col(hex, r.level === 'warn' ? 0.14 : 0.08);
  c.cornerRadius = 10;
  c.setPadding(7, 10, 7, 10);
  const d = c.addImage(dotImage(hex));
  d.imageSize = new Size(8, 8);
  c.addSpacer(7);
  addText(c, r.strong, 'bold', 12, hex);
  addText(c, r.rest, 'regular', 12, r.level === 'warn' ? '#ffd9ad' : INK.soft);
  c.addSpacer();
  return c;
}

/** This week's sign-ups against the week before (no "today vs yesterday" scare at 10 am). */
function weekLine(w, s, right) {
  const wk = weekCompare(s);
  const f = row(w);
  muted(f, 'Iscritti 7 g ', 11);
  addText(f, fmt(wk ? wk.cur : (s.signups || {}).d7), 'bold', 11);
  if (wk) addText(f, '  ' + weekDiffWords(wk), 'semibold', 11, wk.diff > 0 ? INK.lime : wk.diff < 0 ? INK.down : INK.muted);
  f.addSpacer();
  if (right) muted(f, right, 11);
  return f;
}

/** Large (direction A, 12-08): the bands that grow and stay alive. */
function large(s, stale) {
  const p = (s.platforms || {}).people || {};
  const w = newWidget();
  header(w, 'BandWith', s, stale, false);
  w.addSpacer(12);
  hero(w, s);
  w.addSpacer();
  caption(w, 'Imbuto delle band');
  w.addSpacer(6);
  fitWide(w, funnelImage(bandFunnel(s), 19));
  w.addSpacer();
  riskChip(w, s);
  w.addSpacer(8);
  weekLine(w, s, 'iOS ' + fmt(p.ios) + ' · Android ' + fmt(p.android));
  return w;
}

/**
 * Extra large of iOS 27 (4 × 6): the large one, then the people's funnel,
 * the split by app, the 14 days (this week in full lime) and two limits.
 * Every block is apart by a spacer that takes its share of the height, so
 * it fits a small iPhone and fills the open Duo.
 */
function tall(s, stale) {
  const beta = s.beta || {};
  const lim = s.limits || {};
  const mau = lim.mau_30d || {};
  const em = lim.email_month || {};
  const su = s.signups || {};
  const wk = weekCompare(s);
  const split = appSplit(s);
  const w = newWidget();
  header(w, 'BandWith', s, stale, false);
  w.addSpacer(12);
  hero(w, s);
  w.addSpacer();
  caption(w, 'Imbuto delle band');
  w.addSpacer(6);
  fitWide(w, funnelImage(bandFunnel(s), 18));
  w.addSpacer();
  caption(w, 'Imbuto delle persone');
  w.addSpacer(6);
  fitWide(w, funnelImage(peopleFunnel(s), 18));
  w.addSpacer();
  fitWide(w, splitImage(split.parts));
  w.addSpacer(4);
  const leg = row(w);
  split.parts.forEach((part, i) => {
    if (i) leg.addSpacer(8);
    addText(leg, '■ ', 'regular', 9, part.hex === '#333333' ? '#555555' : part.hex);
    addText(leg, part.label + ' ' + fmt(part.n), 'regular', 11, INK.soft);
  });
  leg.addSpacer();
  if (split.known && !split.exact) muted(leg, 'stima', 11);
  w.addSpacer();
  fitWide(w, sparkImage(su.series14, 26, true));
  w.addSpacer(3);
  const sl = row(w);
  muted(sl, 'settimana prima ' + fmt(wk ? wk.prev : null), 10);
  sl.addSpacer();
  muted(sl, 'questa ' + fmt(wk ? wk.cur : null) + (su.best_day ? ' · record ' + fmt(su.best_day.count) + (shortDay(su.best_day.day) ? ' (' + shortDay(su.best_day.day) + ')' : '') : ''), 10);
  w.addSpacer();
  // The 30-day users take the place of the beta seats as soon as they pass 70%.
  if (mau.level === 'warn' || mau.level === 'alert') meter(w, 'Utenti 30 giorni', mau.used, isNum(mau.limit) ? mau.limit : MAU_LIMIT, mau.level);
  else meter(w, 'Posti beta', beta.taken, beta.cap, 'ok');
  w.addSpacer(6);
  meter(w, 'Email del mese', em.used, isNum(em.limit) ? em.limit : EMAIL_MONTH_LIMIT, em.level, emailMonthWords(em));
  w.addSpacer();
  riskChip(w, s);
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

  // In the app (also a tap on the widget): the full page, then what its links asked for.
  if (!configured && !(await askSettings())) return Script.complete();
  for (;;) {
    const r = await fetchStats();
    if (r.error) {
      const e = new Alert();
      e.title = 'Contatore BandWith';
      e.message = r.error;
      e.addAction('Cambia indirizzo o token');
      e.addCancelAction('Chiudi');
      if ((await e.presentAlert()) === 0) {
        await askSettings();
        continue;
      }
      return Script.complete();
    }
    let asked = null;
    const view = new WebView();
    view.shouldAllowRequest = (req) => {
      const m = /^bw:\/\/(\w+)/.exec(String((req && req.url) || ''));
      if (!m) return true;
      asked = m[1];
      return false;
    };
    await view.loadHTML(detailPage(r.stats, r.stale));
    await view.present(true);
    if (asked === 'settings') await askSettings();
    else if (asked === 'preview') await previews(r.stats, r.stale);
    else if (asked === 'forget') {
      const c = new Alert();
      c.title = 'Cancellare indirizzo e token dal telefono?';
      c.addDestructiveAction('Cancella');
      c.addCancelAction('No');
      if ((await c.presentAlert()) === 0) {
        if (Keychain.contains(KEY_URL)) Keychain.remove(KEY_URL);
        if (Keychain.contains(KEY_TOKEN)) Keychain.remove(KEY_TOKEN);
        return Script.complete();
      }
    } else return Script.complete();
  }
}

/** The widget in every size, as the home screen would show it. */
async function previews(stats, stale) {
  const a = new Alert();
  a.title = 'Anteprima del widget';
  a.addAction('Piccolo');
  a.addAction('Medio');
  a.addAction('Grande');
  a.addCancelAction('Indietro');
  const i = await a.presentSheet();
  if (i === 0) await buildWidget(stats, 'small', stale).presentSmall();
  else if (i === 1) await buildWidget(stats, 'medium', stale).presentMedium();
  else if (i === 2) await buildWidget(stats, 'large', stale).presentLarge();
}

if (typeof Script === 'undefined') {
  // Not in Scriptable (the repo's tests): hand over the helpers only.
  globalThis.__bwOwnerWidget = { fmt, num, emailMonthWords, plural, delta, levelHex, limitWords, sparkBars, detailLines, validUrl, share, shortDay, layoutFor, INK, buildWidget, messageWidget, weekCompare, weekDiffWords, bandFunnel, peopleFunnel, appSplit, riskNote, insights, esc, detailPage };
} else {
  await main();
}
