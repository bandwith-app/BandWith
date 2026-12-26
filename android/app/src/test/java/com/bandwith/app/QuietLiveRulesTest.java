package com.bandwith.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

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
    public void onOldAndroidsOnlyOursIsGivenBack() {
        assertTrue(QuietLiveRules.giveBack(4, 4, 1));
        // The person changed it during Live: theirs.
        assertFalse(QuietLiveRules.giveBack(2, 4, 1));
        assertFalse(QuietLiveRules.giveBack(1, 4, 1));
    }
}
