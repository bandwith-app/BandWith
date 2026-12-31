package com.bandwith.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // App-local plugins (not npm packages) are registered before the bridge starts.
        registerPlugin(StageBlePlugin.class);
        registerPlugin(IrealForumPlugin.class);
        registerPlugin(KeepAwakePlugin.class);
        registerPlugin(LiveLockPlugin.class);
        registerPlugin(PrivacyPlugin.class);
        registerPlugin(NotificationSettingsPlugin.class);
        // The tester APK only: Google Play updates the Play build itself.
        if (BuildConfig.SELF_UPDATE) registerPlugin(ApkUpdatePlugin.class);
        registerPlugin(FileOpenerPlugin.class);
        registerPlugin(AudioOutputPlugin.class);
        registerPlugin(ConnectionPlugin.class);
        registerPlugin(BackdropPlugin.class);
        registerPlugin(PushIdentityPlugin.class);
        registerPlugin(SessionStorePlugin.class);
        registerPlugin(ClipboardTextPlugin.class);
        registerPlugin(MailPlugin.class);
        registerPlugin(QuietLivePlugin.class);
        registerPlugin(StoreReviewPlugin.class);
        super.onCreate(savedInstanceState);
        PrivacyPlugin.apply(this);
        new LaunchScreen(this).handOver();
    }

    @Override
    public void onPause() {
        PrivacyPlugin.paused(this, true);
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        PrivacyPlugin.paused(this, false);
    }
}
