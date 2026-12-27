package com.bandwith.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import com.bandwith.app.QuietLiveRules.Left;
import com.bandwith.app.QuietLiveRules.Next;

import org.junit.Test;

/** Do Not Disturb is always given back: only a Live that is still being used keeps it on. */
public class QuietLiveRulesTest {
    private static final long NOW = 100_000_000L;

    @Test
    public void killedCrashedOrRestartedItEnds() {
        // A new process knows of no Live.
        assertEquals(Next.OFF, QuietLiveRules.atCheck(false, false, false, 0, NOW));
        assertEquals(Next.OFF, QuietLiveRules.atCheck(false, true, true, 0, NOW));
    }

    @Test
    public void inFrontOrPlayingItStays() {
        assertEquals(Next.KEEP, QuietLiveRules.atCheck(true, true, false, 0, NOW));
        // The screen locked over the stage manager's track.
        assertEquals(Next.KEEP, QuietLiveRules.atCheck(true, false, true, NOW - 3 * QuietLiveRules.AWAY_MS, NOW));
    }

    @Test
    public void leftBehindItEnds() {
        assertEquals(Next.KEEP, QuietLiveRules.atCheck(true, false, false, NOW - QuietLiveRules.AWAY_MS + 1, NOW));
        assertEquals(Next.OFF, QuietLiveRules.atCheck(true, false, false, NOW - QuietLiveRules.AWAY_MS, NOW));
        assertEquals(Next.OFF, QuietLiveRules.atCheck(true, false, false, 0, NOW));
    }

    @Test
    public void ourNoticesSoundAgainWhenLiveWasLeftBehind() {
        long away = QuietLiveRules.AWAY_MS;
        assertTrue(QuietLiveRules.quiet(true, true, false, 0, NOW));
        assertTrue(QuietLiveRules.quiet(true, false, false, NOW - away + 1, NOW));
        // Live left open, the phone locked: Do Not Disturb is given back, and so are they.
        assertFalse(QuietLiveRules.quiet(true, false, false, NOW - away, NOW));
        assertTrue(QuietLiveRules.quiet(true, false, true, NOW - away, NOW));
        assertTrue(QuietLiveRules.quiet(false, false, true, 0, NOW));
        assertFalse(QuietLiveRules.quiet(false, true, false, 0, NOW));
    }

    /** Android 7 to 9: one Do Not Disturb for everybody, as QuietLive.on and off use it. */
    private static final class OldPhone {
        int filter;
        boolean ours;
        boolean theirs;

        OldPhone(int filter) {
            this.filter = filter;
        }

        void liveOpens() {
            if (QuietLiveRules.turnOn(filter, ours || theirs)) {
                ours = true;
                filter = QuietLiveRules.ALARMS_ONLY;
            }
        }

        void liveCloses() {
            if (QuietLiveRules.giveBack(filter, ours)) filter = QuietLiveRules.ALL;
            ours = false;
            theirs = false;
        }

        /** The person sets it themselves during Live; the app hears it (QuietLive.changed). */
        void personSets(int to) {
            filter = to;
            if (QuietLiveRules.takenBack(filter, ours)) {
                ours = false;
                theirs = true;
            }
            liveOpens();
        }

        boolean personsOwn() {
            return QuietLiveRules.personsOwn(filter, ours);
        }
    }

    @Test
    public void onOldAndroidsOursGoesOnAndOff() {
        OldPhone phone = new OldPhone(1);
        phone.liveOpens();
        assertEquals(4, phone.filter);
        assertFalse(phone.personsOwn());
        phone.liveOpens(); // back in front
        assertEquals(4, phone.filter);
        phone.liveCloses();
        assertEquals(1, phone.filter);
    }

    @Test
    public void onOldAndroidsThePersonsOwnIsNeverTouched() {
        // Priority (a schedule, "for one hour"), total silence, alarms only.
        for (int own : new int[] { 2, 3, 4 }) {
            OldPhone phone = new OldPhone(own);
            phone.liveOpens();
            assertEquals(own, phone.filter);
            assertTrue(phone.personsOwn());
            phone.liveCloses();
            assertEquals(own, phone.filter);
        }
    }

    @Test
    public void onOldAndroidsWhatThePersonChangesDuringLiveStays() {
        OldPhone phone = new OldPhone(1);
        phone.liveOpens();
        phone.personSets(2);
        assertTrue(phone.personsOwn());
        phone.liveCloses();
        assertEquals(2, phone.filter);
        // Turned off by hand: not on again when Live comes back in front.
        phone = new OldPhone(1);
        phone.liveOpens();
        phone.personSets(1);
        phone.liveOpens();
        assertEquals(1, phone.filter);
        // Off, then the very mode Live uses, set by themselves: theirs.
        phone.personSets(4);
        assertTrue(phone.personsOwn());
        phone.liveCloses();
        assertEquals(4, phone.filter);
        // Their own ends during Live: Live's turn.
        phone = new OldPhone(2);
        phone.liveOpens();
        phone.personSets(1);
        assertEquals(4, phone.filter);
        phone.liveCloses();
        assertEquals(1, phone.filter);
    }

    @Test
    public void accessTakenAwayNoCheckGoesOnForThePersonsOwn() {
        // Android 10 and newer: the rule went with the access, whatever is on is theirs.
        for (int own : new int[] { 2, 3, 4 }) assertEquals(Left.NOTED, QuietLiveRules.withoutAccess(36, own, false));
        assertEquals(Left.NOTHING, QuietLiveRules.withoutAccess(29, 1, false));
        // Older: only while the one Live turned on is still there.
        assertEquals(Left.CHECK, QuietLiveRules.withoutAccess(28, 4, true));
        assertEquals(Left.NOTHING, QuietLiveRules.withoutAccess(28, 2, true));
        assertEquals(Left.NOTHING, QuietLiveRules.withoutAccess(28, 1, true));
        for (int own : new int[] { 2, 3, 4 }) assertEquals(Left.NOTHING, QuietLiveRules.withoutAccess(24, own, false));
    }

    @Test
    public void aSystemThatKeepsRefusingIsNotAskedForGood() {
        assertTrue(QuietLiveRules.askAgain(1));
        assertTrue(QuietLiveRules.askAgain(6));
        assertFalse(QuietLiveRules.askAgain(7));
    }
}
