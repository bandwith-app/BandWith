package com.bandwith.app;

import android.app.Activity;
import android.os.Build;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The lock in Live (src/lib/liveLock.ts): while BandWith is locked, Live may stand over the phone's own lock screen,
 * so the music stays readable after the phone locks. The web side asks for it only while its own lock is on and
 * Live is open, and takes it back before the unlock and when Live closes. It never wakes the screen and never
 * dismisses the phone's lock.
 */
@CapacitorPlugin(name = "BwLiveLock")
public class LiveLockPlugin extends Plugin {

    /**
     * The switch. Off until tried on real phones: with false, nothing of BandWith ever shows over the phone's lock
     * screen and the rest of the lock in Live works as before.
     */
    static final boolean SHOW_LIVE_OVER_LOCK_SCREEN = false;

    @PluginMethod
    public void setShowWhenLocked(PluginCall call) {
        boolean on = SHOW_LIVE_OVER_LOCK_SCREEN && Boolean.TRUE.equals(call.getBoolean("on", false));
        Activity activity = getActivity();
        // Before Android 8.1 there is no per-activity call: the phone's lock screen stays in front.
        if (activity == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            activity.setShowWhenLocked(on);
            call.resolve();
        });
    }
}
