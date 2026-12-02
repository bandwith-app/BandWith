# Tempo map test song (live v2 part T, emulator gate)

**"Hudson Line (tempo test)"** is a demo-mode fixture that adds a song with a 2-tempo track. Nothing goes to Supabase: it exists only in a demo build (`VITE_DEMO_MODE=true`, development mode).

The song, in the file:
- 1 s of silence;
- bar 1 at 0:01.000, Verse: 8 bars of 4/4 at **120**;
- bar 9 at 0:17.000, Bridge: 8 bars at **92**;
- the end at 0:37.870.

Its tempo map is stored on the song: `[1000 ms → 120] [17000 ms → 92]`, bar 1 at 1000 ms. The song goes **first** in tonight's demo gig, "Rooftop Session" (setlist "Rooftop set").

Code: `src/lib/demo/fixtures/tempoTestSong.ts`. Test: `src/lib/demo/__tests__/tempoTestSong.test.ts`.

| File | What it is |
|---|---|
| `hudson-line-track.m4a` | the backing track: bass on each bar's chord, a click on each beat (higher on the 1) |
| `hudson-line-click.m4a` | the click stem alone (T1: Tempo map › Click track file) |
| `hudson-line-tempo.mid` | the tempo track, SMF 0, 480 PPQ (T2: Tempo map › MIDI file) |

## Turn it on (on each sim, emulator or browser tab)
On the demo app's page (Safari Web Inspector on the iOS sim, Chrome `chrome://inspect` on the Android emulator, or the probe bridge), run:

```js
localStorage.setItem('bw-demo-fixture', 'tempo-test');
localStorage.setItem('bw-live-v2', 'on');
localStorage.setItem('bw-demo-session', '1');
location.reload();
```

In a desktop browser, `?demo-fixture=tempo-test` in the URL does the same. It's then remembered; `bw-live-v2` still has to be set as above.

The song is added once, to the demo data already on the device. To start over, sign out of the demo (this wipes its data) and set the keys again.

## The build
- **Live dev server** (the sim's `server.url` pointing at a `VITE_DEMO_MODE=true` Vite): nothing else to do. The dev server serves `e2e/assets/tempo/` as it is.
- **Static demo build** for a sim without a dev server: `NODE_ENV=development VITE_DEMO_MODE=true npx vite build --mode development --outDir <tmp>`. Then also copy this folder into the build (`mkdir -p <tmp>/e2e/assets && cp -R e2e/assets/tempo <tmp>/e2e/assets/`) before it goes into `App.app/public` or the Android `assets/public`. Without the copy, the song shows but its track doesn't play.

## On the device (leader = the demo account, an admin)
1. Home › tonight's "Rooftop Session" › Stage / Live (v2).
   - The first song is "Hudson Line (tempo test)".
   - The hint reads **Count-in · 120 BPM**.
2. Turn on **Click**, then **Play** (the demo account is the leader).
   - The count-in runs at 120, and the click restarts with it.
   - With "Play audio here" in Options, the track plays from the shared playhead.
3. **Bars 1–8:** the lit bar, the chords, NOW / NEXT, the track's clicks and the click glow stay together.
4. **Bar 9, the Bridge, at 0:17 into the track:** the lit bar and the click glow slow down to 92 **with the track's clicks**. They must not drift: by the end of bar 16 a click still at 120 would be about 2.4 bars ahead.
5. **Hold on the Bridge:** it loops at 92. Let go and it continues.
6. **End of the song:** the click glow rests.
7. **Options › rehearsal speed 80%:** both halves slow down in proportion (96 / 73.6).
8. **Song form › Tempo map** (Repertoire › the song › Edit):
   - It says **"1 tempo change"**.
   - Open it: you see the waveform, bar 1 at 0:01.000, and changes from 1 s at 120 and from 17 s at 92.
   - Listen with the click.
   - Optional: load `hudson-line-click.m4a` (T1) or `hudson-line-tempo.mid` (T2) from the device's files and check you get the same changes. To get the files onto the device: iOS sim, drag them onto the sim window and save them to Files; Android, `adb push e2e/assets/tempo/hudson-line-* /sdcard/Download/`.

**Two devices.** Demo mode has no server, so sims can't sync with each other. Demo broadcast does reach the other tabs of the same browser. So check the member side in two tabs of the desktop dev server, the way `e2e/specs/stage-live.spec.ts` does:
1. Tab 1 opens Live as the admin (the leader).
2. Make the demo account a member in the shared demo data: in `bw-demo-db-v7`, set `band_members[].role = 'member'` for user `10000001-0000-4000-8000-000000000001`.
3. Open tab 2. It loads the data after the change, so it's a member, and it follows.
4. Leader and member show the same bar and the same click through bar 9.

The member's click runs the same function as the leader's (`clickBeatAt`), which is unit-tested on the 2-tempo map.

To regenerate the files (needs numpy and macOS `afconvert`): run the generator `make_tempo_song.py` from the hub notes folder (`v2-engine-tempo-test-song/`), then `afconvert -f m4af -d aac -b 64000` on its two WAVs.
