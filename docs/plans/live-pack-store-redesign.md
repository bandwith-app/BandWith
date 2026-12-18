# Live packs: store redesign (wanted state per event, per-user journal)

Status: **planned, start right after the release of Sat 2026-12-19** (owner, 2026-12-17: ship first, note it down, then restart from here).
Starts from `main` after PR #702 (Codex delta 12-17: H13, H14, M7 fixed). That PR's "Known issues" list is the backlog this plan closes.

Contents

1. Why
2. What is wrong with today's design
3. Design A: one wanted state per event
4. Design B: one journal per user, with file reference counts
5. What goes away
6. Moving existing packs (no data lost, no re-download)
7. Phases and time
8. Test plan
9. Gate: Codex to CLEAN
10. Out of scope

---

## 1. Why

`src/lib/livePackStore.ts` (about 1,550 lines) keeps a member's setlists, notes and files on the device for gigs without signal. Eight Codex review rounds on PR #702 (2026-12-17) found 13 → 14 → 13 → 9 → 9 items. Each fix closed what was found and exposed a deeper race. The owner's rule is a release with zero open errors, and patching won't get there.

The PR ships with 2 known normal-use races and 6 storage-failure items (see #702, "Known issues"). The full reports are in `~/Developer/BandWith-worktrees/rev2-livepack-REPORT.r2.md` … `.r8.md` and `rev2-livepack-REPORT.md`, which is the review of 6c380fe0f.

## 2. What is wrong with today's design

There are two structural causes.

1. **Requests carry their own snapshot and compete through an order.** Each refresh, save, open, prefetch or push takes a copy of the event row and songs, then gets a ticket in a per-event order (`announce`, `wrote`, `canWrite`, `winnerTicket`). A losing run "recovers" at the winner's place. Every guard leaves a gap between when a request is made and when it gets its ticket. That gap is behind:
   - stale prefetch rows (#1);
   - duplicate completions at the same ticket (#6);
   - a skipped forced reread (#9, fixed in #702 with a narrower guard);
   - the yes snapshot taken at the wrong moment (#7).
2. **File ownership is inferred, never recorded.** Which files a pack uses is read back from the pack itself (`pathsPacksUse`), across IndexedDB plus a marked localStorage fallback. A failed or ambiguous read then turns into a wrong "nobody uses this file". That is behind:
   - expiry removing a newer copy masked by a stale fallback (#2);
   - an unverifiable removal deleting a shared file (#3);
   - orphans from late transfers (#4);
   - a skipped forget after a failed read (#5);
   - a cleanup retry the UI loses (#8).

## 3. Design A: one wanted state per event

A per-user, per-event record the store owns:

```ts
interface Wanted {
  eventId: string;
  bandId: string;
  setlistId: string;
  occurrenceDate: string;
  event: PackEvent;            // the newest event identity any request brought
  songs: LiveSong[] | 'server'; // given rows, or "read the setlist from the server"
  files: 'yes' | 'no';          // the download yes captured when the request was made
  full: boolean;                // notes, files and band notes owed (not songs only)
  reread: boolean;              // a push said the setlist changed
  rev: number;                  // bumped by every merge
  removed?: true;               // the person, a sweep or Delete all removed it
}
```

- **Requests merge into it; they never run work themselves.** Opens, saves, prefetch, pushes and manual downloads all call `want(eventId, patch)`, which merges in the user's lock and bumps `rev`:
  - the newest event identity wins;
  - `full`, `reread` and `files: 'yes'` are sticky until a run fulfills them;
  - a withdrawal of the yes sets `files: 'no'` at once.
  Prefetch merges only fields that are newer than the wanted state's, so a stale row can't replace a newer setlist (#1). There are no tickets.
- **One worker per event.** The worker loops: it reads `Wanted` (rev r), does the work, then commits in the lock only if `rev === r`. Otherwise it loops on the newer state. It keeps what it already downloaded when the file id and ref still match.
  - There is exactly one completion per event, so the duplicate (#6) can't happen.
  - Nothing recovers at someone else's place, and the 3a/3b class of races goes away.
- **The yes is part of the state.** Before each transfer the worker checks `wanted.files === 'yes'` and the current `packAllowed`. A failed consent read means no (#7).
- **Empty setlist answers apply only to the setlist they were read for.** The worker compares the setlist id it read with the wanted one before any removal.
- **The songs-only save stays instant.** `savePackSongs` and the optimistic editor rows (H14) write the songs part through the same commit path with `full` kept owed, so the screen updates at once.

## 4. Design B: one journal per user, with file reference counts

A single IndexedDB record per user, written in one transaction:

```ts
interface Journal {
  v: 2;
  packs: Record<eventId, PackMeta>;  // what each pack holds (songs and notes stay in their own keys)
  files: Record<path, {
    refs: string[];                  // eventIds pointing to it
    state: 'downloading' | 'kept' | 'orphan';
  }>;
  pendingCleanup?: { since: string; paths: string[] }; // Delete all or a removal not finished
  generation: number;                // Delete all
}
```

- **Every transfer is recorded before it starts.** The path is added as `downloading` before `FileTransfer.downloadFile`, so Delete all always knows the file (#4).
- **Removing a pack** drops its refs in the same transaction. A file with no refs becomes `orphan`, and an orphan sweep removes it from disk then from the journal. It is retried on every app start and after every run, with no inference from storage reads (#3, #5).
- **Delete all** (one journal transaction):
  1. bump the generation;
  2. mark every pack removed;
  3. mark every file orphan;
  4. set `pendingCleanup`;
  5. remove the legacy `bw-setlist-songs:` keys;
  6. remove from disk, then clear `pendingCleanup`.
  Settings reads `pendingCleanup` and keeps the alert and Delete all until it is clear, so leaving Settings no longer loses the retry (#8).
- **No localStorage fallback for the journal.** If IndexedDB refuses the journal write, the operation fails visibly and nothing is half-done. Song text may keep the fallback, but expiry and cleanup read only the journal, so a stale fallback can't steer them (#2).
- **Expiry** is a journal compare-and-set on the pack's `savedAt`/`expiresAt`, so a newer version is never removed.

## 5. What goes away

- `Order`, `Ticket`, `announce`, `wrote`, `canWrite`, `winnerTicket`, `afterLost`, the `LOST` sentinel and the recovery joins.
- `FileAccess` leases, `leftovers`, `pathsPacksUse`, `tidyFolder`'s inference, and the 20 s transfer wait. In-flight transfers become journal rows.
- Strict-read special cases in `offline/storage.ts` that exist only for cleanup decisions. `getOfflineItemStrict` stays for the journal read.
- Target: `livePackStore.ts` under about 800 lines, split into `wanted.ts`, `worker.ts`, `journal.ts` and `livePackStore.ts` (public API unchanged).

## 6. Moving existing packs (no data lost, no re-download)

- On first start of the new build, in the user's lock:
  1. list the `bw:<user>:*:live_pack:*` keys;
  2. build the journal from each readable pack (refs from `packFileList`);
  3. mark files found in `live-pack/<user>/` but not referenced as `orphan`.
- An unreadable pack key is kept and retried next start. Its files are never marked orphan while any key is unreadable.
- Pack payloads keep their keys and shape (`v: 1`), so no song text is rewritten. Only the journal is new.
- The legacy `bw-setlist-songs:` migration moves into the same first-start step, then stops existing.
- Rollback: the old build ignores the journal and still reads the `v: 1` packs.

## 7. Phases and time

Real pace, as for the last waves:

1. Journal plus moving existing packs plus Delete all and expiry on it. Half a day.
2. Wanted state plus worker; the public API (`refreshPack`, `packOpenedEvent`, `savePackSongs`, `runLivePackPrefetch`) rewired to `want()`. Half a day to a day.
3. Remove the old order and lease code; port the tests. A few hours.
4. Emulator pass (iOS sims, Duo postures, Android emulator) plus the Codex gate (§9). Half a day.

Total: 1–2 days in its own session, started after the 12-19 release.

## 8. Test plan

- **Port every behavior test** in `livePackStore.test.ts` (rounds 5–8, H13/H14/M7, D-21, Mirage) to the new API. The races there become plain sequences against the worker.
- **A scripted interleaving harness.** A fake clock and gates on every await point (storage, network, file transfer, file check), plus a scheduler that runs every request ordering for 2–3 concurrent requests. Assertions run after every step:
  - each file on disk is in the journal;
  - each journal file with refs exists or is `downloading`;
  - Delete all leaves zero files and zero packs once `pendingCleanup` clears;
  - the stored pack always matches the newest wanted state once the worker is idle;
  - expiry never removes a pack whose `savedAt` changed.
- **Failure injection** at each storage and filesystem call (throw, abort, time out, unknown `stat`), with the same invariants (a failure may leave work pending, never wrong).
- **Moving packs:** fixtures from today's shapes, including a marked fallback and an expired pack, produce the right journal and lose nothing.
- **Emulator pass** per the integration matrix: offline open on iOS and Android, Delete all with a transfer under way, airplane mode mid-download.
- Every fix ships a failing-first test, as usual.

## 9. Gate: Codex to CLEAN

- After phases 1–3: a Codex review of the whole diff (gpt-6.3-astra, reasoning high) against the three invariants:
  - Delete all removes every file the user ever downloaded;
  - a request the user did not make never takes a write slot from one they did make;
  - expiry removes only the expired version.
- Fix rounds use failing-first tests, up to 4 rounds. A round that finds a new class of issue (not a variant) stops for a design look before more patches.
- The release candidate needs **VERDICT: CLEAN** on the final diff, plus green eslint, tsc, vitest, the e2e suite and the emulator pass.
- The #702 "Known issues" list is closed item by item in the PR body, each with the test that covers it.

## 10. Out of scope

- Server, RLS or migration changes (none needed).
- Recordings (`savedAudio`): a separate store, not touched.
- UI beyond the Settings alert reading `pendingCleanup`.
