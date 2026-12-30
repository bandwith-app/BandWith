package com.bandwith.app;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;

/**
 * Google Play's own review card, the Android twin of ios/App/App/StoreReviewPlugin.swift (same JS
 * contract, src/lib/storeReview.ts). Play decides whether it shows and tells nobody. Only the Play
 * build, installed by Play: the tester APK, or a copy installed by hand, asks nothing.
 */
@CapacitorPlugin(name = "BwStoreReview")
public class StoreReviewPlugin extends Plugin {

    private static final String PLAY_STORE = "com.android.vending";

    @PluginMethod
    public void ask(PluginCall call) {
        if (BuildConfig.SELF_UPDATE || !installedByPlay()) {
            answer(call, false);
            return;
        }
        try {
            ReviewManager manager = ReviewManagerFactory.create(getContext());
            manager.requestReviewFlow().addOnCompleteListener(request -> {
                Activity activity = getActivity();
                if (!request.isSuccessful() || activity == null || activity.isFinishing()) {
                    answer(call, false);
                    return;
                }
                try {
                    // Completes the same way whether the card showed or not.
                    manager.launchReviewFlow(activity, request.getResult()).addOnCompleteListener(done -> answer(call, done.isSuccessful()));
                } catch (RuntimeException e) {
                    answer(call, false);
                }
            });
        } catch (RuntimeException e) {
            answer(call, false);
        }
    }

    @SuppressWarnings("deprecation") // getInstallerPackageName: the only way before Android 11.
    private boolean installedByPlay() {
        try {
            PackageManager pm = getContext().getPackageManager();
            String name = getContext().getPackageName();
            String installer = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? pm.getInstallSourceInfo(name).getInstallingPackageName()
                : pm.getInstallerPackageName(name);
            return PLAY_STORE.equals(installer);
        } catch (PackageManager.NameNotFoundException | RuntimeException e) {
            return false;
        }
    }

    private static void answer(PluginCall call, boolean asked) {
        JSObject out = new JSObject();
        out.put("asked", asked);
        call.resolve(out);
    }
}
