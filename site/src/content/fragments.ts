/**
 * Product fragments drawn in HTML, for the featured panels of "The small
 * things" where no Academy capture shows the thing on its own (a FeatureUi
 * with `fragment`, see pages/types.ts). Styles: styles/feature.css, "Drawn
 * fragments" (everything in em: the panel sets the size).
 *
 * Each one is checked against the app's own screen and uses the app's labels
 * (src/lib/i18n, English source; the dictionaries hold the Italian and
 * Spanish UI's words):
 * - stage-tempo: Live while the band plays, Harbor Lights at 88 BPM (academy
 *   capture live-v2-chords-lit, lyrics as in music-reader): the chord to play
 *   now lit on its beat, the line being sung tinted, and the app's "Up next"
 *   card with the next song's key and BPM (StageSetlist.tsx).
 * - stage-offline: the gig's "Offline: {n} of {m} members ready" card with
 *   Remind (capture live-offline-ready). The five cells above it are ours:
 *   one cell per member, the one without the setlist left empty.
 * - stage-manager: the stage manager on a tablet or computer while a song plays
 *   (StageRegiaFull.tsx): the setlist, the song that's on filled in lime, the next
 *   one outlined, the lengths on the titles' line, a round Play on every other row,
 *   and the bar's four equal places: Prev, Playing, Stop, Next. Under it, what
 *   every phone shows: Now playing. The first songs of the demo's Rooftop set.
 *
 * - rider-brings: "Who brings what" on a gig's Rider & stage (RiderParts.tsx):
 *   a black card BAND BRINGS, a white card VENUE PROVIDES, one item per line,
 *   and the editor's "The venue agreed to this", ticked.
 *
 * A fragment is a picture of the app, not a control: it is rendered as
 * role="img" with `alt`, like a capture.
 */
export type Fragment = { alt: string; html: string };

const ico = (id: string) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;
/** Song lyrics and chord names stay as the band wrote them, in every language. */
const keep = (s: string) => `<span data-i18n-skip>${s}</span>`;

/** The first songs of the demo's Rooftop set (src/lib/demo/seed.ts). */
const SET = [['01', 'Superstition', 'Stevie Wonder', 'E♭m', '4:05'], ['02', 'September', 'Earth, Wind & Fire', 'A♭', '3:35'], ['03', 'Valerie', 'Amy Winehouse', 'E♭', '3:53']];
const MEMBERS = ['Leo', 'Sara', 'Nico', 'Tom'];

export const FRAGMENTS: Record<string, Fragment> = {
  'stage-tempo': {
    alt: 'Live while the band plays: the chord to play now is lit, the line being sung is tinted, and Up next names September in A♭ at 126 BPM',
    html:
      `<div class="frag fr-card fr-tempo">` +
        `<p class="fr-m fr-tempo__top"><span>Harbor Lights · Verse 2</span><span>88 BPM</span></p>` +
        `<div class="fr-bars" data-i18n-skip><span>A</span><span class="is-on">E</span><span>F♯m</span><span>D</span></div>` +
        `<p class="fr-lyr"><span class="is-on" data-i18n-skip>Salt and silver on the shore</span>${keep('Nobody waits here anymore')}</p>` +
        `<p class="fr-m fr-tempo__sec">Chorus</p>` +
        `<p class="fr-lyr">${keep('Sing it slow, sing it clear')}</p>` +
        `<p class="fr-m fr-next"><i class="fr-dot"></i><span>Up next</span><span data-i18n-skip>September · A♭ · 126 BPM</span></p>` +
      `</div>`,
  },
  'stage-offline': {
    alt: 'On the gig: four of five members have the setlist on their phone for no signal, and Remind next to the one who doesn’t',
    html:
      `<ul class="fr-roster">${MEMBERS.map((m) => `<li><i></i><span data-i18n-skip>${m}</span></li>`).join('')}<li class="is-out"><i></i><span data-i18n-skip>Lena</span></li></ul>` +
      `<div class="frag fr-card fr-off">` +
        `<div class="fr-off__row">${ico('wifi')}<div><b>Offline: 4 of 5 members ready</b><small>Who has the setlist on their phone for no signal.</small></div></div>` +
        `<div class="fr-off__who"><span>Lena P.</span><span class="fr-pill">${ico('bell')}<span>Remind</span></span></div>` +
      `</div>`,
  },
  'stage-manager': {
    alt: 'The stage manager while a song plays: audio ready for 11 of 11 songs, Superstition on, September up next, a Play button on each of the other songs, Prev, Stop and Next, and Now playing on three phones',
    html:
      `<div class="frag fr-card fr-mgr">` +
        `<div class="fr-m fr-mgr__top"><span>Audio ready 11/11</span><span class="fr-mgr__on"><i class="fr-dot"></i><span>Playing in sync</span></span></div>` +
        `<ol class="fr-mgr__list">${SET.map(([n, title, by, key, length], i) =>
          `<li class="${['is-on', 'is-next', ''][i]}"><span class="fr-mgr__row"><i>${n}</i><span class="fr-mgr__song"><span class="fr-mgr__title"><b data-i18n-skip>${title}</b><em>${length}</em></span><small>${i === 1 ? '<span>Up next</span>' : ''}${keep(`${i === 1 ? ' · ' : ''}${by.replace('&', '&amp;')} · ${key}`)}</small></span></span>${i ? `<span class="fr-mgr__play">${ico('play')}</span>` : ''}</li>`).join('')}</ol>` +
        `<div class="fr-mgr__line"><i></i></div>` +
        `<div class="fr-m fr-mgr__bar"><span class="fr-mgr__btn is-off">${ico('chevron-left')}<span>Prev</span></span><span>Playing</span><span class="fr-mgr__btn is-stop"><i class="fr-stop"></i><span>Stop</span></span><span class="fr-mgr__btn"><span>Next</span>${ico('chevron-right')}</span></div>` +
      `</div>` +
      `<div class="frag fr-fan">${[0, 1, 2].map(() => `<div class="fr-mini"><span class="fr-m"><i class="fr-dot"></i><span>Now playing</span></span><b data-i18n-skip>${SET[0][1]}</b></div>`).join('')}</div>`,
  },
  'rider-brings': {
    alt: 'Who brings what on a gig: the band brings two amps and a keyboard, the venue provides the PA, four wedges and a drum riser, and the venue agreed',
    html:
      `<div class="frag fr-brings">` +
        `<div class="fr-brings__card"><p class="fr-m">BAND BRINGS</p><ul><li>Guitar amp</li><li>Bass amp</li><li>Keyboard and stand</li></ul></div>` +
        `<div class="fr-brings__card fr-brings__card--venue"><p class="fr-m">VENUE PROVIDES</p><ul><li>PA and mixer</li><li>4 wedges</li><li>Drum riser</li></ul></div>` +
      `</div>` +
      `<p class="frag fr-agreed"><i class="fr-tick">${ico('check')}</i><span>The venue agreed to this</span></p>`,
  },
};
