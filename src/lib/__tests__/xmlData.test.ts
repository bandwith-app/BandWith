/**
 * The reader of outside XML (12-21, CodeQL js/xss-through-dom): plain data, the
 * same names, attributes and text the browser's own parser gives.
 */
import { describe, expect, it } from 'vitest';
import { musicXmlLyrics, parseMusicXml, readScore } from '../musicxml';
import { parseXmlData, type XmlElement } from '../xmlData';

type Plain = { name: string; attrs: [string, string][]; text: string; children: Plain[] };
const ATTRS = ['type', 'number', 'version', 'a', 'full-path'];
const ours = (el: XmlElement): Plain => ({
  name: el.nodeName,
  attrs: ATTRS.flatMap((a) => (el.getAttribute(a) === null ? [] : [[a, el.getAttribute(a)!] as [string, string]])),
  text: el.textContent,
  children: el.children.map(ours),
});
const browser = (el: Element): Plain => ({
  name: el.nodeName,
  attrs: ATTRS.flatMap((a) => (el.getAttribute(a) === null ? [] : [[a, el.getAttribute(a)!] as [string, string]])),
  text: el.textContent ?? '',
  children: Array.from(el.children).map(browser),
});

describe('parseXmlData', () => {
  it.each([
    ['a header, a DOCTYPE and nested elements', '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE s PUBLIC "-//R//DTD > 4.0//EN" "http://example.com/s.dtd">\n<s version="4.0"><p a=\'1\'>one<b/>two</p>\n</s>\n'],
    ['entities and characters by number', '<s a="&lt;b&gt; &quot;x&quot;">Rock &amp; Roll &#233;&#xE8;&#0000000233;&#x000000E9; &apos;n&apos; &#127925;</s>'],
    ['CDATA, comments and instructions', '<s><!-- <b> --><![CDATA[<i>1 & 2</i>]]><?go <x> ?>end</s>'],
    ['spaces inside tags and line ends of Windows', '<s >\r\n<p  a = "1"\r\n number="2" />x</s >'],
    ['names with prefixes and dashes', '<s xmlns:x="urn:x"><x:part-name>Lead</x:part-name></s>'],
    ['a ">" inside an attribute', '<s a="1 > 0"><p a=\'"\'/></s>'],
    ['a DOCTYPE with declarations of its own', '<!DOCTYPE s [ <!-- ] > --><?go it\'s ] > ?> <!ELEMENT s (#PCDATA)> ]><s>ok</s>'],
  ])('reads %s as the browser does', (_name, xml) => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(ours(parseXmlData(xml))).toEqual(browser(doc.documentElement));
  });

  it('finds elements in order, at any depth', () => {
    const el = parseXmlData('<s><a><b>1</b></a><b>2</b><c><d><b>3</b></d></c></s>');
    expect(el.getElementsByTagName('b').map((b) => b.textContent)).toEqual(['1', '2', '3']);
    expect(el.getElementsByTagName('*').map((b) => b.nodeName)).toEqual(['a', 'b', 'b', 'c', 'd', 'b']);
    expect(el.getElementsByTagName('b')[2].parentElement?.nodeName).toBe('d');
  });

  it.each(['', 'just words', '<s>', '<s></t>', '<s/><t/>', '<s a=1/>', '<s a="1/>', '<s><!-- </s>', '</s>', '<s/>after', '<>', '<s', '<!DOCTYPE s', 'x<s/>'])('refuses %j', (xml) => {
    expect(() => parseXmlData(xml)).toThrow('not-xml');
  });

  it('a file’s own entities are never expanded or fetched', () => {
    const xml = '<!DOCTYPE s [ <!ENTITY a "ha"><!ENTITY b "&a;&a;&a;"><!ENTITY f SYSTEM "file:///etc/hosts"> ]><s>&b;&f;</s>';
    expect(parseXmlData(xml).textContent).toBe('&b;&f;');
  });

  it('stops at a depth no score has', () => {
    expect(() => parseXmlData('<a>'.repeat(100_000))).toThrow('not-xml');
  });

  it('a small file made of nested text is refused, not read for minutes', () => {
    const nested = (depth: number, fill: number) =>
      `<score-partwise><part><measure>${'<words>x'.repeat(depth)}${'<a>y</a>'.repeat(fill)}${'</words>'.repeat(depth)}<harmony><root><root-step>C</root-step></root><kind>major</kind></harmony></measure></part></score-partwise>`;
    expect(() => parseMusicXml(nested(30, 1000))).toThrow('not-musicxml');
    expect(() => parseXmlData(`<s>${'<a/>'.repeat(1_000_001)}</s>`)).toThrow('too-large');
    expect(() => parseMusicXml(`<score-partwise>${'<a/>'.repeat(1_000_001)}</score-partwise>`)).toThrow('too-large');
    // As deep as it may go, and big: still quick.
    const from = performance.now();
    parseMusicXml(nested(15, 100_000));
    expect(performance.now() - from).toBeLessThan(6000);
  });

  it('words nested in words are not repeated', () => {
    const inner = '<lyric><text>la</text></lyric>';
    const nested = `<score-partwise><part><measure><note>${'<lyric><text>x'.repeat(5)}${inner}${'</text></lyric>'.repeat(5)}</note></measure></part></score-partwise>`;
    // The first one's text already holds what is inside; the inner ones add only their own.
    expect(musicXmlLyrics(readScore(nested), { verse: 'Verse' }).length).toBeLessThan(60);
    expect(musicXmlLyrics(readScore('<score-partwise><part><measure><note><lyric><text>Hold</text><elision/><text>the</text></lyric></note></measure></part></score-partwise>'), { verse: 'Verse' })).toBe('Hold the');
  });

  it('a long broken tag is refused at once', () => {
    const from = performance.now();
    expect(() => parseXmlData(`<s ${'a'.repeat(2_000_000)}`)).toThrow('not-xml');
    expect(() => parseXmlData(`<s ${'a '.repeat(500_000)}`)).toThrow('not-xml');
    expect(performance.now() - from).toBeLessThan(5000);
  });
});
