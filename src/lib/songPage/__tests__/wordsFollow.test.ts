// Real people's songs: writing, pasting, dictating, autocorrect and undo never move a chord
// to another word, and never touch a line nobody edited. Cases by name, then thousands at random.
import { describe, expect, it } from 'vitest';
import { chordRow } from '@/lib/lyrics';
import { isBareChordLine, normalizeLyrics, parseLine } from '@/lib/songFormat';
import { change, compose, open, paste, read, taken, write, type Model } from '../words';

/** A phone's text box: the text, the caret, one replacement at a time, as an input event gives it. */
class Box {
  text: string;
  m: Model;
  caret = 0;
  constructor(text: string) {
    this.text = text;
    this.m = open(text);
  }
  get plain() {
    return this.m.plain;
  }
  private take(r: Model & { caret: number }) {
    this.text = compose(this.text, this.m, r);
    this.m = { plain: r.plain, toks: r.toks };
    this.caret = r.caret;
    return this;
  }
  replace(from: number, to: number, s: string, composing = false) {
    return this.take(change(this.m, this.plain.slice(0, from) + s + this.plain.slice(to), from + s.length, { composing }));
  }
  /** Selects the words and puts others there in one event (autocorrect, a suggestion, dictation). */
  swap(what: string, by: string) {
    const at = this.plain.indexOf(what);
    if (at < 0) throw new Error(`no "${what}" in "${this.plain}"`);
    return this.replace(at, at + what.length, by);
  }
  after(what: string) {
    this.caret = this.plain.indexOf(what) + what.length;
    return this;
  }
  before(what: string) {
    this.caret = this.plain.indexOf(what);
    return this;
  }
  type(s: string) {
    for (const c of s) this.replace(this.caret, this.caret, c);
    return this;
  }
  back(n = 1) {
    for (let i = 0; i < n; i++) this.replace(this.caret - 1, this.caret, '');
    return this;
  }
  paste(from: number, to: number, s: string) {
    return this.take(paste(this.m, from, to, s));
  }
}
const box = (s: string) => new Box(s);
const L = '[C]Ferry lights [G]across the [D]water';

describe('writing', () => {
  it('a word before, in the middle, at the end', () => {
    expect(box(L).before('Ferry').type('The ').text).toBe('The [C]Ferry lights [G]across the [D]water');
    expect(box(L).after('lights').type(' go').text).toBe('[C]Ferry lights go [G]across the [D]water');
    expect(box(L).after('water').type(' tonight').text).toBe('[C]Ferry lights [G]across the [D]water tonight');
  });
  it('letters added to a word, before, inside, after', () => {
    expect(box(L).before('across').type('x').text).toBe('[C]Ferry lights [G]xacross the [D]water');
    expect(box(L).after('acr').type('r').text).toBe('[C]Ferry lights [G]acrross the [D]water');
    expect(box(L).after('Ferry').type('s').text).toBe('[C]Ferrys lights [G]across the [D]water');
  });
  it('a word split in two and joined back', () => {
    const b = box(L).after('acr').type(' ');
    expect(b.text).toBe('[C]Ferry lights [G]acr oss the [D]water');
    expect(b.back().text).toBe(L);
  });
  it('a new line before, in the middle and after; then taken away', () => {
    expect(box(L).before('across').type('\n').back().text).toBe(L);
    expect(box(L).after('lights').type('\n').text).toBe('[C]Ferry lights\n [G]across the [D]water');
    expect(box(L).after('lights').type('\n').back().text).toBe(L);
    expect(box(`${L}\nNext [Am]line`).after('water').type('\nNew words').text).toBe(`${L}\nNew words\nNext [Am]line`);
  });
  it('a chord alone at the end of a line stays when only the line break after it goes', () => {
    expect(box('[C]Ferry lights [G]\nNext line').after('lights \n').back().text).toBe('[C]Ferry lights [G]Next line');
    const row = '[C]Ferry lights\n[Am] [F]\nNext line';
    expect(box(row).after('[Am] ').type('one\ntwo').back(7).text).toBe(row);
  });
  it('a chord alone at the end of a line stays there when the line is said again', () => {
    expect(box('[C]Ferry lights [G]\nNext [D]line').swap('Ferry lights \nNext line', 'Ferry light\nNext lines').text).toBe('[C]Ferry light[G]\nNext [D]lines');
  });
  it('a line that was all chords, replaced with the lines around it: its chords go with it', () => {
    const b = box('One\n[G] [Am]\nTwo three').after('[Am]').type('x');
    expect(b.text).toBe('One\n[G] [Am]x\nTwo three');
    const from = b.plain.indexOf('ne');
    expect(b.replace(from, b.plain.indexOf('three'), 'h ').text).toBe('Oh three');
  });
  it('a chord inside a word keeps its letter', () => {
    expect(box('Halle[G]lujah now').before('now').type('sing ').text).toBe('Halle[G]lujah sing now');
    expect(box('Halle[G]lujah').before('Halle').type('x').text).toBe('xHalle[G]lujah');
    expect(box('Halle[G]lujah').after('Hallelu').type('u').text).toBe('Halle[G]luujah');
  });
  it('two chords on a word stay together, in order', () => {
    expect(box('[C][D]Hello [G]you').before('Hello').type('Oh ').text).toBe('Oh [C][D]Hello [G]you');
    expect(box('[C][D]Hello [G]you').swap('Hello', 'Goodbye').text).toBe('[C][D]Goodbye [G]you');
  });
  it('a chord after the last word stays at the end of its line', () => {
    expect(box('One two [C]\nThree').after('One').type('s').text).toBe('Ones two [C]\nThree');
    expect(box('One two [C]\nThree').after('two ').type('\n').text).toBe('One two [C]\n\nThree');
    expect(box('Hello[C]').after('Hello').type('s').text).toBe('Hellos[C]');
  });
  it('a word deleted says so; the next word typed there takes its chord back', () => {
    const b = box(L).after('across').back(6);
    expect(b.text).toBe('[C]Ferry lights  the [D]water');
    expect(b.m.toks.filter((t) => t.lost).map((t) => t.c)).toEqual(['G']);
    expect(b.type('over').text).toBe('[C]Ferry lights [G]over the [D]water');
    expect(b.m.toks.some((t) => t.lost)).toBe(false);
  });
  it('half a word deleted keeps the chord on the half that is left', () => {
    expect(box(L).after('acr').back(3).text).toBe('[C]Ferry lights [G]oss the [D]water');
    expect(box(L).after('across').back(4).text).toBe('[C]Ferry lights [G]ac the [D]water');
    expect(box('Halle[G]lujah').after('Hallelujah').back(6).text).toBe('Hal[G]l');
  });
  it('a selection over two words replaced by a space or by new words: the words around keep theirs', () => {
    expect(box('[C]Ferry\n[G]across [D]now').replace(5, 8, ' ').text).toBe('[C]Ferry [G]ross [D]now');
    expect(box('One two [G]three [D]four').replace(0, 8, 'new ').text).toBe('new [G]three [D]four');
  });
  it('chords typed in brackets go on their word, a letter at a time', () => {
    const b = box('Hello you').before('you').type('[Am7]');
    expect(b.text).toBe('Hello [Am7]you');
    expect(b.plain).toBe('Hello you');
    expect(b.type('oh ').text).toBe('Hello oh [Am7]you');
  });
});

describe('lines of chords only', () => {
  const S = '# Intro\n♪ [Am] | [F]  x2\n# Verse 1\n[C]Ferry lights';
  it('stay as they are written, whatever is typed elsewhere', () => {
    expect(box(S).plain).toBe('# Intro\n♪ [Am] | [F]  x2\n# Verse 1\nFerry lights');
    expect(box(S).after('lights').type(' on').text).toBe('# Intro\n♪ [Am] | [F]  x2\n# Verse 1\n[C]Ferry lights on');
    expect(box(S).after('# Intro').type(' (slow)').text).toBe('# Intro (slow)\n♪ [Am] | [F]  x2\n# Verse 1\n[C]Ferry lights');
  });
  it('words typed next to them and deleted again: every chord is still there', () => {
    const b = box('[Am] [F]\n[C]Ferry');
    b.caret = 8;
    expect(b.type('oh').text).toBe('[Am] [F]oh\n[C]Ferry');
    expect(b.back(2).text).toBe('[Am] [F]\n[C]Ferry');
  });
  it('are written by hand', () => expect(box('').type('[Am] [F]').text).toBe('[Am] [F]'));
});

describe('autocorrect and suggestions', () => {
  it('a word corrected keeps its chord', () => {
    expect(box('[C]Ferry ligths [G]acorss the [D]water').swap('acorss', 'across').text).toBe('[C]Ferry ligths [G]across the [D]water');
    expect(box('[C]teh river').swap('teh', 'the').text).toBe('[C]the river');
    expect(box('[C]i know').swap('i', 'I').text).toBe('[C]I know');
  });
  it('one word into two, two into one', () => {
    expect(box('[C]Ferry [G]alot of [D]rain').swap('alot', 'a lot').text).toBe('[C]Ferry [G]a lot of [D]rain');
    expect(box('[C]Every [G]one [D]knows').swap('Every one', 'Everyone').text).toBe('[C]Everyone [D]knows');
  });
  it('the phone’s own punctuation: two spaces into a period, straight quotes into curly', () => {
    const b = box('[C]Hold [G]on').after('on').type(' ');
    expect(b.replace(b.plain.length - 1, b.plain.length, '. ').text).toBe('[C]Hold [G]on. ');
    expect(box("[C]Don't [G]go").swap("Don't", 'Don’t').text).toBe('[C]Don’t [G]go');
  });
  it('Android’s way: the word taken out and written again in two steps', () => {
    const b = box(L);
    const at = b.plain.indexOf('across');
    b.replace(at, at + 6, '').replace(at, at, 'along');
    expect(b.text).toBe('[C]Ferry lights [G]along the [D]water');
  });
  it('a word the keyboard is still composing, letter by letter over itself', () => {
    const b = box(L);
    const at = b.plain.indexOf('across');
    let was = 6;
    for (const w of ['a', 'al', 'alo', 'alon', 'along']) {
      b.replace(at, at + was, w, true);
      was = w.length;
    }
    expect(b.text).toBe('[C]Ferry lights [G]along the [D]water');
  });
  it('a chord in brackets waits while composing, and is a chord in the text all along', () => {
    const b = box('Hello').replace(0, 0, '[Am]', true);
    expect(b.plain).toBe('[Am]Hello');
    expect(b.text).toBe('[Am]Hello');
    b.replace(9, 9, '');
    expect(b.replace(9, 9, '!').plain).toBe('Hello!');
    expect(b.text).toBe('[Am]Hello!');
  });
});

describe('dictation', () => {
  it('words that come in pieces and are rewritten at the end', () => {
    const b = box(`[C]One line\n${L}`).after('One line');
    b.replace(b.caret, b.caret, '\n');
    const at = b.caret;
    let was = 0;
    for (const s of ['hold', 'hold the', 'hold the rail in', 'Hold the railing and sing it']) {
      b.replace(at, at + was, s);
      was = s.length;
    }
    expect(b.text).toBe(`[C]One line\nHold the railing and sing it\n${L}`);
  });
  it('a line said again a little differently: each chord on its own word', () => {
    expect(box('[C]I [G]love [D]you').swap('I love you', 'I loved you so').text).toBe('[C]I [G]loved [D]you so');
    expect(box('[C]Hold the [G]rail in [D]singing').swap('Hold the rail in singing', 'Hold on to the railing and singing').text).toBe('[C]Hold on to the [G]railing and [D]singing');
    expect(box(L).swap('Ferry lights across the water', 'ferry lights go across the dark water').text).toBe('[C]ferry lights go [G]across the dark [D]water');
  });
});

describe('pasting', () => {
  it('plain words over a line go word by word', () =>
    expect(box(L).swap('Ferry lights across the water', 'Harbor lights along the shore').text).toBe('[C]Harbor lights [G]along the [D]shore'));
  it('a whole other text goes by line and by word', () =>
    expect(box('[C]One two [G]three\n[F]four five').replace(0, 23, 'Alpha beta gamma\ndelta omega').text).toBe('[C]Alpha beta [G]gamma\n[F]delta omega'));
  it('words with their own chords win over the ones they replace', () => {
    const b = box(L);
    expect(b.paste(0, 5, '[Am]Harbor').text).toBe('[Am]Harbor lights [G]across the [D]water');
  });
  it('several lines in the middle of a song: the ones around stay', () => {
    const b = box(`${L}\n[Em]Last one`);
    const at = b.plain.indexOf('Last');
    expect(b.paste(at, at, '# Chorus\n[A]New [B]words\n').text).toBe(`${L}\n# Chorus\n[A]New [B]words\n[Em]Last one`);
  });
  it('a verse cut and pasted somewhere else takes its chords and its voices with it', () => {
    const song = '# Verse 1\n[C]Ferry lights\n{bv}[G]Ooh ooh{/bv}\n# Chorus\n[D]Hold the [A]rail';
    const b = box(song);
    const from = b.plain.indexOf('Ferry');
    const to = b.plain.indexOf('# Chorus');
    const cut = taken(b.m, from, to);
    expect(cut).toBe('[C]Ferry lights\n{bv}[G]Ooh ooh{/bv}\n');
    b.replace(from, to, '');
    expect(b.text).toBe('# Verse 1\n# Chorus\n[D]Hold the [A]rail');
    b.paste(from, from, cut);
    expect(b.text).toBe(song);
  });
  it('the last thing standing is cut, then pasted back', () => {
    const b = box(L);
    const all = taken(b.m, 0, b.plain.length);
    b.replace(0, b.plain.length, '');
    expect(b.paste(0, 0, all).text).toBe(L);
  });
});

describe('who sings what', () => {
  const V = '[C]Hold the rail {bv}[G](hold the rail){/bv}\n{all}Sing it [D]home{/all}';
  it('a letter changed in a line of two voices keeps both', () => {
    expect(box(V).after('the').type('m').text).toBe('[C]Hold them rail {bv}[G](hold the rail){/bv}\n{all}Sing it [D]home{/all}');
    expect(box(V).swap('(hold', '(keep').text).toBe('[C]Hold the rail {bv}[G](keep the rail){/bv}\n{all}Sing it [D]home{/all}');
  });
  it('a word written among them sings with its neighbours', () => {
    expect(box(V).before('it').type('all ').text).toBe('[C]Hold the rail {bv}[G](hold the rail){/bv}\n{all}Sing all it [D]home{/all}');
    expect(box(V).after('home').type(' again').text).toBe('[C]Hold the rail {bv}[G](hold the rail){/bv}\n{all}Sing it [D]home again{/all}');
  });
  it('a line split in two keeps its voice on both; a new line has none', () => {
    expect(box(V).before('it').type('\n').text).toBe('[C]Hold the rail {bv}[G](hold the rail){/bv}\n{all}Sing{/all} \n{all}it [D]home{/all}');
    expect(box(V).after('home').type('\nNew').text).toBe(`${V}\nNew`);
  });
  it('a voice over several lines, another line edited: nobody changes part', () => {
    const b = box('{bv}Ooh\nAah{/bv}\nLead line').after('Lead').type('s');
    expect(b.text).toBe('{bv}Ooh{/bv}\n{bv}Aah{/bv}\nLeads line');
  });
});

describe('lines nobody touched', () => {
  const ODD = 'Two  spaces\there \u00a0\n[Am] [G]\n♪ [Am]|[G]   x2\n{bv}ooh [C]ooh{/bv}  \n[C]Cafe\u0301 ’til dawn\nwhat [is this\n[Not a chord] here\n[C][D]Both [G]';
  it('go back out byte for byte, whatever is typed above and below', () => {
    const b = box(`First line\n${ODD}\nLast line`);
    b.after('First').type('x').after('Last').type('y').before('First').type('A new one\n');
    expect(b.text).toBe(`A new one\nFirstx line\n${ODD}\nLasty line`);
  });
  it('a change taken back leaves the text as it was', () => {
    const song = `${ODD}\nLast line`;
    expect(box(song).after('Last').type('xyz').back(3).text).toBe(song);
  });
});

describe('long and messy songs', () => {
  it('Windows line ends: the box shows none, untouched lines keep theirs', () => {
    const b = box('# Verse\r\n[C]Ferry lights\r\n{bv}[G]Ooh{/bv}\r\n[D]Home');
    expect(b.plain).toBe('# Verse\nFerry lights\nOoh\nHome');
    expect(b.after('Home').type('s').text).toBe('# Verse\r\n[C]Ferry lights\r\n{bv}[G]Ooh{/bv}\r\n[D]Homes');
  });
  it('emoji, accents typed as two letters, other scripts', () => {
    const s = '[C]Caf\u00e9 \u{1F6A2}[G]\u{1F6A2} na\u0308chste [D]\u6d77\u8fb9';
    const b = box(s);
    expect(write(open(s))).toBe(s);
    expect(b.before('na').type('so ').text).toBe('[C]Caf\u00e9 \u{1F6A2}[G]\u{1F6A2} so na\u0308chste [D]\u6d77\u8fb9');
    expect(box('[C]Cafe [G]now').swap('Cafe', 'Caf\u00e9').text).toBe('[C]Caf\u00e9 [G]now');
  });
  it('the same line many times over: an edit of one stays on that one', () => {
    const chorus = '[C]Hold the [G]rail\n[C]Hold the [G]rail\n[C]Hold the [G]rail';
    const b = box(chorus);
    const second = b.plain.indexOf('Hold', 5);
    b.replace(second + 5, second + 8, 'on to the');
    expect(b.text).toBe('[C]Hold the [G]rail\n[C]Hold on to the [G]rail\n[C]Hold the [G]rail');
    b.caret = second;
    expect(b.replace(second, second, 'Hold the rail\n').text.split('\n').slice(1, 3)).toEqual(['Hold the rail', '[C]Hold on to the [G]rail']);
  });
  it('notes, tabs, repeats and brackets that are no chord are words like the others', () => {
    const s = '(Intro) N.C.\nE|--0--2--|\n[x2] [C]again [G](x4)\n[quietly] [Am]go on // stop';
    const b = box(`${s}\nLast`);
    expect(b.after('Last').type('!').text).toBe(`${s}\nLast!`);
    expect(b.before('again').type('once ').text).toBe(`${s.replace('[C]again', 'once [C]again')}\nLast!`);
  });
  it('500 lines: the other 499 stay as they are', () => {
    const b = box(Array.from({ length: 500 }, (_, i) => `{bv}[C]Line ${i} of the [G]harbor{/bv} and the [D]river`).join('\n'));
    b.after('Line 250 ').type('letters');
    const was = Array.from({ length: 500 }, (_, i) => `{bv}[C]Line ${i} of the [G]harbor{/bv} and the [D]river`);
    expect(b.text.split('\n').filter((l, i) => l !== was[i])).toHaveLength(1);
    expect(b.text.split('\n')[250]).toBe('{bv}[C]Line 250 lettersof the [G]harbor{/bv} and the [D]river');
  });
});

// ── At random ──────────────────────────────────────────────────────────────
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
/** More with `WORDS_SEEDS=30000`. */
const SEEDS = Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.WORDS_SEEDS) || 200;
const CHORDS = ['C', 'G', 'Am', 'F', 'D7', 'Em', 'Bb', 'F#m7', 'E/G#', 'Cmaj7'];
const VOICES = ['bv', 'v2', 'all', 'sp'];

/** A song whose words are all different: each can be found again, with its chords and its voice. */
function song(r: () => number) {
  const lines: string[] = [];
  let n = 0;
  for (let i = 0; i < 3 + r() * 7; i++) {
    const k = r();
    if (k < 0.15) lines.push(`# ${pick(r, ['Verse 1', 'Chorus', 'Bridge'])}`);
    else if (k < 0.25) lines.push('');
    else if (k < 0.33) lines.push(pick(r, ['♪ [Am] | [G]', '[Am] [F]', '♪ [C] | [D]  x2']));
    else {
      const v = r() < 0.25 ? pick(r, VOICES) : null;
      const words = Array.from({ length: 1 + Math.floor(r() * 6) }, () => `${r() < 0.4 ? `[${pick(r, CHORDS)}]` : ''}${r() < 0.05 ? `[${pick(r, CHORDS)}]` : ''}word${n++}q`);
      lines.push(`${v ? `{${v}}` : ''}${words.join(' ')}${v ? `{/${v}}` : ''}`);
    }
  }
  return lines.join('\n');
}
/** Every word that can be told apart, with what sits on it. */
const seen = (text: string) => {
  const out = new Map<string, string>();
  for (const line of text.split('\n')) {
    let voice = '';
    for (const w of parseLine(line).words) {
      for (const m of w.marks ?? []) if (!m.tag.startsWith('/')) voice = m.tag;
      const id = w.text.match(/word\d+q/g);
      if (id?.length === 1) out.set(id[0], `${w.chords.map((c) => c.chord).join()}|${voice}`);
      for (const m of w.marks ?? []) if (m.tag.startsWith('/')) voice = '';
    }
  }
  return out;
};
const whole = (plain: string) => new Set(plain.split(/\s+/).filter((w) => /^word\d+q$/.test(w)));

describe('at random', () => {
  it('no edit moves a chord or a voice off a word it didn’t touch', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = rng(seed);
      const b = box(song(r));
      expect(write(open(b.text.replace(/\{\/?\w+\}/g, '')))).toBe(b.text.replace(/\{\/?\w+\}/g, ''));
      let step = '';
      for (let i = 0; i < 12; i++) {
        const was = seen(b.text);
        const plain = b.plain;
        const from = Math.floor(r() * (plain.length + 1));
        const to = r() < 0.5 ? from : Math.min(plain.length, from + Math.floor(r() * 25));
        const ins = pick(r, ['', 'x', ' ', '\n', 'new ', ' one two', 'a\nb', 'it’s']);
        // The words fully outside what changed: whole before, whole after.
        const kept = new Set([...whole(plain.slice(0, from)), ...whole(plain.slice(to))]);
        step = `seed ${seed} step ${i}: [${from},${to}] ${JSON.stringify(ins)} in ${JSON.stringify(b.text)}`;
        const chords = (x: string) => (x.match(/\[[A-G][^\]\s]*\]/g) ?? []).length;
        const waiting = b.m.toks.filter((t) => t.c && t.lost).length;
        const text = b.text;
        b.replace(from, to, ins);
        expect(b.plain, step).toBe(read(plain.slice(0, from) + ins + plain.slice(to)).plain);
        if (!b.plain.trim()) break;
        const now = seen(b.text);
        const alive = whole(b.plain);
        // Joined to a line of chords, the first words take them: they had none of their own to sit on.
        const row = plain.split('\n').find((l, k, all) => { const at = all.slice(0, k).join('\n').length + (k ? 1 : 0); return at <= to && at + l.length >= from && (chordRow(l) || /♪/.test(l)); });
        if (row !== undefined) continue;
        for (const w of kept) {
          // Two halves can make a word that is there already: then it can't be told apart.
          if (plain.split(w).length > 2 || b.plain.split(w).length > 2 || !alive.has(w) || !was.has(w) || !whole(plain).has(w)) continue;
          // A chord over an empty space stays there, on no word: whichever comes next isn't given it.
          if (new RegExp(`\\]\\s+(\\[[^\\]]+\\])*${w}`).test(b.text.replace(/\{\/?\w+\}/g, ''))) continue;
          expect(`${w} ${now.get(w)!.split('|')[0]}`, `${step}\n→ ${JSON.stringify(b.text)}`).toBe(`${w} ${was.get(w)!.split('|')[0]}`);
        }
        // None made up: at most what there was, plus the ones that found a word again.
        const back = chords(b.text);
        expect(back, step).toBeLessThanOrEqual(chords(text) + Math.min(1, waiting));
        if (from === to && ins === '') expect(b.text).toBe(text);
        // What is written reads back as the same words and chords.
        // (Words added in a line of chords: its brackets stay in sight.)
        if (!b.text.replace(/\{\/?\w+\}/g, '').split('\n').some((l) => /^\s*♪/.test(l) || chordRow(l) || (l.includes('[') && !/[\p{L}\p{N}]/u.test(l.replace(/\[[^[\]\s]+\]/g, ''))))) expect(open(b.text).plain, step).toBe(b.plain);
      }
    }
  });

  it('typed and taken back, letter by letter: the song is the same', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = rng(seed);
      const text = song(r);
      const b = box(text);
      b.caret = Math.floor(r() * (b.plain.length + 1));
      const s = pick(r, ['oh', 'oh yes', ' and ', 'one\ntwo', '\n']);
      b.type(s).back(s.length);
      expect(b.text, `seed ${seed} at ${b.caret} ${JSON.stringify(s)}`).toBe(text);
    }
  });

  it('Save’s own tidying loses no word and no chord, and moves none that sits on a word', () => {
    const words = (x: string) => read(x.replace(/\{\/?\w+\}/g, '')).plain.split(/\s+/).filter((w) => w && !w.startsWith('#')).join(' ');
    const chords = (x: string) => (x.match(/\[[A-G][^[\]\s]*\]/g) ?? []).join();
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = rng(seed);
      const b = box(normalizeLyrics(song(r)));
      for (let i = 0; i < 6; i++) {
        const from = Math.floor(r() * (b.plain.length + 1));
        b.replace(from, r() < 0.6 ? from : Math.min(b.plain.length, from + 8), pick(r, ['x', ' ', '\n', 'new ', ' two', '']));
      }
      // Headings and lines of chords have a format of their own.
      // (A whole line in brackets is a heading too.)
      const text = b.text.split('\n').filter((l) => !/^\s*\[[^[\]]*\]\s*$/.test(l) && !/^\s*(#|♪|\[\s*[A-G][^\]]*\]\s*(\[|\||$))/.test(l) && !isBareChordLine(l)).join('\n');
      const saved = normalizeLyrics(text);
      expect(words(saved), `seed ${seed} ${JSON.stringify(text)}`).toBe(words(text));
      expect(chords(saved), `seed ${seed} ${JSON.stringify(text)}`).toBe(chords(text));
      const out = seen(text);
      const after = seen(saved);
      // A chord right after a word (on the space) is the next word's.
      const loose = /\S(\[[^\]]+\])+\s/.test(text);
      if (!loose) for (const w of whole(read(text).plain)) if (saved.split(w).length === 2) expect(`${w} ${after.get(w)?.split('|')[0]}`, `seed ${seed} ${JSON.stringify(text)}`).toBe(`${w} ${out.get(w)?.split('|')[0]}`);
    }
  });
});
