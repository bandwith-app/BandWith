package com.bandwith.app;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * What the device is connected with, for "Wi-Fi only" (Settings → Offline & live). The Android twin
 * of ios/App/App/ConnectionPlugin.swift (same JS contract, src/lib/connection.ts). The web view here
 * says Wi-Fi or mobile data, but not that a Wi-Fi is metered: another phone's hotspot, or one the
 * person marked so. ACCESS_NETWORK_STATE is already in the app (Capacitor), and asks nothing.
 */
@CapacitorPlugin(name = "BwConnection")
public class ConnectionPlugin extends Plugin {

    private ConnectivityManager.NetworkCallback callback;

    @Override
    public void load() {
        ConnectivityManager cm = manager();
        if (cm == null) return;
        ConnectivityManager.NetworkCallback cb = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                notifyListeners("change", state(caps));
            }

            @Override
            public void onLost(Network network) {
                notifyListeners("change", state(null));
            }
        };
        try {
            cm.registerDefaultNetworkCallback(cb);
            callback = cb;
        } catch (RuntimeException e) {
            // The system refuses past its limit of callbacks: `current` still answers.
        }
    }

    @Override
    protected void handleOnDestroy() {
        ConnectivityManager cm = manager();
        if (cm != null && callback != null) cm.unregisterNetworkCallback(callback);
        callback = null;
    }

    @PluginMethod
    public void current(PluginCall call) {
        ConnectivityManager cm = manager();
        if (cm == null) {
            call.reject("no connectivity service");
            return;
        }
        call.resolve(state(cm.getNetworkCapabilities(cm.getActiveNetwork())));
    }

    /** What the device can still store (src/lib/deviceRoom.ts): a download that didn't land doesn't say why. */
    @PluginMethod
    public void room(PluginCall call) {
        JSObject out = new JSObject();
        out.put("bytes", getContext().getFilesDir().getUsableSpace());
        call.resolve(out);
    }

    private ConnectivityManager manager() {
        Context ctx = getContext();
        return ctx == null ? null : (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
    }

    private static JSObject state(NetworkCapabilities caps) {
        JSObject out = new JSObject();
        out.put("type", type(caps));
        out.put("metered", caps != null && !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED));
        return out;
    }

    private static String type(NetworkCapabilities caps) {
        if (caps == null) return "none";
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "cellular";
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "wifi";
        return "unknown";
    }
}
