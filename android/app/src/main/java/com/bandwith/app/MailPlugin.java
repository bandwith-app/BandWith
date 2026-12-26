package com.bandwith.app;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * "Open mail" on the sign-up code page (src/lib/openMail.ts): the mail apps on this phone, and the
 * one chosen opened on its inbox, as from its icon. Never a new message.
 *
 * Only apps that call themselves a mail app (CATEGORY_APP_EMAIL) can be seen, through the
 * manifest's <queries>: no permission. With more than one the page asks which, in its own sheet.
 */
@CapacitorPlugin(name = "BwMail")
public class MailPlugin extends Plugin {

    /** Package name → the app's name, each app once. */
    private Map<String, String> mailApps() {
        PackageManager packages = getContext().getPackageManager();
        Intent mail = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_EMAIL);
        Map<String, String> apps = new LinkedHashMap<>();
        for (ResolveInfo found : packages.queryIntentActivities(mail, 0)) {
            String id = found.activityInfo.packageName;
            if (apps.containsKey(id) || packages.getLaunchIntentForPackage(id) == null) continue;
            apps.put(id, found.activityInfo.applicationInfo.loadLabel(packages).toString());
        }
        return apps;
    }

    @PluginMethod
    public void apps(PluginCall call) {
        try {
            JSArray list = new JSArray();
            for (Map.Entry<String, String> app : mailApps().entrySet()) {
                JSObject one = new JSObject();
                one.put("id", app.getKey());
                one.put("name", app.getValue());
                list.put(one);
            }
            JSObject result = new JSObject();
            result.put("apps", list);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not look for mail apps", e);
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        String id = call.getString("id", "");
        JSObject result = new JSObject();
        try {
            // Only one of the mail apps: the page can't open anything else with this.
            Intent launch = mailApps().containsKey(id) ? getContext().getPackageManager().getLaunchIntentForPackage(id) : null;
            if (launch != null) getContext().startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            result.put("opened", launch != null);
        } catch (Exception e) {
            result.put("opened", false);
        }
        call.resolve(result);
    }
}
