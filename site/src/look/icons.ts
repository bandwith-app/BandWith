/**
 * The site's line icons (24×24, drawn with the stroke). `<i data-i="name"></i>` in a page's HTML is replaced by
 * its SVG at build time (tools/pages.ts), so nothing moves when the scripts start; scripts use ic() for what they draw.
 */
export const I: Record<string, string> = { left: 'M19 12H5M11 6l-6 6 6 6', right: 'M5 12h14M13 6l6 6-6 6', down: 'M12 5v14M6 13l6 6 6-6', chat: 'M5 18V9a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2a4 4 0 0 1-4 4H9z', note: 'M9 17.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0V6l11-2v11.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0', lock: 'M7 11V8a5 5 0 0 1 10 0v3M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2', phone: 'M9 3h6a2.500 2.500 0 0 1 2.500 2.500v13A2.500 2.500 0 0 1 15 21H9a2.500 2.500 0 0 1-2.500-2.500v-13A2.500 2.500 0 0 1 9 3M11 18h2', cal: 'M6 5h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3M3 10h18M8 3v4M16 3v4', doc: 'M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M9 13h6M9 17h4', cash: 'M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2M12 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5', people: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M2.500 20a6.500 6.500 0 0 1 13 0M16 4.500a3.500 3.500 0 0 1 0 6M18 14a6.500 6.500 0 0 1 3.500 6', poll: 'M5 20v-7M12 20V4M19 20v-11', play: 'M8 5.500v13l11-6.500z', pin: 'M12 21s7-6.500 7-11.500a7 7 0 1 0-14 0C5 14.500 12 21 12 21M12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.500V12l3 2', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16.500 16.500 21 21', x: 'M6 6l12 12M18 6 6 18', book: 'M4 5a2 2 0 0 1 2-2h5a1 1 0 0 1 1 1v16a2 2 0 0 0-2-2H4zM20 5a2 2 0 0 0-2-2h-5a1 1 0 0 0-1 1v16a2 2 0 0 1 2-2h6z', up: 'M7 17 17 7M8 7h9v9', copy: 'M9 9h9a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2M4 15V6a2 2 0 0 1 2-2h9', ck: 'm5 12.5 4.5 4.5L19 7.500', link: 'M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1', heart: 'M12 19.500S4.500 15 4.500 9.600A3.900 3.900 0 0 1 12 8a3.900 3.900 0 0 1 7.500 1.600C19.500 15 12 19.500 12 19.500Z', keys: 'M5.500 5h13a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3M8.800 9v5M12 9v5M15.200 9v5', grid: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z', mic: 'M12 4a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3M6 11a6 6 0 0 0 12 0M12 17v3', drum: 'M4 9c0-2 3.500-3 8-3s8 1 8 3-3.500 3-8 3-8-1-8-3M4 9v6c0 2 3.500 3 8 3s8-1 8-3V9M15 3l-4 5', gtr: 'M13 11 20 4M18 3l3 3M13.500 10.500c2 2 .5 4-1 4.500s-1.500 2-2.500 3.500-4 2-6 0-1.500-5 0-6 3-1 3.500-2.500 2.500-3 4.500-1z', bass: 'M5 12a6 6 0 1 1 11 3.500C14.500 18 10 20 6 21M19.500 8.500v.01M19.500 13.500v.01' };

// "check": the same tick as "ck" (pages ask for it by its full name).
I.check = I.ck;
I.plus = 'M12 5v14M5 12h14';
I.minus = 'M5 12h14';
I.undo = 'M8 5 4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11H9';
I.top = 'M12 19V5M6 11l6-6 6 6';
I.grip = 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01';
I.more = 'M6 9.500l6 6 6-6';
I.turn = 'M19.500 12a7.500 7.500 0 1 1-2.200-5.300L20 9.400M20 4.500v4.900h-4.900';

export const ic = (n: string) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n] ?? ''}"/></svg>`;
/** Every <i data-i="name"></i> in a piece of HTML, as its icon. */
export const withIcons = (html: string) => html.replace(/<i data-i="([a-z0-9]+)"><\/i>/g, (_, n: string) => ic(n));
