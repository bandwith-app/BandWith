/** A list in columns, with no header row, as spreadsheets write it (in Europe with semicolons). Made-up songs. */
import { describe, expect, it } from 'vitest';
import { analyzeSongList, decodeSongListBytes, type ParsedSong } from '../songListImport';

type Row = [what: string, text: string, songs: ParsedSong[]];
const paper = { title: 'Paper Moon', artist: 'Tin Spoons' };
const glass = { title: 'Glass Orchard', artist: 'Ivy Lane' };

const table: Row[] = [
  ['one column', 'Paper Moon\nGlass Orchard', [{ title: 'Paper Moon' }, { title: 'Glass Orchard' }]],
  ['two columns', 'Paper Moon;Tin Spoons\nGlass Orchard;Ivy Lane', [paper, glass]],
  ['one line only', 'Paper Moon;Tin Spoons;Eb;110', [{ ...paper, key: 'Eb', bpm: 110 }]],
  ['three columns', 'Paper Moon;Tin Spoons;Eb\nGlass Orchard;Ivy Lane;F#m', [{ ...paper, key: 'Eb' }, { ...glass, key: 'F#m' }]],
  ['four columns', 'Paper Moon;Tin Spoons;Eb;110\nGlass Orchard;Ivy Lane;C;90', [{ ...paper, key: 'Eb', bpm: 110 }, { ...glass, key: 'C', bpm: 90 }]],
  ['five columns', 'Paper Moon;Tin Spoons;Eb;110;3:45\nGlass Orchard;Ivy Lane;C;90;0:04:10', [{ ...paper, key: 'Eb', bpm: 110, duration: 225 }, { ...glass, key: 'C', bpm: 90, duration: 250 }]],
  ['six columns', 'Paper Moon;Tin Spoons;Eb;110;3:45;Soul\nGlass Orchard;;C;90;4:10;Rock', [{ ...paper, key: 'Eb', bpm: 110, duration: 225 }, { title: 'Glass Orchard', key: 'C', bpm: 90, duration: 250 }]],
  ['hints in the first columns', '110;Paper Moon;Tin Spoons;Eb\n90;Glass Orchard;Ivy Lane;C', [{ ...paper, key: 'Eb', bpm: 110 }, { ...glass, key: 'C', bpm: 90 }]],
  ['key before the artist', 'Paper Moon;Eb;Tin Spoons\nGlass Orchard;C;Ivy Lane', [{ ...paper, key: 'Eb' }, { ...glass, key: 'C' }]],
  ['no artist column', 'Paper Moon;Eb;110\nGlass Orchard;C;90', [{ title: 'Paper Moon', key: 'Eb', bpm: 110 }, { title: 'Glass Orchard', key: 'C', bpm: 90 }]],
  ['empty columns', 'Paper Moon;;;\nGlass Orchard;Ivy Lane;;90', [{ title: 'Paper Moon' }, { ...glass, bpm: 90 }]],
  ['an empty column in front', ';Paper Moon;Tin Spoons\n;Glass Orchard;Ivy Lane', [paper, glass]],
  ['quoted cells', '"Paper Moon";"Tin Spoons";"Eb"\n"Glass ""Live"" Orchard";"Ivy Lane";"C"', [{ ...paper, key: 'Eb' }, { title: 'Glass "Live" Orchard', artist: 'Ivy Lane', key: 'C' }]],
  ['a semicolon in a quoted title', '"Wait; Go";Tin Spoons\nGlass Orchard;Ivy Lane', [{ title: 'Wait; Go', artist: 'Tin Spoons' }, glass]],
  ['a title that ends with ;', '"Wait;";Tin Spoons\nGlass Orchard;Ivy Lane', [{ title: 'Wait;', artist: 'Tin Spoons' }, glass]],
  ['an inch mark in a cell', 'The 12" Mix;Tin Spoons\nGlass Orchard;Ivy Lane', [{ title: 'The 12" Mix', artist: 'Tin Spoons' }, glass]],
  ['decimal comma', 'Paper Moon;Tin Spoons;109,6\nGlass Orchard;Ivy Lane;90,00', [{ ...paper, bpm: 110 }, { ...glass, bpm: 90 }]],
  ['a comma in a title', 'Hello, Goodbye;Tin Spoons\nGlass Orchard;Ivy Lane', [{ title: 'Hello, Goodbye', artist: 'Tin Spoons' }, glass]],
  ['numbering in front of the title', '1. Paper Moon;Tin Spoons\n2. "Glass Orchard";Ivy Lane', [paper, glass]],
  ['numbering in its own column', '1;Paper Moon;Tin Spoons\n2;Glass Orchard;Ivy Lane', [paper, glass]],
  ['tabs', 'Paper Moon\tTin Spoons\tEb\t110\nGlass Orchard\t\tC\t90', [{ ...paper, key: 'Eb', bpm: 110 }, { title: 'Glass Orchard', key: 'C', bpm: 90 }]],
  ['tabs with an empty column in front', '\tPaper Moon\tTin Spoons\n\tGlass Orchard\tIvy Lane', [paper, glass]],
  ['a header row', 'Titolo;Artista;BPM;Durata\nPaper Moon;Tin Spoons;110,0;3,5', [{ ...paper, bpm: 110, duration: 210 }]],
  ['a header row in Spanish', 'Título;Artista;Tonalidad;Duración\nPaper Moon;Tin Spoons;Eb;4:10', [{ ...paper, key: 'Eb', duration: 250 }]],
  ['a header row in French', 'Titre;Interprète;Tonalité;Durée\nPaper Moon;Tin Spoons;Eb;4:10', [{ ...paper, key: 'Eb', duration: 250 }]],
  ['a header row in German', 'Titel;Interpret;Tonart;Dauer\nPaper Moon;Tin Spoons;Eb;4:10', [{ ...paper, key: 'Eb', duration: 250 }]],
  ['a header row in Portuguese', 'Música;Artista;Tom;Duração\nPaper Moon;Tin Spoons;Eb;4:10', [{ ...paper, key: 'Eb', duration: 250 }]],
  ['BOM and Windows line ends', '\uFEFF"Paper Moon";Tin Spoons;Eb\r\nGlass Orchard;Ivy Lane;C\r\n\r\n', [{ ...paper, key: 'Eb' }, { ...glass, key: 'C' }]],
  ['old Mac line ends', 'Paper Moon;Tin Spoons\rGlass Orchard;Ivy Lane', [paper, glass]],
  ['commas, most lines: title, artist', 'Paper Moon, Tin Spoons\nGlass Orchard, Ivy Lane\nNight Bus', [paper, glass, { title: 'Night Bus', doubt: true }]],
  ['one title with a semicolon among plain ones', 'Wait;\nPaper Moon - Tin Spoons\nGlass Orchard - Ivy Lane', [{ title: 'Wait;', doubt: true }, paper, glass]],
];

/** The bytes of a file as Excel saves it: UTF-8 with BOM, or UTF-16. */
const utf16 = (s: string) => new Uint8Array([0xff, 0xfe, ...[...s].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]).buffer;
const fromFile = [(s: string) => decodeSongListBytes(new TextEncoder().encode(`\uFEFF${s.replace(/^\uFEFF/, '').replace(/(?<!\r)\n/g, '\r\n')}`).buffer as ArrayBuffer), (s: string) => decodeSongListBytes(utf16(s.replace(/^\uFEFF/, '')))];

describe('a list in columns with no header row', () => {
  it.each(table)('%s, pasted', (_, text, songs) => expect(analyzeSongList(text).songs).toEqual(songs));
  it.each(table)('%s, from a file', (_, text, songs) => {
    for (const read of fromFile) expect(analyzeSongList(read(text)).songs).toEqual(songs);
  });
});
