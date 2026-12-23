package com.bandwith.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The text on the clipboard, for "Paste lyrics" (src/lib/clipboardText.ts).
 * Android's WebView refuses navigator.clipboard.readText() to the page, so
 * the tap would never paste. Read only when the page asks, on that tap:
 * Android shows its own notice, and nothing is kept here.
 */
@CapacitorPlugin(name = "BwClipboard")
public class ClipboardTextPlugin extends Plugin {
    @PluginMethod
    public void read(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            try {
                ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                ClipData clip = clipboard == null ? null : clipboard.getPrimaryClip();
                // Its text only: coerceToText would paste a copied picture's address, or read a file here.
                CharSequence text = clip == null || clip.getItemCount() == 0 ? null : clip.getItemAt(0).getText();
                JSObject result = new JSObject();
                result.put("text", text == null ? "" : text.toString());
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Could not read the clipboard", e);
            }
        });
    }
}
