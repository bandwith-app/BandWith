package com.bandwith.app;

import android.app.AlarmManager;
import android.app.AutomaticZenRule;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.Condition;
import android.service.notification.ZenPolicy;

import androidx.annotation.RequiresApi;

import java.util.Map;

/**
 * Quiet Live on Android: Do Not Disturb while Live is open, once the person gave the access
 * (Settings › Do Not Disturb access; no store declaration).
 *
 * Android 10 and newer: an automatic rule of BandWith's own, "BandWith Live", with its own policy:
 * no calls (not even starred people or someone who calls twice), no messages, nothing over the
 * screen. Media goes on, that is the show; alarms too, because no app can promise to turn them back
 * on after a flat battery or a crash. The person's own Do Not Disturb is never touched.
 *
 * Android 7 to 9 have no such rule, only one Do Not Disturb for everybody. If the person's own is on
 * (a night schedule, "for one hour"), it is never touched, and the page says that it decides who gets
 * through. Otherwise "alarms only" is set, and turned off after Live only while it is still that.
 * What can't be known there: a schedule of the person that begins during Live. The filter stays ours,
 * and no app may read the schedules; turning ours off puts that schedule off too, until its next time.
 * To try on a real Android 9 or older: a schedule that begins with Live open, then Live closed.
 *
 * It is always given back: Live closes, the page starts again, the app is swiped away
 * (QuietLiveService), it crashed, was killed or was force-stopped (QuietLiveGuard: the system starts it
 * again by itself; a check every few minutes too), the phone restarted or the app was updated
 * (QuietLiveReceiver). Kept in device-protected storage: also before the first unlock.
 */
final class QuietLive {
    private static final String RULE_NAME = "BandWith Live";
    private static final Uri CONDITION = Uri.parse("condition://com.bandwith.app/live");
    /** Raised when the policy below changes: an older rule is brought up to date. */
    private static final int POLICY = 1;

    /** This process: Live is open, the app is in front, something plays. Nothing of it survives a kill, on purpose. */
    static volatile boolean live = false;
    static volatile boolean seen = false;
    static volatile boolean sound = false;
    static volatile long awaySince = 0;

    private QuietLive() {}

    private static SharedPreferences prefs(Context context) {
        return context.createDeviceProtectedStorageContext().getSharedPreferences("bw_quiet_live", Context.MODE_PRIVATE);
    }

    private static NotificationManager manager(Context context) {
        return (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    static boolean supported(Context context) {
        android.app.ActivityManager am = (android.app.ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        // Android 7 to 9 on small phones (Go) have no page for this access.
        return manager(context) != null && (Build.VERSION.SDK_INT >= 29 || am == null || !am.isLowRamDevice());
    }

    static boolean granted(Context context) {
        NotificationManager m = manager(context);
        return m != null && m.isNotificationPolicyAccessGranted();
    }

    /** The person turned the rule off in the settings: it stays off. */
    static boolean ruleOff(Context context) {
        if (Build.VERSION.SDK_INT < 29 || !granted(context)) return false;
        try {
            String id = findRule(manager(context));
            AutomaticZenRule rule = id == null ? null : manager(context).getAutomaticZenRule(id);
            return rule != null && !rule.isEnabled();
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Asked of the system: Do Not Disturb is on, ours or the person's own. */
    static boolean active(Context context) {
        NotificationManager m = manager(context);
        if (m == null) return false;
        int filter = m.getCurrentInterruptionFilter();
        return filter != NotificationManager.INTERRUPTION_FILTER_ALL && filter != NotificationManager.INTERRUPTION_FILTER_UNKNOWN;
    }

    /** Android 7 to 9: the person's own Do Not Disturb is on instead of Live's. Newer: both count, the stricter one wins. */
    static boolean personsOwn(Context context) {
        if (Build.VERSION.SDK_INT >= 29 || !granted(context)) return false;
        return QuietLiveRules.personsOwn(manager(context).getCurrentInterruptionFilter(), ours(context));
    }

    /** Android 7 to 9: the Do Not Disturb that is on was turned on by Live. */
    private static boolean ours(Context context) {
        return prefs(context).getBoolean("ours", false);
    }

    /** Android 7 to 9: the person changed Live's during Live. Theirs until Live closes. */
    private static boolean theirs(Context context) {
        if (QuietLiveRules.takenBack(manager(context).getCurrentInterruptionFilter(), ours(context))) prefs(context).edit().remove("ours").putBoolean("theirs", true).commit();
        return prefs(context).getBoolean("theirs", false);
    }

    /** The access or Do Not Disturb changed. */
    static synchronized void changed(Context context, String when) {
        if (!granted(context)) return;
        // Given back at last: the access was away when Live closed.
        if (!live) off(context);
        if (Build.VERSION.SDK_INT >= 29) return;
        // Android 7 to 9: the person's own ended during Live, now it is Live's turn.
        if (!theirs(context) && QuietLiveRules.inUse(live, seen, awaySince, SystemClock.elapsedRealtime())) on(context, when);
    }

    /** Do Not Disturb on. `when`: the rule's words in the settings ("While Live is open"). */
    static synchronized void on(Context context, String when) {
        if (!granted(context)) return;
        // Noted and checked before it is on: whatever happens next, it ends.
        prefs(context).edit().putBoolean("on", true).remove("refused").commit();
        check(context, QuietLiveRules.CHECK_MS);
        guard(context, true);
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                String id = rule(context, when);
                if (id != null) manager(context).setAutomaticZenRuleState(id, new Condition(CONDITION, when, Condition.STATE_TRUE));
            } else {
                NotificationManager m = manager(context);
                if (QuietLiveRules.turnOn(m.getCurrentInterruptionFilter(), theirs(context) || ours(context))) {
                    prefs(context).edit().putBoolean("ours", true).commit();
                    m.setInterruptionFilter(QuietLiveRules.ALARMS_ONLY);
                }
            }
        } catch (RuntimeException e) {
            // Taken away meanwhile: the state says it is not on.
        }
    }

    /** Given back. Safe to call at any time, also when it was never on. */
    static synchronized void off(Context context) {
        if (!prefs(context).getBoolean("on", false)) return;
        try {
            NotificationManager m = manager(context);
            if (!granted(context)) {
                QuietLiveRules.Left left = QuietLiveRules.withoutAccess(Build.VERSION.SDK_INT, m.getCurrentInterruptionFilter(), ours(context));
                if (left == QuietLiveRules.Left.CHECK) check(context, QuietLiveRules.AWAY_MS);
                else noCheck(context);
                if (left != QuietLiveRules.Left.NOTHING) return;
            } else if (Build.VERSION.SDK_INT >= 29) {
                String id = findRule(m);
                if (id != null) m.setAutomaticZenRuleState(id, new Condition(CONDITION, "", Condition.STATE_FALSE));
            } else if (QuietLiveRules.giveBack(m.getCurrentInterruptionFilter(), ours(context))) {
                m.setInterruptionFilter(QuietLiveRules.ALL);
            }
        } catch (RuntimeException e) {
            // Not given back: it stays noted, and the next check tries again.
            int refused = prefs(context).getInt("refused", 0) + 1;
            prefs(context).edit().putInt("refused", refused).commit();
            if (QuietLiveRules.askAgain(refused)) check(context, QuietLiveRules.CHECK_MS);
            else noCheck(context);
            return;
        }
        prefs(context).edit().remove("on").remove("ours").remove("theirs").remove("refused").commit();
        noCheck(context);
        guard(context, false);
    }

    /** The system holds QuietLiveGuard, and starts it again after a force stop: only while there is something to give back. */
    private static void guard(Context context, boolean on) {
        try {
            context.getPackageManager().setComponentEnabledSetting(
                new ComponentName(context, QuietLiveGuard.class),
                on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DEFAULT,
                PackageManager.DONT_KILL_APP
            );
        } catch (RuntimeException ignored) {
            // Without it the checks still end it, unless the app is stopped by force.
        }
    }

    private static void noCheck(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms != null) alarms.cancel(checkIntent(context));
    }

    /** The next check, instead of the one planned. Inexact: it needs no permission, and comes also while the phone sleeps. */
    static void check(Context context, long inMs) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms != null) alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + inMs, checkIntent(context));
    }

    static void atCheck(Context context) {
        if (!prefs(context).getBoolean("on", false)) return;
        if (QuietLiveRules.atCheck(live, seen, sound, awaySince, SystemClock.elapsedRealtime()) == QuietLiveRules.Next.KEEP) check(context, QuietLiveRules.CHECK_MS);
        else off(context);
    }

    private static PendingIntent checkIntent(Context context) {
        Intent intent = new Intent(context, QuietLiveReceiver.class).setAction(QuietLiveReceiver.CHECK);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @RequiresApi(29)
    static String findRule(NotificationManager m) {
        // Only this app's own rules come back.
        for (Map.Entry<String, AutomaticZenRule> e : m.getAutomaticZenRules().entrySet()) {
            if (CONDITION.equals(e.getValue().getConditionId())) return e.getKey();
        }
        return null;
    }

    @RequiresApi(29)
    private static String rule(Context context, String when) {
        NotificationManager m = manager(context);
        String id = findRule(m);
        if (id != null) {
            AutomaticZenRule there = m.getAutomaticZenRule(id);
            if (there == null || !there.isEnabled()) return null;
            if (prefs(context).getInt("policy", 0) == POLICY) return id;
            // (Before it is turned on: until Android 14 an update turns a rule off.)
            m.updateAutomaticZenRule(id, make(context, when));
        } else {
            id = m.addAutomaticZenRule(make(context, when));
        }
        prefs(context).edit().putInt("policy", POLICY).apply();
        return id;
    }

    @RequiresApi(29)
    private static AutomaticZenRule make(Context context, String when) {
        ZenPolicy.Builder policy = new ZenPolicy.Builder()
            .allowCalls(ZenPolicy.PEOPLE_TYPE_NONE)
            .allowRepeatCallers(false)
            .allowMessages(ZenPolicy.PEOPLE_TYPE_NONE)
            .allowReminders(false)
            .allowEvents(false)
            .allowSystem(false)
            .allowAlarms(true)
            .allowMedia(true)
            // Nothing over the song: no banner, no call page, no light. They wait in the shade.
            .showPeeking(false)
            .showFullScreenIntent(false)
            .showLights(false)
            .showInAmbientDisplay(false)
            .showStatusBarIcons(true)
            .showBadges(true)
            .showInNotificationList(true);
        if (Build.VERSION.SDK_INT >= 30) policy.allowConversations(ZenPolicy.CONVERSATION_SENDERS_NONE);
        if (Build.VERSION.SDK_INT >= 35) policy.allowPriorityChannels(false);
        ComponentName page = new ComponentName(context, MainActivity.class);
        if (Build.VERSION.SDK_INT >= 35) {
            return new AutomaticZenRule.Builder(RULE_NAME, CONDITION)
                .setConfigurationActivity(page)
                .setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
                .setZenPolicy(policy.build())
                .setType(AutomaticZenRule.TYPE_OTHER)
                .setTriggerDescription(when)
                .setManualInvocationAllowed(false)
                .build();
        }
        return new AutomaticZenRule(RULE_NAME, null, page, CONDITION, policy.build(), NotificationManager.INTERRUPTION_FILTER_PRIORITY, true);
    }
}
