package com.bandwith.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class PushShadeTest {
    private static final long BEFORE = 1000;
    private static final long AFTER = 3000;

    private static PushShade push(String number) {
        return new PushShade("n1,n2", "m1", "c1", number, "2000");
    }

    @Test
    public void whatIsNamedGoes() {
        assertTrue(push("3").goes("n2", null, null, BEFORE));
        assertTrue(push("3").goes(null, "m1", "c9", BEFORE));
        assertTrue(push("3").goes(null, "m9", "c1", BEFORE));
    }

    @Test
    public void theRestStays() {
        assertFalse(push("3").goes("n3", "m3", "c3", BEFORE));
        assertFalse(push("3").goes("n", null, null, BEFORE));
        assertFalse(push("3").goes(null, null, null, BEFORE));
        assertFalse(new PushShade("", "", "", "1", "2000").goes("", "", "", BEFORE));
    }

    @Test
    public void nothingUnreadEmptiesTheShade() {
        assertTrue(push("0").goes("n3", null, null, BEFORE));
        assertTrue(push("0").goes(null, null, null, BEFORE));
    }

    @Test
    public void whatArrivedAfterItWasCountedStays() {
        assertFalse(push("0").goes("n3", null, null, AFTER));
        assertFalse(push("3").goes(null, "m9", "c1", AFTER));
        // Named: that very one was withdrawn.
        assertTrue(push("3").goes("n1", null, null, AFTER));
    }

    @Test
    public void withoutATimeOnlyWhatIsNamedGoes() {
        assertFalse(new PushShade("n1", "", "", "0", null).goes("n3", null, null, BEFORE));
        assertFalse(new PushShade("n1", "", "", "0", "soon").goes("n3", null, null, BEFORE));
        assertTrue(new PushShade("n1", null, null, "0", null).goes("n1", null, null, BEFORE));
    }
}
