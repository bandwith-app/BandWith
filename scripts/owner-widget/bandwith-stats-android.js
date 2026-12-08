// BandWith · contatore del proprietario (widget Android, app HTTP Shortcuts).
//
// Va incollato nel collegamento "BandWith" di HTTP Shortcuts, in
// Response Handling → "Run on success" (codice dopo una risposta riuscita).
// Legge la risposta di owner-stats e scrive il testo del widget nella
// variabile globale bw_stats (il widget "Variable" la mostra sulla home,
// con il titolo fisso "BandWith"). Il testo del widget ha una dimensione
// fissa nell'app: per questo poche righe corte, con le parole.
// v2 (8 dicembre): una riga in più, persone su iOS e Android e paganti.
// Il token NON sta qui: è nella variabile bw_token, inserita nell'header.
// Guida: scripts/owner-widget/GUIDA.md

var BW_VARIABLE = 'bw_stats';

function fmt(n) {
  return typeof n === 'number' && isFinite(n) ? String(n) : '–';
}

/** "1 iscritto", "4 iscritti", "– iscritti". */
function plural(n, one, many) {
  return fmt(n) + ' ' + (n === 1 ? one : many);
}

function dot(level) {
  return { ok: '🟢', warn: '🟠', alert: '🔴' }[level] || '⚪';
}

/** "(+1 vs ieri)", "(−2 vs ieri)", "(come ieri)"; '' when unknown. */
function delta(today, ref) {
  if (typeof today !== 'number' || typeof ref !== 'number') return '';
  var d = today - ref;
  return d > 0 ? ' (+' + d + ' vs ieri)' : d < 0 ? ' (−' + -d + ' vs ieri)' : ' (come ieri)';
}

function limitWords(level) {
  return { ok: 'Limiti ok', warn: 'Limiti oltre 70%', alert: 'Limiti oltre 90%' }[level] || 'Limiti n/d';
}

function widgetText(s, now) {
  var su = s.signups || {};
  var b = s.bands || {};
  var act = s.activation_48h || {};
  var risk = s.at_risk || {};
  var lim = s.limits || {};
  var tot = s.totals || {};
  var people = (s.platforms || {}).people || {};
  var users = s.users || {};
  var time = ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
  return [
    'Oggi: ' + plural(su.today, 'iscritto', 'iscritti') + (su.record_today ? ' ★' : '') + delta(su.today, su.yesterday_by_now) + ' · ' + fmt(b.today) + ' band',
    '7 giorni: ' + plural(su.d7, 'iscritto', 'iscritti') + ' · ' + fmt(b.d7) + ' band',
    'Totale: ' + plural(tot.accounts, 'iscritto', 'iscritti') + ' · ' + fmt(tot.bands) + ' band',
    'Attivati: ' + fmt(act.activated) + ' su ' + fmt(act.signups) + ' nuovi · A rischio: ' + fmt(risk.count),
    'iOS ' + fmt(people.ios) + ' · Android ' + fmt(people.android) + ' · Paganti ' + fmt(users.paying),
    dot(lim.level) + ' ' + limitWords(lim.level) + ' · aggiornato ' + time,
  ].join('\n');
}

if (typeof setVariable === 'function') {
  // In HTTP Shortcuts: `response` is the answer of owner-stats.
  /* global response, setVariable */
  setVariable(BW_VARIABLE, widgetText(JSON.parse(response.body), new Date()));
} else {
  // Not in HTTP Shortcuts (the repo's tests): hand over the helpers only.
  globalThis.__bwOwnerAndroid = { dot: dot, widgetText: widgetText };
}
