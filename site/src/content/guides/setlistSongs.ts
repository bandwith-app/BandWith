/**
 * The songs in the setlist maker's examples: titles made up for this page,
 * "title | length | key | BPM | note". No real song and no real band.
 */
const SONGS = `Porch Light Season | 3:42 | G | 118
Left at the Bodega | 3:28 | A | 132
Paper Umbrella | 4:05 | D | 96 | capo 2
Slow Ferry Home | 3:51 | Em | 78
Nobody Calls It Main Street | 3:50 | C | 124
Second Avenue Rain | 4:12 | Am | 88 | Maya starts
Borrowed Amp | 3:05 | E | 148
Exit 14 | 3:36 | Bm | 126
Everyone Left Their Coats | 4:20 | F | 104
Last One Out Gets the Lights | 3:58 | A | 136
Long Way to Montauk | 3:35 | G | 140
Window Seat Waltz | 4:10 | F | 84
Two Sugars, No Rush | 3:48 | Bb | 92
Glass Elevator | 4:02 | Dm | 100
Quiet Corner Table | 3:50 | C | 72 | brushes
Hudson After Dark | 4:18 | Gm | 90
Old Coat Pocket | 3:40 | G | 98
Letters from Beacon | 4:02 | D | 86 | capo 2
Candle on the Counter | 4:26 | Eb | 76
The Long Hello | 3:55 | A | 94
Snow on the Fire Escape | 4:15 | Em | 80
One More Chorus | 3:20 | D | 128
Shake the Tablecloth | 3:32 | E | 134
Brass in the Back Room | 4:06 | Bb | 112 | sax solo
Turnstile Shuffle | 3:44 | C | 120
Green Light on Broadway | 3:50 | G | 124
Hold That Elevator | 3:26 | F | 130
Pink Neon Laundry | 4:08 | Am | 116
Rent Party Saturday | 4:12 | E | 122
Kick Off Your Good Shoes | 3:38 | A | 126 | no gap after
Everybody on the Stairs | 4:16 | A | 126
Lost My Ticket Twice | 3:34 | D | 138
Coney Island Cooldown | 4:24 | Gm | 108
Ask the Band Again | 3:52 | C | 128
Four in the Afternoon | 4:00 | G | 114
Confetti in the Van | 3:46 | E | 142`;

type Line = { title: string; len: number; key: string; bpm: number; note: string };
export const POOL: Line[] = SONGS.split('\n').map((l) => {
  const [title, len, key, bpm, note = ''] = l.split(' | '), [m, s] = len.split(':').map(Number);
  return { title, len: m * 60 + s, key, bpm: Number(bpm), note };
});
