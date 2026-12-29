/** /compare/: ten band apps, ours included. The facts are in compareData.ts, each read on the maker's own site. */
import { APPS, CHECKED, type App } from './compareData';
import { LIMITS } from '../limits';
import { esc, hero, nextPage, questions, sheet, table } from './parts';

const id = (a: App) => a.name.toLowerCase().replace(/ /g, '-');

const PICKS: [string, string][] = [
  ['You quote clients and track what each player is owed', 'BandWith'], ['You run MIDI or lights', 'BandHelper'], ['You sell weddings as a company', 'Back On Stage'],
  ['You book for many acts', 'Band Pencil'], ['You only share songs and sets', 'Band Central'], ['You pitch venues every week', 'Bandloop'],
];
const picks = `<ul class="gk">${PICKS.map(([need, name]) => `<li><a href="#${id(APPS.find((a) => a.name === name)!)}"><span>${need}</span><b>${name}</b><i data-i="down"></i></a></li>`).join('')}</ul>`;

const all = table('Ten band apps compared', ['App', 'Best for', 'Price', 'Free plan', 'Runs on'],
  APPS.map((a) => ({ ours: a.ours, cells: [`<a href="#${id(a)}">${a.name}</a>${a.ours ? '<em>Ours</em>' : ''}`, esc(a.best), esc(a.price), esc(a.free), a.ours ? a.runs : esc(a.runs)] })), 'gt-5');

/** Where its price and what it leaves out are written. */
const source = (a: App) => {
  const links = [[a.prices, 'Its prices'], [a.says, 'What it says it leaves out']].filter(([url]) => url);
  return links.length ? `<p class="gc-src">${links.map(([url, name]) => `<a href="${url}" rel="noopener">${name}</a>`).join('')}</p>` : '';
};

const cards = `<div class="gc">${APPS.map((a) => `<article id="${id(a)}"${a.ours ? ' class="ours"' : ''}><h3>${a.name}</h3><p class="gc-b">${esc(a.best)}</p><h4>Good at</h4><p>${esc(a.good)}</p><h4>Keep in mind</h4><p>${esc(a.limit)}</p>${source(a)}${
  a.url ? `<a class="allq" href="${a.url}" rel="noopener">${new URL(a.url).hostname.replace('www.', '')}<i data-i="up"></i></a>` : '<a class="allq" href="/band-management-app/">What BandWith does<i data-i="right"></i></a>'}</article>`).join('')}</div>`;

const QA: [string, string][] = [
  ['What’s the best free app for a band?', `It depends on what you need for free. BandRoadie has unlimited gigs and songs. BandMGT covers a band of up to four. BandWith has every tool but the separate click and no limit on members. From January 1, 2027: one new client event a month, one admin and ${LIMITS.free.storage} per band. All the limits are in the table above.`],
  ['Which band app has quotes and contracts?', 'Back On Stage, Band Pencil, BandCalendar and BandWith. The first three also let the client sign online. In BandWith the client accepts the quote from a link, then the contract is a PDF you both sign.'],
  ['Is there an app just for setlists?', 'Yes. Band Central is made for songs and setlists. Setlist Helper, from the same makers, is free to start and works offline: it’s not in the table because it’s for one musician’s own song library.'],
  ['How did you choose these ten?', 'They’re made for bands, they’re active, and we could read what they do on their own sites. We left out general chat and calendar apps, and tools for a single musician.'],
];

export const compare = () => hero({
  lines: ['The best band', 'management apps,', 'compared.'],
  lead: 'Ten band management apps: what each is best at, what it costs and where it falls short. One of them is ours, so we show how we checked.',
  to: ['#table', 'See the table'],
}) +
  sheet('b', 'how', 'BandWith is ours', '', `<div class="gtx"><p class="big">So here’s how we kept it fair.</p><p>On ${CHECKED} we read the public pages of every app here. The prices and features come from there, not from reviews. If a price wasn’t on the maker’s site, we say so. There are no stars and no scores, because we haven’t tested all ten on a real tour.</p><p>Is something wrong or out of date? Write to <a href="mailto:ciao@bandwith.fun">ciao@bandwith.fun</a> and we’ll fix it.</p></div>`) +
  sheet('l', 'picks', 'The quick answer', 'The best band app depends on the job. Start from the one that costs you the most time.', picks) +
  sheet('c', 'table', 'All ten, side by side', `In alphabetical order. Checked on ${CHECKED} on each app’s own site: <a href="#apps">the links are below</a>. Prices can be different in the app stores.`, all) +
  sheet('b', 'apps', 'One by one', 'One strength and one limit each, ours too.', `${cards}<p class="gmore"><a href="/compare/onsong/">Looking for an alternative to OnSong?</a></p>`) +
  sheet('k', 'spreadsheet', 'When a spreadsheet is enough', '', `<div class="gtx"><p class="big">You play once a month, always with the same people, and nobody asks you for a contract.</p><p>A shared calendar, a note with the setlist and a group chat will do. Move to an app when you’ve paid someone twice, played with the wrong version of a song, or found out at soundcheck that the drummer never saw the date.</p></div>`) +
  questions(QA) +
  nextPage('/compare/bandhelper/', 'BandWith vs BandHelper', 'The two compared line by line, and when to choose the other one.');
