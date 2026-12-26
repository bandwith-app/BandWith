/**
 * XML read as plain data: names, attributes and text, never nodes of a page.
 *
 * A score comes from outside (a file from anyone), so it doesn't go through
 * the browser's parser: nothing in it can run, load or be put in the page as
 * markup, whatever a screen does with the result (CodeQL js/xss-through-dom,
 * 12-21). One pass over the text; no entities of the file's own, no outside
 * files. Only what musicxml.ts reads, with the DOM's names for it.
 */
export class XmlElement {
  readonly children: XmlElement[] = [];
  private readonly nodes: (string | XmlElement)[] = [];

  constructor(
    readonly nodeName: string,
    private readonly attributes: ReadonlyMap<string, string>,
    readonly parentElement: XmlElement | null,
  ) {}

  /** For the reader below. */
  add(node: string | XmlElement): void {
    if (node === '') return;
    this.nodes.push(node);
    if (typeof node !== 'string') this.children.push(node);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  get textContent(): string {
    const out: string[] = [];
    const walk = (el: XmlElement) => {
      for (const n of el.nodes) {
        if (typeof n === 'string') out.push(n);
        else walk(n);
      }
    };
    walk(this);
    return out.join('');
  }

  /** The elements inside, in the file's order; '*' for all of them. */
  getElementsByTagName(name: string): XmlElement[] {
    const out: XmlElement[] = [];
    const walk = (el: XmlElement) => {
      for (const c of el.children) {
        if (name === '*' || c.nodeName === name) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
}

/** Deeper and larger than any score (one goes about 12 deep): a file made to exhaust the reader stops here. */
const MAX_DEPTH = 20;
const MAX_ELEMENTS = 1_000_000;
const NO_ATTRIBUTES: ReadonlyMap<string, string> = new Map();
const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

/** "&amp;" and "&#233;" → their characters; anything else stays as written. */
export const decode = (s: string) =>
  !s.includes('&')
    ? s
    : s.replace(/&(?:#0*(\d{1,7})|#x0*([\da-f]{1,6})|(lt|gt|amp|quot|apos));/gi, (all, dec?: string, hex?: string, named?: string) => {
        if (named) return NAMED[named] ?? all;
        const code = dec ? parseInt(dec, 10) : parseInt(hex!, 16);
        return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
      });

const isSpace = (c: string) => c === ' ' || c === '\n' || c === '\t' || c === '\r';

/** The root element. Throws 'not-xml' when the text isn't well formed, 'too-large' over a million elements. */
export function parseXmlData(source: string): XmlElement {
  const src = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const fail = (): never => {
    throw new Error('not-xml');
  };
  /** Where `end` finishes, from `from`. */
  const after = (end: string, from: number) => {
    const i = src.indexOf(end, from);
    return i < 0 ? fail() : i + end.length;
  };
  let root: XmlElement | null = null;
  let current: XmlElement | null = null;
  let depth = 0;
  let count = 0;
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    const text = src.slice(i, lt < 0 ? undefined : lt);
    if (current) current.add(decode(text));
    else if (text.trim()) fail();
    if (lt < 0) break;
    if (src.startsWith('<!--', lt)) i = after('-->', lt + 4);
    else if (src.startsWith('<?', lt)) i = after('?>', lt + 2);
    else if (src.startsWith('<![CDATA[', lt)) {
      if (!current) return fail();
      i = after(']]>', lt + 9);
      current.add(src.slice(lt + 9, i - 3));
    } else if (src.startsWith('<!', lt)) {
      // <!DOCTYPE …>, its own declarations in [ ] included: skipped, never followed.
      if (root) return fail();
      let p = lt + 2;
      let inside = false;
      for (; p < src.length; p++) {
        const c = src[p];
        if (c === '"' || c === "'") p = after(c, p + 1) - 1;
        else if (src.startsWith('<!--', p)) p = after('-->', p + 4) - 1;
        else if (src.startsWith('<?', p)) p = after('?>', p + 2) - 1;
        else if (c === '[') inside = true;
        else if (c === ']') inside = false;
        else if (c === '>' && !inside) break;
      }
      if (p >= src.length) return fail();
      i = p + 1;
    } else if (src[lt + 1] === '/') {
      i = after('>', lt + 2);
      if (!current || src.slice(lt + 2, i - 1).trimEnd() !== current.nodeName) return fail();
      current = current.parentElement;
      depth--;
    } else {
      let p = lt + 1;
      const word = () => {
        const from = p;
        while (p < src.length && !isSpace(src[p]) && !'=/><"\''.includes(src[p])) p++;
        return p > from ? src.slice(from, p) : fail();
      };
      const spaces = () => {
        while (p < src.length && isSpace(src[p])) p++;
      };
      const name = word();
      let attributes: Map<string, string> | null = null;
      for (spaces(); p < src.length && src[p] !== '>' && src[p] !== '/'; spaces()) {
        const key = word();
        spaces();
        if (src[p] !== '=') return fail();
        p++;
        spaces();
        const quote = src[p];
        if (quote !== '"' && quote !== "'") return fail();
        const end = after(quote, p + 1);
        (attributes ??= new Map()).set(key, decode(src.slice(p + 1, end - 1).replace(/[\n\t]/g, ' ')));
        p = end;
      }
      const empty = src[p] === '/';
      if (empty) p++;
      if (src[p] !== '>') return fail();
      i = p + 1;
      if (!current && root) return fail();
      if (++count > MAX_ELEMENTS) throw new Error('too-large');
      const el: XmlElement = new XmlElement(name, attributes ?? NO_ATTRIBUTES, current);
      if (current) current.add(el);
      else root = el;
      if (!empty) {
        if (++depth > MAX_DEPTH) return fail();
        current = el;
      }
    }
  }
  return !root || current ? fail() : root;
}
