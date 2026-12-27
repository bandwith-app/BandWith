package com.bandwith.app;

import android.net.Uri;
import android.service.notification.ConditionProviderService;

/**
 * Quiet Live's end when the app can't do it: stopped by force, as the settings do and some brands do on a
 * swipe. The checks planned and the restart signal are gone then, and Android keeps a rule on for good.
 * The system itself holds this service while Live is open (QuietLive.guard) and starts it again a few
 * seconds after such a stop: a new process, where no Live is open, so Do Not Disturb is given back.
 * It provides no condition; only being held by the system matters.
 */
public class QuietLiveGuard extends ConditionProviderService {
    @Override
    public void onConnected() {
        if (!QuietLive.live) QuietLive.off(this);
    }

    @Override
    public void onSubscribe(Uri conditionId) {}

    @Override
    public void onUnsubscribe(Uri conditionId) {}
}
