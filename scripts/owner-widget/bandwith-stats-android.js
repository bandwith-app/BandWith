// BandWith · contatore del proprietario (widget Android, app HTTP Shortcuts).
//
// Va incollato nel collegamento "BandWith" di HTTP Shortcuts, in
// Response Handling → "Run on success" (codice dopo una risposta riuscita).
// Legge la risposta di owner-stats e scrive il testo del widget nella
// variabile globale bw_stats (il widget "Variable" la mostra sulla home).
// Il token NON sta qui: è nella variabile bw_token, inserita nell'header.
// Guida: scripts/owner-widget/GUIDA.md

var BW_VARIABLE = 'bw_stats';

function fmt(n) {
  return typeof n === 'number' && isFinite(n) ? String(n) : '–';
}

function dot(level) {
  return { ok: '🟢', warn: '🟠', alert: '🔴' }[level] || '⚪';
}

/** ▲n / ▼n / = against yesterday at this hour; '' when unknown. */
function delta(today, ref) {
  if (typeof today !== 'number' || typeof ref !== 'number') return '';
  var d = today - ref;
  return d > 0 ? '▲' + d : d < 0 ? '▼' + -d : '=';
}

/** One block character per day: the highest day is a full block. */
function blocks(series) {
  var chars = '▁▂▃▄▅▆▇█';
  var s = Array.isArray(series) ? series : [];
  var max = 0;
  for (var i = 0; i < s.length; i++) if (s[i] > max) max = s[i];
  var out = '';
  for (var j = 0; j < s.length; j++) {
    // Any day with sign-ups is at least one step above an empty day.
    var level = max > 0 && s[j] > 0 ? Math.max(1, Math.floor((s[j] / max) * 7)) : 0;
    out += chars.charAt(level);
  }
  return out;
}

function ratio(x, fallbackLimit) {
  x = x || {};
  return fmt(x.used) + '/' + fmt(typeof x.limit === 'number' ? x.limit : fallbackLimit);
}

function widgetText(s, now) {
  var su = s.signups || {};
  var b = s.bands || {};
  var beta = s.beta || {};
  var live = s.live_week || {};
  var lim = s.limits || {};
  var time = ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
  var dSu = delta(su.today, su.yesterday_by_now);
  var dB = delta(b.today, b.yesterday_by_now);
  var act = s.activation_48h || {};
  var risk = s.at_risk || {};
  return [
    dot(lim.level) + ' BandWith · ' + time,
    fmt(su.today) + ' iscritti' + (dSu ? ' ' + dSu : '') + (su.record_today ? ' ★' : '') + ' · ' + fmt(b.today) + ' band' + (dB ? ' ' + dB : ''),
    '7g ' + fmt(su.d7) + ' · ' + fmt(b.d7) + ' band · 30g ' + fmt(su.d30) + ' · ' + fmt(b.d30),
    blocks(su.series14),
    'attivati ' + fmt(act.activated) + '/' + fmt(act.signups) + ' · a rischio ' + fmt(risk.count) + ' · attive ' + fmt(s.active_bands_7d),
    'beta ' + fmt(beta.taken) + '/' + fmt(beta.cap) + ' · attesa ' + fmt(beta.waitlist) + ' · Live ' + fmt(live.total),
    'email ' + ratio(lim.email_24h, 100) + ' · MAU ' + ratio(lim.mau_30d, 85),
  ].join('\n');
}

if (typeof setVariable === 'function') {
  // In HTTP Shortcuts: `response` is the answer of owner-stats.
  /* global response, setVariable */
  setVariable(BW_VARIABLE, widgetText(JSON.parse(response.body), new Date()));
} else {
  // Not in HTTP Shortcuts (the repo's tests): hand over the helpers only.
  globalThis.__bwOwnerAndroid = { blocks: blocks, dot: dot, widgetText: widgetText };
}
