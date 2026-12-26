package com.bandwith.app;

import android.app.Service;
import android.content.Intent;
import android.os.IBinder;

/** Runs while Live is open, only to hear that the app was swiped away: Do Not Disturb is given back then. */
public class QuietLiveService extends Service {
    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        QuietLive.live = false;
        QuietLive.off(this);
        stopSelf();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
