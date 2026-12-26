package com.bandwith.app;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Quiet Live (QuietLive.java), for the page (src/lib/quietLive.ts): `start` when Live opens,
 * `stop` when it closes, `sound` when something plays anywhere, `state`, and a `change` event when
 * the access or Do Not Disturb changes. The page is told only what the system says.
 */
@CapacitorPlugin(name = "BwQuietLive")
public class QuietLivePlugin extends Plugin {
    /** The system applies a rule a moment after it is asked. */
    private static final long SETTLED_MS = 400;

    private final Handler main = new Handler(Looper.getMainLooper());
    private String when = "";
    private BroadcastReceiver changes;

    @Override
    public void load() {
        // A page that starts has no Live open yet: what an earlier one left on is given back.
        QuietLive.live = false;
        QuietLive.sound = false;
        QuietLive.seen = true;
        QuietLive.awaySince = 0;
        QuietLive.off(getContext());
        changes = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                QuietLive.changed(context, when);
                notifyListeners("change", now());
            }
        };
        IntentFilter filter = new IntentFilter(NotificationManager.ACTION_NOTIFICATION_POLICY_ACCESS_GRANTED_CHANGED);
        filter.addAction(NotificationManager.ACTION_INTERRUPTION_FILTER_CHANGED);
        ContextCompat.registerReceiver(getContext(), changes, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void handleOnResume() {
        QuietLive.seen = true;
        QuietLive.awaySince = 0;
        // Back after so long that it had ended: on again.
        if (QuietLive.live) QuietLive.on(getContext(), when);
    }

    @Override
    protected void handleOnPause() {
        QuietLive.seen = false;
        QuietLive.awaySince = SystemClock.elapsedRealtime();
    }

    @Override
    protected void handleOnDestroy() {
        QuietLive.live = false;
        QuietLive.sound = false;
        QuietLive.off(getContext());
        if (changes != null) {
            try {
                getContext().unregisterReceiver(changes);
            } catch (IllegalArgumentException ignored) {
                // Not registered any more.
            }
            changes = null;
        }
    }

    @PluginMethod
    public void state(PluginCall call) {
        call.resolve(now());
    }

    @PluginMethod
    public void start(PluginCall call) {
        when = call.getString("when", "");
        QuietLive.live = true;
        try {
            getContext().startService(new Intent(getContext(), QuietLiveService.class));
        } catch (RuntimeException ignored) {
            // Asked from behind: the check every few minutes is enough.
        }
        QuietLive.on(getContext(), when);
        main.postDelayed(() -> call.resolve(now()), SETTLED_MS);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        QuietLive.live = false;
        QuietLive.off(getContext());
        getContext().stopService(new Intent(getContext(), QuietLiveService.class));
        call.resolve(now());
    }

    @PluginMethod
    public void sound(PluginCall call) {
        QuietLive.sound = Boolean.TRUE.equals(call.getBoolean("on", false));
        call.resolve();
    }

    /** Not allowed yet: the page of that access, on BandWith where the phone has it. Allowed: the rules, where BandWith's is. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("No activity");
            return;
        }
        // Android 7 to 9: BandWith has no rule there, the page is Do Not Disturb's own.
        String[] pages = Build.VERSION.SDK_INT >= 29
            ? new String[] { "android.settings.ZEN_MODE_AUTOMATION_SETTINGS", "android.settings.ZEN_MODE_SETTINGS" }
            : new String[] { "android.settings.ZEN_MODE_SETTINGS", "android.settings.ZEN_MODE_AUTOMATION_SETTINGS" };
        boolean opened = QuietLive.granted(getContext())
            ? open(activity, new Intent(pages[0])) || open(activity, new Intent(pages[1]))
            : open(activity, new Intent("android.settings.NOTIFICATION_POLICY_ACCESS_DETAIL_SETTINGS").setData(Uri.fromParts("package", activity.getPackageName(), null)))
                || open(activity, new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS));
        if (opened || open(activity, new Intent(Settings.ACTION_SETTINGS))) call.resolve();
        else call.reject("Could not open settings");
    }

    private static boolean open(Activity activity, Intent intent) {
        try {
            activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private JSObject now() {
        Context context = getContext();
        JSObject out = new JSObject();
        out.put("supported", QuietLive.supported(context));
        out.put("granted", QuietLive.granted(context));
        out.put("ruleOff", QuietLive.ruleOff(context));
        out.put("active", QuietLive.active(context));
        out.put("own", QuietLive.personsOwn(context));
        return out;
    }
}
