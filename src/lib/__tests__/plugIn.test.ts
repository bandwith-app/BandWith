import { describe, expect, it } from 'vitest';
import { afterPick, extrasIn, leftBehind, listOf, notOnList, partsOf, personTag, rewriteList, toggleExtra, writtenByHand, type MadeList, type Plugs } from '../plugIn';
import type { LineupPlayer } from '../stagePlot';

const NAMES = ['Leo', 'Sam', 'Robin', 'Alex', 'Kim', 'Jo'];
const id = (n: number) => `00000000-0000-4000-8000-${String(n + 1).padStart(12, '0')}`;
const L = (...i: string[]): LineupPlayer[] => i.map((instrument, n) => ({ id: id(n), name: NAMES[n], instrument }));
const names = (l: MadeList) => l.inputs.map((c) => `${c.source}|${c.mic}`);
const list = (...i: string[]) => listOf(partsOf(L(...i)));
const was = (l: MadeList) => ({ inputs: l.inputs, inputDetails: l.details });
const part = (l: LineupPlayer[], key: string) => partsOf(l).find((p) => p.key === key)!;
const says = (p: LineupPlayer, plugs: Plugs): LineupPlayer => ({ ...p, plugs });

describe('the input list from how everyone plugs in', () => {
  it('a real band, in desk order, with no mic models', () =>
    expect(names(list('Double bass / Vocals', 'Guitar / Vocals', 'Percussions', 'Saxophone'))).toEqual(['Percussion|Mic', 'Double bass|DI', 'Guitar amp|Mic', 'Sax|Mic', 'Vocals Leo|Vocal mic', 'Vocals Sam|Vocal mic']));

  it('reads what the words already say', () => {
    expect(names(list('Classical guitar', 'Cajon', 'Congas'))).toEqual(['Cajon|Mic', 'Conga high|Mic', 'Conga low|Mic', 'Acoustic guitar|DI']);
    expect(names(list('Vocals', 'Guitar / Backing vocals', 'Drums'))).toEqual(['Kick|Mic', 'Snare|Mic', 'Hi-hat|Mic', 'Rack tom|Mic', 'Floor tom|Mic', 'OH L|Condenser', 'OH R|Condenser', 'Guitar amp|Mic', 'Lead vocal|Vocal mic', 'Bvx Sam|Vocal mic']);
  });

  it('asks only where it can’t tell', () => {
    const sure = Object.fromEntries(partsOf(L('Guitar', 'Electric guitar', 'Bass', 'Sax', 'Vocals', 'Keys')).map((p) => [`${p.who} ${p.key}`, p.sure]));
    expect(sure).toEqual({ 'Leo guitar': false, 'Sam guitar': true, 'Robin bass': true, 'Alex sax': true, 'Kim vocals': true, 'Jo keys': false });
  });

  it('what somebody said is theirs, and an option that is gone counts as not said', () => {
    const [leo] = L('Guitar');
    expect(part([says(leo, { guitar: { picks: ['stereo'], by: 'self' } })], 'guitar')).toMatchObject({ picks: ['stereo'], sure: true, by: 'self' });
    expect(part([says(leo, { guitar: { picks: ['gone'], by: 'self' } })], 'guitar')).toMatchObject({ picks: ['amp'], sure: false });
  });

  it('every channel has its own id and name, also with two of the same', () => {
    const l = listOf(partsOf(L('Guitar', 'Guitar', 'Keys', 'Keys', 'Vocals', 'Vocals')), ['tracks', 'click', 'talk', 'spare']).inputs;
    expect(new Set(l.map((c) => c.id)).size).toBe(l.length);
    expect(new Set(l.map((c) => c.source)).size).toBe(l.length);
    expect(Math.max(...l.map((c) => c.id.length))).toBeLessThanOrEqual(40);
  });
});

describe('a pick changes that person’s channels', () => {
  const band = L('Double bass / Vocals', 'Guitar / Vocals', 'Saxophone');
  const start = listOf(partsOf(band));

  it('in place, and everything done by hand stays', () => {
    const inputs = start.inputs.filter((c) => c.source !== 'Vocals Sam').map((c) => (c.source === 'Sax' ? { ...c, mic: 'MD421' } : c));
    inputs.unshift({ id: 'hand', source: 'Loop', mic: 'DI', kind: 'di', who: '' });
    const next = afterPick({ inputs, inputDetails: { hand: { notes: 'left' } } }, band, part(band, 'double-bass'), ['both'])!;
    expect(names(next)).toEqual(['Loop|DI', 'Double bass DI|DI', 'Double bass mic|Mic', 'Guitar amp|Mic', 'Sax|MD421', 'Vocals Leo|Vocal mic']);
    expect(next.details.hand).toEqual({ notes: 'left' });
  });

  it('on a member’s phone nobody else’s channel moves by a letter', () => {
    const mine = `m.${personTag(band[1])}.`;
    const next = afterPick(was(start), band, part(band, 'guitar'), ['stereo'], undefined, true)!;
    expect(names(next)).toEqual(['Double bass|DI', 'Guitar L|DI', 'Guitar R|DI', 'Sax|Mic', 'Vocals Leo|Vocal mic', 'Vocals Sam|Vocal mic']);
    expect(next.inputs.filter((c) => !c.id.startsWith(mine))).toEqual(start.inputs.filter((c) => !c.id.startsWith(mine)));
  });

  it('back and forth ends where it began', () => {
    const there = afterPick(was(start), band, part(band, 'guitar'), ['stereo'])!;
    const said = band.map((p, i) => (i === 1 ? says(p, { guitar: { picks: ['stereo'], by: 'admin' } }) : p));
    expect(afterPick(was(there), said, part(said, 'guitar'), ['amp'])!.inputs).toEqual(start.inputs);
  });

  it('a list written by hand is left alone until it is written again', () => {
    const inputs = [{ id: 'a1', source: 'Kick', mic: 'Beta 52', kind: 'mic' as const, who: 'Robin' }];
    expect(writtenByHand(inputs)).toBe(true);
    expect(afterPick({ inputs }, band, part(band, 'guitar'), ['stereo'])).toBeNull();
    expect(names(rewriteList({ inputs }, band))).toEqual(names(start));
  });
});

describe('around the band', () => {
  const band = L('Guitar', 'Vocals');
  const start = listOf(partsOf(band));

  it('extras come and go with one tap', () => {
    const on = toggleExtra(was(start), 'tracks');
    expect(names(on).slice(-2)).toEqual(['Tracks L|DI', 'Tracks R|DI']);
    expect(extrasIn(on.inputs)).toEqual(['tracks']);
    expect(toggleExtra(was(on), 'tracks').inputs).toEqual(start.inputs);
  });

  it('says who joined and isn’t on the list, and who left and still is', () => {
    const now = [band[1], { id: id(4), name: 'Kim', instrument: 'Bass' }];
    expect(partsOf(now).filter((p) => notOnList(start.inputs, p)).map((p) => p.who)).toEqual(['Kim']);
    expect(leftBehind(start.inputs, now).map((c) => c.source)).toEqual(['Guitar amp']);
  });
});
