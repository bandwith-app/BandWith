/** /film/: the film, its six chapters and every word it says (content/film.ts). */
import { CHAPTERS, OPENING, clock, filmFrame } from './film';
import { esc, nextPage, sheet } from './guides/parts';
import { more } from './guides/templateParts';
import { CHANNELS, channelUrl } from './features';
import { signupUrl, viaWeb } from './site';

const said = (list: string[]) => list.map((x) => `<p>${esc(x)}</p>`).join('');
const channel = (slug: string) => CHANNELS.find((c) => c.slug === slug)!;

const chapters = `<ol class="flc">${CHAPTERS.map((c) =>
  `<li><button type="button" data-film-t="${c.at}"><b>${esc(c.name)}</b><time datetime="PT${c.at}S">${clock(c.at)}</time></button></li>`).join('')}</ol>`;

const words = `<div class="flw"><div class="flw-o">${said(OPENING)}</div><ol>${CHAPTERS.map((c) =>
  `<li><h3>${esc(c.name)}</h3><div>${said(c.says)}</div>${more(channelUrl(channel(c.slug)), channel(c.slug).name)}</li>`).join('')}</ol></div>`;

export const filmPage = () =>
  `<section class="flp" id="film"><div class="in"><h1>One gig, start to finish.</h1><p class="lead">Three minutes with a made-up band and a real app: from the quote to the last player paid.</p>${filmFrame('film')}${chapters}</div></section>` +
  sheet('b', 'words', 'Every word of it', 'What the film says, chapter by chapter, and where to read more.', words) +
  sheet('l', 'start', 'Now your next gig', '', `<div class="flg"><p class="big">Add your band and your next date. It’s free to start.</p><p class="cta"><a class="btn big k" href="${signupUrl('site-film')}" data-web-cta><span>Start free</span></a>${viaWeb('site-film')}<a class="btn big o" href="/get/"><span>Get the app</span></a></p></div>`) +
  nextPage('/whats-new/', 'What’s new in 2.1', 'What changed, one feature at a time.');
