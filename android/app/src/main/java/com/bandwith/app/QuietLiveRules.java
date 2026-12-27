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
        return sound || inUse(live, seen, awaySince, now) ? Next.KEEP : Next.OFF;
    }

    /** Someone is in Live: on the screen, or left a short while ago. One left open behind a locked screen is over. */
    static boolean inUse(boolean live, boolean seen, long awaySince, long now) {
        return live && (seen || (awaySince > 0 && now - awaySince < AWAY_MS));
    }

    /** BandWith's own notifications come without a sound: while someone is in Live, or something plays. */
    static boolean quiet(boolean live, boolean seen, boolean sound, long awaySince, long now) {
        return sound || inUse(live, seen, awaySince, now);
    }

    /* Android 7 to 9 have one Do Not Disturb for everybody (`filter`: NotificationManager's numbers). `ours`: Live turned it on. */
    static final int ALL = 1;
    static final int ALARMS_ONLY = 4;

    /** Turned on by Live only where none was: the person's own (a night schedule, "for one hour") is never touched. */
    static boolean turnOn(int filter, boolean decided) {
        return filter == ALL && !decided; // decided: on already, or the person changed it during this Live
    }

    /** The person changed it during Live: from then on, until Live closes, it is theirs, also if they set the same one. */
    static boolean takenBack(int filter, boolean ours) {
        return ours && filter != ALARMS_ONLY && filter != 0;
    }

    /** Given back only while it is still the one Live turned on. */
    static boolean giveBack(int filter, boolean ours) {
        return ours && filter == ALARMS_ONLY;
    }

    /** Live is closed and the access was taken away: nothing can be turned off until it is given again. */
    enum Left { NOTHING, NOTED, CHECK }

    /**
     * Android 10 and newer: the settings took our rule away with the access, so what is on is the person's. Only noted,
     * for the app's next start; a check would wake the phone for good. Older: ours stays on without the access.
     */
    static Left withoutAccess(int sdk, int filter, boolean ours) {
        if (sdk < 29) return giveBack(filter, ours) ? Left.CHECK : Left.NOTHING;
        return filter == ALL ? Left.NOTHING : Left.NOTED;
    }

    /** The system refused to turn it off: asked again for about an hour, then at the app's next start or the phone's. */
    static boolean askAgain(int refused) {
        return refused <= 6;
    }

    /** The person's own is on: it lets through whom they chose, and Live can't add to it. (0: the system doesn't know.) */
    static boolean personsOwn(int filter, boolean ours) {
        return filter != ALL && filter != 0 && !giveBack(filter, ours);
    }
}
