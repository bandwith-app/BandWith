/** Second walk, 2-D3 and 2-D4: the ways people write a list. Unsure: the whole line is the title. Made-up songs. */
import { describe, expect, it } from 'vitest';
import { analyzeSongList } from '../songListImport';

const read = (text: string, existing: { title: string; artist?: string }[] = []) => analyzeSongList(text, existing).songs;
const one = (line: string) => read(line)[0];

describe('a list as people write it', () => {
  it('commas with key and tempo at the end', () => {
    expect(one('Sunday Ferry, Ada Brook, F#m, 112')).toEqual({ title: 'Sunday Ferry', artist: 'Ada Brook', key: 'F#m', bpm: 112 });
    expect(read('Sunday Ferry, Ada Brook, F#m, 112\nGlass Orchard, Ivy Lane, C, 90')).toEqual([
      { title: 'Sunday Ferry', artist: 'Ada Brook', key: 'F#m', bpm: 112 },
      { title: 'Glass Orchard', artist: 'Ivy Lane', key: 'C', bpm: 90 },
    ]);
  });

  it('bars', () => {
    expect(one('Window Seat Waltz | Ivy Lane | Eb | 3:45')).toEqual({ title: 'Window Seat Waltz', artist: 'Ivy Lane', key: 'Eb', duration: 225 });
    expect(one('| Window Seat Waltz | Ivy Lane |')).toEqual({ title: 'Window Seat Waltz', artist: 'Ivy Lane' });
  });

  it('a key, a tempo or a time in brackets at the end', () => {
    expect(one('Copper Stairs – Ivy Lane (Bm)')).toEqual({ title: 'Copper Stairs', artist: 'Ivy Lane', key: 'Bm' });
    expect(one('Blue Umbrella (Am, 120)')).toEqual({ title: 'Blue Umbrella', key: 'Am', bpm: 120 });
    expect(one('Harbor Kite [A]')).toEqual({ title: 'Harbor Kite', key: 'A' });
    expect(one('Harbor Kite - Ivy Lane (3:10)')).toEqual({ title: 'Harbor Kite', artist: 'Ivy Lane', duration: 190 });
    expect(read('Blue Umbrella (Am, 120)\nHarbor Kite (C, 90)')).toEqual([{ title: 'Blue Umbrella', key: 'Am', bpm: 120 }, { title: 'Harbor Kite', key: 'C', bpm: 90 }]);
  });

  it('what is in brackets and is no key stays in the title', () => {
    for (const line of ['Glass Orchard (Live)', 'Night Bus (Reprise)', 'Route (66)', 'Two Doors (Am I)']) expect(one(line).title).toBe(line);
  });

  it('stars, underscores and tildes around a title or an artist', () => {
    expect(one('*Paper Moon Kettle* - The Tin Spoons')).toEqual({ title: 'Paper Moon Kettle', artist: 'The Tin Spoons' });
    expect(one('*Copper Stairs* (Bm)')).toEqual({ title: 'Copper Stairs', key: 'Bm' });
    expect(one('_Salt and Static_')).toEqual({ title: 'Salt and Static' });
    expect(one('2) • *Night Bus* - _Ivy Lane_')).toEqual({ title: 'Night Bus', artist: 'Ivy Lane' });
  });

  it('times at the end of the lines, when the list writes them', () => {
    expect(read('1. Sunday Ferry 3:45\n2. Glass Orchard 4:10')).toEqual([{ title: 'Sunday Ferry', duration: 225 }, { title: 'Glass Orchard', duration: 250 }]);
    expect(one('Sunday Ferry - Ada Brook 3:45')).toEqual({ title: 'Sunday Ferry', artist: 'Ada Brook', duration: 225 });
    expect(read('Meet Me at 4:00\nGlass Orchard\nNight Bus')[0]).toEqual({ title: 'Meet Me at 4:00' });
  });

  it('"by", when the list is written so', () => {
    expect(read('Salt and Static by The Tin Spoons\nSunday Ferry by Ada Brook\nStand by Me by Ivy Lane')).toEqual([
      { title: 'Salt and Static', artist: 'The Tin Spoons' },
      { title: 'Sunday Ferry', artist: 'Ada Brook' },
      { title: 'Stand by Me', artist: 'Ivy Lane' },
    ]);
  });

  it('in a mixed list "by" or a comma splits only before an artist already known', () => {
    expect(read('Paper Moon - The Tin Spoons\nSalt and Static by The Tin Spoons\nCopper Stairs, The Tin Spoons')).toEqual([
      { title: 'Paper Moon', artist: 'The Tin Spoons' },
      { title: 'Salt and Static', artist: 'The Tin Spoons' },
      { title: 'Copper Stairs', artist: 'The Tin Spoons' },
    ]);
    expect(read('Salt and Static by Ivy Lane', [{ title: 'Other', artist: 'Ivy Lane' }])[0]).toEqual({ title: 'Salt and Static', artist: 'Ivy Lane' });
  });

  it('unsure: the whole line is the title, never a wrong artist', () => {
    for (const line of ['Stand by Me', 'Day by Day', 'Hello, Goodbye', 'Me, Myself and the Harbor', 'Down by the River', 'Yes, No, Maybe', 'Summer of 69', 'Plan B', 'Oh, Mandy, A']) {
      expect(read(`Paper Moon - The Tin Spoons\nGlass Orchard - Ivy Lane\n${line}`)[2]).toEqual({ title: line });
    }
    expect(read('Stand by Me\nGlass Orchard\nNight Bus').map((s) => s.artist)).toEqual([undefined, undefined, undefined]);
  });

  it('a file with a header row is read by its columns, as before', () => {
    expect(one('Title,Artist,Key\n*Stars*,Ivy Lane (C),Am')).toEqual({ title: 'Stars', artist: 'Ivy Lane (C)', key: 'Am' });
  });
});
