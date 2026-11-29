// BandWith · contatore del proprietario (widget iPhone, app Scriptable).
//
// Incolla tutto questo file in un nuovo script di Scriptable (nome:
// "BandWith"). Al primo avvio chiede l'indirizzo della funzione e il token:
// restano nel Portachiavi (Keychain) del telefono, mai in questo file.
// Guida: scripts/owner-widget/GUIDA.md
//
// Look: 'ink' (fondo ink, dettagli lime: quello scelto) oppure 'lime' (fondo lime, numeri in ink).
const THEME = 'ink';
// Font Geist se installato sul telefono (altrimenti il font di sistema).
const USE_GEIST = false;
// Ogni quanto il widget chiede numeri nuovi (iOS decide il momento esatto).
const REFRESH_MINUTES = 15;

const KEY_URL = 'bw_owner_stats_url';
const KEY_TOKEN = 'bw_owner_stats_token';
const CACHE_FILE = 'bw-owner-stats-cache.json';

const THEMES = {
  lime: {
    bg: ['#e5ff84', '#d5fb46'],
    text: '#050505',
    muted: '#050505',
    mutedOpacity: 0.62,
    accent: '#050505',
    up: '#050505',
    down: '#7a1d10',
    chip: '#050505',
    chipOpacity: 0.07,
    spark: '#050505',
    sparkFill: '#050505',
    sparkFillOpacity: 0.08,
    mark: '#050505',
  },
  ink: {
    bg: ['#050505', '#050505'],
    text: '#ffffff',
    muted: '#8a8a8a',
    mutedOpacity: 1,
    accent: '#d5fb46',
    up: '#d5fb46',
    down: '#ff8a7a',
    chip: '#1c1c1c',
    chipOpacity: 1,
    spark: '#d5fb46',
    sparkFill: '#d5fb46',
    sparkFillOpacity: 0.45,
    mark: '#d5fb46',
  },
};

const LEVEL_HEX = { ok: '#2fbf71', warn: '#ff9f1a', alert: '#ff4d3d', unknown: '#8a8a8a' };

// ── Helpers (also used by the repo's tests) ──────────────────────────────────

function fmt(n) {
  return typeof n === 'number' && isFinite(n) ? String(n) : '–';
}

/** Today against yesterday at the same hour: ▲n, ▼n or =. */
function delta(today, ref) {
  if (typeof today !== 'number' || typeof ref !== 'number') return null;
  const d = today - ref;
  if (d > 0) return { text: '▲' + d, dir: 1 };
  if (d < 0) return { text: '▼' + -d, dir: -1 };
  return { text: '=', dir: 0 };
}

function levelHex(level) {
  return LEVEL_HEX[level] || LEVEL_HEX.unknown;
}

/** Points of a line through `series`, inside w × h (y grows downwards). */
function sparkPoints(series, w, h) {
  const s = Array.isArray(series) && series.length > 1 ? series : [0, 0];
  const max = Math.max.apply(null, s);
  const min = Math.min.apply(null, s);
  const pad = 2;
  return s.map((v, i) => ({
    x: Math.round((i / (s.length - 1)) * w * 100) / 100,
    y: max === min ? h / 2 : pad + (1 - (v - min) / (max - min)) * (h - 2 * pad),
  }));
}

function ratio(x) {
  return x && typeof x.used === 'number' ? fmt(x.used) + '/' + fmt(x.limit) : '–/' + fmt(x && x.limit);
}

/** Everything, for the detail shown when the widget is tapped. */
function detailLines(s) {
  const su = s.signups || {};
  const b = s.bands || {};
  const beta = s.beta || {};
  const live = s.live_week || {};
  const lim = s.limits || {};
  const lines = [
    'Iscritti: oggi ' + fmt(su.today) + ' (ieri a quest\'ora ' + fmt(su.yesterday_by_now) + ', ieri ' + fmt(su.yesterday) + ')',
    '  7 giorni ' + fmt(su.d7) + ' · 30 giorni ' + fmt(su.d30),
    'Band nuove: oggi ' + fmt(b.today) + ' · 7 giorni ' + fmt(b.d7) + ' · 30 giorni ' + fmt(b.d30),
    'Band attive (7 giorni): ' + fmt(s.active_bands_7d),
    'Beta: ' + fmt(beta.taken) + '/' + fmt(beta.cap) + ' · lista d\'attesa ' + fmt(beta.waitlist),
    'Live questa settimana: ' + fmt(live.total) + ' (prove ' + fmt(live.rehearsals) + ', concerti ' + fmt(live.gigs) + ')',
    'Limiti gratuiti:',
    '  email 24 h ' + ratio(lim.email_24h) + ' · ' + ((lim.email_24h && lim.email_24h.level) || 'unknown'),
    '  MAU 30 giorni ' + ratio(lim.mau_30d) + ' · ' + ((lim.mau_30d && lim.mau_30d.level) || 'unknown'),
  ];
  const act = s.activation_48h || {};
  const risk = s.at_risk || {};
  const src = s.sources_7d || {};
  const tally = (o) => {
    const keys = Object.keys(o || {}).sort((a, b) => o[b] - o[a] || a.localeCompare(b));
    return keys.length ? keys.map((k) => k + ' ' + o[k]).join(' · ') : '–';
  };
  lines.push('Attivati in 48 h (iscritti 7 giorni): ' + fmt(act.activated) + '/' + fmt(act.signups));
  lines.push('Band a rischio (14 giorni ferme): ' + fmt(risk.count));
  if (risk.names && risk.names.length) lines.push('  ' + risk.names.join(', '));
  lines.push('Lingue 7 giorni: ' + tally(src.languages));
  lines.push('Piattaforme 7 giorni: ' + tally(src.platforms));
  lines.push(
    (su.record_today ? '★ record: oggi ' + fmt(su.today) + '. ' : '') +
      'Giorno migliore: ' + (su.best_day ? fmt(su.best_day.count) + ' (' + su.best_day.day + ')' : '–'),
  );
  lines.push('Inviti in attesa: ' + fmt(s.invites_pending));
  if (s.excluded) lines.push('Esclusi (test): ' + fmt(s.excluded.bands) + ' band, ' + fmt(s.excluded.accounts) + ' account');
  if (s.errors && s.errors.length) lines.push('Fonti non lette: ' + s.errors.join(', '));
  return lines;
}

function validUrl(url) {
  return typeof url === 'string' && /^https:\/\/[^\s/]+\/\S*$/.test(url.trim());
}

// ── Scriptable only from here ────────────────────────────────────────────────

const T = THEMES[THEME] || THEMES.lime;
const col = (hex, a) => new Color(hex, a === undefined ? 1 : a);

function font(kind, size) {
  if (USE_GEIST) {
    const name = { heavy: 'Geist-ExtraBold', bold: 'Geist-Bold', medium: 'Geist-Medium', mono: 'GeistMono-Medium', monoBold: 'GeistMono-SemiBold' }[kind];
    if (name) return new Font(name, size);
  }
  if (kind === 'heavy') return Font.heavySystemFont(size);
  if (kind === 'bold') return Font.boldSystemFont(size);
  if (kind === 'medium') return Font.mediumSystemFont(size);
  if (kind === 'monoBold') return Font.boldMonospacedSystemFont(size);
  return Font.mediumMonospacedSystemFont(size);
}

function addText(stack, value, kind, size, color, opacity) {
  const t = stack.addText(value);
  t.font = font(kind, size);
  t.textColor = color || col(T.text);
  if (opacity !== undefined) t.textOpacity = opacity;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

function label(stack, value, size) {
  return addText(stack, value.toUpperCase(), 'monoBold', size || 9, col(T.muted), T.mutedOpacity);
}

/** The BandWith mark: 3 × 3 cells, the top middle one empty, a tall middle pill. */
function markImage(size, hex) {
  const dc = new DrawContext();
  dc.size = new Size(size, size);
  dc.opaque = false;
  dc.respectScreenScale = true;
  dc.setFillColor(new Color(hex));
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
  dc.setFillColor(new Color(hex));
  dc.fillEllipse(new Rect(1, 1, 8, 8));
  return dc.getImage();
}

/** Lime: a line with a soft fill. Ink: one bar per day, today in full colour. */
function sparkImage(series, w, h) {
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const s = Array.isArray(series) && series.length ? series : [0, 0];
  if (THEME === 'ink') {
    const max = Math.max(1, Math.max.apply(null, s));
    const gap = 3;
    const bw = (w - gap * (s.length - 1)) / s.length;
    s.forEach((v, i) => {
      const bh = Math.max(3, (v / max) * h);
      const p = new Path();
      p.addRoundedRect(new Rect(i * (bw + gap), h - bh, bw, bh), 1.5, 1.5);
      dc.addPath(p);
      dc.setFillColor(new Color(T.spark, i === s.length - 1 ? 1 : T.sparkFillOpacity));
      dc.fillPath();
    });
    return dc.getImage();
  }
  const pts = sparkPoints(s, w - 4, h - 2).map((p) => new Point(p.x + 1, p.y + 1));
  const area = new Path();
  area.move(new Point(pts[0].x, h));
  pts.forEach((p) => area.addLine(p));
  area.addLine(new Point(pts[pts.length - 1].x, h));
  area.closeSubpath();
  dc.addPath(area);
  dc.setFillColor(new Color(T.sparkFill, T.sparkFillOpacity));
  dc.fillPath();
  const line = new Path();
  line.move(pts[0]);
  pts.slice(1).forEach((p) => line.addLine(p));
  dc.addPath(line);
  dc.setStrokeColor(new Color(T.spark));
  dc.setLineWidth(2);
  dc.strokePath();
  const last = pts[pts.length - 1];
  dc.setFillColor(new Color(T.spark));
  dc.fillEllipse(new Rect(last.x - 2.5, last.y - 2.5, 5, 5));
  return dc.getImage();
}

function hhmm(iso) {
  const d = iso ? new Date(iso) : new Date();
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}

function background(w) {
  const g = new LinearGradient();
  g.colors = T.bg.map((h) => new Color(h));
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(0, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 12, 14);
}

function header(stack, title, right) {
  const h = stack.addStack();
  h.layoutHorizontally();
  h.centerAlignContent();
  const m = h.addImage(markImage(15, T.mark));
  m.imageSize = new Size(15, 15);
  h.addSpacer(6);
  addText(h, title, 'bold', 11.5);
  h.addSpacer();
  if (right.text) addText(h, right.text, 'mono', 9, col(T.muted), T.mutedOpacity);
  if (right.text && right.dot) h.addSpacer(5);
  if (right.dot) {
    const d = h.addImage(dotImage(right.dot));
    d.imageSize = new Size(9, 9);
  }
  return h;
}

function deltaText(stack, d, size) {
  if (!d) return;
  addText(stack, d.text, 'monoBold', size, col(d.dir < 0 ? T.down : T.up));
}

/** Left half (and the whole small widget). */
function today(stack, s, small, stale) {
  const su = s.signups || {};
  const b = s.bands || {};
  const lim = s.limits || {};
  const dot = stale ? LEVEL_HEX.unknown : levelHex(lim.level);
  if (THEME === 'ink') {
    header(stack, stale ? 'offline' : 'oggi', small ? { dot } : { text: hhmm(s.generated_at), dot });
    stack.addSpacer(8);
    const pair = stack.addStack();
    pair.layoutHorizontally();
    for (const [name, c, i] of [['iscritti', su, 0], ['band', b, 1]]) {
      if (i) pair.addSpacer();
      const col1 = pair.addStack();
      col1.layoutVertically();
      label(col1, name, 9);
      const n = col1.addStack();
      n.layoutHorizontally();
      n.bottomAlignContent();
      addText(n, fmt(c.today), 'bold', 30);
      n.addSpacer(3);
      deltaText(n, delta(c.today, c.yesterday_by_now), 10.5);
      if (c.record_today) {
        n.addSpacer(3);
        addText(n, '★', 'bold', 12, col(T.accent));
      }
      if (!i) pair.addSpacer();
    }
    stack.addSpacer(5);
    addText(stack, '7g ' + fmt(su.d7) + ' · ' + fmt(b.d7) + (small ? ' · attive ' + fmt(s.active_bands_7d) : '   30g ' + fmt(su.d30) + ' · ' + fmt(b.d30)), 'mono', 10, col('#bdbdbd'));
  } else {
    header(stack, 'BandWith', small ? { dot } : { text: stale ? 'offline' : hhmm(s.generated_at), dot });
    stack.addSpacer(6);
    const row = stack.addStack();
    row.layoutHorizontally();
    row.centerAlignContent();
    addText(row, '+' + fmt(su.today), 'heavy', 38);
    if (su.record_today) addText(row, '★', 'heavy', 16, col(T.accent));
    row.addSpacer(8);
    const side = row.addStack();
    side.layoutVertically();
    const l1 = side.addStack();
    l1.layoutHorizontally();
    label(l1, 'iscritti oggi ', 8.5);
    deltaText(l1, delta(su.today, su.yesterday_by_now), 9);
    side.addSpacer(2);
    const l2 = side.addStack();
    l2.layoutHorizontally();
    addText(l2, '+' + fmt(b.today) + ' band ', 'bold', 12);
    deltaText(l2, delta(b.today, b.yesterday_by_now), 9);
    stack.addSpacer(4);
    addText(stack, '7g ' + fmt(su.d7) + ' · ' + fmt(b.d7) + ' band' + (small ? '' : '   30g ' + fmt(su.d30)), 'mono', 10.5);
  }
  stack.addSpacer();
  const sp = stack.addImage(sparkImage((su.series14 || []), small ? 142 : 156, 30));
  sp.imageSize = new Size(small ? 142 : 156, 30);
  if (small && THEME !== 'ink') {
    stack.addSpacer(3);
    addText(stack, fmt(s.active_bands_7d) + ' attive · Live ' + fmt((s.live_week || {}).total), 'mono', 9.5);
  }
}

function chip(stack, name, value, sub) {
  const c = stack.addStack();
  c.layoutHorizontally();
  c.centerAlignContent();
  c.backgroundColor = col(T.chip, T.chipOpacity);
  c.cornerRadius = 11;
  c.setPadding(5, 9, 5, 9);
  label(c, name, 8.5);
  c.addSpacer();
  addText(c, value, 'heavy', 15);
  if (sub) addText(c, sub, 'bold', 10, col(T.text), 0.6);
  return c;
}

function cell(stack, name, value, sub, bar) {
  const c = stack.addStack();
  c.layoutVertically();
  c.backgroundColor = col(T.chip, T.chipOpacity);
  c.cornerRadius = 10;
  c.setPadding(5, 8, 5, 8);
  c.size = new Size(78, 0);
  label(c, name, 8);
  const v = c.addStack();
  v.layoutHorizontally();
  v.bottomAlignContent();
  addText(v, value, 'bold', 14);
  if (sub) addText(v, sub, 'medium', 10, col(T.muted));
  if (bar) {
    c.addSpacer(3);
    const dc = new DrawContext();
    dc.size = new Size(62, 3);
    dc.opaque = false;
    dc.respectScreenScale = true;
    dc.setFillColor(new Color('#2a2a2a'));
    dc.fillRect(new Rect(0, 0, 62, 3));
    dc.setFillColor(new Color(bar.hex));
    dc.fillRect(new Rect(0, 0, Math.max(2, Math.min(1, bar.ratio) * 62), 3));
    const img = c.addImage(dc.getImage());
    img.imageSize = new Size(62, 3);
  }
  return c;
}

function right(stack, s) {
  const beta = s.beta || {};
  const lim = s.limits || {};
  const em = lim.email_24h || {};
  const mau = lim.mau_30d || {};
  const live = s.live_week || {};
  if (THEME === 'ink') {
    // Full detail on tap; here the six that matter most. The limit cell
    // shows whichever of email / MAU is closer to its limit.
    const act = s.activation_48h || {};
    const risk = s.at_risk || {};
    const r = (x, l) => (typeof x.used === 'number' ? x.used / (x.limit || l) : -1);
    const worst = r(mau, 85) >= r(em, 100) ? ['MAU', mau, 85] : ['email 24h', em, 100];
    const rows = [
      [['attivati', fmt(act.activated), '/' + fmt(act.signups)], ['a rischio', fmt(risk.count)]],
      [['attive 7g', fmt(s.active_bands_7d)], ['Live sett.', fmt(live.total)]],
      [
        ['beta', fmt(beta.taken), '/' + fmt(beta.cap), { ratio: (beta.taken || 0) / (beta.cap || 300), hex: T.accent }],
        [worst[0], fmt(worst[1].used), '/' + fmt(worst[1].limit), { ratio: Math.max(0, r(worst[1], worst[2])), hex: levelHex(worst[1].level) }],
      ],
    ];
    rows.forEach((r, i) => {
      if (i) stack.addSpacer(5);
      const line = stack.addStack();
      line.layoutHorizontally();
      r.forEach((c, j) => {
        if (j) line.addSpacer(5);
        cell(line, c[0], c[1], c[2], c[3]);
      });
    });
    return;
  }
  const act = s.activation_48h || {};
  chip(stack, 'attivati 48h', fmt(act.activated), '/' + fmt(act.signups));
  stack.addSpacer(5);
  chip(stack, 'a rischio', fmt((s.at_risk || {}).count));
  stack.addSpacer(5);
  chip(stack, 'beta', fmt(beta.taken), '/' + fmt(beta.cap) + ' · Live ' + fmt(live.total));
  stack.addSpacer();
  const l = stack.addStack();
  l.layoutHorizontally();
  l.centerAlignContent();
  for (const [name, x, i] of [['email', em, 0], ['MAU', mau, 1]]) {
    if (i) l.addSpacer(10);
    const d = l.addImage(dotImage(levelHex(x.level)));
    d.imageSize = new Size(7, 7);
    l.addSpacer(4);
    addText(l, name + ' ' + fmt(x.used) + '/' + fmt(x.limit), 'mono', 9.5);
  }
}

function buildWidget(s, family, stale) {
  const w = new ListWidget();
  background(w);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);
  if (family === 'small') {
    today(w, s, true, stale);
    return w;
  }
  const row = w.addStack();
  row.layoutHorizontally();
  const left = row.addStack();
  left.layoutVertically();
  left.size = new Size(160, 0);
  today(left, s, false, stale);
  row.addSpacer(12);
  const r = row.addStack();
  r.layoutVertically();
  right(r, s);
  return w;
}

function messageWidget(text) {
  const w = new ListWidget();
  background(w);
  header(w, 'BandWith', {});
  w.addSpacer();
  const t = addText(w, text, 'medium', 12);
  t.lineLimit = 4;
  w.addSpacer();
  return w;
}

async function askSettings() {
  const a = new Alert();
  a.title = 'Contatore BandWith';
  a.message = "Indirizzo della funzione owner-stats e token. Restano solo nel Portachiavi di questo iPhone.";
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
    e.message = "Deve iniziare con https:// (lo trovi nella guida).";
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
    const family = config.widgetFamily === 'small' ? 'small' : 'medium';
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
    a.addAction('Cambia indirizzo o token');
    a.addDestructiveAction('Cancella dal telefono');
    a.addCancelAction('Chiudi');
    const i = await a.presentSheet();
    if (i === 0 && r.stats) await buildWidget(r.stats, 'small', r.stale).presentSmall();
    else if (i === 1 && r.stats) await buildWidget(r.stats, 'medium', r.stale).presentMedium();
    else if (i === 2) await askSettings();
    else if (i === 3) {
      if (Keychain.contains(KEY_URL)) Keychain.remove(KEY_URL);
      if (Keychain.contains(KEY_TOKEN)) Keychain.remove(KEY_TOKEN);
      return Script.complete();
    } else return Script.complete();
  }
}

if (typeof Script === 'undefined') {
  // Not in Scriptable (the repo's tests): hand over the helpers only.
  globalThis.__bwOwnerWidget = { fmt, delta, levelHex, sparkPoints, detailLines, validUrl, THEMES, THEME, buildWidget, messageWidget };
} else {
  await main();
}
