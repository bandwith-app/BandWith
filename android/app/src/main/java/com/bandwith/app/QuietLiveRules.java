package com.bandwith.app;

/**
 * Quiet Live, what is decided without Android (QuietLiveRulesTest).
 *
 * Do Not Disturb is on only while someone is in Live. It goes off when Live closes; and since a
 * phone must never be left silent, it also has an end of its own: a check comes every few minutes,
 * and only a Live that is still being used holds it on.
 */
final class QuietLiveRules {
    /** A check while Live is on the screen or plays: a crash leaves the phone quiet this long at most (Android may add a few minutes). */
    static final long CHECK_MS = 10 * 60 * 1000L;
    /** Live behind another app or a locked screen, with nothing playing: over after this long. */
    static final long AWAY_MS = 30 * 60 * 1000L;

    enum Next { KEEP, OFF }

    private QuietLiveRules() {}

    /**
     * At a check. `live`: this process has Live open. `seen`: the app is in front. `sound`: something plays.
     * `awaySince`: when it left the front (0: it is there), `now`: the same clock.
     */
    static Next atCheck(boolean live, boolean seen, boolean sound, long awaySince, long now) {
        if (!live) return Next.OFF; // closed, killed, crashed, restarted
        if (seen || sound) return Next.KEEP;
        return awaySince > 0 && now - awaySince < AWAY_MS ? Next.KEEP : Next.OFF;
    }

    /** Android 9 and older have one Do Not Disturb for everybody: given back only while it is still as we set it. */
    static boolean giveBack(int current, int ours, int before) {
        return current == ours && before != ours;
    }
}
