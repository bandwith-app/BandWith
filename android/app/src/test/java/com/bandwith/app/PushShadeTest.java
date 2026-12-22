package com.bandwith.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class PushShadeTest {
    @Test
    public void whatWasReadElsewhereGoes() {
        assertTrue(PushShade.goes("n2", null, "n1,n2", ""));
        assertTrue(PushShade.goes("n9", "c1", "", "c1"));
    }

    @Test
    public void theRestStays() {
        assertFalse(PushShade.goes("n3", "c2", "n1,n2", "c1"));
        assertFalse(PushShade.goes("n", null, "n1,n2", null));
        // Drawn by an older version: it says nothing about itself.
        assertFalse(PushShade.goes(null, null, "", ""));
        assertFalse(PushShade.goes("", "", "", ""));
    }

    @Test
    public void nothingUnreadEmptiesTheShade() {
        assertTrue(PushShade.all("0"));
        assertFalse(PushShade.all("2"));
        assertFalse(PushShade.all(null));
    }
}
