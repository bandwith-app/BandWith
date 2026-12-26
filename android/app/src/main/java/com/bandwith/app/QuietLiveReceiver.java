package com.bandwith.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Quiet Live's end when nobody closes Live: the check every few minutes, a phone that restarted, an updated app. */
public class QuietLiveReceiver extends BroadcastReceiver {
    static final String CHECK = "com.bandwith.app.QUIET_LIVE_CHECK";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (action == null) return;
        switch (action) {
            case CHECK:
            // (Live can be open again before this one comes: the check looks at what is, it doesn't just turn it off.)
            case Intent.ACTION_LOCKED_BOOT_COMPLETED:
            case Intent.ACTION_BOOT_COMPLETED:
            case Intent.ACTION_MY_PACKAGE_REPLACED:
                QuietLive.atCheck(context);
                break;
            default:
                break;
        }
    }
}
