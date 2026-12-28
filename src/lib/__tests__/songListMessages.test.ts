/**
 * Whole messages as people paste them (fourth walk, W2-W4). Made-up songs.
 * A song is written "Title / Artist [Key] 120bpm 225s"; "~" in front: in the preview, unticked.
 */
import { describe, expect, it } from 'vitest';
import { analyzeSongList, type ParsedSong } from '../songListImport';

const said = (s: ParsedSong) => `${s.doubt ? '~' : ''}${s.title}${s.artist ? ` / ${s.artist}` : ''}${s.key ? ` [${s.key}]` : ''}${s.bpm ? ` ${s.bpm}bpm` : ''}${s.duration ? ` ${s.duration}s` : ''}`;
const read = (text: string) => analyzeSongList(text).songs.map(said);

type Message = [name: string, text: string, songs: string[]];
const TS = 'The Tin Spoons';

const messages: Message[] = [
  // ── English ──
  ['EN WhatsApp with intro and sign-off', `[12/27/26, 9:14 PM] Mike: songs for the wedding
Paper Lanterns - ${TS}
Copper Sky - Ivy Lane
Harbor Kite - Ada Brook
Let me know if anything is missing
Thanks
Mike`, ['~songs for the wedding', `Paper Lanterns / ${TS}`, 'Copper Sky / Ivy Lane', 'Harbor Kite / Ada Brook', '~Let me know if anything is missing', '~Thanks', '~Mike']],
  ['EN notes with sets', `Set list Saturday
SET ONE
1. Paper Lanterns (C major)
2. Copper Sky (D minor)
Break
SET TWO
3. Harbor Kite (Key: A min)
Encores
4. Night Ferry`, ['Paper Lanterns [C]', 'Copper Sky [Dm]', 'Harbor Kite [Am]', 'Night Ferry']],
  ['EN decorated set names', `--- Set 3 ---
Paper Lanterns
*Second Set*
Copper Sky
ENCORE!
Harbor Kite`, ['Paper Lanterns', 'Copper Sky', 'Harbor Kite']],
  ['EN numbered set names', `1. Set
Paper Lanterns
2) First Set
Copper Sky
1. Encore
Harbor Kite`, ['Paper Lanterns', 'Copper Sky', 'Harbor Kite']],
  ['EN that is all', `Hi all
Paper Lanterns - ${TS}
Copper Sky - Ivy Lane
That's all, thanks!`, ['~Hi all', `Paper Lanterns / ${TS}`, 'Copper Sky / Ivy Lane', "~That's all, thanks!"]],
  ['EN bare list, sign-off set apart', `Paper Lanterns
Copper Sky
Harbor Kite

Thanks
Mike`, ['Paper Lanterns', 'Copper Sky', 'Harbor Kite', '~Thanks', '~Mike']],
  ['EN bare list, greeting set apart', `Hello!

Paper Lanterns
Copper Sky

Cheers`, ['~Hello!', 'Paper Lanterns', 'Copper Sky', '~Cheers']],
  ['EN bare titles that sound like words', `Thank You
Goodbye
Set Me Free
Pause
Hello
Superstition
Thanks for the Dance`, ['Thank You', 'Goodbye', 'Set Me Free', 'Pause', 'Hello', 'Superstition', 'Thanks for the Dance']],
  ['EN titles with a colon', `Paper Lanterns: Part Two
Copper Sky: Live
Re: Stacks of Light
2:19 to Harbor`, ['Paper Lanterns: Part Two', 'Copper Sky: Live', 'Re: Stacks of Light', '2:19 to Harbor']],
  ['EN one-word titles', `Encore - ${TS}
Zodiac
Break - Ivy Lane
Pause - Ada Brook
Setting - ${TS}`, [`Encore / ${TS}`, 'Zodiac', 'Break / Ivy Lane', 'Pause / Ada Brook', `Setting / ${TS}`]],
  ['EN set-apart block of songs after a set name', `Paper Lanterns
Copper Sky

Encore:
Goodbye
Thank You`, ['Paper Lanterns', 'Copper Sky', 'Goodbye', 'Thank You']],
  ['EN long titles that end like a sentence', `Where Did the Harbor Go?
Paper Lanterns
Do Not Leave the Light On!`, ['Where Did the Harbor Go?', 'Paper Lanterns', 'Do Not Leave the Light On!']],
  // ── Italian ──
  ['IT WhatsApp', `27/12/26, 21:14 - Anna: Ciao a tutti
Lanterne di Carta - I Ramo Vuoto (Lam)
Cielo di Rame - Ada Brook (Sib)
Aquilone - Ivy Lane (tonalità: Re minore)
Fatemi sapere!
Grazie
A giovedì!`, ['~Ciao a tutti', 'Lanterne di Carta / I Ramo Vuoto [Am]', 'Cielo di Rame / Ada Brook [Bb]', 'Aquilone / Ivy Lane [Dm]', '~Fatemi sapere!', '~Grazie', '~A giovedì!']],
  ['IT set names', `Scaletta sabato
Primo set
Lanterne di Carta (Do maggiore)
Cielo di Rame (Fa# minore)
Pausa
Secondo tempo
Aquilone (Sol)
Bis
Il Molo`, ['Lanterne di Carta [C]', 'Cielo di Rame [F#m]', 'Aquilone [G]', 'Il Molo']],
  ['IT bare list with a hug', `Lanterne di Carta
Cielo di Rame

Un abbraccio`, ['Lanterne di Carta', 'Cielo di Rame', '~Un abbraccio']],
  ['IT titles that are note names', `Mi
La
Sol Invictus
Do It Again`, ['Mi', 'La', 'Sol Invictus', 'Do It Again']],
  ['IT numbered with a key word', `1. Lanterne di Carta, tonalità Re minore
2. Cielo di Rame, tonalità: Sol`, ['Lanterne di Carta [Dm]', 'Cielo di Rame [G]']],
  // ── German ──
  ['DE WhatsApp', `[27.12.26, 21:14:05] Tom: Hallo zusammen
Papierlaterne - Die Zinnlöffel (a-Moll)
Kupferhimmel - Ada Brook (Es-Dur)
Drachen am Kai - Ivy Lane (Tonart: d-Moll)
Bis Donnerstag!
Viele Grüße
Tom`, ['~Hallo zusammen', 'Papierlaterne / Die Zinnlöffel [Am]', 'Kupferhimmel / Ada Brook [Eb]', 'Drachen am Kai / Ivy Lane [Dm]', '~Bis Donnerstag!', '~Viele Grüße', '~Tom']],
  ['DE H and B', `Papierlaterne (H)
Kupferhimmel (B)
Drachen am Kai (Hm)
Der Steg (b-Moll)`, ['Papierlaterne [B]', 'Kupferhimmel [Bb]', 'Drachen am Kai [Bm]', 'Der Steg [Bbm]']],
  ['EN B stays B', `Paper Lanterns (B)
Copper Sky (Bm)`, ['Paper Lanterns [B]', 'Copper Sky [Bm]']],
  ['DE set names', `Setliste Samstag
Erstes Set
Papierlaterne
Pause
Zweites Set
Kupferhimmel
Teil 2
Block 2
Zugabe
Der Steg
Zugaben
Am Kai`, ['Papierlaterne', 'Kupferhimmel', 'Der Steg', 'Am Kai']],
  ['DE short sign-offs', `Papierlaterne - Die Zinnlöffel
Kupferhimmel - Ada Brook
LG
Gruß Tom
Liebe Grüße`, ['Papierlaterne / Die Zinnlöffel', 'Kupferhimmel / Ada Brook', '~LG', '~Gruß Tom', '~Liebe Grüße']],
  // ── Spanish ──
  ['ES WhatsApp', `[27/12/26 21:14] Lucía: Hola chicos
Farol de Papel - Los Cucharas (Lam)
Cielo de Cobre - Ada Brook (Si bemol mayor)
Cometa - Ivy Lane (en Sol)
Un abrazo
Lucía`, ['~Hola chicos', 'Farol de Papel / Los Cucharas [Am]', 'Cielo de Cobre / Ada Brook [Bb]', 'Cometa / Ivy Lane [G]', '~Un abrazo', '~Lucía']],
  ['ES sets', `Primera parte
Farol de Papel (Do sostenido menor)
Descanso
Segunda parte
Cometa
Bises
El Muelle`, ['Farol de Papel [C#m]', 'Cometa', 'El Muelle']],
  ['ES bare with thanks apart', `Farol de Papel
Cielo de Cobre

¡Gracias!`, ['Farol de Papel', 'Cielo de Cobre', '~¡Gracias!']],
  // ── French ──
  ['FR message', `Salut à tous
Lanterne de Papier - Les Cuillères (Si bémol)
Ciel de Cuivre - Ada Brook (la mineur)
Cerf-volant - Ivy Lane (Ré majeur)
Dites-moi s'il en manque
Merci
Bisous`, ['~Salut à tous', 'Lanterne de Papier / Les Cuillères [Bb]', 'Ciel de Cuivre / Ada Brook [Am]', 'Cerf-volant / Ivy Lane [D]', "~Dites-moi s'il en manque", '~Merci', '~Bisous']],
  ['FR sets', `Première partie
Lanterne de Papier
Entracte
Deuxième set
Ciel de Cuivre
Rappel
Le Quai`, ['Lanterne de Papier', 'Ciel de Cuivre', 'Le Quai']],
  // ── Portuguese ──
  ['PT message', `Olá pessoal
Lanterna de Papel - As Colheres (Lá menor)
Céu de Cobre - Ada Brook (Si bemol)
Pipa - Ivy Lane (tom: Mi)
Abraço
João`, ['~Olá pessoal', 'Lanterna de Papel / As Colheres [Am]', 'Céu de Cobre / Ada Brook [Bb]', 'Pipa / Ivy Lane [E]', '~Abraço', '~João']],
  ['PT sets', `Primeiro set
Lanterna de Papel
Intervalo
Segundo set
Céu de Cobre
Encore
O Cais`, ['Lanterna de Papel', 'Céu de Cobre', 'O Cais']],
  // ── Spreadsheets ──
  ['Excel semicolons with set rows', `Set 1;;
Paper Lanterns;${TS};C major
Copper Sky;Ivy Lane;D minor
Encore;;
Harbor Kite;Ada Brook;Eb`, [`Paper Lanterns / ${TS} [C]`, 'Copper Sky / Ivy Lane [Dm]', 'Harbor Kite / Ada Brook [Eb]']],
  ['Excel tabs, German', `Papierlaterne\tDie Zinnlöffel\ta-Moll\nKupferhimmel\tAda Brook\tH`, ['Papierlaterne / Die Zinnlöffel [Am]', 'Kupferhimmel / Ada Brook [B]']],
  ['Excel with a header', `Titel;Interpret;Tonart\nPapierlaterne;Die Zinnlöffel;d-Moll`, ['Papierlaterne / Die Zinnlöffel [Dm]']],
  // ── Notes from a phone ──
  ['phone notes, bullets and times', `• Paper Lanterns - ${TS} 3:45
• Copper Sky - Ivy Lane 4:10
• Harbor Kite - Ada Brook 2:58

see you there.`, [`Paper Lanterns / ${TS} 225s`, 'Copper Sky / Ivy Lane 250s', 'Harbor Kite / Ada Brook 178s', '~see you there.']],
  ['one tap ticks it: a last song with no artist is unticked, not dropped', `Paper Lanterns - ${TS}
Copper Sky - Ivy Lane
Harbor Kite - Ada Brook
Superstition`, [`Paper Lanterns / ${TS}`, 'Copper Sky / Ivy Lane', 'Harbor Kite / Ada Brook', '~Superstition']],
  ['a bare song in the middle of a list with artists stays ticked', `Paper Lanterns - ${TS}
Superstition
Harbor Kite - Ada Brook`, [`Paper Lanterns / ${TS}`, 'Superstition', 'Harbor Kite / Ada Brook']],
  ['a key on the line says it is a song', `Paper Lanterns - ${TS}
Copper Sky - Ivy Lane
Harbor Kite (Dm)`, [`Paper Lanterns / ${TS}`, 'Copper Sky / Ivy Lane', 'Harbor Kite [Dm]']],
  ['IT glued words are songs, not sets', `Aquilone
Parti
Seti
Partei
Lanterne di Carta
Set2
Parte II
Cielo di Rame`, ['Aquilone', 'Parti', 'Seti', 'Partei', 'Lanterne di Carta', 'Cielo di Rame']],
  ['IT a note in brackets is part of the title', `Dimmelo (Si)
Cantami (La)
Aquilone
Papierlaterne`, ['Dimmelo (Si)', 'Cantami (La)', 'Aquilone', 'Papierlaterne']],
  ['IT one bracketed line alone', `Dimmelo (Do)`, ['Dimmelo (Do)']],
  ['IT a clear key elsewhere: notes are keys', `Dimmelo (Si)
Aquilone
Cielo di Rame (Lam)`, ['Dimmelo [B]', 'Aquilone', 'Cielo di Rame [Am]']],
  ['IT most lines with a note: keys', `Dimmelo (Si)
Aquilone
Cantami (La)
Cielo di Rame (Do)`, ['Dimmelo [B]', 'Aquilone', 'Cantami [A]', 'Cielo di Rame [C]']],
  ['IT after a key word a note is a key', `Dimmelo (tonalità: Si)`, ['Dimmelo [B]']],
  ['Z2 numbers with a space before the mark', `1 - Paper Comet
2 – Slow Orchard
03 - Midnight Ferry (G)
4 - Low Tide Letter`, ['Paper Comet', 'Slow Orchard', 'Midnight Ferry [G]', 'Low Tide Letter']],
  ['Z2 titles that start with a number stay', `99 - ${TS}
1979 - Ivy Lane
50 Ways Home - Ada Brook`, [`99 / ${TS}`, '1979 / Ivy Lane', '50 Ways Home / Ada Brook']],
  ['Z3 sets in Spanish and Portuguese', `Primer pase
Paper Comet
Segundo pase
Slow Orchard
Segunda entrada
Midnight Ferry
Primeira entrada
Salzwind`, ['Paper Comet', 'Slow Orchard', 'Midnight Ferry', 'Salzwind']],
  ['Z4 key, length and tempo', `Leiser Hafen (fis-Moll) 4:05
Low Tide Letter (Dm) 3:40
Salzwind - Die Laternen, 96 bpm`, ['Leiser Hafen [F#m] 245s', 'Low Tide Letter [Dm] 220s', 'Salzwind / Die Laternen 96bpm']],
  ['Z a chat of titles ends with a remark', `[12/28/26, 9:14 PM] Mike: Paper Comet
[12/28/26, 9:14 PM] Mike: Slow Orchard
[12/28/26, 9:15 PM] Mike: Midnight Ferry
[12/28/26, 9:15 PM] Ada: ok final order
[12/28/26, 9:16 PM] Ada: love it`, ['Paper Comet', 'Slow Orchard', 'Midnight Ferry', '~ok final order', '~love it']],
  ['6-F2 lengths and tempos', `Frutteto lento (Lam) 3'40
Traghetto di mezzanotte (bpm 120)
Ferry de minuit ♩=120
Abendfähre [D] 3'30"`, ['Frutteto lento [Am] 220s', 'Traghetto di mezzanotte 120bpm', 'Ferry de minuit 120bpm', 'Abendfähre [D] 210s']],
  ['6-F3 minutes in words', `Le verger lent (La mineur) – 3 min 40`, ['Le verger lent [Am] 220s']],
  ['6-F4 a key said with a word', `Cometa de Papel - tom: G
Copper Spoons - key of D - 3:20`, ['Cometa de Papel [G]', 'Copper Spoons [D] 200s']],
  ['6-F5 several brackets', `Paper Comet [G] [4:05] [110]`, ['Paper Comet [G] 110bpm 245s']],
  ['6-F6 emoji around a title', `🎵 Paper Comet
Slow Orchard 🔥
🔥🔥
I ❤ the Harbor`, ['Paper Comet', 'Slow Orchard', '🔥🔥', 'I ❤ the Harbor']],
  ['6-F7 other list numbers', `#1 Paper Comet
#2 Slow Orchard
6️⃣ Violet Kettle
(7) Last Lantern`, ['Paper Comet', 'Slow Orchard', 'Violet Kettle', 'Last Lantern']],
  ['6 real titles keep their numbers and notes', `99 Luftballons
7 Rings
1979
22
Symphony No. 5
Sol
La Vie en Rose
(I Can't Get No) Satisfaction
#1 Crush
Route (66)
Summer of '69`, ['99 Luftballons', '7 Rings', '1979', '22', 'Symphony No. 5', 'Sol', 'La Vie en Rose', "(I Can't Get No) Satisfaction", '#1 Crush', 'Route (66)', "Summer of '69"]],
  ['6 an encore written in front of its song', `Paper Comet
Bis: Bollitore viola
3. Encore: Slow Orchard`, ['Paper Comet', 'Bollitore viola', 'Slow Orchard']],
];

describe('whole messages', () => {
  it('there are at least thirty', () => expect(messages.length).toBeGreaterThanOrEqual(30));
  it.each(messages)('%s', (_, text, songs) => expect(read(text)).toEqual(songs));
});
